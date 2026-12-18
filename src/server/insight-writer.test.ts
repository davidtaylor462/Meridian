import Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computeAnalytics, payloadFacts } from "@/lib/analytics";
import type { DayPoint, Timeline } from "@/lib/timeline";
import { AiError, writeBriefQuestions, writeInsights } from "./insight-writer";

const add = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const days: DayPoint[] = Array.from({ length: 60 }, (_, i) => ({
  date: add("2026-12-18", i - 59), sleepMinutes: null, deepSleepMinutes: null, rhr: null, hrv: i < 30 ? 50 : 38, tempDeviation: null,
  symptomMax: null, symptomsByType: {}, symptoms: [], bleeding: false,
}));
const tl: Timeline = { days, labs: [], interventions: [], profile: { id: "p", reproductiveStage: "perimenopause", birthYear: 1980, surgicalHistory: ["Hysterectomy 2019"], familyRisks: [], notes: null } };
const p = computeAnalytics(tl, 30);
const facts = payloadFacts(p);
const ctx = { stage: "perimenopause", surgicalHistory: ["Hysterectomy 2019"], familyRisks: [] as string[] };

const fake = (response: unknown) => { const parse = vi.fn(async () => response); return { client: { messages: { parse } }, parse }; };
const goodInsight = { title: "HRV lower", category: "sleep_biometrics", observation: "HRV averaged 38.0 ms versus 50.0 ms in the prior period.", citationIds: ["wearable.hrv.recent", "wearable.hrv.prior"], questionsForClinician: ["Is the HRV change worth discussing?"] };

afterEach(() => vi.unstubAllEnvs());

describe("writeInsights", () => {
  it("sends only facts and profile context to the model, with grounding rules in the system prompt, and returns guarded insights", async () => {
    vi.stubEnv("MERIDIAN_INSIGHT_MODEL", "claude-test");
    const { client, parse } = fake({ stop_reason: "end_turn", parsed_output: { insights: [goodInsight, { ...goodInsight, observation: "HRV averaged 99 ms." }] } });
    const r = await writeInsights({ payload: p, facts, context: ctx }, { client });
    expect(r.insights).toHaveLength(1);
    expect(r.dropped).toBe(1);
    const call = (parse.mock.calls[0] as unknown as [{ model: string; system: string; output_config: { format: unknown }; messages: { content: string }[] }])[0];
    expect(call.model).toBe("claude-test");
    expect(call.output_config.format).toBeTruthy();
    expect(call.system).toMatch(/only (the )?facts/i);
    expect(call.system).toMatch(/never diagnose/i);
    const user = JSON.parse(call.messages[0].content);
    expect(user.facts.find((f: { id: string }) => f.id === "wearable.hrv.recent").value).toBe(38);
    expect(JSON.stringify(user)).not.toContain("1980"); // birth year is not sent
  });
  it("throws a typed 503 without an API key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    await expect(writeInsights({ payload: p, facts, context: ctx })).rejects.toMatchObject({ status: 503, code: "missing_api_key" });
  });
  it("maps refusals, empty output and upstream failures", async () => {
    await expect(writeInsights({ payload: p, facts, context: ctx }, { client: fake({ stop_reason: "refusal", parsed_output: null }).client })).rejects.toMatchObject({ code: "refused" });
    await expect(writeInsights({ payload: p, facts, context: ctx }, { client: fake({ stop_reason: "end_turn", parsed_output: null }).client })).rejects.toMatchObject({ code: "unreadable" });
    const throwing = (e: unknown) => ({ messages: { parse: async () => { throw e; } } });
    await expect(writeInsights({ payload: p, facts, context: ctx }, { client: throwing(new Anthropic.RateLimitError(429, {}, "slow", new Headers())) })).rejects.toMatchObject({ status: 429, code: "rate_limited" });
    const e = await writeInsights({ payload: p, facts, context: ctx }, { client: throwing(new Anthropic.InternalServerError(500, {}, "boom", new Headers())) }).catch((x) => x);
    expect(e).toBeInstanceOf(AiError);
    expect(e.message).not.toContain("boom");
  });
});

describe("writeBriefQuestions", () => {
  it("keeps grounded questions, drops ungrounded ones, and requires at least 3", async () => {
    const ok = ["Is my HRV change of 12.0 ms worth discussing?", "Could we review how my sleep has been?", "What should I track before the next visit?", "Is 77 a concern?"];
    const r = await writeBriefQuestions({ payload: p, facts, context: ctx, focus: "sleep_fatigue" }, { client: fake({ stop_reason: "end_turn", parsed_output: { questions: ok } }).client });
    expect(r).toEqual(ok.slice(0, 3));
    await expect(writeBriefQuestions({ payload: p, facts, context: ctx, focus: "general" }, { client: fake({ stop_reason: "end_turn", parsed_output: { questions: ["Is 77 a concern?", "Should I stop taking my patch?"] } }).client })).rejects.toMatchObject({ code: "ungrounded" });
  });
});
