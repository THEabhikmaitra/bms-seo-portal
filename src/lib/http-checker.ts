import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { backlinks, targetLinks } from "@/db/schema";
import { assertSafePublicUrl } from "./url";

export interface HttpCheckResult {
  httpStatus: number;
  httpError: string | null;
  linkFound: boolean | null;
  anchorText: string | null;
  linkRel: string | null;
  isNoindex: boolean;
}

export type QaStatus =
  | "pending"
  | "verified"
  | "link_missing"
  | "noindex"
  | "broken"
  | "lost";

const USER_AGENT =
  "Mozilla/5.0 (compatible; BMS-LinkChecker/2.0; +internal-seo-portal)";

const MAX_HTML_BYTES = 512 * 1024; // 512 KB cap per page check

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ");
}

function getAttrValue(attrs: string, attrName: string): string | null {
  const re = new RegExp(
    `\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
    "i"
  );
  const m = re.exec(attrs);
  if (!m) return null;
  return decodeBasicEntities((m[1] ?? m[2] ?? m[3] ?? "").trim());
}

function canonicalHostPath(urlObj: URL): { host: string; path: string; search: string } {
  const host = urlObj.hostname.toLowerCase().replace(/^www\./, "");
  let path = urlObj.pathname.replace(/\/+$/, "");
  if (!path) path = "/";
  return { host, path, search: urlObj.search };
}

function extractLinkRel(relAttr: string | null): string {
  if (!relAttr) return "dofollow";
  const tokens = relAttr
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.includes("sponsored")) return "sponsored";
  if (tokens.includes("ugc")) return "ugc";
  if (tokens.includes("nofollow")) return "nofollow";
  return "dofollow";
}

function extractAnchorText(attrs: string, innerHtml: string): string | null {
  const textOnly = decodeBasicEntities(
    innerHtml
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();

  if (textOnly) {
    return textOnly.slice(0, 295);
  }

  // Fallback: <img alt="..."> inside <a>
  const imgAltMatch = /<img\b[^>]*\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(
    innerHtml
  );
  const alt = decodeBasicEntities(
    (imgAltMatch?.[1] ?? imgAltMatch?.[2] ?? "").trim()
  );
  if (alt) return `[img: ${alt}]`.slice(0, 295);

  const ariaLabel = getAttrValue(attrs, "aria-label") || getAttrValue(attrs, "title");
  if (ariaLabel) return ariaLabel.slice(0, 295);

  return null;
}

export function inspectHtmlForBacklink(
  html: string,
  publishedUrl: string,
  targetUrl: string,
  xRobotsHeader?: string | null
): {
  linkFound: boolean;
  anchorText: string | null;
  linkRel: string | null;
  isNoindex: boolean;
} {
  let isNoindex = Boolean(xRobotsHeader && /\bnoindex\b/i.test(xRobotsHeader));

  if (!isNoindex) {
    const metaTagRe = /<meta\b([^>]*)>/gi;
    let m: RegExpExecArray | null;
    while ((m = metaTagRe.exec(html)) !== null) {
      const nameAttr = (getAttrValue(m[1], "name") || "").toLowerCase();
      if (nameAttr === "robots" || nameAttr === "googlebot") {
        const content = getAttrValue(m[1], "content") || "";
        if (/\bnoindex\b/i.test(content)) {
          isNoindex = true;
          break;
        }
      }
    }
  }

  let parsedTarget: URL;
  let parsedBase: URL;
  try {
    parsedTarget = new URL(targetUrl);
    parsedBase = new URL(publishedUrl);
  } catch {
    return { linkFound: false, anchorText: null, linkRel: null, isNoindex };
  }

  const targetCanon = canonicalHostPath(parsedTarget);

  let exactMatch: { anchorText: string | null; linkRel: string } | null = null;
  let pathMatch: { anchorText: string | null; linkRel: string } | null = null;

  const anchorRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorRe.exec(html)) !== null) {
    const attrs = match[1];
    const hrefRaw = getAttrValue(attrs, "href");
    if (!hrefRaw || /^(mailto:|tel:|javascript:|#)/i.test(hrefRaw)) continue;

    let hrefUrl: URL;
    try {
      hrefUrl = new URL(hrefRaw, parsedBase);
    } catch {
      continue;
    }

    const candCanon = canonicalHostPath(hrefUrl);
    if (candCanon.host !== targetCanon.host) continue;

    const isPathSame = candCanon.path === targetCanon.path;
    if (!isPathSame) continue;

    const rel = extractLinkRel(getAttrValue(attrs, "rel"));
    const anchorText = extractAnchorText(attrs, match[2]);

    if (candCanon.search === targetCanon.search) {
      exactMatch = { anchorText, linkRel: rel };
      break;
    }
    if (!targetCanon.search && !pathMatch) {
      pathMatch = { anchorText, linkRel: rel };
    }
  }

  const best = exactMatch || pathMatch;
  if (!best) {
    return { linkFound: false, anchorText: null, linkRel: null, isNoindex };
  }

  return {
    linkFound: true,
    anchorText: best.anchorText,
    linkRel: best.linkRel,
    isNoindex,
  };
}

export function computeQaOutcome(params: {
  httpStatus: number;
  linkFound: boolean | null;
  isNoindex: boolean;
  prevHttpStatus: number | null;
  prevQaStatus: string | null;
  prevLostDetectedAt: Date | null;
  now: Date;
}): {
  qaStatus: QaStatus;
  lostDetectedAt: Date | null;
  clearAlertDismissed: boolean;
} {
  const wasLive =
    params.prevQaStatus === "verified" ||
    params.prevQaStatus === "lost" ||
    (params.prevHttpStatus !== null &&
      params.prevHttpStatus >= 200 &&
      params.prevHttpStatus < 300);

  if (params.httpStatus === 0 || params.httpStatus >= 400) {
    if (wasLive) {
      return {
        qaStatus: "lost",
        lostDetectedAt:
          params.prevQaStatus === "lost" && params.prevLostDetectedAt
            ? params.prevLostDetectedAt
            : params.now,
        clearAlertDismissed: params.prevQaStatus !== "lost",
      };
    }
    return {
      qaStatus: "broken",
      lostDetectedAt: null,
      clearAlertDismissed: false,
    };
  }

  if (params.linkFound === false) {
    if (wasLive) {
      return {
        qaStatus: "lost",
        lostDetectedAt:
          params.prevQaStatus === "lost" && params.prevLostDetectedAt
            ? params.prevLostDetectedAt
            : params.now,
        clearAlertDismissed: params.prevQaStatus !== "lost",
      };
    }
    return {
      qaStatus: "link_missing",
      lostDetectedAt: null,
      clearAlertDismissed: false,
    };
  }

  if (params.isNoindex) {
    return {
      qaStatus: "noindex",
      lostDetectedAt: null,
      clearAlertDismissed: false,
    };
  }

  return {
    qaStatus: "verified",
    lostDetectedAt: null,
    clearAlertDismissed: true,
  };
}

async function readHtmlCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      const take =
        total + value.byteLength > maxBytes
          ? value.subarray(0, maxBytes - total)
          : value;
      chunks.push(take);
      total += take.byteLength;
      if (total >= maxBytes) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

export async function checkUrlStatus(
  rawUrl: string,
  targetUrl?: string | null,
  timeoutMs = Number(process.env.HTTP_WORKER_TIMEOUT_MS) || 6000
): Promise<HttpCheckResult> {
  let parsedUrl: URL;
  try {
    parsedUrl = await assertSafePublicUrl(rawUrl);
  } catch (err) {
    return {
      httpStatus: 0,
      httpError: err instanceof Error ? err.message.slice(0, 155) : "Unsafe URL",
      linkFound: null,
      anchorText: null,
      linkRel: null,
      isNoindex: false,
    };
  }

  try {
    const getRes = await fetch(parsedUrl.toString(), {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      },
    });

    const xRobots = getRes.headers.get("x-robots-tag");
    const contentType = (getRes.headers.get("content-type") || "").toLowerCase();
    const isHtml =
      contentType.includes("text/html") ||
      contentType.includes("application/xhtml+xml") ||
      contentType === "";

    if (!targetUrl || getRes.status >= 400 || !isHtml) {
      await getRes.body?.cancel().catch(() => {});
      return {
        httpStatus: getRes.status,
        httpError: null,
        linkFound: null,
        anchorText: null,
        linkRel: null,
        isNoindex: Boolean(xRobots && /\bnoindex\b/i.test(xRobots)),
      };
    }

    const html = await readHtmlCapped(getRes, MAX_HTML_BYTES);
    const qa = inspectHtmlForBacklink(html, getRes.url || parsedUrl.toString(), targetUrl, xRobots);

    return {
      httpStatus: getRes.status,
      httpError: null,
      linkFound: qa.linkFound,
      anchorText: qa.anchorText,
      linkRel: qa.linkRel,
      isNoindex: qa.isNoindex,
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Request failed or timed out";
    return {
      httpStatus: 0,
      httpError: msg.slice(0, 155),
      linkFound: null,
      anchorText: null,
      linkRel: null,
      isNoindex: false,
    };
  }
}

export async function checkAndPersistSingleBacklink(backlinkId: number): Promise<{
  id: number;
  httpStatus: number;
  httpError: string | null;
  checkedAt: string;
  qaStatus: QaStatus;
  linkFound: boolean | null;
  anchorText: string | null;
  linkRel: string | null;
  isNoindex: boolean;
} | null> {
  const [row] = await db
    .select({
      id: backlinks.id,
      publishedUrl: backlinks.publishedUrl,
      targetUrl: targetLinks.url,
      prevHttpStatus: backlinks.httpStatus,
      prevQaStatus: backlinks.qaStatus,
      prevLostDetectedAt: backlinks.lostDetectedAt,
      existingAnchorText: backlinks.anchorText,
      existingLinkRel: backlinks.linkRel,
    })
    .from(backlinks)
    .innerJoin(targetLinks, eq(backlinks.targetLinkId, targetLinks.id))
    .where(eq(backlinks.id, backlinkId))
    .limit(1);

  if (!row) return null;

  const res = await checkUrlStatus(row.publishedUrl, row.targetUrl);
  const now = new Date();
  const outcome = computeQaOutcome({
    httpStatus: res.httpStatus,
    linkFound: res.linkFound,
    isNoindex: res.isNoindex,
    prevHttpStatus: row.prevHttpStatus,
    prevQaStatus: row.prevQaStatus,
    prevLostDetectedAt: row.prevLostDetectedAt,
    now,
  });

  const nextAnchor = res.anchorText ?? row.existingAnchorText;
  const nextRel = res.linkRel ?? row.existingLinkRel;

  await db
    .update(backlinks)
    .set({
      httpStatus: res.httpStatus,
      httpError: res.httpError,
      httpStatusCheckedAt: now,
      linkFound: res.linkFound,
      isNoindex: res.isNoindex,
      anchorText: nextAnchor,
      linkRel: nextRel,
      qaStatus: outcome.qaStatus,
      lostDetectedAt: outcome.lostDetectedAt,
      ...(outcome.clearAlertDismissed ? { alertDismissed: false } : {}),
    })
    .where(eq(backlinks.id, backlinkId));

  return {
    id: backlinkId,
    httpStatus: res.httpStatus,
    httpError: res.httpError,
    checkedAt: now.toISOString(),
    qaStatus: outcome.qaStatus,
    linkFound: res.linkFound,
    anchorText: nextAnchor,
    linkRel: nextRel,
    isNoindex: res.isNoindex,
  };
}

export async function runHttpStatusBatch(
  batchSize = Number(process.env.HTTP_WORKER_BATCH_SIZE) || 25,
  options?: { projectIds?: number[]; publishDatePrefix?: string; forcePendingOnly?: boolean }
): Promise<number> {
  const staleCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const conds = [
    or(
      isNull(backlinks.httpStatusCheckedAt),
      lt(backlinks.httpStatusCheckedAt, staleCutoff),
      eq(backlinks.qaStatus, "pending")
    )!,
  ];

  if (options?.projectIds && options.projectIds.length > 0) {
    conds.push(inArray(backlinks.projectId, options.projectIds));
  }
  if (options?.publishDatePrefix) {
    conds.push(
      sql`to_char(${backlinks.publishDate}, 'YYYY-MM') = ${options.publishDatePrefix}`
    );
  }
  if (options?.forcePendingOnly) {
    conds.push(
      or(isNull(backlinks.httpStatusCheckedAt), eq(backlinks.qaStatus, "pending"))!
    );
  }

  const rows = await db
    .select({ id: backlinks.id })
    .from(backlinks)
    .where(and(...conds))
    .orderBy(
      sql`CASE WHEN ${backlinks.qaStatus} = 'pending' OR ${backlinks.httpStatusCheckedAt} IS NULL THEN 0 ELSE 1 END ASC`,
      sql`${backlinks.httpStatusCheckedAt} ASC NULLS FIRST`,
      backlinks.id
    )
    .limit(batchSize);

  if (rows.length === 0) return 0;

  // Process in small concurrent sub-batches of 8 to avoid socket saturation
  for (let i = 0; i < rows.length; i += 8) {
    const slice = rows.slice(i, i + 8);
    await Promise.allSettled(
      slice.map((r) => checkAndPersistSingleBacklink(r.id))
    );
  }

  return rows.length;
}

const globalWorker = globalThis as unknown as {
  bmsHttpWorkerStarted?: boolean;
  bmsHttpWorkerBusy?: boolean;
};

export function ensureHttpWorkerStarted(): void {
  if (process.env.HTTP_WORKER_ENABLED === "false") return;
  if (globalWorker.bmsHttpWorkerStarted) return;

  globalWorker.bmsHttpWorkerStarted = true;
  const intervalMs = Math.max(
    15_000,
    Number(process.env.HTTP_WORKER_INTERVAL_MS) || 60_000
  );

  const tick = async () => {
    if (globalWorker.bmsHttpWorkerBusy) return;
    globalWorker.bmsHttpWorkerBusy = true;
    try {
      await runHttpStatusBatch();
    } catch {
      // Non-blocking worker ignores transient DB/network errors
    } finally {
      globalWorker.bmsHttpWorkerBusy = false;
    }
  };

  setTimeout(() => void tick(), 5_000).unref?.();
  setInterval(() => void tick(), intervalMs).unref?.();
}
