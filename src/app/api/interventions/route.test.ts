import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const prisma = {
    intervention: { create: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
    $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
  };
  return prisma;
});
vi.mock("@/lib/db", () => ({ prisma: db }));

const auth = vi.hoisted(() => ({ requireUser: vi.fn() }));
vi.mock("@/lib/auth", () => auth);
const USER = { id: "u1", aiEnabled: true };
const signedIn = (u: { id: string; aiEnabled: boolean } = USER) => auth.requireUser.mockReset().mockResolvedValue({ ok: true, user: u });
const signedOut = () => auth.requireUser.mockResolvedValue({ ok: false, response: Response.json({ ok: false, code: "unauthenticated", errors: { form: "Sign in to continue." } }, { status: 401 }) });

import { encryptField } from "@/lib/crypto";
import { POST } from "./route";

const post = (body: unknown) => POST(new Request("http://x/api/interventions", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const json = async (r: Response) => (await r.json()) as { ok: boolean; code?: string; errors?: Record<string, string>; data?: Record<string, unknown> };
const existing = { id: "i1", name: "Estradiol patch", category: "hrt", dose: "0.05 mg", startDate: new Date("2026-10-20T00:00:00Z"), endDate: null, notes: null };

beforeEach(() => { process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64"); signedIn();
  db.intervention.create.mockReset().mockResolvedValue({ id: "new1" });
  db.intervention.findFirst.mockReset();
  db.intervention.updateMany.mockReset().mockResolvedValue({});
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
      data: { userId: "u1", name: "Magnesium", category: "supplement", dose: "300 mg", startDate: new Date("2026-12-01T00:00:00Z"), endDate: null, notes: null },
    });
  });

  it("ends an intervention, 404 for unknown ids, 400 for end before start", async () => {
    db.intervention.findFirst.mockResolvedValueOnce(null);
    expect((await post({ action: "end", id: "zzz", endDate: "2026-12-01" })).status).toBe(404);
    db.intervention.findFirst.mockResolvedValueOnce(existing);
    const early = await post({ action: "end", id: "i1", endDate: "2026-10-01" });
    expect(early.status).toBe(400);
    expect((await json(early)).errors?.endDate).toBeTruthy();
    db.intervention.findFirst.mockResolvedValueOnce(existing);
    expect((await post({ action: "end", id: "i1", endDate: "2026-12-01" })).status).toBe(200);
    expect(db.intervention.updateMany).toHaveBeenCalledWith({ where: { id: "i1", userId: "u1" }, data: { endDate: new Date("2026-12-01T00:00:00Z") } });
  });

  it("changes a dose in one transaction: ends the old row and creates the new one", async () => {
    db.intervention.findFirst.mockResolvedValue(existing);
    const r = await post({ action: "change_dose", id: "i1", effectiveDate: "2026-12-01", newDose: "0.075 mg" });
    expect(r.status).toBe(200);
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.intervention.updateMany).toHaveBeenCalledWith({ where: { id: "i1", userId: "u1" }, data: { endDate: new Date("2026-11-30T00:00:00Z") } });
    expect(db.intervention.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: "u1", name: "Estradiol patch", dose: "0.075 mg", startDate: new Date("2026-12-01T00:00:00Z"), endDate: null }),
    });
  });

  it("rejects a dose change for an ended intervention", async () => {
    db.intervention.findFirst.mockResolvedValue({ ...existing, endDate: new Date("2026-11-01T00:00:00Z") });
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

describe("POST /api/interventions (auth and ownership)", () => {
  it("answers 401 and touches nothing when nobody is signed in", async () => {
    signedOut();
    expect((await post({ action: "create", name: "X", category: "lifestyle", startDate: "2026-12-01" })).status).toBe(401);
    expect(db.intervention.create).not.toHaveBeenCalled();
  });
  it("looks interventions up by id AND the session user, so another user's id is a 404", async () => {
    db.intervention.findFirst.mockResolvedValue(null);
    const r = await post({ action: "end", id: "theirs", endDate: "2026-12-01", userId: "u2" });
    expect(r.status).toBe(404);
    expect(db.intervention.findFirst).toHaveBeenCalledWith({ where: { id: "theirs", userId: "u1" } });
    expect(db.intervention.updateMany).not.toHaveBeenCalled();
  });
  it("encrypts notes on create and keeps them encrypted when a dose changes", async () => {
    await post({ action: "create", name: "Magnesium", category: "supplement", startDate: "2026-12-01", notes: "with dinner" });
    const created = db.intervention.create.mock.calls[0][0].data.notes;
    expect(created).toMatch(/^enc:v1:/);
    expect(created).not.toContain("dinner");
    db.intervention.create.mockClear();
    db.intervention.findFirst.mockResolvedValue({ ...existing, notes: created });
    await post({ action: "change_dose", id: "i1", effectiveDate: "2026-12-01", newDose: "0.075 mg" });
    const next = db.intervention.create.mock.calls[0][0].data.notes;
    expect(next).toMatch(/^enc:v1:/);
  });
  it("keeps the original ciphertext, never the unreadable marker, when a dose change copies notes it cannot read", async () => {
    const stored = encryptField("with dinner");
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 8).toString("base64"); // wrong key now
    db.intervention.findFirst.mockResolvedValue({ ...existing, notes: stored });
    await post({ action: "change_dose", id: "i1", effectiveDate: "2026-12-01", newDose: "0.075 mg" });
    expect(db.intervention.create.mock.calls[0][0].data.notes).toBe(stored);
  });
});
