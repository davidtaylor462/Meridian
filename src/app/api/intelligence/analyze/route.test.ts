import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DayPoint, Timeline } from "@/lib/timeline";

const m = vi.hoisted(() => ({
  db: { intelligenceInsight: { deleteMany: vi.fn(), createMany: vi.fn() }, $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)) },
  load: vi.fn(),
  write: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: m.db }));
vi.mock("@/lib/timeline", async (orig) => ({ ...(await orig<typeof import("@/lib/timeline")>()), loadTimeline: m.load }));
vi.mock("@/server/insight-writer", async (orig) => ({ ...(await orig<typeof import("@/server/insight-writer")>()), writeInsights: m.write }));

import { AiError } from "@/server/insight-writer";
import { POST } from "./route";

const add = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const days: DayPoint[] = Array.from({ length: 60 }, (_, i) => ({
  date: add("2026-12-18", i - 59), sleepMinutes: null, deepSleepMinutes: null, rhr: null, hrv: i < 30 ? 50 : 38, tempDeviation: null,
  symptomMax: null, symptomsByType: {}, symptoms: [], bleeding: false,
}));
const timeline: Timeline = { days, labs: [], interventions: [], profile: null };
const post = (body: unknown) => POST(new Request("http://x/api/intelligence/analyze", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

beforeEach(() => {
  m.db.intelligenceInsight.deleteMany.mockReset().mockResolvedValue({ count: 0 });
  m.db.intelligenceInsight.createMany.mockReset().mockResolvedValue({ count: 0 });
  m.db.$transaction.mockClear();
  m.load.mockReset().mockResolvedValue(timeline);
  m.write.mockReset();
});

describe("POST /api/intelligence/analyze", () => {
  it("validates the window", async () => {
    expect((await post({ windowDays: 45 })).status).toBe(400);
    expect((await post("{")).status).toBe(400);
    expect(m.db.$transaction).not.toHaveBeenCalled();
  });
  it("falls back to deterministic cards, and still saves them, when there is no API key", async () => {
    m.write.mockImplementation(async () => { throw new AiError(503, "missing_api_key", "no key"); });
    const r = await post({ windowDays: 30 });
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.data).toMatchObject({ source: "deterministic", usedAi: false });
    expect(body.data.count).toBeGreaterThan(0);
    expect(body.data.note).toMatch(/ANTHROPIC_API_KEY/);
    expect(m.db.intelligenceInsight.deleteMany).toHaveBeenCalledWith({ where: { windowDays: 30 } });
    const rows = m.db.intelligenceInsight.createMany.mock.calls[0][0].data;
    expect(rows[0]).toMatchObject({ windowDays: 30, source: "deterministic" });
    expect(() => JSON.parse(rows[0].citations)).not.toThrow();
  });
  it("saves AI insights when the writer returns grounded ones", async () => {
    m.write.mockImplementation(async ({ facts }) => ({
      dropped: 0,
      insights: [{ windowDays: 30, category: "sleep_biometrics", title: "t", observation: "o 38", citations: facts.slice(0, 1), questionsForClinician: ["q"], inspect: { range: 30, tracks: ["biometrics"], metrics: ["hrv"] }, source: "ai" }],
    }));
    const body = await (await post({ windowDays: 30 })).json();
    expect(body.data).toMatchObject({ source: "ai", usedAi: true, count: 1, note: null });
    expect(m.db.intelligenceInsight.createMany.mock.calls[0][0].data[0].source).toBe("ai");
  });
  it("falls back when every AI insight is rejected by the guard", async () => {
    m.write.mockResolvedValue({ insights: [], dropped: 3 });
    const body = await (await post({ windowDays: 30 })).json();
    expect(body.data).toMatchObject({ source: "deterministic", usedAi: false });
    expect(body.data.note).toMatch(/could not be checked/i);
  });
  it("does not overwrite saved insights when there is no data", async () => {
    m.load.mockResolvedValue({ ...timeline, days: [] });
    const body = await (await post({ windowDays: 90 })).json();
    expect(body.data).toMatchObject({ count: 0 });
    expect(m.db.$transaction).not.toHaveBeenCalled();
  });
  it("returns a generic 500 when saving fails", async () => {
    m.write.mockImplementation(async () => { throw new AiError(503, "missing_api_key", "x"); });
    m.db.intelligenceInsight.createMany.mockRejectedValue(new Error("SQLITE_BUSY"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await post({ windowDays: 30 });
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain("SQLITE");
  });
});
