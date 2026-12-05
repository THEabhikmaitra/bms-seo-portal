import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  backlinkTypes,
  backlinkVersions,
  backlinks,
  projects,
  targetLinks,
} from "@/db/schema";
import { requireAdmin, requireAuth } from "@/lib/auth";
import { getTodayDateString, isTodayOrFuture, parseDateParts } from "@/lib/dates";
import { normalizeAndHashUrl } from "@/lib/url";

const updateSchema = z.object({
  projectId: z.number().int().positive().optional(),
  backlinkTypeId: z.number().int().positive().optional(),
  targetLinkId: z.number().int().positive().optional(),
  publishedUrl: z.string().trim().min(4).max(2048).optional(),
  publishDate: z.string().trim().optional(),
  isVisibleInReport: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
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

  const input = parsed.data;
  const nextProjectId = input.projectId ?? existing.projectId;
  const nextTypeId = input.backlinkTypeId ?? existing.backlinkTypeId;
  const nextTargetId = input.targetLinkId ?? existing.targetLinkId;
  const nextVisible = input.isVisibleInReport ?? existing.isVisibleInReport;
  const nextPublishDate = input.publishDate ?? existing.publishDate;

  if (!parseDateParts(nextPublishDate)) {
    return NextResponse.json({ error: "Invalid publishDate format" }, { status: 400 });
  }

  // Block backdating when employee changes publishDate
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

  const [[proj], [bType], [tLink]] = await Promise.all([
    db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(eq(projects.id, nextProjectId))
      .limit(1),
    db
      .select({ id: backlinkTypes.id, name: backlinkTypes.name })
      .from(backlinkTypes)
      .where(eq(backlinkTypes.id, nextTypeId))
      .limit(1),
    db
      .select({ id: targetLinks.id, url: targetLinks.url, projectId: targetLinks.projectId })
      .from(targetLinks)
      .where(
        and(eq(targetLinks.id, nextTargetId), eq(targetLinks.projectId, nextProjectId))
      )
      .limit(1),
  ]);

  if (!proj || !bType || !tLink) {
    return NextResponse.json(
      { error: "Invalid project, backlink type, or target link for project" },
      { status: 400 }
    );
  }

  const oldSnapshot: Record<string, unknown> = {
    project: existing.projectName,
    backlinkType: existing.backlinkTypeName,
    targetUrl: existing.targetUrl,
    publishedUrl: existing.publishedUrl,
    backlinkDomain: existing.backlinkDomain,
    publishDate: existing.publishDate,
    isVisibleInReport: existing.isVisibleInReport,
  };

  const newSnapshot: Record<string, unknown> = {
    project: proj.name,
    backlinkType: bType.name,
    targetUrl: tLink.url,
    publishedUrl: nextPublishedUrl,
    backlinkDomain: nextDomain,
    publishDate: nextPublishDate,
    isVisibleInReport: nextVisible,
  };

  const hasChanges = Object.keys(oldSnapshot).some(
    (k) => oldSnapshot[k] !== newSnapshot[k]
  );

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
          backlinkTypeId: nextTypeId,
          targetLinkId: nextTargetId,
          publishedUrl: nextPublishedUrl,
          publishedUrlHash: nextPublishedUrlHash,
          backlinkDomain: nextDomain,
          publishDate: nextPublishDate,
          isVisibleInReport: nextVisible,
          versionCount: nextVersion,
          updatedAt: new Date(),
          ...(urlChanged && nextPublishedUrlHash !== existing.publishedUrlHash
            ? { httpStatus: null, httpStatusCheckedAt: null, httpError: null }
            : {}),
        })
        .where(eq(backlinks.id, existing.id))
        .returning();

      return res;
    });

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
