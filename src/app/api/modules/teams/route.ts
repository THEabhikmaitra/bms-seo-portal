import { NextResponse } from "next/server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  projectAssignments,
  projectProfiles,
  targets,
  users,
} from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { ensureModulesReady } from "@/lib/modules-db";

export const dynamic = "force-dynamic";

const teamActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set_daily_target"),
    userId: z.coerce.number().int().positive(),
    dailyTarget: z.coerce.number().int().min(1).max(500),
  }),
  z.object({
    action: z.literal("reassign_project"),
    fromUserId: z.coerce.number().int().positive(),
    toUserId: z.coerce.number().int().positive(),
    projectId: z.coerce.number().int().positive().optional(),
  }),
]);

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const parsed = teamActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid team action" }, { status: 400 });
  }

  const d = parsed.data;

  if (d.action === "set_daily_target") {
    const [targetUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, d.userId))
      .limit(1);
    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const [existing] = await db
      .select({ id: targets.id })
      .from(targets)
      .where(
        and(
          eq(targets.employeeId, d.userId),
          isNull(targets.projectId),
          isNull(targets.backlinkTypeId),
          isNull(targets.backlinkDomain),
          isNull(targets.targetLinkId)
        )
      )
      .limit(1);

    if (existing) {
      await db
        .update(targets)
        .set({ dailyTarget: d.dailyTarget, updatedAt: new Date() })
        .where(eq(targets.id, existing.id));
    } else {
      await db.insert(targets).values({
        employeeId: d.userId,
        projectId: null,
        backlinkTypeId: null,
        backlinkDomain: null,
        targetLinkId: null,
        dailyTarget: d.dailyTarget,
      });
    }
    return NextResponse.json({ ok: true, dailyTarget: d.dailyTarget });
  }

  // reassign_project (single project or all projects from absent member)
  if (d.fromUserId === d.toUserId) {
    return NextResponse.json({ error: "Select a different target member" }, { status: 400 });
  }

  const [destUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, d.toUserId))
    .limit(1);
  if (!destUser) {
    return NextResponse.json({ error: "Destination user not found" }, { status: 404 });
  }

  let reassignedCount = 0;
  await db.transaction(async (tx) => {
    const leadCond = d.projectId
      ? and(eq(projectProfiles.leadUserId, d.fromUserId), eq(projectProfiles.projectId, d.projectId))
      : eq(projectProfiles.leadUserId, d.fromUserId);

    const movedLeads = await tx
      .update(projectProfiles)
      .set({ leadUserId: d.toUserId, updatedAt: new Date() })
      .where(leadCond)
      .returning({ projectId: projectProfiles.projectId });
    reassignedCount += movedLeads.length;

    const assignCond = d.projectId
      ? and(eq(projectAssignments.userId, d.fromUserId), eq(projectAssignments.projectId, d.projectId))
      : eq(projectAssignments.userId, d.fromUserId);

    const oldAssigns = await tx
      .select({ id: projectAssignments.id, projectId: projectAssignments.projectId })
      .from(projectAssignments)
      .where(assignCond);

    if (oldAssigns.length > 0) {
      const pids = oldAssigns.map((a) => a.projectId);
      await tx
        .delete(projectAssignments)
        .where(inArray(projectAssignments.id, oldAssigns.map((a) => a.id)));
      await tx
        .insert(projectAssignments)
        .values(
          pids.map((pid) => ({
            projectId: pid,
            userId: d.toUserId,
            assignedBy: auth.user.id,
          }))
        )
        .onConflictDoNothing();
      reassignedCount += pids.length;
    }
  });

  return NextResponse.json({ ok: true, reassignedCount });
}
