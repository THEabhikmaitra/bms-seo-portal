import crypto from "node:crypto";
import nodemailer from "nodemailer";
import QRCode from "qrcode";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function buildOtpAuthUri(
  username: string,
  secret: string,
  issuer = "BMS SEO Portal"
): string {
  const label = encodeURIComponent(`${issuer}:${username}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export async function generateTotpQrSvg(otpauthUri: string): Promise<string> {
  return QRCode.toString(otpauthUri, {
    type: "svg",
    margin: 1,
    width: 180,
    color: { dark: "#0f172a", light: "#ffffff" },
  });
}

export function computeTotpCode(
  secret: string,
  timestampMs = Date.now(),
  stepOffset = 0
): string {
  const key = base32Decode(secret);
  const counter = Math.floor(timestampMs / 1000 / 30) + stepOffset;
  const msg = Buffer.alloc(8);
  msg.writeBigInt64BE(BigInt(counter));

  const hmac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(binCode % 1_000_000).padStart(6, "0");
}

export function verifyTotpCode(
  secret: string,
  rawCode: string,
  windowSteps = 1,
  timestampMs = Date.now()
): boolean {
  const code = rawCode.trim().replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) return false;

  const codeBuf = Buffer.from(code, "utf8");
  for (let offset = -windowSteps; offset <= windowSteps; offset++) {
    const candidate = computeTotpCode(secret, timestampMs, offset);
    const candBuf = Buffer.from(candidate, "utf8");
    if (
      candBuf.length === codeBuf.length &&
      crypto.timingSafeEqual(candBuf, codeBuf)
    ) {
      return true;
    }
  }
  return false;
}

export function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw.trim().toUpperCase()).digest("hex");
}

export function generateBackupCodes(count = 8): {
  plainCodes: string[];
  hashedCodes: string[];
} {
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(4).toString("hex").toUpperCase();
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    plainCodes.push(formatted);
    hashedCodes.push(hashToken(formatted));
  }
  return { plainCodes, hashedCodes };
}

export function consumeBackupCode(
  storedHashes: string[] | null | undefined,
  rawInput: string
): { valid: boolean; remainingHashes: string[] } {
  if (!storedHashes || storedHashes.length === 0) {
    return { valid: false, remainingHashes: [] };
  }
  const normalized = rawInput.trim().toUpperCase();
  const targetHash = hashToken(normalized);
  const idx = storedHashes.findIndex((h) => h === targetHash);
  if (idx === -1) {
    return { valid: false, remainingHashes: storedHashes };
  }
  const remainingHashes = storedHashes.filter((_, i) => i !== idx);
  return { valid: true, remainingHashes };
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string | null;
  pass?: string | null;
  from: string;
}

function buildTransporter(cfg: SmtpConfig) {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth:
      cfg.user && cfg.pass
        ? { user: cfg.user, pass: cfg.pass }
        : undefined,
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
  });
}

export async function testSmtpConnection(cfg: SmtpConfig): Promise<void> {
  const transporter = buildTransporter(cfg);
  await transporter.verify();
}

export async function sendGenericEmail(
  cfg: SmtpConfig,
  toEmail: string,
  subject: string,
  text: string
): Promise<string | null> {
  const transporter = buildTransporter(cfg);
  const info = await transporter.sendMail({
    from: cfg.from,
    to: toEmail,
    subject,
    text,
  });
  return typeof info?.messageId === "string" ? info.messageId : null;
}

export async function sendEmailOtp(
  cfg: SmtpConfig,
  toEmail: string,
  username: string,
  code: string
): Promise<void> {
  const transporter = buildTransporter(cfg);
  await transporter.sendMail({
    from: cfg.from,
    to: toEmail,
    subject: "BMS SEO Portal — 2FA Verification Code",
    text: `Hello ${username},\n\nYour 6-digit verification code is: ${code}\n\nThis code expires in 10 minutes.`,
  });
}
