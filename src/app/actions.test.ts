import { beforeEach, describe, expect, it, vi } from "vitest";

const findFirst = vi.fn();
const update = vi.fn();
const auth = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/auth", () => auth);
vi.mock("@/lib/db", () => ({ prisma: { medicalProfile: { findFirst: (...a: unknown[]) => findFirst(...a), update: (...a: unknown[]) => update(...a) } } }));

import { encryptField } from "@/lib/crypto";
import { updateProfile } from "./actions";

const valid = { reproductiveStage: "perimenopause", surgicalHistory: [], familyRisks: [], notes: null };

describe("updateProfile", () => {
  beforeEach(() => {
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
    auth.getCurrentUser.mockReset().mockResolvedValue({ id: "u1", aiEnabled: true });
    findFirst.mockReset(); update.mockReset();
  });

  it("returns a form error instead of throwing when the database fails", async () => {
    findFirst.mockResolvedValue({ id: "p1" });
    update.mockRejectedValue(new Error("SQLITE_BUSY"));
    await expect(updateProfile(valid)).resolves.toEqual({ ok: false, errors: { form: "Could not save changes. Please try again." } });
  });
  it("returns a form error when the lookup throws", async () => {
    findFirst.mockRejectedValue(new Error("no such table"));
    const r = await updateProfile(valid);
    expect(r.ok).toBe(false);
  });
  it("does not touch the database for invalid input", async () => {
    const r = await updateProfile({ ...valid, reproductiveStage: "x" });
    expect(r.ok).toBe(false);
    expect(findFirst).not.toHaveBeenCalled();
  });
  it("saves valid input", async () => {
    findFirst.mockResolvedValue({ id: "p1" });
    update.mockResolvedValue({});
    await expect(updateProfile(valid)).resolves.toEqual({ ok: true });
  });
  it("refuses to overwrite saved details it cannot read, so a wrong key never destroys data", async () => {
    const stored = encryptField('["hysterectomy"]');
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 6).toString("base64"); // a different key than the one that wrote it
    findFirst.mockResolvedValue({ id: "p1", surgicalHistory: stored, familyRisks: "[]", notes: null });
    const r = await updateProfile({ ...valid, surgicalHistory: [] });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toMatch(/ENCRYPTION_KEY/);
    expect(update).not.toHaveBeenCalled();
  });
  it("returns a sign-in error and does not touch the database when nobody is signed in", async () => {
    auth.getCurrentUser.mockResolvedValue(null);
    await expect(updateProfile(valid)).resolves.toEqual({ ok: false, errors: { form: "Sign in to continue." } });
    expect(findFirst).not.toHaveBeenCalled();
  });
  it("only touches the signed-in user's profile and encrypts the free text it stores", async () => {
    findFirst.mockResolvedValue({ id: "p1" });
    update.mockResolvedValue({});
    await updateProfile({ ...valid, surgicalHistory: ["hysterectomy"], familyRisks: ["osteoporosis"], notes: "private note" });
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "u1" } }));
    const data = update.mock.calls[0][0].data;
    for (const k of ["surgicalHistory", "familyRisks", "notes"]) expect(data[k]).toMatch(/^enc:v1:/);
    expect(JSON.stringify(data)).not.toMatch(/hysterectomy|osteoporosis|private note/);
  });
});
