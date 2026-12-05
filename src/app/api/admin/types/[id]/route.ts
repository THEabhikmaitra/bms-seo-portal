import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { backlinkTypes } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  color: z.string().trim().min(1).max(24).optional(),
  isActive: z.boolean().optional(),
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

  try {
    const [updated] = await db
      .update(backlinkTypes)
      .set(parsed.data)
      .where(eq(backlinkTypes.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Type not found" }, { status: 404 });
    }
    return NextResponse.json({ type: updated });
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "23505") {
      return NextResponse.json({ error: "Type name already exists" }, { status: 409 });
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

  try {
    const deleted = await db
      .delete(backlinkTypes)
      .where(eq(backlinkTypes.id, id))
      .returning({ id: backlinkTypes.id });

    if (deleted.length === 0) {
      return NextResponse.json({ error: "Type not found" }, { status: 404 });
    }
    return NextResponse.json({ deletedId: id });
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "23503") {
      return NextResponse.json(
        { error: "Cannot delete type in use by backlinks; deactivate it instead." },
        { status: 409 }
      );
    }
    throw err;
  }
}
