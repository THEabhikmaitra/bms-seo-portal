import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  backlinkLinkTypes,
  backlinkTypes,
  backlinkVersions,
  backlinks,
  projects,
  targetLinks,
} from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { requireModuleApi } from "@/lib/module-guard";
import { getTodayDateString, isTodayOrFuture, parseDateParts } from "@/lib/dates";
import { enrichDomainMetadata } from "@/lib/site-meta";
import { normalizeAndHashUrl } from "@/lib/url";

const updateSchema = z.object({
  projectId: z.number().int().positive().optional(),
  backlinkTypeId: z.number().int().positive().optional(),
  backlinkTypeIds: z.array(z.number().int().positive()).min(1).optional(),
  targetLinkId: z.number().int().positive().optional(),
  publishedUrl: z.string().trim().min(4).max(2048).optional(),
  publishDate: z.string().trim().optional(),
  isVisibleInReport: z.boolean().optional(),
  anchorText: z.string().trim().max(300).nullable().optional(),
  linkRel: z.enum(["dofollow", "nofollow", "sponsored", "ugc"]).nullable().optional(),
  alertDismissed: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireModuleApi("canViewBacklinks");
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid backlink ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid update fields", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const [existing] = await db
    .select({
      id: backlinks.id,
      projectId: backlinks.projectId,
      projectName: projects.name,
      employeeId: backlinks.employeeId,
      backlinkTypeId: backlinks.backlinkTypeId,
      backlinkTypeName: backlinkTypes.name,
      targetLinkId: backlinks.targetLinkId,
      targetUrl: targetLinks.url,
      publishedUrl: backlinks.publishedUrl,
      publishedUrlHash: backlinks.publishedUrlHash,
      backlinkDomain: backlinks.backlinkDomain,
      publishDate: backlinks.publishDate,
      isVisibleInReport: backlinks.isVisibleInReport,
      anchorText: backlinks.anchorText,
      linkRel: backlinks.linkRel,
      alertDismissed: backlinks.alertDismissed,
      versionCount: backlinks.versionCount,
    })
    .from(backlinks)
    .innerJoin(projects, eq(backlinks.projectId, projects.id))
    .innerJoin(backlinkTypes, eq(backlinks.backlinkTypeId, backlinkTypes.id))
    .innerJoin(targetLinks, eq(backlinks.targetLinkId, targetLinks.id))
    .where(eq(backlinks.id, id))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Backlink not found" }, { status: 404 });
  }

  if (auth.user.role === "employee" && existing.employeeId !== auth.user.id) {
    return NextResponse.json(
      { error: "Forbidden: you can only edit your own backlinks" },
      { status: 403 }
    );
  }

  const existingJoinTypes = await db
    .select({
      id: backlinkTypes.id,
      name: backlinkTypes.name,
    })
    .from(backlinkLinkTypes)
    .innerJoin(backlinkTypes, eq(backlinkLinkTypes.backlinkTypeId, backlinkTypes.id))
    .where(eq(backlinkLinkTypes.backlinkId, id));

  const oldTypeIds =
    existingJoinTypes.length > 0
      ? existingJoinTypes.map((t) => t.id)
      : [existing.backlinkTypeId];
  const oldTypeLabel =
    existingJoinTypes.length > 0
      ? existingJoinTypes.map((t) => t.name).sort().join(", ")
      : existing.backlinkTypeName;

  const input = parsed.data;
  const nextProjectId = input.projectId ?? existing.projectId;
  const nextTypeIds =
    input.backlinkTypeIds && input.backlinkTypeIds.length > 0
      ? Array.from(new Set(input.backlinkTypeIds))
      : input.backlinkTypeId
      ? [input.backlinkTypeId]
      : oldTypeIds;
  const nextPrimaryTypeId = nextTypeIds[0];

  const nextTargetId = input.targetLinkId ?? existing.targetLinkId;
  const nextVisible = input.isVisibleInReport ?? existing.isVisibleInReport;
  const nextAnchorText =
    input.anchorText !== undefined ? input.anchorText || null : existing.anchorText;
  const nextLinkRel =
    input.linkRel !== undefined ? input.linkRel || null : existing.linkRel;
  const nextAlertDismissed =
    input.alertDismissed !== undefined
      ? input.alertDismissed
      : existing.alertDismissed;
  const nextPublishDate = input.publishDate ?? existing.publishDate;

  if (!parseDateParts(nextPublishDate)) {
    return NextResponse.json({ error: "Invalid publishDate format" }, { status: 400 });
  }

  if (
    auth.user.role === "employee" &&
    nextPublishDate !== existing.publishDate &&
    !isTodayOrFuture(nextPublishDate)
  ) {
    return NextResponse.json(
      {
        error: `Backdating blocked. Publish date must be Today (${getTodayDateString()}) or future.`,
      },
      { status: 400 }
    );
  }

  let nextPublishedUrl = existing.publishedUrl;
  let nextPublishedUrlHash = existing.publishedUrlHash;
  let nextDomain = existing.backlinkDomain;
  const urlChanged =
    input.publishedUrl !== undefined &&
    input.publishedUrl.trim() !== existing.publishedUrl;

  if (input.publishedUrl !== undefined) {
    try {
      const norm = normalizeAndHashUrl(input.publishedUrl);
      nextPublishedUrl = norm.normalizedUrl;
      nextPublishedUrlHash = norm.hash;
      nextDomain = norm.domain;
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Invalid published URL" },
        { status: 400 }
      );
    }
  }

  const [[proj], nextTypesRows, [tLink]] = await Promise.all([
    db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(eq(projects.id, nextProjectId))
      .limit(1),
    db
      .select({ id: backlinkTypes.id, name: backlinkTypes.name })
      .from(backlinkTypes)
      .where(inArray(backlinkTypes.id, nextTypeIds)),
    db
      .select({ id: targetLinks.id, url: targetLinks.url, projectId: targetLinks.projectId })
      .from(targetLinks)
      .where(
        and(eq(targetLinks.id, nextTargetId), eq(targetLinks.projectId, nextProjectId))
      )
      .limit(1),
  ]);

  if (!proj || nextTypesRows.length !== nextTypeIds.length || !tLink) {
    return NextResponse.json(
      { error: "Invalid project, backlink type(s), or target link for project" },
      { status: 400 }
    );
  }

  const nextTypeLabel = nextTypesRows.map((t) => t.name).sort().join(", ");

  const oldSnapshot: Record<string, unknown> = {
    project: existing.projectName,
    backlinkType: oldTypeLabel,
    targetUrl: existing.targetUrl,
    publishedUrl: existing.publishedUrl,
    backlinkDomain: existing.backlinkDomain,
    publishDate: existing.publishDate,
    isVisibleInReport: existing.isVisibleInReport,
    anchorText: existing.anchorText ?? "",
    linkRel: existing.linkRel ?? "",
  };

  const newSnapshot: Record<string, unknown> = {
    project: proj.name,
    backlinkType: nextTypeLabel,
    targetUrl: tLink.url,
    publishedUrl: nextPublishedUrl,
    backlinkDomain: nextDomain,
    publishDate: nextPublishDate,
    isVisibleInReport: nextVisible,
    anchorText: nextAnchorText ?? "",
    linkRel: nextLinkRel ?? "",
  };

  const hasChanges =
    Object.keys(oldSnapshot).some((k) => oldSnapshot[k] !== newSnapshot[k]) ||
    nextAlertDismissed !== existing.alertDismissed;

  if (!hasChanges) {
    return NextResponse.json({ backlink: existing, unchanged: true });
  }

  try {
    const updated = await db.transaction(async (tx) => {
      const nextVersion = existing.versionCount + 1;

      await tx.insert(backlinkVersions).values({
        backlinkId: existing.id,
        versionNumber: nextVersion,
        oldData: oldSnapshot,
        newData: newSnapshot,
        editedBy: auth.user.id,
      });

      const [res] = await tx
        .update(backlinks)
        .set({
          projectId: nextProjectId,
          backlinkTypeId: nextPrimaryTypeId,
          targetLinkId: nextTargetId,
          publishedUrl: nextPublishedUrl,
          publishedUrlHash: nextPublishedUrlHash,
          backlinkDomain: nextDomain,
          publishDate: nextPublishDate,
          isVisibleInReport: nextVisible,
          anchorText: nextAnchorText,
          linkRel: nextLinkRel,
          alertDismissed: nextAlertDismissed,
          versionCount: nextVersion,
          updatedAt: new Date(),
          ...(urlChanged && nextPublishedUrlHash !== existing.publishedUrlHash
            ? {
                httpStatus: null,
                httpStatusCheckedAt: null,
                httpError: null,
                linkFound: null,
                isNoindex: false,
                qaStatus: "pending",
                lostDetectedAt: null,
                alertDismissed: false,
              }
            : {}),
        })
        .where(eq(backlinks.id, existing.id))
        .returning();

      await tx
        .delete(backlinkLinkTypes)
        .where(eq(backlinkLinkTypes.backlinkId, existing.id));

      await tx
        .insert(backlinkLinkTypes)
        .values(
          nextTypeIds.map((tid) => ({
            backlinkId: existing.id,
            backlinkTypeId: tid,
          }))
        )
        .onConflictDoNothing();

      return res;
    });

    void enrichDomainMetadata(nextDomain, nextTypeIds).catch(() => {});

    return NextResponse.json({ backlink: updated });
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === "23505") {
      return NextResponse.json(
        { error: "Another backlink with this normalized URL already exists." },
        { status: 409 }
      );
    }
    throw err;
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid backlink ID" }, { status: 400 });
  }

  const deleted = await db
    .delete(backlinks)
    .where(eq(backlinks.id, id))
    .returning({ id: backlinks.id });

  if (deleted.length === 0) {
    return NextResponse.json({ error: "Backlink not found" }, { status: 404 });
  }

  return NextResponse.json({ deletedId: id });
}
