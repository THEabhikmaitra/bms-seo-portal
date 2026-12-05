import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  backlinkTypes,
  domainBacklinkTypes,
  domainMetadata,
} from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { enrichDomainMetadata } from "@/lib/site-meta";
import { toDomainIconSrc } from "@/lib/icon-url";
import { normalizeProjectDomain } from "@/lib/url";

const upsertDomainSchema = z.object({
  domain: z.string().trim().min(3).max(255).optional(),
  rawText: z.string().trim().min(1).max(500_000).optional(),
  backlinkTypeId: z.number().int().positive().nullable().optional(),
  backlinkTypeIds: z.array(z.number().int().positive()).optional(),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const [domainRows, joinRows] = await Promise.all([
    db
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
      .limit(1000),
    db
      .select({
        domain: domainBacklinkTypes.domain,
        id: backlinkTypes.id,
        name: backlinkTypes.name,
        color: backlinkTypes.color,
      })
      .from(domainBacklinkTypes)
      .innerJoin(
        backlinkTypes,
        eq(domainBacklinkTypes.backlinkTypeId, backlinkTypes.id)
      ),
  ]);

  const typesMap = new Map<
    string,
    Array<{ id: number; name: string; color: string }>
  >();
  for (const j of joinRows) {
    const list = typesMap.get(j.domain) ?? [];
    list.push({ id: j.id, name: j.name, color: j.color });
    typesMap.set(j.domain, list);
  }

  return NextResponse.json({
    domains: domainRows.map((d) => ({
      ...d,
      faviconData: toDomainIconSrc(d.domain, d.faviconData),
      types:
        typesMap.get(d.domain) ??
        (d.backlinkTypeId && d.backlinkTypeName
          ? [
              {
                id: d.backlinkTypeId,
                name: d.backlinkTypeName,
                color: d.backlinkTypeColor || "blue",
              },
            ]
          : []),
    })),
  });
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

  const allTypes = await db
    .select({ id: backlinkTypes.id, name: backlinkTypes.name })
    .from(backlinkTypes);
  const typeByName = new Map<string, number>();
  for (const t of allTypes) {
    typeByName.set(t.name.toLowerCase(), t.id);
  }

  const defaultTypeIds = Array.from(
    new Set([
      ...(parsed.data.backlinkTypeIds ?? []),
      ...(parsed.data.backlinkTypeId ? [parsed.data.backlinkTypeId] : []),
    ])
  );

  // Bulk mode via rawText: lines of `domain` OR `domain | Type1, Type2`
  if (parsed.data.rawText) {
    const lines = parsed.data.rawText
      .split(/\r?\n/)
      .map((l, idx) => ({ line: idx + 1, text: l.trim() }))
      .filter((l) => l.text.length > 0);

    const parsedItems = new Map<string, number[]>();
    const errors: Array<{ line: number; raw: string; reason: string }> = [];

    for (const l of lines) {
      const parts = l.text.split("|").map((p) => p.trim());
      let cleanDomain: string;
      try {
        cleanDomain = normalizeProjectDomain(parts[0]);
      } catch (err) {
        errors.push({
          line: l.line,
          raw: l.text,
          reason: err instanceof Error ? err.message : "Invalid domain",
        });
        continue;
      }

      let lineTypeIds = [...defaultTypeIds];
      if (parts[1]) {
        const names = parts[1]
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const resolvedIds: number[] = [];
        let missingName: string | null = null;
        for (const n of names) {
          const tid = typeByName.get(n.toLowerCase());
          if (!tid) {
            missingName = n;
            break;
          }
          resolvedIds.push(tid);
        }
        if (missingName) {
          errors.push({
            line: l.line,
            raw: l.text,
            reason: `Unknown backlink type: ${missingName}`,
          });
          continue;
        }
        lineTypeIds = Array.from(new Set(resolvedIds));
      }

      const existing = parsedItems.get(cleanDomain) ?? [];
      parsedItems.set(
        cleanDomain,
        Array.from(new Set([...existing, ...lineTypeIds]))
      );
    }

    const entries = Array.from(parsedItems.entries());
    if (entries.length > 0) {
      await db
        .insert(domainMetadata)
        .values(
          entries.map(([d, tids]) => ({
            domain: d,
            backlinkTypeId: tids[0] ?? null,
            fetchedAt: new Date(0),
          }))
        )
        .onConflictDoNothing({ target: domainMetadata.domain });

      // Update primary type if provided & insert join rows
      const joinValues: Array<{ domain: string; backlinkTypeId: number }> = [];
      for (const [d, tids] of entries) {
        if (tids.length > 0) {
          await db
            .update(domainMetadata)
            .set({ backlinkTypeId: tids[0] })
            .where(eq(domainMetadata.domain, d));
          for (const tid of tids) {
            joinValues.push({ domain: d, backlinkTypeId: tid });
          }
        }
      }
      if (joinValues.length > 0) {
        await db
          .insert(domainBacklinkTypes)
          .values(joinValues)
          .onConflictDoNothing();
      }

      for (const [d, tids] of entries.slice(0, 10)) {
        void enrichDomainMetadata(d, tids).catch(() => {});
      }
    }

    return NextResponse.json({
      ok: true,
      totalLines: lines.length,
      savedCount: entries.length,
      errorCount: errors.length,
      errors: errors.slice(0, 50),
    });
  }

  // Single domain mode
  if (!parsed.data.domain) {
    return NextResponse.json(
      { error: "Provide domain or rawText" },
      { status: 400 }
    );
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

  const primaryId = defaultTypeIds[0] ?? null;

  await db.transaction(async (tx) => {
    await tx
      .insert(domainMetadata)
      .values({
        domain,
        backlinkTypeId: primaryId,
        fetchedAt: new Date(0),
      })
      .onConflictDoUpdate({
        target: domainMetadata.domain,
        set: { backlinkTypeId: primaryId },
      });

    await tx
      .delete(domainBacklinkTypes)
      .where(eq(domainBacklinkTypes.domain, domain));

    if (defaultTypeIds.length > 0) {
      await tx
        .insert(domainBacklinkTypes)
        .values(defaultTypeIds.map((tid) => ({ domain, backlinkTypeId: tid })))
        .onConflictDoNothing();
    }
  });

  void enrichDomainMetadata(domain, defaultTypeIds).catch(() => {});

  return NextResponse.json({
    ok: true,
    domain,
    backlinkTypeIds: defaultTypeIds,
  });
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
