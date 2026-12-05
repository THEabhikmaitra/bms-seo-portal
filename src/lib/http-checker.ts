import { asc, eq, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { backlinks } from "@/db/schema";
import { assertSafePublicUrl } from "./url";

export interface HttpCheckResult {
  httpStatus: number;
  httpError: string | null;
}

const USER_AGENT =
  "Mozilla/5.0 (compatible; BMS-LinkChecker/1.0; +internal-seo-portal)";

export async function checkUrlStatus(
  rawUrl: string,
  timeoutMs = Number(process.env.HTTP_WORKER_TIMEOUT_MS) || 5000
): Promise<HttpCheckResult> {
  let targetUrl: URL;
  try {
    targetUrl = await assertSafePublicUrl(rawUrl);
  } catch (err) {
    return {
      httpStatus: 0,
      httpError: err instanceof Error ? err.message.slice(0, 155) : "Unsafe URL",
    };
  }

  try {
    const headRes = await fetch(targetUrl.toString(), {
      method: "HEAD",
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      },
    });

    if (
      headRes.status !== 405 &&
      headRes.status !== 403 &&
      headRes.status !== 501
    ) {
      return { httpStatus: headRes.status, httpError: null };
    }
  } catch {
    // Fall back to lightweight GET when HEAD is rejected or drops connection
  }

  try {
    const getRes = await fetch(targetUrl.toString(), {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
        Range: "bytes=0-1023",
      },
    });
    // Cancel body immediately to save bandwidth
    await getRes.body?.cancel().catch(() => {});
    return { httpStatus: getRes.status, httpError: null };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Request failed or timed out";
    return { httpStatus: 0, httpError: msg.slice(0, 155) };
  }
}

export async function checkAndPersistSingleBacklink(backlinkId: number): Promise<{
  id: number;
  httpStatus: number;
  httpError: string | null;
  checkedAt: string;
} | null> {
  const [row] = await db
    .select({ id: backlinks.id, publishedUrl: backlinks.publishedUrl })
    .from(backlinks)
    .where(eq(backlinks.id, backlinkId))
    .limit(1);

  if (!row) return null;

  const res = await checkUrlStatus(row.publishedUrl);
  const now = new Date();
  await db
    .update(backlinks)
    .set({
      httpStatus: res.httpStatus,
      httpError: res.httpError,
      httpStatusCheckedAt: now,
    })
    .where(eq(backlinks.id, backlinkId));

  return {
    id: backlinkId,
    httpStatus: res.httpStatus,
    httpError: res.httpError,
    checkedAt: now.toISOString(),
  };
}

export async function runHttpStatusBatch(
  batchSize = Number(process.env.HTTP_WORKER_BATCH_SIZE) || 10
): Promise<number> {
  const staleCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const rows = await db
    .select({ id: backlinks.id, publishedUrl: backlinks.publishedUrl })
    .from(backlinks)
    .where(
      or(
        isNull(backlinks.httpStatusCheckedAt),
        lt(backlinks.httpStatusCheckedAt, staleCutoff)
      )
    )
    .orderBy(asc(backlinks.httpStatusCheckedAt), asc(backlinks.id))
    .limit(batchSize);

  if (rows.length === 0) return 0;

  await Promise.allSettled(
    rows.map(async (row) => {
      const res = await checkUrlStatus(row.publishedUrl);
      await db
        .update(backlinks)
        .set({
          httpStatus: res.httpStatus,
          httpError: res.httpError,
          httpStatusCheckedAt: new Date(),
        })
        .where(eq(backlinks.id, row.id));
    })
  );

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

  // Run initial check shortly after boot, then on interval
  setTimeout(() => void tick(), 5_000).unref?.();
  setInterval(() => void tick(), intervalMs).unref?.();
}
