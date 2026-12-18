import Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sampleLabExtraction } from "@/lib/lab-sample";
import { labSaveSchema } from "@/lib/schemas";
import { ExtractError, extractLabReport } from "./lab-extractor";

type Call = { model: string; system: string; output_config: { format: unknown }; messages: { content: Record<string, unknown>[] }[] };
const pdf = { bytes: new TextEncoder().encode("%PDF-1.7 fake"), type: "pdf" as const };
const png = { bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), type: "png" as const };

function fake(response: unknown) {
  const parse = vi.fn(async () => response);
  return { client: { messages: { parse } }, parse };
}
const good = {
  reportDate: "2026-12-01",
  labName: "Quest",
  results: [
    { biomarker: "Vitamin D, 25-Hydroxy", value: 20, unit: "ng/mL", refLow: 30, refHigh: 100, flag: null },
    { biomarker: "Ferritin", value: 44, unit: "ng/mL", refLow: null, refHigh: null, flag: "high" },
    { biomarker: "Estradiol, Serum", value: 85, unit: "pg/mL", refLow: null, refHigh: 400, flag: "low" },
    { biomarker: "ferritin", value: 50, unit: "ng/mL", refLow: null, refHigh: null, flag: null },
  ],
};

afterEach(() => vi.unstubAllEnvs());

describe("extractLabReport", () => {
  it("normalises names, recomputes flags from ranges, trusts printed flags only without ranges, and drops duplicate names", async () => {
    const { client, parse } = fake({ stop_reason: "end_turn", parsed_output: good });
    const r = await extractLabReport(pdf, { client });
    expect(r.labName).toBe("Quest");
    expect(r.results.map((x) => [x.biomarker, x.flag])).toEqual([
      ["Vitamin D", "low"], // 20 < refLow 30, regardless of model flag
      ["Ferritin", "high"], // no range → printed flag kept
      ["Estradiol", "normal"], // 85 within (null, 400) → recomputed, model said "low"
    ]);
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it("sends a PDF as a document block and an image as an image block, with the strict schema and the configured model", async () => {
    vi.stubEnv("MERIDIAN_EXTRACT_MODEL", "claude-test-model");
    const a = fake({ stop_reason: "end_turn", parsed_output: good });
    await extractLabReport(pdf, { client: a.client });
    const call = (a.parse.mock.calls[0] as unknown as [Call])[0];
    expect(call.model).toBe("claude-test-model");
    expect(call.output_config.format).toBeTruthy();
    expect(call.messages[0].content[0]).toMatchObject({ type: "document", source: { type: "base64", media_type: "application/pdf" } });
    expect(call.system).toMatch(/not.*(diagnos|interpret)/i);
    const b = fake({ stop_reason: "end_turn", parsed_output: good });
    await extractLabReport(png, { client: b.client });
    expect((b.parse.mock.calls[0] as unknown as [Call])[0].messages[0].content[0]).toMatchObject({ type: "image", source: { media_type: "image/png" } });
  });

  it("fails with a clear 503 when no API key is configured", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    await expect(extractLabReport(pdf)).rejects.toMatchObject({ status: 503, code: "missing_api_key" });
    await expect(extractLabReport(pdf)).rejects.toThrow(/ANTHROPIC_API_KEY/);
  });

  it("maps refusals, unparseable output and empty results to 422", async () => {
    await expect(extractLabReport(pdf, { client: fake({ stop_reason: "refusal", parsed_output: null }).client })).rejects.toMatchObject({ status: 422, code: "refused" });
    await expect(extractLabReport(pdf, { client: fake({ stop_reason: "end_turn", parsed_output: null }).client })).rejects.toMatchObject({ status: 422, code: "unreadable" });
    await expect(extractLabReport(pdf, { client: fake({ stop_reason: "end_turn", parsed_output: { ...good, results: [] } }).client })).rejects.toMatchObject({ status: 422, code: "no_results" });
  });

  it("maps upstream failures to typed errors without leaking details", async () => {
    const throwing = (err: unknown) => ({ messages: { parse: async () => { throw err; } } });
    const h = new Headers();
    await expect(extractLabReport(pdf, { client: throwing(new Anthropic.RateLimitError(429, {}, "slow down", h)) })).rejects.toMatchObject({ status: 429, code: "rate_limited" });
    await expect(extractLabReport(pdf, { client: throwing(new Anthropic.AuthenticationError(401, {}, "bad key sk-ant-secret", h)) })).rejects.toMatchObject({ status: 502, code: "upstream_auth" });
    const e = await extractLabReport(pdf, { client: throwing(new Anthropic.InternalServerError(500, {}, "boom internal", h)) }).catch((x) => x);
    expect(e).toBeInstanceOf(ExtractError);
    expect(e).toMatchObject({ status: 502, code: "upstream" });
    expect(e.message).not.toContain("boom");
    await expect(extractLabReport(pdf, { client: throwing(new TypeError("unexpected")) })).rejects.toThrow("unexpected");
  });
});

describe("privacy in the lab extractor", () => {
  it("tells the model to leave identifiers out and redacts the lab name it returns", async () => {
    const { client, parse } = fake({ stop_reason: "end_turn", parsed_output: { ...good, labName: "Quest, MRN: 55512345, call 555-123-4567" } });
    const r = await extractLabReport(pdf, { client });
    expect(r.labName).not.toMatch(/55512345|555-123-4567/);
    expect(((parse.mock.calls[0] as unknown as [{ system: string }])[0]).system).toMatch(/do not (copy|transcribe).*(name|identif)/i);
  });
  it("does not write the upstream error message to the server log", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const e = new Anthropic.APIError(500, { error: { message: "echo: Ferritin 28 for jane@example.com" } } as never, "echo: Ferritin 28 for jane@example.com", new Headers());
    await expect(extractLabReport(pdf, { client: { messages: { parse: async () => { throw e; } } } })).rejects.toMatchObject({ code: "upstream" });
    expect(JSON.stringify(err.mock.calls)).not.toMatch(/Ferritin|jane|echo/);
    err.mockRestore();
  });
});

describe("sampleLabExtraction", () => {
  it("is a valid, observational sample dated two days before today", () => {
    const s = sampleLabExtraction("2026-12-18");
    expect(s.reportDate).toBe("2026-12-16");
    expect(s.labName).toBe("Sample Lab (demo)");
    expect(s.results.map((r) => r.biomarker)).toEqual(["Ferritin", "TSH", "Vitamin D", "Estradiol", "FSH", "HbA1c", "ApoB"]);
    expect(labSaveSchema.safeParse(s).success).toBe(true);
  });
  it("handles month boundaries", () => {
    expect(sampleLabExtraction("2027-01-01").reportDate).toBe("2026-12-30");
  });
});
