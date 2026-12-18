import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  symptomLog: { deleteMany: vi.fn(), createMany: vi.fn() },
  $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
}));
vi.mock("@/lib/db", () => ({ prisma: db }));

const auth = vi.hoisted(() => ({ requireUser: vi.fn() }));
vi.mock("@/lib/auth", () => auth);
const USER = { id: "u1", aiEnabled: true };
const signedIn = (u: { id: string; aiEnabled: boolean } = USER) => auth.requireUser.mockReset().mockResolvedValue({ ok: true, user: u });
const signedOut = () => auth.requireUser.mockResolvedValue({ ok: false, response: Response.json({ ok: false, code: "unauthenticated", errors: { form: "Sign in to continue." } }, { status: 401 }) });

import { POST } from "./route";

const post = (body: unknown) => POST(new Request("http://x/api/symptoms", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const ok = { date: "2026-12-01", entries: [{ type: "night_sweats", severity: 4 }], cycleBleeding: false, triggers: ["caffeine"], notes: "Rough" };

beforeEach(() => { process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64"); signedIn();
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
    expect(db.symptomLog.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1", date: new Date("2026-12-01T00:00:00Z") } });
    const [row] = db.symptomLog.createMany.mock.calls[0][0].data;
    expect(row).toMatchObject({ userId: "u1", date: new Date("2026-12-01T00:00:00Z"), symptomType: "night_sweats", severity: 4, cycleBleeding: false, triggers: '["caffeine"]' });
    expect(row.notes).toMatch(/^enc:v1:/); // free text is encrypted at rest
    expect(row.notes).not.toContain("Rough");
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

describe("POST /api/symptoms (auth)", () => {
  it("answers 401 and touches nothing when nobody is signed in", async () => {
    signedOut();
    expect((await post(ok)).status).toBe(401);
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it("ignores a userId sent in the body", async () => {
    await post({ ...ok, userId: "someone-else" });
    expect(db.symptomLog.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1", date: expect.any(Date) } });
    expect(db.symptomLog.createMany.mock.calls[0][0].data.every((r: { userId: string }) => r.userId === "u1")).toBe(true);
  });
});
