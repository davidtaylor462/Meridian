import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM field encryption for sensitive free text.
 * Format: enc:v1:<iv>:<tag>:<ciphertext> (base64). Values without the prefix are legacy plaintext and read as-is.
 */
const PREFIX = "enc:v1:";
/** Returned in place of text that cannot be decrypted. Never treat it as data: do not save it, export it or show it as an empty value. */
export const UNREADABLE = "[unreadable]";
let warned = false;

export type EncryptionStatus = "ready" | "missing" | "invalid";

/** Test hook: lets the once-per-process dev warning fire again. */
export function __resetCryptoWarning() {
  warned = false;
}

function readKey(): { status: EncryptionStatus; key: Buffer | null } {
  const raw = process.env.ENCRYPTION_KEY?.trim();
  if (!raw) return { status: "missing", key: null };
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  return key.length === 32 ? { status: "ready", key } : { status: "invalid", key: null };
}

export function encryptionStatus(): EncryptionStatus {
  return readKey().status;
}

export function isUnreadable(value: string | null | undefined): boolean {
  return value === UNREADABLE;
}

export function isEncrypted(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(PREFIX);
}

export function encryptField(value: string | null): string | null {
  if (value === null || value === "" || isEncrypted(value)) return value;
  const { status, key } = readKey();
  if (!key) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(`ENCRYPTION_KEY is ${status}: refusing to store sensitive text unencrypted. Provide 32 bytes as base64 or 64 hex characters.`);
    }
    if (!warned) {
      warned = true;
      console.warn(`[meridian] ENCRYPTION_KEY is ${status}; sensitive text is being stored UNENCRYPTED in development. Set a 32-byte key (e.g. \`openssl rand -base64 32\`) to enable encryption.`);
    }
    return value;
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${PREFIX}${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${body.toString("base64")}`;
}

export function decryptField(value: string | null): string | null {
  if (value === null || value === "" || !isEncrypted(value)) return value;
  const { key } = readKey();
  if (!key) return UNREADABLE;
  try {
    const [iv, tag, body] = value.slice(PREFIX.length).split(":");
    if (!iv || !tag || !body) return UNREADABLE;
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64")), decipher.final()]).toString("utf8");
  } catch {
    return UNREADABLE;
  }
}
