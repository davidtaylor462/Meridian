import { beforeEach, describe, expect, it, vi } from "vitest";

const extract = vi.hoisted(() => vi.fn());
vi.mock("@/server/lab-extractor", async (orig) => ({ ...(await orig<typeof import("@/server/lab-extractor")>()), extractLabReport: extract }));

import { ExtractError } from "@/server/lab-extractor";
const auth = vi.hoisted(() => ({ requireUser: vi.fn() }));
vi.mock("@/lib/auth", () => auth);
const USER = { id: "u1", aiEnabled: true };
const signedIn = (u: { id: string; aiEnabled: boolean } = USER) => auth.requireUser.mockReset().mockResolvedValue({ ok: true, user: u });
const signedOut = () => auth.requireUser.mockResolvedValue({ ok: false, response: Response.json({ ok: false, code: "unauthenticated", errors: { form: "Sign in to continue." } }, { status: 401 }) });

import { POST } from "./route";

const upload = (file?: File, headers: Record<string, string> = {}) => {
  const fd = new FormData();
  if (file) fd.set("file", file);
  return POST(new Request("http://x/api/ingest/labs/extract", { method: "POST", body: fd, headers }));
};
const pdf = () => new File([new TextEncoder().encode("%PDF-1.4 hello")], "r.pdf", { type: "application/pdf" });
const result = { reportDate: "2026-12-01", labName: null, results: [{ biomarker: "Ferritin", value: 44, unit: "ng/mL", refLow: null, refHigh: null, flag: "normal" }] };

beforeEach(() => { signedIn(); extract.mockReset().mockResolvedValue(result); });

describe("POST /api/ingest/labs/extract", () => {
  it("extracts a valid PDF", async () => {
    const r = await upload(pdf());
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, data: result });
    expect(extract.mock.calls[0][0].type).toBe("pdf");
  });
  it("400 when no file or not multipart", async () => {
    expect((await upload()).status).toBe(400);
    const r = await POST(new Request("http://x", { method: "POST", body: "plain", headers: { "content-type": "text/plain" } }));
    expect(r.status).toBe(400);
    expect(extract).not.toHaveBeenCalled();
  });
  it("400 for an empty file, 415 for an unsupported type (by content, not name)", async () => {
    expect((await upload(new File([], "e.pdf", { type: "application/pdf" }))).status).toBe(400);
    const r = await upload(new File([new TextEncoder().encode("MZ not a pdf")], "evil.pdf", { type: "application/pdf" }));
    expect(r.status).toBe(415);
    expect(extract).not.toHaveBeenCalled();
  });
  it("413 above 10 MB, by declared length or actual size", async () => {
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "b.pdf", { type: "application/pdf" });
    expect((await upload(big)).status).toBe(413);
    expect((await upload(pdf(), { "content-length": String(50 * 1024 * 1024) })).status).toBe(413);
  });
  it("passes typed extractor errors through", async () => {
    extract.mockImplementationOnce(async () => { throw new ExtractError(503, "missing_api_key", "Lab extraction needs ANTHROPIC_API_KEY."); });
    const r = await upload(pdf());
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ ok: false, code: "missing_api_key", errors: { form: "Lab extraction needs ANTHROPIC_API_KEY." } });
  });
  it("hides unexpected errors behind a generic 500", async () => {
    extract.mockImplementationOnce(async () => { throw new Error("secret internals"); });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await upload(pdf());
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain("secret");
  });
});

describe("POST /api/ingest/labs/extract (auth, consent, AI opt-out)", () => {
  it("answers 401 when nobody is signed in and never calls the extractor", async () => {
    signedOut();
    expect((await upload(pdf())).status).toBe(401);
    expect(extract).not.toHaveBeenCalled();
  });
  it("requires consent, because the file goes to an external AI service", async () => {
    await upload(pdf());
    expect(auth.requireUser).toHaveBeenCalledWith({ consent: true });
  });
  it("answers 403 ai_disabled and never calls the extractor when the user opted out of AI", async () => {
    signedIn({ id: "u1", aiEnabled: false });
    const r = await upload(pdf());
    expect(r.status).toBe(403);
    expect((await r.json()).code).toBe("ai_disabled");
    expect(extract).not.toHaveBeenCalled();
  });
});
