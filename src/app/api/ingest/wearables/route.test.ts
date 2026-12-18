import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  wearableDailyMetric: { findMany: vi.fn(), upsert: vi.fn() },
  $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
}));
vi.mock("@/lib/db", () => ({ prisma: db }));

import { POST } from "./route";

const post = (body: unknown) => POST(new Request("http://x/api/ingest/wearables", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const row = (date: string, extra = {}) => ({ date, sleepMinutes: 420, deepSleepMinutes: 60, rhr: 58, hrv: 40, tempDeviation: 0.1, ...extra });

beforeEach(() => {
  db.wearableDailyMetric.findMany.mockReset().mockResolvedValue([]);
  db.wearableDailyMetric.upsert.mockReset().mockResolvedValue({});
  db.$transaction.mockClear();
});

describe("POST /api/ingest/wearables", () => {
  it("upserts by (date, source) and reports created vs updated", async () => {
    db.wearableDailyMetric.findMany.mockResolvedValue([{ date: new Date("2026-10-01T00:00:00Z") }]);
    const r = await post({ source: "Oura", rows: [row("2026-10-01"), row("2026-10-02")] });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, data: { created: 1, updated: 1 } });
    expect(db.wearableDailyMetric.upsert).toHaveBeenCalledTimes(2);
    expect(db.wearableDailyMetric.upsert).toHaveBeenCalledWith({
      where: { date_source: { date: new Date("2026-10-01T00:00:00Z"), source: "Oura" } },
      create: { date: new Date("2026-10-01T00:00:00Z"), source: "Oura", sleepMinutes: 420, deepSleepMinutes: 60, rhr: 58, hrv: 40, tempDeviation: 0.1 },
      update: { sleepMinutes: 420, deepSleepMinutes: 60, rhr: 58, hrv: 40, tempDeviation: 0.1 },
    });
  });
  it("only overwrites fields that have values", async () => {
    await post({ source: "Oura", rows: [row("2026-10-01", { sleepMinutes: null, deepSleepMinutes: null, hrv: null, tempDeviation: null })] });
    const arg = db.wearableDailyMetric.upsert.mock.calls[0][0];
    expect(arg.update).toEqual({ rhr: 58 });
    expect(arg.create).toEqual({ date: new Date("2026-10-01T00:00:00Z"), source: "Oura", rhr: 58 });
  });
  it("rejects bad payloads with row-addressed errors", async () => {
    const bad = await post({ source: "Oura", rows: [row("2026-10-01"), row("2026-10-02", { rhr: 500 })] });
    expect(bad.status).toBe(400);
    const body = await bad.json();
    expect(Object.keys(body.errors)).toContain("rows.1.rhr");
    expect((await post("{x")).status).toBe(400);
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it("rejects duplicate dates within one import", async () => {
    const r = await post({ source: "Oura", rows: [row("2026-10-01"), row("2026-10-01")] });
    expect(r.status).toBe(400);
    expect(Object.keys((await r.json()).errors)).toContain("rows.1.date");
  });
  it("returns a generic 500 on database failure", async () => {
    db.wearableDailyMetric.findMany.mockRejectedValue(new Error("SQLITE_CORRUPT"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await post({ source: "Oura", rows: [row("2026-10-01")] });
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain("SQLITE");
  });
});
