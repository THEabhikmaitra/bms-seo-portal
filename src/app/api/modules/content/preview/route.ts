import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { contentItems, projects } from "@/db/schema";
import { buildExportHtml, normalizeSeoBundle } from "@/lib/content-engine";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { getAssignedProjectIdsForUser } from "@/lib/rbac-server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid preview ID" }, { status: 400 });
  }

  const [item] = await db
    .select()
    .from(contentItems)
    .where(eq(contentItems.id, id))
    .limit(1);

  if (!item) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }

  if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
    const assigned = await getAssignedProjectIdsForUser(auth.user.id);
    if (!assigned.includes(item.projectId)) {
      return NextResponse.json({ error: "Forbidden project" }, { status: 403 });
    }
  }

  const [proj] = await db
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, item.projectId))
    .limit(1);

  const bundle = normalizeSeoBundle(item.seoBundleJson);
  const html = buildExportHtml({
    title: item.title,
    metaTitle: bundle.metaTitle,
    metaDesc: bundle.metaDesc,
    tldrAnswer: bundle.tldrAnswer,
    bodyText: item.bodyText,
    faqs: bundle.faqs,
    jsonLd: bundle.jsonLd,
    authorName: bundle.authorName,
    reviewerName: bundle.reviewerName,
    projectName: proj?.name,
  });

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:;",
    },
  });
}
