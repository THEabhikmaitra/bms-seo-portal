import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  backlinkLinkTypes,
  backlinkTypes,
  backlinks,
  projects,
  targetLinks,
} from "@/db/schema";
import { requireModuleApi } from "@/lib/module-guard";
import { getTodayDateString, isTodayOrFuture, parseDateParts } from "@/lib/dates";
import {
  normalizeAndHashUrl,
  normalizeProjectDomain,
  resolveTargetUrlForProject,
} from "@/lib/url";
import { enrichDomainMetadata, enrichProjectMetadata } from "@/lib/site-meta";

const bulkSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("projects"),
    rawText: z.string().min(1).max(500_000),
  }),
  z.object({
    mode: z.literal("target_links"),
    projectId: z.number().int().positive(),
    allowExternal: z.boolean().optional(),
    rawText: z.string().min(1).max(500_000),
  }),
  z.object({
    mode: z.literal("backlinks_single_project"),
    projectId: z.number().int().positive(),
    backlinkTypeId: z.number().int().positive().optional(),
    backlinkTypeIds: z.array(z.number().int().positive()).min(1).optional(),
    targetLinkId: z.number().int().positive(),
    publishDate: z.string().trim().optional(),
    rawText: z.string().min(1).max(1_000_000),
  }),
  z.object({
    mode: z.literal("backlinks_structured"),
    rawText: z.string().min(1).max(1_000_000),
  }),
]);

interface LineError {
  line: number;
  raw: string;
  reason: string;
}

