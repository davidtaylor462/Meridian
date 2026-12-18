import { beforeEach, describe, expect, it, vi } from "vitest";

const findFirst = vi.fn();
const update = vi.fn();
vi.mock("@/lib/db", () => ({ prisma: { medicalProfile: { findFirst: (...a: unknown[]) => findFirst(...a), update: (...a: unknown[]) => update(...a) } } }));

import { updateProfile } from "./actions";

const valid = { reproductiveStage: "perimenopause", surgicalHistory: [], familyRisks: [], notes: null };

describe("updateProfile", () => {
  beforeEach(() => { findFirst.mockReset(); update.mockReset(); });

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
});
