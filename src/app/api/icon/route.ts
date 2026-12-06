import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { domainMetadata, projects } from "@/db/schema";
import { safeFetchPublicUrl } from "@/lib/url";

const DATA_URI_RE = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/;
const MAX_PROXY_ICON_BYTES = 2 * 1024 * 1024;
const MAX_DB_CACHE_ICON_BYTES = 1_048_576;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function resolveImageMime(rawUrl: string, rawContentType: string | null): string | null {
  const ct = (rawContentType || "").split(";")[0].trim().toLowerCase();
  if (ct.startsWith("image/")) return ct;
  const looksLikeImg = /\.(ico|png|svg|webp|jpe?g|gif|avif)(\?|$)/i.test(rawUrl);
  if (looksLikeImg && (!ct || ct.includes("octet-stream"))) {
    const low = rawUrl.toLowerCase();
    if (low.includes(".svg")) return "image/svg+xml";
    if (low.includes(".png")) return "image/png";
    if (low.includes(".webp")) return "image/webp";
    if (low.includes(".jpg") || low.includes(".jpeg")) return "image/jpeg";
    if (low.includes(".gif")) return "image/gif";
    return "image/x-icon";
  }
  return null;
}

function respondBinaryIcon(request: Request, buf: Buffer, mime: string) {
  const etag = `"${crypto.createHash("sha256").update(buf).digest("hex")}"`;

  if (request.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  }

  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Length": String(buf.byteLength),
      ETag: etag,
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");

  let projectId: number | null = null;
  let domainKey: string | null = null;
  let rawData: string | null = null;
  let remoteUrl: string | null = null;

  if (type === "project") {
    const id = Number(searchParams.get("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return new NextResponse(null, { status: 400 });
    }
    projectId = id;
    const [row] = await db
      .select({
        faviconData: projects.faviconData,
        faviconUrl: projects.faviconUrl,
      })
      .from(projects)
      .where(eq(projects.id, id))
      .limit(1);
    rawData = row?.faviconData ?? null;
    remoteUrl = row?.faviconUrl ?? null;
  } else if (type === "domain") {
    const dom = searchParams.get("domain")?.trim().toLowerCase();
    if (!dom || dom.length > 255) {
      return new NextResponse(null, { status: 400 });
    }
    domainKey = dom;
    const [row] = await db
      .select({
        faviconData: domainMetadata.faviconData,
        faviconUrl: domainMetadata.faviconUrl,
      })
      .from(domainMetadata)
      .where(eq(domainMetadata.domain, dom))
      .limit(1);
    rawData = row?.faviconData ?? null;
    remoteUrl = row?.faviconUrl ?? null;
  } else {
    return new NextResponse(null, { status: 400 });
  }

  if (rawData && rawData.startsWith("data:")) {
    const match = DATA_URI_RE.exec(rawData);
    if (!match) {
      return new NextResponse(null, { status: 404 });
    }
    return respondBinaryIcon(
      request,
      Buffer.from(match[2], "base64"),
      match[1]
    );
  }

  const target = rawData?.startsWith("http")
    ? rawData
    : remoteUrl?.startsWith("http")
    ? remoteUrl
    : null;

  if (target) {
    try {
      const upstream = await safeFetchPublicUrl(target, {
        timeoutMs: 6000,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
        },
      });
      if (upstream.ok) {
        const mime = resolveImageMime(target, upstream.headers.get("content-type"));
        if (mime) {
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.byteLength > 0 && buf.byteLength <= MAX_PROXY_ICON_BYTES) {
            if (buf.byteLength <= MAX_DB_CACHE_ICON_BYTES) {
              const dataUri = `data:${mime};base64,${buf.toString("base64")}`;
              if (projectId !== null) {
                db.update(projects)
                  .set({ faviconData: dataUri })
                  .where(eq(projects.id, projectId))
                  .catch(() => {});
              } else if (domainKey !== null) {
                db.update(domainMetadata)
                  .set({ faviconData: dataUri })
                  .where(eq(domainMetadata.domain, domainKey))
                  .catch(() => {});
              }
            }
            return respondBinaryIcon(request, buf, mime);
          }
        } else {
          await upstream.body?.cancel().catch(() => {});
        }
      } else {
        await upstream.body?.cancel().catch(() => {});
      }
    } catch {
      // Upstream unreachable or timed out; fall through to 404 so UI shows fallback icon
    }
  }

  return new NextResponse(null, {
    status: 404,
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
