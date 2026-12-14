import crypto from "node:crypto";
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";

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
    if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return true;
    const [a, b, c] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase().split("%")[0];
    if (lower === "::1" || lower === "::") return true;
    if (
      lower.startsWith("fe80:") ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("ff") ||
      lower.startsWith("2001:db8:")
    ) {
      return true;
    }
    if (lower.startsWith("::ffff:")) {
      const mapped = lower.slice(7);
      if (net.isIPv4(mapped)) return isPrivateIp(mapped);
      const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(mapped);
      if (hexMatch) {
        const hi = parseInt(hexMatch[1], 16);
        const lo = parseInt(hexMatch[2], 16);
        return isPrivateIp(`${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`);
      }
      return true;
    }
    return false;
  }
  return true;
}

async function resolvePublicIpList(host: string): Promise<Array<{ address: string; family: 4 | 6 }>> {
  const cleanHost = host.toLowerCase();
  if (net.isIP(cleanHost)) {
    if (isPrivateIp(cleanHost)) {
      throw new Error("Blocked private IP address");
    }
    return [{ address: cleanHost, family: net.isIPv6(cleanHost) ? 6 : 4 }];
  }
  const resolved = await dns.lookup(cleanHost, { all: true });
  if (!resolved.length) {
    throw new Error("DNS resolution failed");
  }
  for (const entry of resolved) {
    if (isPrivateIp(entry.address)) {
      throw new Error("Blocked private IP target");
    }
  }
  return resolved.map((r) => ({
    address: r.address,
    family: r.family === 6 ? 6 : 4,
  }));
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

  await resolvePublicIpList(host);
  return parsed;
}

const HOSTNAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const MAX_PUBLIC_FETCH_BYTES = 8 * 1024 * 1024;

function pinnedHttpRequest(params: {
  isHttps: boolean;
  pinnedIp: string;
  port: number;
  hostHeader: string;
  sniHost: string;
  path: string;
  headers?: Record<string, string>;
  timeoutMs: number;
}): Promise<Response> {
  return new Promise((resolve, reject) => {
    const reqOpts: https.RequestOptions = {
      host: params.pinnedIp,
      port: params.port,
      method: "GET",
      path: params.path,
      headers: {
        "Accept-Encoding": "gzip, deflate, br",
        ...(params.headers ?? {}),
        Host: params.hostHeader,
      },
      ...(params.isHttps && !net.isIP(params.sniHost) ? { servername: params.sniHost } : {}),
    };

    const transport = params.isHttps ? https : http;
    const req = transport.request(reqOpts, (res) => {
      const encoding = String(res.headers["content-encoding"] || "").toLowerCase();
      let stream: NodeJS.ReadableStream = res;
      if (encoding.includes("br")) stream = res.pipe(zlib.createBrotliDecompress());
      else if (encoding.includes("gzip")) stream = res.pipe(zlib.createGunzip());
      else if (encoding.includes("deflate")) stream = res.pipe(zlib.createInflate());

      const chunks: Buffer[] = [];
      let total = 0;
      let settled = false;

      const finishReject = (err: Error) => {
        if (settled) return;
        settled = true;
        req.destroy();
        reject(err);
      };

      stream.on("data", (chunk: Buffer) => {
        total += chunk.length;
        if (total > MAX_PUBLIC_FETCH_BYTES) {
          finishReject(new Error("Upstream response exceeded size limit"));
          return;
        }
        chunks.push(chunk);
      });

      stream.on("error", (err) => finishReject(err instanceof Error ? err : new Error(String(err))));
      res.on("error", (err) => finishReject(err instanceof Error ? err : new Error(String(err))));

      stream.on("end", () => {
        if (settled) return;
        settled = true;
        const headers = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          if (k === "content-encoding" || k === "content-length" || k === "transfer-encoding") continue;
          if (Array.isArray(v)) {
            for (const item of v) headers.append(k, item);
          } else if (typeof v === "string") {
            headers.set(k, v);
          }
        }
        const status = res.statusCode ?? 200;
        const bodyBuf = Buffer.concat(chunks);
        const nullBody = status === 204 || status === 205 || status === 304;
        resolve(new Response(nullBody ? null : bodyBuf, { status, headers }));
      });
    });

    req.setTimeout(params.timeoutMs, () => {
      req.destroy(new Error(`Request timeout after ${params.timeoutMs}ms`));
    });
    req.on("error", (err) => reject(err));
    req.end();
  });
}

export async function safeFetchPublicUrl(
  rawUrl: string,
  options?: {
    timeoutMs?: number;
    headers?: Record<string, string>;
    maxRedirects?: number;
  }
): Promise<Response> {
  const maxRedirects = options?.maxRedirects ?? 3;
  const timeoutMs = options?.timeoutMs ?? 5000;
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

    const ips = await resolvePublicIpList(cleanHost);
    const chosen = ips[0];
    if (!chosen || isPrivateIp(chosen.address)) {
      throw new Error("Blocked private IP target");
    }

    const isHttps = validated.protocol === "https:";
    const port = validated.port ? Number(validated.port) : isHttps ? 443 : 80;
    const reqPath = `${validated.pathname || "/"}${validated.search || ""}`;

    const res = await pinnedHttpRequest({
      isHttps,
      pinnedIp: chosen.address,
      port,
      hostHeader: validated.host,
      sniHost: cleanHost,
      path: reqPath,
      headers: options?.headers,
      timeoutMs,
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

export function isSitemapOrFeedUrl(urlOrPath: string): boolean {
  let pathname = urlOrPath.trim().toLowerCase();
  try {
    if (/^https?:\/\//i.test(pathname)) {
      pathname = new URL(pathname).pathname.toLowerCase();
    }
  } catch {
    return false;
  }
  const cleanPath = pathname.split("?")[0].split("#")[0];
  if (
    /\.(?:xml|xml\.gz|gz|xsl|xslt|rss|atom|rdf|json|css|js|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|eot|pdf)$/i.test(
      cleanPath
    )
  ) {
    return true;
  }
  if (
    cleanPath.startsWith("/sitemaps/") ||
    cleanPath.startsWith("/sitemap/") ||
    /\/(?:wp-)?sitemaps?(?:[-_][a-z0-9-]+)?\/?$/i.test(cleanPath) ||
    /\/feed\/?$/i.test(cleanPath)
  ) {
    return true;
  }
  return false;
}
