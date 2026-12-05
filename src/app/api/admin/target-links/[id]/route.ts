import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { projects, targetLinks } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { resolveTargetUrlForProject } from "@/lib/url";

const updateSchema = z.object({
  url: z.string().trim().min(1).max(2048).optional(),
  label: z.string().trim().max(160).nullable().optional(),
  isActive: z.boolean().optional(),
  allowExternal: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid fields" }, { status: 400 });
  }

  const [existing] = await db
    .select({
      id: targetLinks.id,
      projectDomain: projects.domain,
    })
    .from(targetLinks)
    .innerJoin(projects, eq(targetLinks.projectId, projects.id))
    .where(eq(targetLinks.id, id))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Target link not found" }, { status: 404 });
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.label !== undefined) updates.label = parsed.data.label;
  if (parsed.data.isActive !== undefined) updates.isActive = parsed.data.isActive;
  if (parsed.data.url !== undefined) {
    try {
      const norm = resolveTargetUrlForProject(
        parsed.data.url,
        existing.projectDomain,
        parsed.data.allowExternal ?? false
      );
      updates.url = norm.normalizedUrl;
      updates.normalizedUrl = norm.normalizedUrl;
      updates.urlHash = norm.hash;
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Invalid URL" },
        { status: 400 }
      );
    }
  }

  try {
    const [updated] = await db
      .update(targetLinks)
      .set(updates)
      .where(eq(targetLinks.id, id))
      .returning();

    return NextResponse.json({ targetLink: updated });
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "23505") {
      return NextResponse.json(
        { error: "Target URL already exists for this project" },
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

  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  const deleted = await db
    .delete(targetLinks)
    .where(eq(targetLinks.id, id))
    .returning({ id: targetLinks.id });

  if (deleted.length === 0) {
    return NextResponse.json({ error: "Target link not found" }, { status: 404 });
  }
  return NextResponse.json({ deletedId: id });
}
