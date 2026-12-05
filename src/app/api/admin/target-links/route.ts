import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { projects, targetLinks } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { resolveTargetUrlForProject } from "@/lib/url";

const createTargetSchema = z.object({
  projectId: z.number().int().positive(),
  url: z.string().trim().min(1).max(2048),
  label: z.string().trim().max(160).nullable().optional(),
  isActive: z.boolean().optional(),
  allowExternal: z.boolean().optional(),
});

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const projectId = Number(searchParams.get("projectId"));

  const rows = await db
    .select({
      id: targetLinks.id,
      projectId: targetLinks.projectId,
      projectName: projects.name,
      projectDomain: projects.domain,
      url: targetLinks.url,
      label: targetLinks.label,
      isActive: targetLinks.isActive,
      createdAt: targetLinks.createdAt,
    })
    .from(targetLinks)
    .innerJoin(projects, eq(targetLinks.projectId, projects.id))
    .where(
      Number.isInteger(projectId) && projectId > 0
        ? eq(targetLinks.projectId, projectId)
        : undefined
    )
    .orderBy(asc(projects.name), asc(targetLinks.url));

  return NextResponse.json({ targetLinks: rows });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = createTargetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid target link" }, { status: 400 });
  }

  const [proj] = await db
    .select({ id: projects.id, domain: projects.domain })
    .from(projects)
    .where(eq(projects.id, parsed.data.projectId))
    .limit(1);

  if (!proj) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  let norm: ReturnType<typeof resolveTargetUrlForProject>;
  try {
    norm = resolveTargetUrlForProject(
      parsed.data.url,
      proj.domain,
      parsed.data.allowExternal ?? false
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid URL" },
      { status: 400 }
    );
  }

  const inserted = await db
    .insert(targetLinks)
    .values({
      projectId: parsed.data.projectId,
      url: norm.normalizedUrl,
      normalizedUrl: norm.normalizedUrl,
      urlHash: norm.hash,
      label: parsed.data.label ?? null,
      isActive: parsed.data.isActive ?? true,
      createdBy: auth.user.id,
    })
    .onConflictDoNothing({
      target: [targetLinks.projectId, targetLinks.urlHash],
    })
    .returning();

  if (inserted.length === 0) {
    return NextResponse.json(
      { error: "Target link already exists for this project" },
      { status: 409 }
    );
  }

  return NextResponse.json({ targetLink: inserted[0] }, { status: 201 });
}
