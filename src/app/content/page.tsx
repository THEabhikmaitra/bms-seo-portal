import { and, asc, desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { contentItems, projects } from "@/db/schema";
import { requireModuleSession } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { getAssignedProjectIdsForUser } from "@/lib/rbac-server";
import {
  ContentWorkspace,
  type ContentItemRow,
  type ContentStage,
} from "@/components/ContentWorkspace";

export const dynamic = "force-dynamic";

export default async function ContentPage() {
  const user = await requireModuleSession("canViewContent");
  await ensureModulesReady();

  let allowedIds: number[] | null = null;
  if (user.role === "employee" && user.permissions?.strictProjectIsolation) {
    allowedIds = await getAssignedProjectIdsForUser(user.id);
  }

  const [projectRows, rows] = await Promise.all([
    allowedIds && allowedIds.length === 0
      ? Promise.resolve([])
      : allowedIds
      ? db
          .select({ id: projects.id, name: projects.name, domain: projects.domain })
          .from(projects)
          .where(inArray(projects.id, allowedIds))
          .orderBy(asc(projects.name))
      : db
          .select({ id: projects.id, name: projects.name, domain: projects.domain })
          .from(projects)
          .orderBy(asc(projects.name)),
    allowedIds && allowedIds.length === 0
      ? Promise.resolve([])
      : db
          .select()
          .from(contentItems)
          .where(allowedIds ? and(inArray(contentItems.projectId, allowedIds)) : undefined)
          .orderBy(desc(contentItems.updatedAt)),
  ]);

  const initialItems: ContentItemRow[] = rows.map((r) => ({
    id: r.id,
    projectId: r.projectId,
    title: r.title,
    targetKeyword: r.targetKeyword,
    stage: (r.stage as ContentStage) || "brief",
    wordCount: r.wordCount,
    docUrl: r.docUrl,
    bodyText: r.bodyText,
    liveUrl: r.liveUrl,
    seoCheck: r.seoCheck ?? null,
    reviewNote: r.reviewNote,
  }));

  return (
    <ContentWorkspace
      user={user}
      initialItems={initialItems}
      projects={projectRows}
    />
  );
}
