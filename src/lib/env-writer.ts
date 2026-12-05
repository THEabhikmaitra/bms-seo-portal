import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export async function upsertEnvFile(
  updates: Record<string, string>
): Promise<void> {
  const envPath = path.join(process.cwd(), ".env");
  const linesMap = new Map<string, string>();
  const order: string[] = [];

  try {
    const raw = await fs.readFile(envPath, "utf8");
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eqIdx = line.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim();
      if (!linesMap.has(key)) order.push(key);
      linesMap.set(key, val);
    }
  } catch {
    // .env does not exist yet — start fresh
  }

  if (!linesMap.has("JWT_SECRET") && !updates.JWT_SECRET) {
    updates.JWT_SECRET =
      process.env.JWT_SECRET || crypto.randomBytes(32).toString("hex");
  }
  if (!linesMap.has("APP_TIMEZONE") && !updates.APP_TIMEZONE) {
    updates.APP_TIMEZONE = process.env.APP_TIMEZONE || "UTC";
  }

  for (const [k, v] of Object.entries(updates)) {
    if (!linesMap.has(k)) order.push(k);
    linesMap.set(k, v);
    process.env[k] = v;
  }

  const out = order.map((k) => `${k}=${linesMap.get(k) ?? ""}`).join("\n") + "\n";
  await fs.writeFile(envPath, out, { encoding: "utf8" });
}

export function generateCaddyfileContent(publicOrigin?: string | null): string {
  const trimmed = (publicOrigin || "").trim();
  let hostBlock = ":443";
  let tlsLine = "  tls internal";

  if (trimmed) {
    try {
      const u = new URL(
        trimmed.includes("://") ? trimmed : `https://${trimmed}`
      );
      hostBlock = u.host;
      const isIpOrLocal =
        u.hostname === "localhost" ||
        u.hostname.endsWith(".local") ||
        u.hostname.endsWith(".internal") ||
        /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname);
      tlsLine = isIpOrLocal ? "  tls internal" : "  # Automatic Let's Encrypt TLS";
    } catch {
      hostBlock = ":443";
    }
  }

  return `${hostBlock} {
${tlsLine}
  encode zstd gzip
  reverse_proxy 127.0.0.1:3000
}
`;
}
