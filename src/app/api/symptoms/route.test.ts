import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  symptomLog: { deleteMany: vi.fn(), createMany: vi.fn() },
  $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
}));
vi.mock("@/lib/db", () => ({ prisma: db }));

import { POST } from "./route";

const post = (body: unknown) => POST(new Request("http://x/api/symptoms", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const ok = { date: "2026-12-01", entries: [{ type: "night_sweats", severity: 4 }], cycleBleeding: false, triggers: ["caffeine"], notes: "Rough" };

beforeEach(() => {
  db.symptomLog.deleteMany.mockReset().mockResolvedValue({ count: 2 });
  db.symptomLog.createMany.mockReset().mockResolvedValue({ count: 1 });
  db.$transaction.mockClear();
});

describe("POST /api/symptoms", () => {
  it("replaces the date's entries in one transaction", async () => {
    const r = await post(ok);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, data: { saved: 1, replaced: 2 } });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.symptomLog.deleteMany).toHaveBeenCalledWith({ where: { date: new Date("2026-12-01T00:00:00Z") } });
    expect(db.symptomLog.createMany).toHaveBeenCalledWith({
      data: [{ date: new Date("2026-12-01T00:00:00Z"), symptomType: "night_sweats", severity: 4, cycleBleeding: false, notes: "Rough", triggers: '["caffeine"]' }],
    });
  });
  it("rejects invalid payloads without touching the database", async () => {
    for (const body of [{ ...ok, entries: [] }, { ...ok, date: "2999-01-01" }, "{bad"]) {
      const r = await post(body);
      expect(r.status).toBe(400);
    }
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it("returns a generic 500 on database failure", async () => {
    db.symptomLog.createMany.mockRejectedValue(new Error("disk I/O error"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await post(ok);
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain("disk");
  });
});
