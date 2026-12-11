import { NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { projectAssignments, projects } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { enrichProjectMetadata } from "@/lib/site-meta";

const bulkProjectActionSchema = z.object({
  projectIds: z.array(z.number().int().positive()).min(1).max(500),
  action: z.enum([
    "activate",
    "pause",
    "archive",
    "deactivate",
    "delete",
    "assign_users",
    "refresh_meta",
  ]),
  assignedUserIds: z.array(z.number().int().positive()).optional(),
});

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = bulkProjectActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid bulk project action", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { projectIds, action, assignedUserIds } = parsed.data;
  const ids = Array.from(new Set(projectIds));

  if (
    action === "activate" ||
    action === "pause" ||
    action === "archive" ||
    action === "deactivate"
  ) {
    const nextStatus =
      action === "activate"
        ? "active"
        : action === "pause"
        ? "paused"
        : "archived";
    const updated = await db
      .update(projects)
      .set({ status: nextStatus, isActive: nextStatus === "active" })
      .where(inArray(projects.id, ids))
      .returning({ id: projects.id });
    return NextResponse.json({ ok: true, affected: updated.length });
  }

  if (action === "delete") {
    const deleted = await db
      .delete(projects)
      .where(inArray(projects.id, ids))
      .returning({ id: projects.id });
    return NextResponse.json({ ok: true, affected: deleted.length });
  }

  if (action === "assign_users") {
    const uids = Array.from(new Set(assignedUserIds ?? []));
    await db.transaction(async (tx) => {
      await tx
        .delete(projectAssignments)
        .where(inArray(projectAssignments.projectId, ids));

      if (uids.length > 0) {
        const rows: Array<{
          projectId: number;
          userId: number;
          assignedBy: number;
        }> = [];
        for (const pid of ids) {
          for (const uid of uids) {
            rows.push({
              projectId: pid,
              userId: uid,
              assignedBy: auth.user.id,
            });
          }
        }
        await tx.insert(projectAssignments).values(rows).onConflictDoNothing();
      }
    });
    return NextResponse.json({ ok: true, affected: ids.length });
  }

  if (action === "refresh_meta") {
    const rows = await db
      .select({ id: projects.id, domain: projects.domain })
      .from(projects)
      .where(inArray(projects.id, ids));
    await Promise.allSettled(
      rows.slice(0, 20).map((r) => enrichProjectMetadata(r.id, r.domain))
    );
    return NextResponse.json({ ok: true, affected: rows.length });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
