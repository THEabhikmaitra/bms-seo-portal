import crypto from "node:crypto";

const PREFIX = "enc:v1:";
const IV_BYTES = 12;
const KEY_BYTES = 32;
const DEV_FALLBACK_KEY_SOURCE = "bms-local-dev-secret-change-in-production-min-32-chars";

function resolveKeySource(): string {
  const configured =
    process.env.ENCRYPTION_KEY?.trim() || process.env.JWT_SECRET?.trim();
  if (configured && configured !== DEV_FALLBACK_KEY_SOURCE) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("ENCRYPTION_KEY or JWT_SECRET must be set in production");
  }
  return configured || DEV_FALLBACK_KEY_SOURCE;
}

function deriveKey(overrideKey?: string): Buffer {
  const source = overrideKey ?? resolveKeySource();
  return crypto
    .createHash("sha256")
    .update(`bms-aes-gcm:${source}`)
    .digest()
    .subarray(0, KEY_BYTES);
}

export function isEncryptedSecret(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(PREFIX);
}

export function encryptSecret(
  plaintext: string | null | undefined,
  overrideKey?: string
): string | null {
  if (plaintext === null || plaintext === undefined || plaintext === "") {
    return null;
  }
  if (isEncryptedSecret(plaintext)) {
    return plaintext;
  }

  const key = deriveKey(overrideKey);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return `${PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptSecret(
  stored: string | null | undefined,
  overrideKey?: string
): string | null {
  if (stored === null || stored === undefined || stored === "") {
    return null;
  }
  if (!isEncryptedSecret(stored)) {
    return stored;
  }

  const parts = stored.slice(PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted secret format");
  }
  const [ivB64, tagB64, ctB64] = parts;
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const ciphertext = Buffer.from(ctB64, "base64url");

  const key = deriveKey(overrideKey);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
