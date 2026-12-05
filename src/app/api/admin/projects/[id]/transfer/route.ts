import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  backlinks,
  projectAssignments,
  projects,
  targets,
} from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

const transferSchema = z.object({
  assignedUserIds: z.array(z.number().int().positive()),
  transferBacklinksFromUserId: z
    .union([z.number().int().positive(), z.literal("all")])
    .nullable()
    .optional(),
  transferBacklinksToUserId: z.number().int().positive().nullable().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const projectId = Number((await context.params).id);
  if (!Number.isInteger(projectId) || projectId <= 0) {
    return NextResponse.json({ error: "Invalid project ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = transferSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid transfer payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const [proj] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);

  if (!proj) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const {
    assignedUserIds,
    transferBacklinksFromUserId,
    transferBacklinksToUserId,
  } = parsed.data;

  const uniqueUserIds = Array.from(new Set(assignedUserIds));

  const res = await db.transaction(async (tx) => {
    await tx
      .delete(projectAssignments)
      .where(eq(projectAssignments.projectId, projectId));

    if (uniqueUserIds.length > 0) {
      await tx
        .insert(projectAssignments)
        .values(
          uniqueUserIds.map((uid) => ({
            projectId,
            userId: uid,
            assignedBy: auth.user.id,
          }))
        )
        .onConflictDoNothing();
    }

    let transferredBacklinksCount = 0;
    if (transferBacklinksFromUserId && transferBacklinksToUserId) {
      const conds = [eq(backlinks.projectId, projectId)];
      if (transferBacklinksFromUserId !== "all") {
        conds.push(eq(backlinks.employeeId, transferBacklinksFromUserId));
      }
      const moved = await tx
        .update(backlinks)
        .set({
          employeeId: transferBacklinksToUserId,
          updatedAt: new Date(),
        })
        .where(and(...conds))
        .returning({ id: backlinks.id });
      transferredBacklinksCount = moved.length;

      // Also reassign matching project-scoped targets if source user specified
      if (transferBacklinksFromUserId !== "all") {
        await tx
          .update(targets)
          .set({
            employeeId: transferBacklinksToUserId,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(targets.projectId, projectId),
              eq(targets.employeeId, transferBacklinksFromUserId)
            )
          );
      }
    }

    return {
      assignedCount: uniqueUserIds.length,
      transferredBacklinksCount,
    };
  });

  return NextResponse.json({ ok: true, ...res });
}
