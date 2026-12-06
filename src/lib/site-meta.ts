import { eq } from "drizzle-orm";
import { db } from "@/db";
import { domainBacklinkTypes, domainMetadata, projects } from "@/db/schema";
import { decodeHtmlEntities, safeFetchPublicUrl } from "./url";

export interface SiteMetadataResult {
  siteName: string | null;
  faviconUrl: string | null;
  faviconData: string | null;
}

const MAX_HTML_BYTES = 262_144;
const MAX_INLINE_ICON_BYTES = 1_048_576; // Store data: URI in DB up to 1 MB (served cached via /api/icon)
const MAX_REMOTE_ICON_BYTES = 2 * 1024 * 1024; // Accept verified images up to 2 MB via faviconUrl
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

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

  const prioritized: Array<{ url: string; priority: number }> = [];
  const linkTags = headSlice.match(/<link\b[^>]*>/gi) || [];
  for (const tag of linkTags) {
    const relTokens = (extractAttr(tag, "rel") || "")
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const isIcon =
      relTokens.includes("icon") ||
      relTokens.includes("apple-touch-icon") ||
      relTokens.includes("apple-touch-icon-precomposed");
    if (!isIcon) continue;

    const href = extractAttr(tag, "href");
    if (!href || href.startsWith("data:text")) continue;
    try {
      const resolved = new URL(href, baseUrl).toString();
      const sizes = (extractAttr(tag, "sizes") || "").toLowerCase();
      const sizeNum = Number(/^(\d+)x\d+/.exec(sizes)?.[1] || 0);
      // Prefer explicit small icons / .ico / .svg first before huge 512px apple-touch-icons
      let priority = 5;
      if (resolved.endsWith(".svg")) priority = 1;
      else if (resolved.endsWith(".ico")) priority = 2;
      else if (sizeNum > 0 && sizeNum <= 64) priority = 2;
      else if (relTokens.includes("icon") && !relTokens.includes("apple-touch-icon")) priority = 3;
      prioritized.push({ url: resolved, priority });
    } catch {
      // ignore malformed href
    }
  }

  prioritized.sort((a, b) => a.priority - b.priority);
  const iconCandidates: string[] = prioritized.map((p) => p.url);

  // Common root icon fallbacks
  for (const relPath of ["/favicon.ico", "/favicon.png", "/apple-touch-icon.png"]) {
    try {
      iconCandidates.push(new URL(relPath, baseUrl).toString());
    } catch {
      // ignore
    }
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

async function fetchVerifiedIcon(
  rawUrl: string,
  timeoutMs = 3500
): Promise<{ ok: boolean; dataUri: string | null }> {
  if (rawUrl.startsWith("data:image/")) {
    return {
      ok: true,
      dataUri: rawUrl.length <= MAX_INLINE_ICON_BYTES ? rawUrl : null,
    };
  }
  try {
    const res = await safeFetchPublicUrl(rawUrl, {
      timeoutMs,
      headers: { "User-Agent": USER_AGENT, Accept: "image/*,*/*;q=0.8" },
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return { ok: false, dataUri: null };
    }

    const contentType = (res.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();

    const looksLikeIconUrl = /\.(ico|png|svg|webp|jpe?g|gif)(\?|$)/i.test(
      rawUrl
    );
    if (
      !contentType.startsWith("image/") &&
      !(looksLikeIconUrl && contentType.includes("octet-stream"))
    ) {
      await res.body?.cancel().catch(() => {});
      return { ok: false, dataUri: null };
    }

    const mime = contentType.startsWith("image/")
      ? contentType
      : rawUrl.toLowerCase().includes(".svg")
      ? "image/svg+xml"
      : rawUrl.toLowerCase().includes(".png")
      ? "image/png"
      : "image/x-icon";

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_REMOTE_ICON_BYTES) {
      return { ok: false, dataUri: null };
    }

    return {
      ok: true,
      dataUri:
        buf.byteLength <= MAX_INLINE_ICON_BYTES
          ? `data:${mime};base64,${buf.toString("base64")}`
          : null,
    };
  } catch {
    return { ok: false, dataUri: null };
  }
}

export async function fetchSiteMetadata(
  domainOrUrl: string,
  timeoutMs = 4500
): Promise<SiteMetadataResult> {
  const candidates = domainOrUrl.includes("://")
    ? [domainOrUrl]
    : [
        `https://${domainOrUrl}`,
        domainOrUrl.startsWith("www.") ? "" : `https://www.${domainOrUrl}`,
        `http://${domainOrUrl}`,
      ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      const res = await safeFetchPublicUrl(candidate, {
        timeoutMs,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
        },
      });
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        continue;
      }

      const finalUrl = res.url || candidate;
      const html = await readLimitedText(res, MAX_HTML_BYTES);
      const { siteName, iconCandidates } = parseHeadMetadata(html, finalUrl);

      let fallbackUrl: string | null = null;
      let faviconUrl: string | null = null;
      let faviconData: string | null = null;

      for (const iconUrl of iconCandidates.slice(0, 6)) {
        const verified = await fetchVerifiedIcon(iconUrl, 3500);
        if (!verified.ok) continue;
        if (!fallbackUrl) fallbackUrl = iconUrl;
        if (verified.dataUri) {
          faviconUrl = iconUrl;
          faviconData = verified.dataUri;
          break;
        }
      }

      if (!faviconUrl && fallbackUrl) {
        faviconUrl = fallbackUrl;
      }

      return { siteName, faviconUrl, faviconData };
    } catch {
      // Try next protocol/host candidate
    }
  }

  return { siteName: null, faviconUrl: null, faviconData: null };
}

