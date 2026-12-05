import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { backlinkVersions, backlinks, users } from "@/db/schema";
import { requireAuth } from "@/lib/auth";

export async function GET(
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

  const versions = await db
    .select({
      id: backlinkVersions.id,
      versionNumber: backlinkVersions.versionNumber,
      oldData: backlinkVersions.oldData,
      newData: backlinkVersions.newData,
      editedAt: backlinkVersions.editedAt,
      editedById: backlinkVersions.editedBy,
      editedByName: users.displayName,
      editedByUsername: users.username,
    })
    .from(backlinkVersions)
    .innerJoin(users, eq(backlinkVersions.editedBy, users.id))
    .where(eq(backlinkVersions.backlinkId, id))
    .orderBy(desc(backlinkVersions.versionNumber));

  return NextResponse.json({ versions });
}
