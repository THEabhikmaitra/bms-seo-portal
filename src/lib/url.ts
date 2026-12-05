import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";

export interface NormalizedUrlResult {
  normalizedUrl: string;
  hash: string;
  domain: string;
}

export function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function normalizeUrl(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error("URL cannot be empty");
  }

  const withScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error(`Invalid URL: ${trimmed}`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are allowed");
  }

  if (!parsed.hostname || !parsed.hostname.includes(".")) {
    throw new Error(`Invalid hostname in URL: ${trimmed}`);
  }

  const protocol = parsed.protocol.toLowerCase();
  const hostname = parsed.hostname.toLowerCase();

  let portPart = "";
  if (parsed.port) {
    const isDefault =
      (protocol === "http:" && parsed.port === "80") ||
      (protocol === "https:" && parsed.port === "443");
    if (!isDefault) {
      portPart = `:${parsed.port}`;
    }
  }

  // Strip trailing slashes from path; keep query params; strip #fragment
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  const search = parsed.search;

  return `${protocol}//${hostname}${portPart}${cleanPath}${search}`;
}

export function extractDomain(rawOrNormalizedUrl: string): string {
  const normalized = normalizeUrl(rawOrNormalizedUrl);
  const parsed = new URL(normalized);
  return parsed.hostname.toLowerCase().replace(/^www\./, "");
}

export function normalizeAndHashUrl(rawInput: string): NormalizedUrlResult {
  const normalizedUrl = normalizeUrl(rawInput);
  const hash = sha256Hex(normalizedUrl);
  const parsed = new URL(normalizedUrl);
  const domain = parsed.hostname.toLowerCase().replace(/^www\./, "");
  return { normalizedUrl, hash, domain };
}

export function resolveTargetUrlForProject(
  rawInput: string,
  projectDomain: string,
  allowExternal = false
): NormalizedUrlResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error("Target URL cannot be empty");
  }
  const cleanProjDomain = projectDomain.trim().toLowerCase().replace(/^www\./, "");
  const expanded = trimmed.startsWith("/")
    ? `https://${cleanProjDomain}${trimmed}`
    : trimmed;

  const norm = normalizeAndHashUrl(expanded);
  const matchesProject =
    norm.domain === cleanProjDomain ||
    norm.domain.endsWith(`.${cleanProjDomain}`);

  if (!allowExternal && !matchesProject) {
    throw new Error(
      `Target URL domain (${norm.domain}) must match Project link (${cleanProjDomain})`
    );
  }
  return norm;
}

export function normalizeProjectDomain(rawInput: string): string {
  const trimmed = rawInput.trim().toLowerCase();
  if (!trimmed) {
    throw new Error("Domain cannot be empty");
  }

  const candidate = trimmed.includes("://") ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(`Invalid domain: ${rawInput}`);
  }

  const domain = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (!domain || !domain.includes(".") || /\s/.test(domain)) {
    throw new Error(`Invalid domain: ${rawInput}`);
  }
  return domain;
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (lower.startsWith("::ffff:")) {
      return isPrivateIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const normalized = normalizeUrl(rawUrl);
  const parsed = new URL(normalized);
  const host = parsed.hostname.toLowerCase();

  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost")
  ) {
    throw new Error("Blocked internal hostname");
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error("Blocked private IP address");
    }
    return parsed;
  }

  const resolved = await dns.lookup(host, { all: true });
  if (!resolved.length) {
    throw new Error("DNS resolution failed");
  }
  for (const entry of resolved) {
    if (isPrivateIp(entry.address)) {
      throw new Error("Blocked private IP target");
    }
  }
  return parsed;
}

const HOSTNAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export async function safeFetchPublicUrl(
  rawUrl: string,
  options?: {
    timeoutMs?: number;
    headers?: Record<string, string>;
    maxRedirects?: number;
  }
): Promise<Response> {
  const maxRedirects = options?.maxRedirects ?? 3;
  let current = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const validated = await assertSafePublicUrl(current);
    if (validated.username || validated.password) {
      throw new Error("Blocked URL credentials");
    }
    const cleanHost = validated.hostname.toLowerCase();
    if (!net.isIP(cleanHost) && !HOSTNAME_RE.test(cleanHost)) {
      throw new Error("Invalid public hostname");
    }

    const res = await fetch(validated.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(options?.timeoutMs ?? 5000),
      headers: options?.headers,
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (!loc || hop === maxRedirects) {
        return res;
      }
      current = new URL(loc, validated).toString();
      continue;
    }

    return res;
  }

  throw new Error("Too many redirects");
}

const HTML_ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
  apos: "'",
  nbsp: " ",
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/gi, (full, name: string) => {
      return HTML_ENTITY_MAP[name.toLowerCase()] ?? full;
    })
    .replace(/\s+/g, " ")
    .trim();
}
