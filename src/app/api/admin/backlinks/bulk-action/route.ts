import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { backlinkLinkTypes, backlinkTypes, backlinks, users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

const bulkActionSchema = z.object({
  backlinkIds: z.array(z.number().int().positive()).min(1).max(2000),
  action: z.enum([
    "delete",
    "show",
    "hide",
    "reassign_employee",
    "set_types",
  ]),
  employeeId: z.number().int().positive().optional(),
  backlinkTypeIds: z.array(z.number().int().positive()).min(1).optional(),
});

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = bulkActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid bulk action payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { backlinkIds, action, employeeId, backlinkTypeIds } = parsed.data;
  const ids = Array.from(new Set(backlinkIds));

  if (action === "delete") {
    const deleted = await db
      .delete(backlinks)
      .where(inArray(backlinks.id, ids))
      .returning({ id: backlinks.id });
    return NextResponse.json({ ok: true, affected: deleted.length });
  }

  if (action === "show" || action === "hide") {
    const updated = await db
      .update(backlinks)
      .set({ isVisibleInReport: action === "show", updatedAt: new Date() })
      .where(inArray(backlinks.id, ids))
      .returning({ id: backlinks.id });
    return NextResponse.json({ ok: true, affected: updated.length });
  }

  if (action === "reassign_employee") {
    if (!employeeId) {
      return NextResponse.json(
        { error: "employeeId required for reassign_employee" },
        { status: 400 }
      );
    }
    const [targetUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, employeeId))
      .limit(1);
    if (!targetUser) {
      return NextResponse.json({ error: "Target user not found" }, { status: 404 });
    }
    const updated = await db
      .update(backlinks)
      .set({ employeeId, updatedAt: new Date() })
      .where(inArray(backlinks.id, ids))
      .returning({ id: backlinks.id });
    return NextResponse.json({ ok: true, affected: updated.length });
  }

  if (action === "set_types") {
    if (!backlinkTypeIds || backlinkTypeIds.length === 0) {
      return NextResponse.json(
        { error: "backlinkTypeIds required for set_types" },
        { status: 400 }
      );
    }
    const uniqueTypeIds = Array.from(new Set(backlinkTypeIds));
    const validTypes = await db
      .select({ id: backlinkTypes.id })
      .from(backlinkTypes)
      .where(inArray(backlinkTypes.id, uniqueTypeIds));
    if (validTypes.length !== uniqueTypeIds.length) {
      return NextResponse.json({ error: "Invalid backlink type ID" }, { status: 400 });
    }

    await db.transaction(async (tx) => {
      await tx
        .update(backlinks)
        .set({ backlinkTypeId: uniqueTypeIds[0], updatedAt: new Date() })
        .where(inArray(backlinks.id, ids));

      await tx
        .delete(backlinkLinkTypes)
        .where(inArray(backlinkLinkTypes.backlinkId, ids));

      const joinRows: Array<{ backlinkId: number; backlinkTypeId: number }> = [];
      for (const bid of ids) {
        for (const tid of uniqueTypeIds) {
          joinRows.push({ backlinkId: bid, backlinkTypeId: tid });
        }
      }
      await tx.insert(backlinkLinkTypes).values(joinRows).onConflictDoNothing();
    });

    return NextResponse.json({ ok: true, affected: ids.length });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
