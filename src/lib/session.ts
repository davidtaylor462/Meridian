import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signed session cookie: base64url(userId).expiresAtSeconds.HMAC-SHA256.
 * Meridian has no login provider yet; whatever signs a user in only has to mint this cookie.
 */
export const SESSION_COOKIE = "meridian_session";
const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 14;
const DEV_SECRET = "meridian-development-only-session-secret";

function secret(): string | null {
  const s = process.env.SESSION_SECRET?.trim();
  if (s && s.length >= 32) return s;
  // The public fallback exists for local development only. Test, staging or unset environments must configure a real secret.
  return process.env.NODE_ENV === "development" ? DEV_SECRET : null;
}

const mac = (key: string, payload: string) => createHmac("sha256", key).update(payload).digest("base64url");

export function signSession(userId: string, now: Date = new Date(), ttlSeconds = DEFAULT_TTL_SECONDS): string {
  const key = secret();
  if (!key) throw new Error("SESSION_SECRET must be set to at least 32 characters in production.");
  const payload = `${Buffer.from(userId).toString("base64url")}.${Math.floor(now.getTime() / 1000) + ttlSeconds}`;
  return `${payload}.${mac(key, payload)}`;
}

/** The user id inside a valid, unexpired token, otherwise null. */
export function verifySession(token: string, now: Date = new Date()): string | null {
  const key = secret();
  const parts = token.split(".");
  if (!key || parts.length !== 3) return null;
  const [id, exp, sig] = parts;
  const expected = Buffer.from(mac(key, `${id}.${exp}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (!/^\d+$/.test(exp) || Number(exp) * 1000 <= now.getTime()) return null;
  const userId = Buffer.from(id, "base64url").toString("utf8");
  return userId || null;
}

/** Local-development convenience: act as the seeded demo user when nobody is signed in. Never on in production or test. */
export function demoUserEnabled(): boolean {
  return process.env.NODE_ENV === "development" && process.env.MERIDIAN_DEMO_USER?.trim().toLowerCase() !== "off";
}
