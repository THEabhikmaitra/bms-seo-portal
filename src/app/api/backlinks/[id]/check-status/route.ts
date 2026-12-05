import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { backlinks } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { checkAndPersistSingleBacklink } from "@/lib/http-checker";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid backlink ID" }, { status: 400 });
  }

  const [row] = await db
    .select({ id: backlinks.id, employeeId: backlinks.employeeId })
    .from(backlinks)
    .where(eq(backlinks.id, id))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "Backlink not found" }, { status: 404 });
  }

  if (auth.user.role === "employee" && row.employeeId !== auth.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const res = await checkAndPersistSingleBacklink(id);
  return NextResponse.json(res);
}
