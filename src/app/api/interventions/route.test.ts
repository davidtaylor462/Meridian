import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const prisma = {
    intervention: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
  };
  return prisma;
});
vi.mock("@/lib/db", () => ({ prisma: db }));

import { POST } from "./route";

const post = (body: unknown) => POST(new Request("http://x/api/interventions", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const json = async (r: Response) => (await r.json()) as { ok: boolean; code?: string; errors?: Record<string, string>; data?: Record<string, unknown> };
const existing = { id: "i1", name: "Estradiol patch", category: "hrt", dose: "0.05 mg", startDate: new Date("2026-10-20T00:00:00Z"), endDate: null, notes: null };

beforeEach(() => {
  db.intervention.create.mockReset().mockResolvedValue({ id: "new1" });
  db.intervention.findUnique.mockReset();
  db.intervention.update.mockReset().mockResolvedValue({});
  db.$transaction.mockClear();
});

describe("POST /api/interventions", () => {
  it("rejects invalid JSON and invalid payloads with typed errors", async () => {
    const bad = await post("{nope");
    expect(bad.status).toBe(400);
    expect((await json(bad)).code).toBe("invalid_json");
    const inv = await post({ action: "create", name: "", category: "spa", startDate: "x" });
    expect(inv.status).toBe(400);
    const body = await json(inv);
    expect(body.ok).toBe(false);
    expect(Object.keys(body.errors!)).toEqual(expect.arrayContaining(["name", "category", "startDate"]));
  });

  it("creates an intervention", async () => {
    const r = await post({ action: "create", name: "Magnesium", category: "supplement", dose: "300 mg", startDate: "2026-12-01" });
    expect(r.status).toBe(200);
    expect((await json(r)).data).toEqual({ id: "new1" });
    expect(db.intervention.create).toHaveBeenCalledWith({
      data: { name: "Magnesium", category: "supplement", dose: "300 mg", startDate: new Date("2026-12-01T00:00:00Z"), endDate: null, notes: null },
    });
  });

  it("ends an intervention, 404 for unknown ids, 400 for end before start", async () => {
    db.intervention.findUnique.mockResolvedValueOnce(null);
    expect((await post({ action: "end", id: "zzz", endDate: "2026-12-01" })).status).toBe(404);
    db.intervention.findUnique.mockResolvedValueOnce(existing);
    const early = await post({ action: "end", id: "i1", endDate: "2026-10-01" });
    expect(early.status).toBe(400);
    expect((await json(early)).errors?.endDate).toBeTruthy();
    db.intervention.findUnique.mockResolvedValueOnce(existing);
    expect((await post({ action: "end", id: "i1", endDate: "2026-12-01" })).status).toBe(200);
    expect(db.intervention.update).toHaveBeenCalledWith({ where: { id: "i1" }, data: { endDate: new Date("2026-12-01T00:00:00Z") } });
  });

  it("changes a dose in one transaction: ends the old row and creates the new one", async () => {
    db.intervention.findUnique.mockResolvedValue(existing);
    const r = await post({ action: "change_dose", id: "i1", effectiveDate: "2026-12-01", newDose: "0.075 mg" });
    expect(r.status).toBe(200);
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.intervention.update).toHaveBeenCalledWith({ where: { id: "i1" }, data: { endDate: new Date("2026-11-30T00:00:00Z") } });
    expect(db.intervention.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ name: "Estradiol patch", dose: "0.075 mg", startDate: new Date("2026-12-01T00:00:00Z"), endDate: null }),
    });
  });

  it("rejects a dose change for an ended intervention", async () => {
    db.intervention.findUnique.mockResolvedValue({ ...existing, endDate: new Date("2026-11-01T00:00:00Z") });
    const r = await post({ action: "change_dose", id: "i1", effectiveDate: "2026-12-01", newDose: "1 mg" });
    expect(r.status).toBe(400);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("returns a generic 500 without leaking database details", async () => {
    db.intervention.create.mockRejectedValue(new Error("SQLITE_BUSY: database is locked"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await post({ action: "create", name: "X", category: "lifestyle", startDate: "2026-12-01" });
    expect(r.status).toBe(500);
    const text = JSON.stringify(await json(r));
    expect(text).not.toContain("SQLITE");
    expect(text).toContain("internal");
  });
});
