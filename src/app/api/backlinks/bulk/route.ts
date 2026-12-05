import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { backlinkTypes, backlinks, projects, targetLinks } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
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
    rawText: z.string().min(1).max(500_000),
  }),
  z.object({
    mode: z.literal("backlinks_single_project"),
    projectId: z.number().int().positive(),
    backlinkTypeId: z.number().int().positive(),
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
  const auth = await requireAuth();
  if (auth.error) return auth.error;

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
        const norm = resolveTargetUrlForProject(rawUrl, proj.domain, false);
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

    const [[proj], [bType], [tLink]] = await Promise.all([
      db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, payload.projectId), eq(projects.isActive, true)))
        .limit(1),
      db
        .select({ id: backlinkTypes.id })
        .from(backlinkTypes)
        .where(
          and(
            eq(backlinkTypes.id, payload.backlinkTypeId),
            eq(backlinkTypes.isActive, true)
          )
        )
        .limit(1),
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

    if (!proj || !bType || !tLink) {
      return NextResponse.json(
        { error: "Invalid project, backlink type, or target link" },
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
    for (let i = 0; i < candidates.length; i += CHUNK_SIZE) {
      const slice = candidates.slice(i, i + CHUNK_SIZE);
      const inserted = await db
        .insert(backlinks)
        .values(
          slice.map((c) => ({
            projectId: payload.projectId,
            employeeId: auth.user.id,
            backlinkTypeId: payload.backlinkTypeId,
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
    }

    const uniqueDomains = Array.from(new Set(candidates.map((c) => c.domain))).slice(0, 10);
    for (const d of uniqueDomains) {
      void enrichDomainMetadata(d, payload.backlinkTypeId).catch(() => {});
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
  // Format: project_domain | type | target_url | published_url | date(optional)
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
    backlinkTypeId: number;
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
          "Expected format: project_domain | type | target_url | published_url | date(optional)",
      });
      continue;
    }

    const [rawProj, rawType, rawTarget, rawPublished, rawDate] = parts;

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

    const backlinkTypeId = typeByName.get(rawType.toLowerCase());
    if (!backlinkTypeId) {
      errors.push({
        line: l.lineNumber,
        raw: l.text,
        reason: `Unknown backlink type: ${rawType}`,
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
      backlinkTypeId,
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

  // Resolve targetLinkId map for affected projects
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
        backlinkTypeId: r.backlinkTypeId,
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
  for (let i = 0; i < readyRows.length; i += CHUNK_SIZE) {
    const slice = readyRows.slice(i, i + CHUNK_SIZE);
    const inserted = await db
      .insert(backlinks)
      .values(slice)
      .onConflictDoNothing({ target: backlinks.publishedUrlHash })
      .returning({ id: backlinks.id });
    insertedCount += inserted.length;
  }

  const seenDomainType = new Map<string, number>();
  for (const r of readyRows) {
    if (!seenDomainType.has(r.backlinkDomain)) {
      seenDomainType.set(r.backlinkDomain, r.backlinkTypeId);
    }
  }
  for (const [d, tId] of Array.from(seenDomainType.entries()).slice(0, 10)) {
    void enrichDomainMetadata(d, tId).catch(() => {});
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
