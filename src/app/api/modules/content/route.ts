import { NextResponse } from "next/server";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { contentItems, projects, targetLinks } from "@/db/schema";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getAssignedProjectIdsForUser } from "@/lib/rbac-server";
import { resolveTargetUrlForProject, safeFetchPublicUrl } from "@/lib/url";

export const dynamic = "force-dynamic";

const createContentSchema = z.object({
  projectId: z.coerce.number().int().positive(),
  title: z.string().trim().min(2).max(240),
  targetKeyword: z.string().trim().min(1).max(200),
  wordCount: z.coerce.number().int().min(100).max(20000).default(1200),
  docUrl: z.string().trim().max(500).nullable().optional(),
  bodyText: z.string().max(40000).nullable().optional(),
});

const patchContentSchema = z.object({
  id: z.coerce.number().int().positive(),
  title: z.string().trim().min(2).max(240).optional(),
  targetKeyword: z.string().trim().min(1).max(200).optional(),
  stage: z.enum(["brief", "writing", "review", "qa", "published"]).optional(),
  wordCount: z.coerce.number().int().min(100).max(20000).optional(),
  docUrl: z.string().trim().max(500).nullable().optional(),
  bodyText: z.string().max(40000).nullable().optional(),
  liveUrl: z.string().trim().max(500).nullable().optional(),
  reviewNote: z.string().trim().max(400).nullable().optional(),
  checkLive: z.boolean().optional(),
});

function inspectOnPageHtml(html: string, status: number) {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const metaDesc =
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i.exec(html) ||
    /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i.exec(html);
  const noindex = /<meta[^>]+content=["'][^"']*noindex[^"']*["']/i.test(html);

  return {
    status,
    titleOk: Boolean(titleMatch?.[1]?.trim()),
    h1Ok: Boolean(h1Match?.[1]?.trim()),
    metaOk: Boolean(metaDesc?.[1]?.trim()),
    noindex,
  };
}

export async function GET(request: Request) {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const { searchParams } = new URL(request.url);
  const projectIdParam = Number(searchParams.get("projectId"));

  let allowedIds: number[] | null = null;
  if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
    allowedIds = await getAssignedProjectIdsForUser(auth.user.id);
    if (allowedIds.length === 0) {
      return NextResponse.json({ items: [], projects: [] });
    }
  }

  const projectRows = await (allowedIds
    ? db.select({ id: projects.id, name: projects.name, domain: projects.domain }).from(projects).where(inArray(projects.id, allowedIds)).orderBy(asc(projects.name))
    : db.select({ id: projects.id, name: projects.name, domain: projects.domain }).from(projects).orderBy(asc(projects.name)));

  const conds = [];
  if (allowedIds) conds.push(inArray(contentItems.projectId, allowedIds));
  if (Number.isInteger(projectIdParam) && projectIdParam > 0) {
    conds.push(eq(contentItems.projectId, projectIdParam));
  }

  const items = await db
    .select()
    .from(contentItems)
    .where(conds.length > 0 ? and(...conds) : undefined)
    .orderBy(desc(contentItems.updatedAt));

  return NextResponse.json({ items, projects: projectRows });
}

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`content-post:${auth.user.id}`, 30, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const parsed = createContentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Check project, title, and keyword." }, { status: 400 });
  }

  const d = parsed.data;
  if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
    const assigned = await getAssignedProjectIdsForUser(auth.user.id);
    if (!assigned.includes(d.projectId)) {
      return NextResponse.json({ error: "Forbidden project" }, { status: 403 });
    }
  }

  const [created] = await db
    .insert(contentItems)
    .values({
      projectId: d.projectId,
      authorUserId: auth.user.id,
      title: d.title,
      targetKeyword: d.targetKeyword,
      stage: "brief",
      wordCount: d.wordCount,
      docUrl: d.docUrl?.trim() || null,
      bodyText: d.bodyText ?? null,
    })
    .returning();

  return NextResponse.json({ item: created }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`content-patch:${auth.user.id}`, 40, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const parsed = patchContentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update" }, { status: 400 });
  }

  const d = parsed.data;
  const [existing] = await db
    .select()
    .from(contentItems)
    .where(eq(contentItems.id, d.id))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Content item not found" }, { status: 404 });
  }

  if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
    const assigned = await getAssignedProjectIdsForUser(auth.user.id);
    if (!assigned.includes(existing.projectId)) {
      return NextResponse.json({ error: "Forbidden project" }, { status: 403 });
    }
  }

  const nextLiveUrl = d.liveUrl !== undefined ? d.liveUrl?.trim() || null : existing.liveUrl;
  let nextSeoCheck = existing.seoCheck ?? null;

  if (d.checkLive && nextLiveUrl) {
    try {
      const res = await safeFetchPublicUrl(nextLiveUrl, { timeoutMs: 8000 });
      const html = (await res.text()).slice(0, 262_144);
      nextSeoCheck = inspectOnPageHtml(html, res.status);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Fetch failed";
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  const nextStage = d.stage ?? existing.stage;
  if (nextStage === "published" && nextLiveUrl) {
    const [proj] = await db
      .select({ domain: projects.domain })
      .from(projects)
      .where(eq(projects.id, existing.projectId))
      .limit(1);
    if (proj) {
      try {
        const resolved = resolveTargetUrlForProject(nextLiveUrl, proj.domain, true);
        await db
          .insert(targetLinks)
          .values({
            projectId: existing.projectId,
            url: nextLiveUrl,
            normalizedUrl: resolved.normalizedUrl,
            urlHash: resolved.hash,
            label: (d.title ?? existing.title).slice(0, 160),
            createdBy: auth.user.id,
          })
          .onConflictDoNothing();
      } catch {
        // Invalid URL skips auto target registration cleanly
      }
    }
  }

  const [updated] = await db
    .update(contentItems)
    .set({
      title: d.title ?? existing.title,
      targetKeyword: d.targetKeyword ?? existing.targetKeyword,
      stage: nextStage,
      wordCount: d.wordCount ?? existing.wordCount,
      docUrl: d.docUrl !== undefined ? d.docUrl?.trim() || null : existing.docUrl,
      bodyText: d.bodyText !== undefined ? d.bodyText : existing.bodyText,
      liveUrl: nextLiveUrl,
      seoCheck: nextSeoCheck,
      reviewNote:
        d.reviewNote !== undefined ? d.reviewNote?.trim() || null : existing.reviewNote,
      reviewerUserId:
        d.stage === "published" || d.stage === "qa"
          ? auth.user.id
          : existing.reviewerUserId,
      updatedAt: new Date(),
    })
    .where(eq(contentItems.id, d.id))
    .returning();

  return NextResponse.json({ item: updated });
}

export async function DELETE(request: Request) {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  const [deleted] = await db
    .delete(contentItems)
    .where(eq(contentItems.id, id))
    .returning({ id: contentItems.id });

  if (!deleted) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ deletedId: deleted.id });
}
