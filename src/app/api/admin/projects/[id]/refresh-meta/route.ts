import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { enrichProjectMetadata } from "@/lib/site-meta";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid project ID" }, { status: 400 });
  }

  const [proj] = await db
    .select({ id: projects.id, domain: projects.domain })
    .from(projects)
    .where(eq(projects.id, id))
    .limit(1);

  if (!proj) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const meta = await enrichProjectMetadata(proj.id, proj.domain);
  return NextResponse.json({ ok: true, meta });
}
