import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  labResult: { findMany: vi.fn(), upsert: vi.fn() },
  $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
}));
vi.mock("@/lib/db", () => ({ prisma: db }));

import { POST } from "./route";

const post = (body: unknown) => POST(new Request("http://x/api/ingest/labs", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const res = (biomarker: string, value: number, extra = {}) => ({ biomarker, value, unit: "u", refLow: 10, refHigh: 50, flag: null, ...extra });

beforeEach(() => {
  db.labResult.findMany.mockReset().mockResolvedValue([]);
  db.labResult.upsert.mockReset().mockResolvedValue({});
  db.$transaction.mockClear();
});

describe("POST /api/ingest/labs", () => {
  it("upserts by (testDate, biomarker), recomputes flags and reports created/updated", async () => {
    db.labResult.findMany.mockResolvedValue([{ biomarker: "Ferritin" }]);
    const r = await post({ reportDate: "2026-12-01", labName: "Quest", results: [res("Ferritin", 5, { flag: "normal" }), res("TSH", 20), res("HbA1c", 30, { refLow: null, refHigh: null, flag: "high" })] });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, data: { created: 2, updated: 1 } });
    const d = new Date("2026-12-01T00:00:00Z");
    expect(db.labResult.upsert).toHaveBeenCalledWith({
      where: { testDate_biomarker: { testDate: d, biomarker: "Ferritin" } },
      create: { testDate: d, biomarker: "Ferritin", value: 5, unit: "u", refLow: 10, refHigh: 50, flag: "low", labName: "Quest" },
      update: { value: 5, unit: "u", refLow: 10, refHigh: 50, flag: "low", labName: "Quest" },
    });
    expect(db.labResult.upsert.mock.calls[2][0].create.flag).toBe("high"); // no range → keeps the printed flag
    expect(db.labResult.upsert.mock.calls[1][0].create.flag).toBe("normal");
  });
  it("stores 'normal' when there is neither a range nor a printed flag", async () => {
    await post({ reportDate: "2026-12-01", results: [res("TSH", 2, { refLow: null, refHigh: null })] });
    expect(db.labResult.upsert.mock.calls[0][0].create.flag).toBe("normal");
    expect(db.labResult.upsert.mock.calls[0][0].create.labName).toBeNull();
  });
  it("returns dotted-path validation errors without writing", async () => {
    const r = await post({ reportDate: "2026-13-01", results: [res("Ferritin", Number.NaN as number), res("TSH", 2, { refLow: 9, refHigh: 1 })] });
    expect(r.status).toBe(400);
    const keys = Object.keys((await r.json()).errors);
    expect(keys).toEqual(expect.arrayContaining(["reportDate", "results.1.refHigh"]));
    expect((await post("{")).status).toBe(400);
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it("returns a generic 500 on database failure", async () => {
    db.labResult.findMany.mockRejectedValue(new Error("SQLITE_IOERR"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await post({ reportDate: "2026-12-01", results: [res("TSH", 2)] });
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain("SQLITE");
  });
});
