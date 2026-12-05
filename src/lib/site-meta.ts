import { eq } from "drizzle-orm";
import { db } from "@/db";
import { domainBacklinkTypes, domainMetadata, projects } from "@/db/schema";
import { assertSafePublicUrl } from "./url";

export interface SiteMetadataResult {
  siteName: string | null;
  faviconUrl: string | null;
  faviconData: string | null;
}

const MAX_HTML_BYTES = 65_536;
const MAX_ICON_BYTES = 65_536;
const USER_AGENT =
  "Mozilla/5.0 (compatible; BMS-MetaFetcher/1.0; +internal-seo-portal)";

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractAttr(tag: string, attrName: string): string | null {
  const re = new RegExp(
    `\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i"
  );
  const m = re.exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "").trim() : null;
}

export function parseHeadMetadata(
  html: string,
  baseUrl: string
): { siteName: string | null; iconCandidates: string[] } {
  const headSlice = html.slice(0, MAX_HTML_BYTES);

  let siteName: string | null = null;
  const metaTags = headSlice.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of metaTags) {
    const prop = (
      extractAttr(tag, "property") ||
      extractAttr(tag, "name") ||
      ""
    ).toLowerCase();
    if (
      prop === "og:site_name" ||
      prop === "application-name" ||
      prop === "og:title"
    ) {
      const content = extractAttr(tag, "content");
      if (content) {
        siteName = decodeHtmlEntities(content).slice(0, 155);
        if (prop === "og:site_name" || prop === "application-name") break;
      }
    }
  }

  if (!siteName) {
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(headSlice);
    if (titleMatch?.[1]) {
      const cleaned = decodeHtmlEntities(titleMatch[1]);
      if (cleaned) {
        siteName = cleaned.split(/\s[|\-–—:]\s/)[0]?.trim().slice(0, 155) || cleaned.slice(0, 155);
      }
    }
  }

  const iconCandidates: string[] = [];
  const linkTags = headSlice.match(/<link\b[^>]*>/gi) || [];
  for (const tag of linkTags) {
    const rel = (extractAttr(tag, "rel") || "").toLowerCase();
    if (
      rel === "icon" ||
      rel === "shortcut icon" ||
      rel === "apple-touch-icon" ||
      rel === "apple-touch-icon-precomposed"
    ) {
      const href = extractAttr(tag, "href");
      if (href) {
        try {
          iconCandidates.push(new URL(href, baseUrl).toString());
        } catch {
          // ignore malformed href
        }
      }
    }
  }

  // Fallback to og:image or /favicon.ico
  try {
    iconCandidates.push(new URL("/favicon.ico", baseUrl).toString());
  } catch {
    // ignore
  }

  return { siteName, iconCandidates: Array.from(new Set(iconCandidates)) };
}

async function readLimitedText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      const take = value.subarray(0, maxBytes - total);
      chunks.push(take);
      total += take.byteLength;
      if (total >= maxBytes) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  return Buffer.concat(chunks).toString("utf8");
}

async function fetchImageAsDataUri(
  rawUrl: string,
  timeoutMs = 3500
): Promise<string | null> {
  try {
    const safeUrl = await assertSafePublicUrl(rawUrl);
    const res = await fetch(safeUrl.toString(), {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "User-Agent": USER_AGENT },
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return null;
    }

    const contentType = (res.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();

    if (
      !contentType.startsWith("image/") &&
      !rawUrl.toLowerCase().endsWith(".ico")
    ) {
      await res.body?.cancel().catch(() => {});
      return null;
    }

    const mime = contentType.startsWith("image/")
      ? contentType
      : "image/x-icon";

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_ICON_BYTES) {
      return null;
    }

    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function fetchSiteMetadata(
  domainOrUrl: string,
  timeoutMs = 4000
): Promise<SiteMetadataResult> {
  const candidates = domainOrUrl.includes("://")
    ? [domainOrUrl]
    : [`https://${domainOrUrl}`, `http://${domainOrUrl}`];

  for (const candidate of candidates) {
    try {
      const safeUrl = await assertSafePublicUrl(candidate);
      const res = await fetch(safeUrl.toString(), {
        method: "GET",
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml",
        },
      });

      const finalUrl = res.url || safeUrl.toString();
      const html = await readLimitedText(res, MAX_HTML_BYTES);
      const { siteName, iconCandidates } = parseHeadMetadata(html, finalUrl);

      let faviconUrl: string | null = null;
      let faviconData: string | null = null;

      for (const iconUrl of iconCandidates.slice(0, 4)) {
        const dataUri = await fetchImageAsDataUri(iconUrl, 3000);
        if (dataUri) {
          faviconUrl = iconUrl;
          faviconData = dataUri;
          break;
        }
      }

      return { siteName, faviconUrl, faviconData };
    } catch {
      // Try next protocol candidate
    }
  }

  return { siteName: null, faviconUrl: null, faviconData: null };
}