const CHUNK_SIZE = 1000;

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewBacklinks");
  if (auth.error) return auth.error;

  if (auth.user.role === "employee" && auth.user.permissions && !auth.user.permissions.canBulkImport) {
    return NextResponse.json(
      { error: "Bulk import is disabled for your account by the Administrator." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid bulk import payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const payload = parsed.data;
  const lines = payload.rawText
    .split(/\r?\n/)
    .map((line, idx) => ({ lineNumber: idx + 1, text: line.trim() }))
    .filter((l) => l.text.length > 0);

  if (lines.length === 0) {
    return NextResponse.json({ error: "No non-empty lines provided" }, { status: 400 });
  }

  const errors: LineError[] = [];

  if (payload.mode === "projects") {
    const candidateMap = new Map<string, { name: string; domain: string }>();
    let duplicateInPayload = 0;

    for (const l of lines) {
      const parts = l.text.split("|").map((p) => p.trim());
      const rawName = parts.length >= 2 ? parts[0] : "";
      const rawDomain = parts.length >= 2 ? parts[1] : parts[0];
      try {
        const domain = normalizeProjectDomain(rawDomain);
        const name = rawName || domain;
        if (candidateMap.has(domain)) {
          duplicateInPayload += 1;
        } else {
          candidateMap.set(domain, { name: name.slice(0, 160), domain });
        }
      } catch (err) {
        errors.push({
          line: l.lineNumber,
          raw: l.text,
          reason: err instanceof Error ? err.message : "Invalid domain",
        });
      }
    }

    const candidates = Array.from(candidateMap.values());
    let insertedCount = 0;
    for (let i = 0; i < candidates.length; i += CHUNK_SIZE) {
      const slice = candidates.slice(i, i + CHUNK_SIZE);
      const inserted = await db
        .insert(projects)
        .values(
          slice.map((c) => ({
            name: c.name,
            domain: c.domain,
            isActive: true,
            createdBy: auth.user.id,
          }))
        )
        .onConflictDoNothing({ target: projects.domain })
        .returning({ id: projects.id, domain: projects.domain });
      insertedCount += inserted.length;
      for (const p of inserted.slice(0, 20)) {
        void enrichProjectMetadata(p.id, p.domain).catch(() => {});
      }
    }

    const validCount = candidates.length + duplicateInPayload;
    return NextResponse.json({
      mode: payload.mode,
      totalLines: lines.length,
      validCount,
      insertedCount,
      duplicateSkippedCount: validCount - insertedCount,
      errorCount: errors.length,
      errors: errors.slice(0, 100),
    });
  }

  if (payload.mode === "target_links") {
    const [proj] = await db
      .select({ id: projects.id, domain: projects.domain })
      .from(projects)
      .where(and(eq(projects.id, payload.projectId), eq(projects.isActive, true)))
      .limit(1);

    if (!proj) {
      return NextResponse.json({ error: "Selected project not found" }, { status: 404 });
    }

    const candidateMap = new Map<
      string,
      { url: string; normalizedUrl: string; urlHash: string; label: string | null }
    >();
    let duplicateInPayload = 0;

    for (const l of lines) {
      const parts = l.text.split("|").map((p) => p.trim());
      const rawUrl = parts[0];
      const label = parts[1] ? parts[1].slice(0, 160) : null;

      try {
        const norm = resolveTargetUrlForProject(
          rawUrl,
          proj.domain,
          payload.allowExternal ?? false
        );
        if (candidateMap.has(norm.hash)) {
          duplicateInPayload += 1;
        } else {
          candidateMap.set(norm.hash, {
            url: norm.normalizedUrl,
            normalizedUrl: norm.normalizedUrl,
            urlHash: norm.hash,
            label,
          });
        }
      } catch (err) {
        errors.push({
          line: l.lineNumber,
          raw: l.text,
          reason: err instanceof Error ? err.message : "Invalid target URL",
        });
      }
    }

    const candidates = Array.from(candidateMap.values());
    let insertedCount = 0;
    for (let i = 0; i < candidates.length; i += CHUNK_SIZE) {
      const slice = candidates.slice(i, i + CHUNK_SIZE);
      const inserted = await db
        .insert(targetLinks)
        .values(
          slice.map((c) => ({
            projectId: payload.projectId,
            url: c.url,
            normalizedUrl: c.normalizedUrl,
            urlHash: c.urlHash,
            label: c.label,
            isActive: true,
            createdBy: auth.user.id,
          }))
        )
        .onConflictDoNothing({
          target: [targetLinks.projectId, targetLinks.urlHash],
        })
        .returning({ id: targetLinks.id });
      insertedCount += inserted.length;
    }

    const validCount = candidates.length + duplicateInPayload;
    return NextResponse.json({
      mode: payload.mode,
      totalLines: lines.length,
      validCount,
      insertedCount,
      duplicateSkippedCount: validCount - insertedCount,
      errorCount: errors.length,
      errors: errors.slice(0, 100),
    });
  }

  if (payload.mode === "backlinks_single_project") {
    const typeIds = Array.from(
      new Set([
        ...(payload.backlinkTypeIds ?? []),
        ...(payload.backlinkTypeId ? [payload.backlinkTypeId] : []),
      ])
    );
    if (typeIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one backlink type" },
        { status: 400 }
      );
    }
    const primaryTypeId = typeIds[0];

    const today = getTodayDateString();
    const publishDate = payload.publishDate?.trim() || today;

    if (!parseDateParts(publishDate)) {
      return NextResponse.json({ error: "Invalid publish date" }, { status: 400 });
    }
    if (auth.user.role === "employee" && !isTodayOrFuture(publishDate)) {
      return NextResponse.json(
        { error: `Backdating is blocked. Date must be Today (${today}) or future.` },
        { status: 400 }
      );
    }

    const [[proj], activeTypes, [tLink]] = await Promise.all([
      db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, payload.projectId), eq(projects.isActive, true)))
        .limit(1),
      db
        .select({ id: backlinkTypes.id })
        .from(backlinkTypes)
        .where(
          and(inArray(backlinkTypes.id, typeIds), eq(backlinkTypes.isActive, true))
        ),
      db
        .select({ id: targetLinks.id })
        .from(targetLinks)
        .where(
          and(
            eq(targetLinks.id, payload.targetLinkId),
            eq(targetLinks.projectId, payload.projectId),
            eq(targetLinks.isActive, true)
          )
        )
        .limit(1),
    ]);

    if (!proj || activeTypes.length !== typeIds.length || !tLink) {
      return NextResponse.json(
        { error: "Invalid project, backlink type(s), or target link" },
        { status: 400 }
      );
    }

    const candidateMap = new Map<
      string,
      { publishedUrl: string; hash: string; domain: string }
    >();
    let duplicateInPayload = 0;

    for (const l of lines) {
      try {
        const norm = normalizeAndHashUrl(l.text);
        if (candidateMap.has(norm.hash)) {
          duplicateInPayload += 1;
        } else {
          candidateMap.set(norm.hash, {
            publishedUrl: norm.normalizedUrl,
            hash: norm.hash,
            domain: norm.domain,
          });
        }
      } catch (err) {
        errors.push({
          line: l.lineNumber,
          raw: l.text,
          reason: err instanceof Error ? err.message : "Invalid published URL",
        });
      }
    }

    const candidates = Array.from(candidateMap.values());
    let insertedCount = 0;
    const insertedIds: number[] = [];
    for (let i = 0; i < candidates.length; i += CHUNK_SIZE) {
      const slice = candidates.slice(i, i + CHUNK_SIZE);
      const inserted = await db
        .insert(backlinks)
        .values(
          slice.map((c) => ({
            projectId: payload.projectId,
            employeeId: auth.user.id,
            backlinkTypeId: primaryTypeId,
            targetLinkId: payload.targetLinkId,
            publishedUrl: c.publishedUrl,
            publishedUrlHash: c.hash,
            backlinkDomain: c.domain,
            publishDate,
            isVisibleInReport: true,
            versionCount: 1,
          }))
        )
        .onConflictDoNothing({ target: backlinks.publishedUrlHash })
        .returning({ id: backlinks.id });
      insertedCount += inserted.length;
      for (const row of inserted) insertedIds.push(row.id);
    }

    if (insertedIds.length > 0) {
      const joinRows: Array<{ backlinkId: number; backlinkTypeId: number }> = [];
      for (const bid of insertedIds) {
        for (const tid of typeIds) {
          joinRows.push({ backlinkId: bid, backlinkTypeId: tid });
        }
      }
      for (let i = 0; i < joinRows.length; i += CHUNK_SIZE) {
        await db
          .insert(backlinkLinkTypes)
          .values(joinRows.slice(i, i + CHUNK_SIZE))
          .onConflictDoNothing();
      }
    }

    const uniqueDomains = Array.from(new Set(candidates.map((c) => c.domain))).slice(0, 10);
    for (const d of uniqueDomains) {
      void enrichDomainMetadata(d, typeIds).catch(() => {});
    }

    const validCount = candidates.length + duplicateInPayload;
    return NextResponse.json({
      mode: payload.mode,
      totalLines: lines.length,
      validCount,
      insertedCount,
      duplicateSkippedCount: validCount - insertedCount,
      errorCount: errors.length,
      errors: errors.slice(0, 100),
    });
  }

  // mode === "backlinks_structured"
  // Format: project_domain | type1, type2 | target_url | published_url | date(optional)
  const [allProjects, allTypes] = await Promise.all([
    db
      .select({ id: projects.id, domain: projects.domain, name: projects.name })
      .from(projects)
      .where(eq(projects.isActive, true)),
    db
      .select({ id: backlinkTypes.id, name: backlinkTypes.name })
      .from(backlinkTypes)
      .where(eq(backlinkTypes.isActive, true)),
  ]);

  const projectByDomain = new Map<string, number>();
  for (const p of allProjects) {
    projectByDomain.set(p.domain.toLowerCase(), p.id);
    projectByDomain.set(p.name.toLowerCase(), p.id);
  }

  const typeByName = new Map<string, number>();
  for (const t of allTypes) {
    typeByName.set(t.name.toLowerCase(), t.id);
  }

  const today = getTodayDateString();
  interface ParsedStructuredRow {
    projectId: number;
    typeIds: number[];
    targetNormalized: string;
    targetHash: string;
    publishedUrl: string;
    publishedHash: string;
    backlinkDomain: string;
    publishDate: string;
  }

  const parsedMap = new Map<string, ParsedStructuredRow>();
  const targetKeysNeeded = new Map<
    string,
    { projectId: number; url: string; urlHash: string }
  >();
  let duplicateInPayload = 0;

  for (const l of lines) {
    const parts = l.text.split("|").map((p) => p.trim());
    if (parts.length < 4) {
      errors.push({
        line: l.lineNumber,
        raw: l.text,
        reason:
          "Expected format: project_domain | type(s) | target_url | published_url | date(optional)",
      });
      continue;
    }

    const [rawProj, rawTypes, rawTarget, rawPublished, rawDate] = parts;

    let projDomainKey = rawProj.toLowerCase();
    try {
      projDomainKey = normalizeProjectDomain(rawProj);
    } catch {
      // Fallback to project name lookup
    }

    const projectId =
      projectByDomain.get(projDomainKey) ?? projectByDomain.get(rawProj.toLowerCase());
    if (!projectId) {
      errors.push({
        line: l.lineNumber,
        raw: l.text,
        reason: `Unknown project: ${rawProj}`,
      });
      continue;
    }

    const typeNames = rawTypes
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const resolvedTypeIds: number[] = [];
    let unknownType: string | null = null;
    for (const tn of typeNames) {
      const tid = typeByName.get(tn.toLowerCase());
      if (!tid) {
        unknownType = tn;
        break;
      }
      resolvedTypeIds.push(tid);
    }
    if (unknownType || resolvedTypeIds.length === 0) {
      errors.push({
        line: l.lineNumber,
        raw: l.text,
        reason: `Unknown backlink type: ${unknownType || rawTypes}`,
      });
      continue;
    }

    const publishDate = rawDate || today;
    if (!parseDateParts(publishDate)) {
      errors.push({
        line: l.lineNumber,
        raw: l.text,
        reason: `Invalid date (expected YYYY-MM-DD): ${publishDate}`,
      });
      continue;
    }
    if (auth.user.role === "employee" && !isTodayOrFuture(publishDate)) {
      errors.push({
        line: l.lineNumber,
        raw: l.text,
        reason: `Backdating blocked (${publishDate} < ${today})`,
      });
      continue;
    }

    let targetNorm: ReturnType<typeof normalizeAndHashUrl>;
    try {
      targetNorm = normalizeAndHashUrl(rawTarget);
    } catch (err) {
      errors.push({
        line: l.lineNumber,
        raw: l.text,
        reason: err instanceof Error ? `Target URL: ${err.message}` : "Invalid target URL",
      });
      continue;
    }

    let pubNorm: ReturnType<typeof normalizeAndHashUrl>;
    try {
      pubNorm = normalizeAndHashUrl(rawPublished);
    } catch (err) {
      errors.push({
        line: l.lineNumber,
        raw: l.text,
        reason:
          err instanceof Error ? `Published URL: ${err.message}` : "Invalid published URL",
      });
      continue;
    }

    if (parsedMap.has(pubNorm.hash)) {
      duplicateInPayload += 1;
      continue;
    }

    const targetKey = `${projectId}:${targetNorm.hash}`;
    if (!targetKeysNeeded.has(targetKey)) {
      targetKeysNeeded.set(targetKey, {
        projectId,
        url: targetNorm.normalizedUrl,
        urlHash: targetNorm.hash,
      });
    }

    parsedMap.set(pubNorm.hash, {
      projectId,
      typeIds: Array.from(new Set(resolvedTypeIds)),
      targetNormalized: targetNorm.normalizedUrl,
      targetHash: targetNorm.hash,
      publishedUrl: pubNorm.normalizedUrl,
      publishedHash: pubNorm.hash,
      backlinkDomain: pubNorm.domain,
      publishDate,
    });
  }

  // Auto-create missing target links in bulk
  const neededTargets = Array.from(targetKeysNeeded.values());
  for (let i = 0; i < neededTargets.length; i += CHUNK_SIZE) {
    const slice = neededTargets.slice(i, i + CHUNK_SIZE);
    await db
      .insert(targetLinks)
      .values(
        slice.map((t) => ({
          projectId: t.projectId,
          url: t.url,
          normalizedUrl: t.url,
          urlHash: t.urlHash,
          isActive: true,
          createdBy: auth.user.id,
        }))
      )
      .onConflictDoNothing({
        target: [targetLinks.projectId, targetLinks.urlHash],
      });
  }

  const affectedProjectIds = Array.from(
    new Set(neededTargets.map((t) => t.projectId))
  );
  const targetIdMap = new Map<string, number>();
  if (affectedProjectIds.length > 0) {
    const existingTargets = await db
      .select({
        id: targetLinks.id,
        projectId: targetLinks.projectId,
        urlHash: targetLinks.urlHash,
      })
      .from(targetLinks)
      .where(inArray(targetLinks.projectId, affectedProjectIds));
    for (const row of existingTargets) {
      targetIdMap.set(`${row.projectId}:${row.urlHash}`, row.id);
    }
  }

  const readyRows = Array.from(parsedMap.values())
    .map((r) => {
      const targetLinkId = targetIdMap.get(`${r.projectId}:${r.targetHash}`);
      if (!targetLinkId) return null;
      return {
        projectId: r.projectId,
        employeeId: auth.user.id,
        backlinkTypeId: r.typeIds[0],
        typeIds: r.typeIds,
        targetLinkId,
        publishedUrl: r.publishedUrl,
        publishedUrlHash: r.publishedHash,
        backlinkDomain: r.backlinkDomain,
        publishDate: r.publishDate,
        isVisibleInReport: true,
        versionCount: 1,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  let insertedCount = 0;
  const joinRowsToInsert: Array<{ backlinkId: number; backlinkTypeId: number }> = [];
  const typeIdsByHash = new Map<string, number[]>();
  for (const r of readyRows) {
    typeIdsByHash.set(r.publishedUrlHash, r.typeIds);
  }

  for (let i = 0; i < readyRows.length; i += CHUNK_SIZE) {
    const slice = readyRows.slice(i, i + CHUNK_SIZE);
    const inserted = await db
      .insert(backlinks)
      .values(
        slice.map(({ typeIds: _ignored, ...dbRow }) => dbRow)
      )
      .onConflictDoNothing({ target: backlinks.publishedUrlHash })
      .returning({
        id: backlinks.id,
        publishedUrlHash: backlinks.publishedUrlHash,
      });
    insertedCount += inserted.length;
    for (const ins of inserted) {
      const tids = typeIdsByHash.get(ins.publishedUrlHash) ?? [];
      for (const tid of tids) {
        joinRowsToInsert.push({ backlinkId: ins.id, backlinkTypeId: tid });
      }
    }
  }

  for (let i = 0; i < joinRowsToInsert.length; i += CHUNK_SIZE) {
    await db
      .insert(backlinkLinkTypes)
      .values(joinRowsToInsert.slice(i, i + CHUNK_SIZE))
      .onConflictDoNothing();
  }

  const seenDomainTypes = new Map<string, number[]>();
  for (const r of readyRows) {
    const prev = seenDomainTypes.get(r.backlinkDomain) ?? [];
    seenDomainTypes.set(
      r.backlinkDomain,
      Array.from(new Set([...prev, ...r.typeIds]))
    );
  }
  for (const [d, tids] of Array.from(seenDomainTypes.entries()).slice(0, 10)) {
    void enrichDomainMetadata(d, tids).catch(() => {});
  }

  const validCount = readyRows.length + duplicateInPayload;
  return NextResponse.json({
    mode: payload.mode,
    totalLines: lines.length,
    validCount,
    insertedCount,
    duplicateSkippedCount: validCount - insertedCount,
    errorCount: errors.length,
    errors: errors.slice(0, 100),
  });
}
