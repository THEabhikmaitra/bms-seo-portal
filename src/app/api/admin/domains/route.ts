import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { backlinkTypes, domainMetadata } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { enrichDomainMetadata } from "@/lib/site-meta";
import { normalizeProjectDomain } from "@/lib/url";

const upsertDomainSchema = z.object({
  domain: z.string().trim().min(3).max(255),
  backlinkTypeId: z.number().int().positive().nullable(),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const rows = await db
    .select({
      domain: domainMetadata.domain,
      backlinkTypeId: domainMetadata.backlinkTypeId,
      backlinkTypeName: backlinkTypes.name,
      backlinkTypeColor: backlinkTypes.color,
      siteName: domainMetadata.siteName,
      faviconData: domainMetadata.faviconData,
      fetchedAt: domainMetadata.fetchedAt,
    })
    .from(domainMetadata)
    .leftJoin(
      backlinkTypes,
      eq(domainMetadata.backlinkTypeId, backlinkTypes.id)
    )
    .orderBy(asc(domainMetadata.domain))
    .limit(1000);

  return NextResponse.json({ domains: rows });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = upsertDomainSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid domain mapping" }, { status: 400 });
  }

  let domain: string;
  try {
    domain = normalizeProjectDomain(parsed.data.domain);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid domain" },
      { status: 400 }
    );
  }

  await db
    .insert(domainMetadata)
    .values({
      domain,
      backlinkTypeId: parsed.data.backlinkTypeId,
      fetchedAt: new Date(0),
    })
    .onConflictDoUpdate({
      target: domainMetadata.domain,
      set: { backlinkTypeId: parsed.data.backlinkTypeId },
    });

  void enrichDomainMetadata(domain, parsed.data.backlinkTypeId).catch(() => {});

  return NextResponse.json({ ok: true, domain, backlinkTypeId: parsed.data.backlinkTypeId });
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const domain = searchParams.get("domain")?.trim().toLowerCase();
  if (!domain) {
    return NextResponse.json({ error: "Domain required" }, { status: 400 });
  }

  await db.delete(domainMetadata).where(eq(domainMetadata.domain, domain));
  return NextResponse.json({ ok: true });
}