export async function enrichProjectMetadata(
  projectId: number,
  domain: string
): Promise<SiteMetadataResult> {
  const meta = await fetchSiteMetadata(domain);
  await db
    .update(projects)
    .set({
      siteName: meta.siteName,
      faviconUrl: meta.faviconUrl,
      faviconData: meta.faviconData,
      metaFetchedAt: new Date(),
    })
    .where(eq(projects.id, projectId));
  return meta;
}

export async function enrichDomainMetadata(
  domain: string,
  backlinkTypeIds?: number | number[] | null
): Promise<void> {
  const clean = domain.trim().toLowerCase();
  if (!clean) return;

  const typeIdList = Array.isArray(backlinkTypeIds)
    ? Array.from(new Set(backlinkTypeIds.filter((n) => Number.isInteger(n) && n > 0)))
    : backlinkTypeIds && Number.isInteger(backlinkTypeIds) && backlinkTypeIds > 0
    ? [backlinkTypeIds]
    : [];
  const primaryTypeId = typeIdList[0] ?? null;

  const [existing] = await db
    .select({
      domain: domainMetadata.domain,
      backlinkTypeId: domainMetadata.backlinkTypeId,
      fetchedAt: domainMetadata.fetchedAt,
    })
    .from(domainMetadata)
    .where(eq(domainMetadata.domain, clean))
    .limit(1);

  const isFresh =
    existing &&
    Date.now() - existing.fetchedAt.getTime() < 7 * 24 * 60 * 60 * 1000;

  if (isFresh) {
    if (primaryTypeId && !existing.backlinkTypeId) {
      await db
        .update(domainMetadata)
        .set({ backlinkTypeId: primaryTypeId })
        .where(eq(domainMetadata.domain, clean));
    }
    if (typeIdList.length > 0) {
      await db
        .insert(domainBacklinkTypes)
        .values(typeIdList.map((tid) => ({ domain: clean, backlinkTypeId: tid })))
        .onConflictDoNothing();
    }
    return;
  }

  const meta = await fetchSiteMetadata(clean);
  await db
    .insert(domainMetadata)
    .values({
      domain: clean,
      backlinkTypeId: primaryTypeId,
      siteName: meta.siteName,
      faviconUrl: meta.faviconUrl,
      faviconData: meta.faviconData,
      fetchedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: domainMetadata.domain,
      set: {
        ...(primaryTypeId && !existing?.backlinkTypeId
          ? { backlinkTypeId: primaryTypeId }
          : {}),
        siteName: meta.siteName,
        faviconUrl: meta.faviconUrl,
        faviconData: meta.faviconData,
        fetchedAt: new Date(),
      },
    });

  if (typeIdList.length > 0) {
    await db
      .insert(domainBacklinkTypes)
      .values(typeIdList.map((tid) => ({ domain: clean, backlinkTypeId: tid })))
      .onConflictDoNothing();
  }
}
