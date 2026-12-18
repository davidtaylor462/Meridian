import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  db: { user: { findUnique: vi.fn(), upsert: vi.fn() }, consentRecord: { findFirst: vi.fn() } },
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (m.cookie && n === "meridian_session" ? { value: m.cookie } : undefined) }) }));
vi.mock("@/lib/db", () => ({ prisma: m.db }));

import { getCurrentUser, requireUser } from "./auth";
import { signSession } from "./session";

const env = process.env as Record<string, string | undefined>;
beforeEach(() => {
  m.cookie = undefined;
  env.SESSION_SECRET = "a-test-secret-that-is-long-enough-1234567890";
  env.NODE_ENV = "test";
  delete env.MERIDIAN_DEMO_USER;
  m.db.user.findUnique.mockReset().mockResolvedValue(null);
  m.db.user.upsert.mockReset().mockResolvedValue({ id: "demo-user", aiEnabled: true });
  m.db.consentRecord.findFirst.mockReset().mockResolvedValue({ id: "c1" });
});

describe("getCurrentUser", () => {
  it("returns the user named by a valid session cookie", async () => {
    m.cookie = signSession("u1");
    m.db.user.findUnique.mockResolvedValue({ id: "u1", aiEnabled: false });
    await expect(getCurrentUser()).resolves.toEqual({ id: "u1", aiEnabled: false });
    expect(m.db.user.findUnique).toHaveBeenCalledWith({ where: { id: "u1" }, select: { id: true, aiEnabled: true } });
    expect(m.db.user.upsert).not.toHaveBeenCalled();
  });
  it("ignores a forged cookie and, outside development, signs nobody in", async () => {
    m.cookie = "forged.9999999999.sig";
    await expect(getCurrentUser()).resolves.toBeNull();
    expect(m.db.user.findUnique).not.toHaveBeenCalled();
  });
  it("a valid token for a user that no longer exists is not signed in", async () => {
    m.cookie = signSession("gone");
    await expect(getCurrentUser()).resolves.toBeNull();
  });
  it("in development falls back to the demo user, unless switched off", async () => {
    env.NODE_ENV = "development";
    await expect(getCurrentUser()).resolves.toEqual({ id: "demo-user", aiEnabled: true });
    expect(m.db.user.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "demo-user" } }));
    env.MERIDIAN_DEMO_USER = "off";
    await expect(getCurrentUser()).resolves.toBeNull();
  });
});

describe("requireUser", () => {
  it("answers 401 when nobody is signed in", async () => {
    const r = await requireUser();
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.response.status).toBe(401);
      expect((await r.response.json()).code).toBe("unauthenticated");
    }
  });
  it("answers 403 consent_required when the current notice has not been accepted", async () => {
    env.NODE_ENV = "development";
    m.db.consentRecord.findFirst.mockResolvedValue(null);
    const r = await requireUser({ consent: true });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.response.status).toBe(403);
      expect((await r.response.json()).code).toBe("consent_required");
    }
    expect(m.db.consentRecord.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "demo-user", notice: expect.any(String) } }));
  });
  it("returns the user when signed in and (if asked) consented", async () => {
    env.NODE_ENV = "development";
    await expect(requireUser({ consent: true })).resolves.toMatchObject({ ok: true, user: { id: "demo-user" } });
  });
});
