import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const projectId = Number(rawId);
  if (!Number.isInteger(projectId) || projectId <= 0) {
    return NextResponse.json({ error: "Invalid project ID" }, { status: 400 });
  }

  const token = crypto.randomBytes(18).toString("hex");
  const [updated] = await db
    .update(projects)
    .set({ reportToken: token })
    .where(eq(projects.id, projectId))
    .returning({ id: projects.id, reportToken: projects.reportToken });

  if (!updated) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  return NextResponse.json({
    projectId: updated.id,
    reportToken: updated.reportToken,
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const projectId = Number(rawId);
  if (!Number.isInteger(projectId) || projectId <= 0) {
    return NextResponse.json({ error: "Invalid project ID" }, { status: 400 });
  }

  const [updated] = await db
    .update(projects)
    .set({ reportToken: null })
    .where(eq(projects.id, projectId))
    .returning({ id: projects.id });

  if (!updated) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  return NextResponse.json({ projectId: updated.id, reportToken: null });
}
