import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { UNREADABLE, __resetCryptoWarning, decryptField, encryptField, encryptionStatus, isEncrypted, isUnreadable } from "./crypto";

const KEY = randomBytes(32);
const env = process.env as Record<string, string | undefined>;
const set = (k: string, v: string | undefined) => { if (v === undefined) delete env[k]; else env[k] = v; };
let prev: Record<string, string | undefined>;

beforeEach(() => {
  prev = { ENCRYPTION_KEY: env.ENCRYPTION_KEY, NODE_ENV: env.NODE_ENV };
  set("ENCRYPTION_KEY", KEY.toString("base64"));
  __resetCryptoWarning();
});
afterEach(() => { set("ENCRYPTION_KEY", prev.ENCRYPTION_KEY); set("NODE_ENV", prev.NODE_ENV); vi.restoreAllMocks(); });

describe("encryptField / decryptField", () => {
  it("round-trips text, including unicode and long values", () => {
    for (const v of ["hysterectomy 2019", "ünïcödé ☂ 日本語", "x".repeat(5000)]) {
      const c = encryptField(v)!;
      expect(isEncrypted(c)).toBe(true);
      expect(c).not.toContain(v.slice(0, 10));
      expect(decryptField(c)).toBe(v);
    }
  });
  it("uses a fresh IV each time", () => {
    expect(encryptField("same")).not.toBe(encryptField("same"));
  });
  it("passes null and empty values through", () => {
    expect(encryptField(null)).toBeNull();
    expect(decryptField(null)).toBeNull();
    expect(encryptField("")).toBe("");
    expect(decryptField("")).toBe("");
  });
  it("reads legacy plaintext rows unchanged", () => {
    expect(decryptField("written before encryption was on")).toBe("written before encryption was on");
  });
  it("does not double-encrypt", () => {
    const c = encryptField("once")!;
    expect(encryptField(c)).toBe(c);
  });
  it("returns a placeholder, never throws, for tampered or unreadable ciphertext", () => {
    const c = encryptField("secret")!;
    const parts = c.split(":");
    parts[4] = Buffer.from("tampered").toString("base64");
    expect(decryptField(parts.join(":"))).toBe("[unreadable]");
    expect(decryptField("enc:v1:garbage")).toBe("[unreadable]");
    set("ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    expect(decryptField(c)).toBe("[unreadable]");
  });
  it("accepts a 64-character hex key", () => {
    set("ENCRYPTION_KEY", KEY.toString("hex"));
    expect(encryptionStatus()).toBe("ready");
    expect(decryptField(encryptField("hex ok"))).toBe("hex ok");
  });
  it("reports an invalid key length", () => {
    set("ENCRYPTION_KEY", Buffer.from("short").toString("base64"));
    expect(encryptionStatus()).toBe("invalid");
  });
  it("in development with no key warns once and stores plaintext", () => {
    set("ENCRYPTION_KEY", undefined);
    set("NODE_ENV", "development");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(encryptionStatus()).toBe("missing");
    expect(encryptField("plain")).toBe("plain");
    expect(encryptField("plain2")).toBe("plain2");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toMatch(/ENCRYPTION_KEY/);
  });
  it("in production with no or invalid key refuses to write plaintext", () => {
    set("NODE_ENV", "production");
    set("ENCRYPTION_KEY", undefined);
    expect(() => encryptField("secret")).toThrow(/ENCRYPTION_KEY/);
    set("ENCRYPTION_KEY", "nope");
    expect(() => encryptField("secret")).toThrow(/ENCRYPTION_KEY/);
  });
  it("shows a placeholder for ciphertext when no key is configured", () => {
    const c = encryptField("secret")!;
    set("ENCRYPTION_KEY", undefined);
    expect(decryptField(c)).toBe("[unreadable]");
  });
  it("exposes the unreadable marker so callers can refuse to treat it as data", () => {
    expect(isUnreadable(UNREADABLE)).toBe(true);
    expect(isUnreadable("hysterectomy")).toBe(false);
    expect(isUnreadable(null)).toBe(false);
  });
});
