import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DayPoint, Timeline } from "@/lib/timeline";

const m = vi.hoisted(() => ({ load: vi.fn(), write: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("@/lib/timeline", async (orig) => ({ ...(await orig<typeof import("@/lib/timeline")>()), loadTimeline: m.load }));
vi.mock("@/server/insight-writer", async (orig) => ({ ...(await orig<typeof import("@/server/insight-writer")>()), writeBriefQuestions: m.write }));

import { AiError } from "@/server/insight-writer";
import { POST } from "./route";

const add = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const days: DayPoint[] = Array.from({ length: 60 }, (_, i) => ({
  date: add("2026-12-18", i - 59), sleepMinutes: null, deepSleepMinutes: null, rhr: null, hrv: i < 30 ? 50 : 38, tempDeviation: null,
  symptomMax: null, symptomsByType: {}, symptoms: [], bleeding: false,
}));
const timeline: Timeline = { days, labs: [], interventions: [], profile: { id: "p", reproductiveStage: "perimenopause", birthYear: 1980, surgicalHistory: [], familyRisks: [], notes: null } };
const post = (body: unknown) => POST(new Request("http://x/api/brief", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

beforeEach(() => { m.load.mockReset().mockResolvedValue(timeline); m.write.mockReset(); });

describe("POST /api/brief", () => {
  it("validates window and focus", async () => {
    expect((await post({ windowDays: 7, focus: "general" })).status).toBe(400);
    const r = await post({ windowDays: 30, focus: "astrology" });
    expect(r.status).toBe(400);
    expect(Object.keys((await r.json()).errors)).toContain("focus");
    expect((await post("{")).status).toBe(400);
  });
  it("uses AI questions when available", async () => {
    m.write.mockResolvedValue(["a", "b", "c"]);
    const body = await (await post({ windowDays: 30 })).json();
    expect(body.data).toMatchObject({ questions: ["a", "b", "c"], questionsSource: "ai", note: null, windowDays: 30, focus: "general" });
  });
  it("falls back to data-backed questions, with a note, when there is no API key", async () => {
    m.write.mockImplementation(async () => { throw new AiError(503, "missing_api_key", "no key"); });
    const body = await (await post({ windowDays: 30, focus: "sleep_fatigue" })).json();
    expect(body.data.questionsSource).toBe("deterministic");
    expect(body.data.questions.length).toBeGreaterThanOrEqual(3);
    expect(body.data.note).toMatch(/ANTHROPIC_API_KEY/);
    expect(body.data.context.stage).toBe("perimenopause");
  });
  it("still returns a brief when there is no data", async () => {
    m.load.mockResolvedValue({ ...timeline, days: [] });
    const r = await post({ windowDays: 90 });
    expect(r.status).toBe(200);
    expect((await r.json()).data.hasData).toBe(false);
    expect(m.write).not.toHaveBeenCalled();
  });
  it("returns a generic 500 on unexpected failure", async () => {
    m.load.mockImplementation(async () => { throw new Error("SQLITE_IOERR"); });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await post({ windowDays: 30 });
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain("SQLITE");
  });
});
