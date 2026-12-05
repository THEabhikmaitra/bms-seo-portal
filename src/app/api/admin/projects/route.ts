import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { normalizeProjectDomain } from "@/lib/url";

const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(160),
  domain: z.string().trim().min(3).max(255),
  isActive: z.boolean().optional(),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const rows = await db.select().from(projects).orderBy(asc(projects.name));
  return NextResponse.json({ projects: rows });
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

  const inserted = await db
    .insert(projects)
    .values({
      name: parsed.data.name,
      domain,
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

  return NextResponse.json({ project: inserted[0] }, { status: 201 });
}
