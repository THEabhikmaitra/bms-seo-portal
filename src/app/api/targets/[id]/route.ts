import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { targets } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

const updateSchema = z.object({
  dailyTarget: z.number().int().min(1).max(100_000),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid target ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid dailyTarget" }, { status: 400 });
  }

  const [updated] = await db
    .update(targets)
    .set({ dailyTarget: parsed.data.dailyTarget, updatedAt: new Date() })
    .where(eq(targets.id, id))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Target rule not found" }, { status: 404 });
  }

  return NextResponse.json({ rule: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid target ID" }, { status: 400 });
  }

  const deleted = await db
    .delete(targets)
    .where(eq(targets.id, id))
    .returning({ id: targets.id });

  if (deleted.length === 0) {
    return NextResponse.json({ error: "Target rule not found" }, { status: 404 });
  }

  return NextResponse.json({ deletedId: id });
}
