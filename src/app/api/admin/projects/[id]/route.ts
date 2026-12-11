import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { normalizeProjectDomain } from "@/lib/url";
import { enrichProjectMetadata } from "@/lib/site-meta";
import { ensureModulesReady } from "@/lib/modules-db";
import { normalizeProjectGroup, parseProjectTags } from "@/lib/project-tags";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  domain: z.string().trim().min(3).max(255).optional(),
  status: z.enum(["active", "paused", "archived"]).optional(),
  isActive: z.boolean().optional(),
  groupName: z.string().trim().max(80).nullable().optional(),
  tags: z.union([z.array(z.string().max(32)), z.string().max(500)]).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  await ensureModulesReady();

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

  const updates: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.status !== undefined) {
    updates.status = parsed.data.status;
    updates.isActive = parsed.data.status === "active";
  } else if (parsed.data.isActive !== undefined) {
    updates.isActive = parsed.data.isActive;
    updates.status = parsed.data.isActive ? "active" : "archived";
  }
  if (parsed.data.groupName !== undefined) {
    updates.groupName = normalizeProjectGroup(parsed.data.groupName);
  }
  if (parsed.data.tags !== undefined) {
    updates.tags = parseProjectTags(parsed.data.tags);
  }
  if (parsed.data.domain !== undefined) {
    try {
      updates.domain = normalizeProjectDomain(parsed.data.domain);
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Invalid domain" },
        { status: 400 }
      );
    }
  }

  try {
    const [updated] = await db
      .update(projects)
      .set(updates)
      .where(eq(projects.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    if (updates.domain) {
      void enrichProjectMetadata(updated.id, updated.domain).catch(() => {});
    }
    return NextResponse.json({ project: updated });
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "23505") {
      return NextResponse.json({ error: "Domain already exists" }, { status: 409 });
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

  await ensureModulesReady();

  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  const deleted = await db
    .delete(projects)
    .where(eq(projects.id, id))
    .returning({ id: projects.id });

  if (deleted.length === 0) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }
  return NextResponse.json({ deletedId: id });
}
