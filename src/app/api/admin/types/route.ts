import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { backlinkTypes } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

const createTypeSchema = z.object({
  name: z.string().trim().min(1).max(80),
  color: z.string().trim().min(1).max(24).default("blue"),
  isActive: z.boolean().optional(),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const rows = await db
    .select()
    .from(backlinkTypes)
    .orderBy(asc(backlinkTypes.name));
  return NextResponse.json({ types: rows });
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

  const parsed = createTypeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid type data" }, { status: 400 });
  }

  const inserted = await db
    .insert(backlinkTypes)
    .values({
      name: parsed.data.name,
      color: parsed.data.color,
      isActive: parsed.data.isActive ?? true,
    })
    .onConflictDoNothing({ target: backlinkTypes.name })
    .returning();

  if (inserted.length === 0) {
    return NextResponse.json({ error: "Type already exists" }, { status: 409 });
  }

  return NextResponse.json({ type: inserted[0] }, { status: 201 });
}
