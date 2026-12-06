import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { dataAuditLogs } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { ensureRbacReady } from "@/lib/rbac-server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  await ensureRbacReady();

  const { searchParams } = new URL(request.url);
  const eventType = searchParams.get("eventType");
  const limit = Math.min(300, Math.max(10, Number(searchParams.get("limit")) || 120));

  const logs = await db
    .select()
    .from(dataAuditLogs)
    .where(
      eventType && eventType !== "all"
        ? eq(dataAuditLogs.eventType, eventType)
        : undefined
    )
    .orderBy(desc(dataAuditLogs.createdAt))
    .limit(limit);

  return NextResponse.json({ logs });
}
