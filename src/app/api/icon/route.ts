import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { domainMetadata, projects } from "@/db/schema";

const DATA_URI_RE = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");

  let rawData: string | null = null;
  let remoteUrl: string | null = null;

  if (type === "project") {
    const id = Number(searchParams.get("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return new NextResponse(null, { status: 400 });
    }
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
    const mime = match[1];
    const buf = Buffer.from(match[2], "base64");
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

    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Length": String(buf.byteLength),
        ETag: etag,
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  }

  const target = rawData?.startsWith("http")
    ? rawData
    : remoteUrl?.startsWith("http")
    ? remoteUrl
    : null;

  if (target) {
    return NextResponse.redirect(target, {
      status: 302,
      headers: {
        "Cache-Control": "public, max-age=86400",
      },
    });
  }

  return new NextResponse(null, {
    status: 404,
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
