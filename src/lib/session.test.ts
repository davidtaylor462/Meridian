import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SESSION_COOKIE, demoUserEnabled, signSession, verifySession } from "./session";

const env = process.env as Record<string, string | undefined>;
const set = (k: string, v: string | undefined) => { if (v === undefined) delete env[k]; else env[k] = v; };
const NOW = new Date("2026-12-18T12:00:00Z");
let prev: Record<string, string | undefined>;
beforeEach(() => {
  prev = { SESSION_SECRET: env.SESSION_SECRET, NODE_ENV: env.NODE_ENV, MERIDIAN_DEMO_USER: env.MERIDIAN_DEMO_USER };
  set("SESSION_SECRET", "a-test-secret-that-is-long-enough-1234567890");
});
afterEach(() => { for (const [k, v] of Object.entries(prev)) set(k, v); });

describe("session tokens", () => {
  it("round-trips a user id", () => {
    expect(verifySession(signSession("user_1", NOW), NOW)).toBe("user_1");
    expect(SESSION_COOKIE).toBe("meridian_session");
  });
  it("rejects expired, tampered, malformed and wrong-secret tokens", () => {
    const t = signSession("user_1", NOW, 60);
    expect(verifySession(t, new Date(NOW.getTime() + 61_000))).toBeNull();
    const [id, exp, sig] = t.split(".");
    expect(verifySession([Buffer.from("admin").toString("base64url"), exp, sig].join("."), NOW)).toBeNull();
    expect(verifySession([id, String(Number(exp) + 99999), sig].join("."), NOW)).toBeNull();
    expect(verifySession(`${id}.${exp}.${sig.slice(1)}x`, NOW)).toBeNull();
    for (const bad of ["", "a.b", "a.b.c.d", "....", "x"]) expect(verifySession(bad, NOW)).toBeNull();
    set("SESSION_SECRET", "a-different-secret-that-is-long-enough-000000");
    expect(verifySession(t, NOW)).toBeNull();
  });
  it("in production requires a real secret: cannot sign, and nothing verifies", () => {
    const t = signSession("user_1", NOW);
    set("NODE_ENV", "production");
    set("SESSION_SECRET", undefined);
    expect(() => signSession("user_1", NOW)).toThrow(/SESSION_SECRET/);
    expect(verifySession(t, NOW)).toBeNull();
    set("SESSION_SECRET", "short");
    expect(() => signSession("user_1", NOW)).toThrow(/SESSION_SECRET/);
  });
});

describe("session secret fallback", () => {
  it("is used only in development; test, staging and unset environments cannot sign or verify without a real secret", () => {
    const dev = (() => { set("NODE_ENV", "development"); set("SESSION_SECRET", undefined); return signSession("u1", NOW); })();
    expect(verifySession(dev, NOW)).toBe("u1");
    for (const n of ["test", "staging", undefined]) {
      set("NODE_ENV", n); set("SESSION_SECRET", undefined);
      expect(() => signSession("u1", NOW)).toThrow(/SESSION_SECRET/);
      expect(verifySession(dev, NOW)).toBeNull(); // a cookie forged with the public dev secret is worthless here
    }
  });
});

describe("demoUserEnabled", () => {
  it("is on only in development, and can be switched off", () => {
    set("NODE_ENV", "development"); set("MERIDIAN_DEMO_USER", undefined);
    expect(demoUserEnabled()).toBe(true);
    set("MERIDIAN_DEMO_USER", "off");
    expect(demoUserEnabled()).toBe(false);
    set("MERIDIAN_DEMO_USER", undefined);
    for (const n of ["production", "test"]) { set("NODE_ENV", n); expect(demoUserEnabled()).toBe(false); }
  });
});
