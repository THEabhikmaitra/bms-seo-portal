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
import { extractClientIp } from "@/lib/auth";
import { requireModuleApi } from "@/lib/module-guard";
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
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import {
  ADMIN_FULL_PERMISSIONS,
  clampPageSize,
  computeHistoryMinDate,
} from "@/lib/rbac";
import {
  bumpUserSessionVersion,
  getAssignedProjectIdsForUser,
  logDataAuditEvent,
} from "@/lib/rbac-server";
import { enrichDomainMetadata } from "@/lib/site-meta";
import { normalizeAndHashUrl } from "@/lib/url";
import {
  createNdjsonStream,
  encodeBacklinkGridSbe,
  encodeMsgpack,
  resolveWireFormat,
  WIRE_MIME,
} from "@/lib/wire";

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
  const auth = await requireModuleApi("canViewBacklinks");
  if (auth.error) return auth.error;

  ensureHttpWorkerStarted();

  const perms = auth.user.permissions ?? ADMIN_FULL_PERMISSIONS;
  const ipAddress = extractClientIp(request);

  if (auth.user.role === "employee" && perms.readRateLimitPerMin > 0) {
    const rl = consumeRateLimit(
      `emp-read:${auth.user.id}`,
      perms.readRateLimitPerMin,
      60_000
    );
    if (!rl.allowed) {
      await logDataAuditEvent({
        userId: auth.user.id,
        username: auth.user.username,
        eventType: "scrape_throttle",
        detail: `Read rate limit exceeded (${perms.readRateLimitPerMin}/min)`,
        ipAddress,
      });
      if (perms.autoRevokeOnScrape) {
        await bumpUserSessionVersion(auth.user.id);
        await logDataAuditEvent({
          userId: auth.user.id,
          username: auth.user.username,
          eventType: "session_revoked",
          detail: "Auto-revoked active sessions after scrape rate violation",
          ipAddress,
        });
      }
      return rateLimitResponse(
        rl,
        "Request rate limit exceeded. Slow down or contact Administrator."
      );
    }
  }

  const assignedProjectIds =
    auth.user.role === "employee" && perms.strictProjectIsolation
      ? await getAssignedProjectIdsForUser(auth.user.id)
      : null;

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
    allowedProjectIds: assignedProjectIds,
    minHistoryDate:
      auth.user.role === "employee"
        ? computeHistoryMinDate(getTodayDateString(), perms.historyDaysLimit)
        : null,
  };

  const sortMode = (searchParams.get("sortMode") || "newest") as SortMode;
  const sortCol = (searchParams.get("sortCol") || "publish_date") as SortColumn;
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const rawPageSize = Number(searchParams.get("pageSize")) || 50;
  const normalizedRequested = [25, 50, 100, 200, 500, 1000].includes(rawPageSize)
    ? rawPageSize
    : 50;
  const pageSize =
    auth.user.role === "employee"
      ? clampPageSize(normalizedRequested, perms.maxPageSize)
      : normalizedRequested;

  if (auth.user.role === "employee" && normalizedRequested > pageSize) {
    await logDataAuditEvent({
      userId: auth.user.id,
      username: auth.user.username,
      eventType: "page_cap_clamped",
      detail: `Requested pageSize=${normalizedRequested}, clamped to ${pageSize}`,
      ipAddress,
    });
  }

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
    maskUrls: auth.user.role === "employee" && perms.maskUrls,
  });

  const format = resolveWireFormat(request);
  if (format === "msgpack") {
    return new NextResponse(Buffer.from(encodeMsgpack(result)), {
      status: 200,
      headers: {
        "Content-Type": WIRE_MIME.msgpack,
        "X-Wire-Format": "msgpack",
      },
    });
  }
  if (format === "sbe") {
    const sbeBytes = encodeBacklinkGridSbe(
      result.rows.map((r) => ({
        id: r.id,
        projectId: r.projectId,
        employeeId: r.employeeId,
        publishDate: r.publishDate,
        httpStatus: r.httpStatus,
        qaStatus: r.qaStatus ?? "pending",
        isVisibleInReport: r.isVisibleInReport,
        linkFound: r.linkFound ?? null,
        isNoindex: Boolean(r.isNoindex),
        isRobotsBlocked: Boolean(r.isRobotsBlocked),
        publishedUrl: r.publishedUrl,
        backlinkDomain: r.backlinkDomain,
        anchorText: r.anchorText ?? null,
      })),
      result.pagination.filteredCount
    );
    return new NextResponse(Buffer.from(sbeBytes), {
      status: 200,
      headers: {
        "Content-Type": WIRE_MIME.sbe,
        "X-Wire-Format": "sbe",
      },
    });
  }
  if (format === "ndjson") {
    const stream = createNdjsonStream(async (emit) => {
      emit({ type: "meta", pagination: result.pagination, comparison: result.comparison });
      for (const row of result.rows) {
        emit({ type: "row", row });
      }
    });
    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": WIRE_MIME.ndjson,
        "X-Wire-Format": "ndjson",
      },
    });
  }

  return NextResponse.json(result);
}

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewBacklinks");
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

  if (
    auth.user.role === "employee" &&
    auth.user.permissions?.strictProjectIsolation
  ) {
    const assigned = await getAssignedProjectIdsForUser(auth.user.id);
    if (!assigned.includes(data.projectId)) {
      return NextResponse.json(
        { error: "Forbidden: project not assigned to your account." },
        { status: 403 }
      );
    }
  }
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