export async function enrichProjectMetadata(
  projectId: number,
  domain?: string,
  options?: { updateNameIfBlank?: boolean }
): Promise<SiteMetadataResult> {
  const [projRow] = await db
    .select({ id: projects.id, domain: projects.domain })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);

  const targetDomain = projRow?.domain || domain;
  if (!targetDomain) {
    return { siteName: null, faviconUrl: null, faviconData: null };
  }

  const meta = await fetchSiteMetadata(targetDomain);
  const storedFavicon = meta.faviconData ?? meta.faviconUrl;
  await db
    .update(projects)
    .set({
      ...(options?.updateNameIfBlank && meta.siteName
        ? { name: meta.siteName.slice(0, 160) }
        : {}),
      siteName: meta.siteName,
      faviconUrl: meta.faviconUrl,
      faviconData: storedFavicon,
      metaFetchedAt: new Date(),
    })
    .where(eq(projects.id, projectId));
  return { ...meta, faviconData: storedFavicon };
}

export async function enrichDomainMetadata(
  domain: string,
  backlinkTypeIds?: number | number[] | null
): Promise<void> {
  const clean = domain.trim().toLowerCase();
  if (!clean) return;

  const typeIdList = Array.from(
    new Set(
      (Array.isArray(backlinkTypeIds) ? backlinkTypeIds : [backlinkTypeIds]).filter(
        (n): n is number => typeof n === "number" && Number.isInteger(n) && n > 0
      )
    )
  );
  const primaryTypeId = typeIdList[0] ?? null;

  await db
    .insert(domainMetadata)
    .values({
      domain: clean,
      backlinkTypeId: primaryTypeId,
      fetchedAt: new Date(0),
    })
    .onConflictDoNothing({ target: domainMetadata.domain });

  const [existing] = await db
    .select({
      domain: domainMetadata.domain,
      backlinkTypeId: domainMetadata.backlinkTypeId,
      faviconData: domainMetadata.faviconData,
      fetchedAt: domainMetadata.fetchedAt,
    })
    .from(domainMetadata)
    .where(eq(domainMetadata.domain, clean))
    .limit(1);

  if (!existing) return;

  const isFresh =
    existing.faviconData !== null &&
    Date.now() - existing.fetchedAt.getTime() < 7 * 24 * 60 * 60 * 1000;

  if (isFresh) {
    if (primaryTypeId && !existing.backlinkTypeId) {
      await db
        .update(domainMetadata)
        .set({ backlinkTypeId: primaryTypeId })
        .where(eq(domainMetadata.domain, existing.domain));
    }
    if (typeIdList.length > 0) {
      await db
        .insert(domainBacklinkTypes)
        .values(
          typeIdList.map((tid) => ({ domain: existing.domain, backlinkTypeId: tid }))
        )
        .onConflictDoNothing();
    }
    return;
  }

  const meta = await fetchSiteMetadata(existing.domain);
  const storedFavicon = meta.faviconData ?? meta.faviconUrl;
  await db
    .update(domainMetadata)
    .set({
      ...(primaryTypeId && !existing.backlinkTypeId
        ? { backlinkTypeId: primaryTypeId }
        : {}),
      siteName: meta.siteName,
      faviconUrl: meta.faviconUrl,
      faviconData: storedFavicon,
      fetchedAt: new Date(),
    })
    .where(eq(domainMetadata.domain, existing.domain));

  if (typeIdList.length > 0) {
    await db
      .insert(domainBacklinkTypes)
      .values(
        typeIdList.map((tid) => ({ domain: existing.domain, backlinkTypeId: tid }))
      )
      .onConflictDoNothing();
  }
}
