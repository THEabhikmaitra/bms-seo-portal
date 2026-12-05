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
import { requireAuth } from "@/lib/auth";
import {
  BacklinkFilterParams,
  queryBacklinksPage,
  SortColumn,
  SortMode,
} from "@/lib/backlinks-query";
import { getTodayDateString, isTodayOrFuture } from "@/lib/dates";
import {
  checkAndPersistSingleBacklink,
  ensureHttpWorkerStarted,
} from "@/lib/http-checker";
import { enrichDomainMetadata } from "@/lib/site-meta";
import { normalizeAndHashUrl } from "@/lib/url";

const createBacklinkSchema = z
  .object({
    projectId: z.number().int().positive(),
    backlinkTypeId: z.number().int().positive().optional(),
    backlinkTypeIds: z.array(z.number().int().positive()).min(1).optional(),
    targetLinkId: z.number().int().positive(),
    publishedUrl: z.string().trim().min(4).max(2048),
    publishDate: z.string().trim().optional(),
    isVisibleInReport: z.boolean().optional(),
    anchorText: z.string().trim().max(300).optional(),
    linkRel: z.enum(["dofollow", "nofollow", "sponsored", "ugc"]).optional(),
  })
  .refine(
    (d) =>
      (d.backlinkTypeIds && d.backlinkTypeIds.length > 0) ||
      Boolean(d.backlinkTypeId),
    { message: "At least one backlink type is required" }
  );

function parseIntOrNull(val: string | null): number | null {
  if (!val) return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(request: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  ensureHttpWorkerStarted();

  const { searchParams } = new URL(request.url);
  const filters: BacklinkFilterParams = {
    projectId: parseIntOrNull(searchParams.get("projectId")),
    employeeId: parseIntOrNull(searchParams.get("employeeId")),
    backlinkTypeId: parseIntOrNull(searchParams.get("backlinkTypeId")),
    targetLinkId: parseIntOrNull(searchParams.get("targetLinkId")),
    domain: searchParams.get("domain"),
    q: searchParams.get("q"),
    httpStatusGroup:
      (searchParams.get("httpStatusGroup") as BacklinkFilterParams["httpStatusGroup"]) ||
      "all",
    qaStatus: searchParams.get("qaStatus") || "all",
    preset: searchParams.get("preset") || "all",
    day: searchParams.get("day"),
    week: searchParams.get("week"),
    month: searchParams.get("month"),
    lastDays: parseIntOrNull(searchParams.get("lastDays")),
    startDate: searchParams.get("startDate"),
    endDate: searchParams.get("endDate"),
  };

  const sortMode = (searchParams.get("sortMode") || "newest") as SortMode;
  const sortCol = (searchParams.get("sortCol") || "publish_date") as SortColumn;
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const rawPageSize = Number(searchParams.get("pageSize")) || 50;
  const pageSize = [50, 100, 200, 500, 1000].includes(rawPageSize)
    ? rawPageSize
    : 50;
  const cursorDate = searchParams.get("cursorDate");
  const cursorId = parseIntOrNull(searchParams.get("cursorId"));
  const compare = searchParams.get("compare") === "true";

  const result = await queryBacklinksPage({
    session: auth.user,
    filters,
    sortMode,
    sortCol,
    page,
    pageSize,
    cursorDate,
    cursorId,
    compare,
  });

  return NextResponse.json(result);
}

export async function POST(request: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createBacklinkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input fields", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const typeIds = Array.from(
    new Set([
      ...(data.backlinkTypeIds ?? []),
      ...(data.backlinkTypeId ? [data.backlinkTypeId] : []),
    ])
  );
  const primaryTypeId = typeIds[0];

  const publishDate = data.publishDate?.trim() || getTodayDateString();

  // Strictly block backdating on API
  if (!isTodayOrFuture(publishDate)) {
    return NextResponse.json(
      {
        error: `Backdating is strictly blocked. Publish date must be Today (${getTodayDateString()}) or a future date.`,
      },
      { status: 400 }
    );
  }

  let normalized: ReturnType<typeof normalizeAndHashUrl>;
  try {
    normalized = normalizeAndHashUrl(data.publishedUrl);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid published URL" },
      { status: 400 }
    );
  }

  // Verify foreign keys in parallel
  const [[proj], activeTypes, [tLink]] = await Promise.all([
    db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, data.projectId), eq(projects.isActive, true)))
      .limit(1),
    db
      .select({ id: backlinkTypes.id })
      .from(backlinkTypes)
      .where(
        and(inArray(backlinkTypes.id, typeIds), eq(backlinkTypes.isActive, true))
      ),
    db
      .select({ id: targetLinks.id, projectId: targetLinks.projectId })
      .from(targetLinks)
      .where(
        and(
          eq(targetLinks.id, data.targetLinkId),
          eq(targetLinks.projectId, data.projectId),
          eq(targetLinks.isActive, true)
        )
      )
      .limit(1),
  ]);

  if (!proj) {
    return NextResponse.json({ error: "Selected project not found" }, { status: 404 });
  }
  if (activeTypes.length !== typeIds.length) {
    return NextResponse.json(
      { error: "One or more selected backlink types not found" },
      { status: 404 }
    );
  }
  if (!tLink) {
    return NextResponse.json(
      { error: "Selected target link does not belong to this project" },
      { status: 400 }
    );
  }

  const inserted = await db
    .insert(backlinks)
    .values({
      projectId: data.projectId,
      employeeId: auth.user.id,
      backlinkTypeId: primaryTypeId,
      targetLinkId: data.targetLinkId,
      publishedUrl: normalized.normalizedUrl,
      publishedUrlHash: normalized.hash,
      backlinkDomain: normalized.domain,
      publishDate,
      isVisibleInReport: data.isVisibleInReport ?? true,
      anchorText: data.anchorText?.trim() || null,
      linkRel: data.linkRel || null,
      qaStatus: "pending",
      versionCount: 1,
    })
    .onConflictDoNothing({ target: backlinks.publishedUrlHash })
    .returning();

  if (inserted.length === 0) {
    return NextResponse.json(
      { error: "Duplicate published URL already exists in the system." },
      { status: 409 }
    );
  }

  const row = inserted[0];
  await db
    .insert(backlinkLinkTypes)
    .values(typeIds.map((tid) => ({ backlinkId: row.id, backlinkTypeId: tid })))
    .onConflictDoNothing();

  // Fire non-blocking HTTP status check + domain favicon/title + type link in background
  void checkAndPersistSingleBacklink(row.id).catch(() => {});
  void enrichDomainMetadata(normalized.domain, typeIds).catch(() => {});

  return NextResponse.json({ backlink: row }, { status: 201 });
}
