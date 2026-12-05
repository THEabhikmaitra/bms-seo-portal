import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { backlinks } from "@/db/schema";
import { requireAuth } from "@/lib/auth";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid backlink ID" }, { status: 400 });
  }

  const [existing] = await db
    .select({
      id: backlinks.id,
      employeeId: backlinks.employeeId,
      isVisibleInReport: backlinks.isVisibleInReport,
    })
    .from(backlinks)
    .where(eq(backlinks.id, id))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Backlink not found" }, { status: 404 });
  }

  if (auth.user.role === "employee" && existing.employeeId !== auth.user.id) {
    return NextResponse.json(
      { error: "Forbidden: you can only toggle visibility on your own rows" },
      { status: 403 }
    );
  }

  let explicitVal: boolean | undefined;
  try {
    const body = (await request.json()) as { isVisibleInReport?: unknown };
    if (typeof body?.isVisibleInReport === "boolean") {
      explicitVal = body.isVisibleInReport;
    }
  } catch {
    // Allow empty body to toggle
  }

  const nextVal = explicitVal ?? !existing.isVisibleInReport;

  const [updated] = await db
    .update(backlinks)
    .set({ isVisibleInReport: nextVal, updatedAt: new Date() })
    .where(eq(backlinks.id, id))
    .returning({ id: backlinks.id, isVisibleInReport: backlinks.isVisibleInReport });

  return NextResponse.json({
    id: updated.id,
    isVisibleInReport: updated.isVisibleInReport,
  });
}
