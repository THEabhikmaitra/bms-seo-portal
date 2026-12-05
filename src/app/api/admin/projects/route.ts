import { NextResponse } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  backlinks,
  projectAssignments,
  projects,
  users,
} from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { fetchSiteMetadata } from "@/lib/site-meta";
import { toProjectIconSrc } from "@/lib/icon-url";
import { normalizeProjectDomain } from "@/lib/url";

const createProjectSchema = z.object({
  name: z.string().trim().max(160).optional(),
  domain: z.string().trim().min(3).max(255),
  isActive: z.boolean().optional(),
  assignedUserIds: z.array(z.number().int().positive()).optional(),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const [projectRows, assignmentRows, countRows] = await Promise.all([
    db
      .select({
        id: projects.id,
        name: projects.name,
        domain: projects.domain,
        siteName: projects.siteName,
        faviconData: projects.faviconData,
        metaFetchedAt: projects.metaFetchedAt,
        isActive: projects.isActive,
        createdAt: projects.createdAt,
      })
      .from(projects)
      .orderBy(asc(projects.name)),
    db
      .select({
        projectId: projectAssignments.projectId,
        userId: users.id,
        username: users.username,
        displayName: users.displayName,
      })
      .from(projectAssignments)
      .innerJoin(users, eq(projectAssignments.userId, users.id)),
    db
      .select({
        projectId: backlinks.projectId,
        cnt: sql<number>`COUNT(*)::int`,
      })
      .from(backlinks)
      .groupBy(backlinks.projectId),
  ]);

  const assignMap = new Map<
    number,
    Array<{ id: number; username: string; displayName: string }>
  >();
  for (const a of assignmentRows) {
    const list = assignMap.get(a.projectId) ?? [];
    list.push({ id: a.userId, username: a.username, displayName: a.displayName });
    assignMap.set(a.projectId, list);
  }

  const countMap = new Map<number, number>();
  for (const c of countRows) {
    countMap.set(c.projectId, c.cnt);
  }

  return NextResponse.json({
    projects: projectRows.map((p) => ({
      ...p,
      faviconData: toProjectIconSrc(p.id, p.faviconData, p.metaFetchedAt),
      assignedUsers: assignMap.get(p.id) ?? [],
      backlinksCount: countMap.get(p.id) ?? 0,
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid project data" }, { status: 400 });
  }

  let domain: string;
  try {
    domain = normalizeProjectDomain(parsed.data.domain);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid domain" },
      { status: 400 }
    );
  }

  const meta = await fetchSiteMetadata(domain, 3500);
  const resolvedName =
    parsed.data.name?.trim() || meta.siteName || domain;

  const inserted = await db
    .insert(projects)
    .values({
      name: resolvedName.slice(0, 160),
      domain,
      siteName: meta.siteName,
      faviconUrl: meta.faviconUrl,
      faviconData: meta.faviconData,
      metaFetchedAt: new Date(),
      isActive: parsed.data.isActive ?? true,
      createdBy: auth.user.id,
    })
    .onConflictDoNothing({ target: projects.domain })
    .returning();

  if (inserted.length === 0) {
    return NextResponse.json(
      { error: "Project domain already exists" },
      { status: 409 }
    );
  }

  const proj = inserted[0];
  if (parsed.data.assignedUserIds && parsed.data.assignedUserIds.length > 0) {
    await db
      .insert(projectAssignments)
      .values(
        parsed.data.assignedUserIds.map((uid) => ({
          projectId: proj.id,
          userId: uid,
          assignedBy: auth.user.id,
        }))
      )
      .onConflictDoNothing();
  }

  return NextResponse.json({ project: proj }, { status: 201 });
}
