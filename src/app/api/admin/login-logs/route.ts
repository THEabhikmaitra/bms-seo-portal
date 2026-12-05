import { NextResponse } from "next/server";
import { and, desc, eq, ilike, SQL } from "drizzle-orm";
import { db } from "@/db";
import { loginLogs, users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const usernameFilter = searchParams.get("username")?.trim();
  const statusFilter = searchParams.get("status")?.trim();
  const limit = Math.min(500, Math.max(1, Number(searchParams.get("limit")) || 100));

  const conds: SQL[] = [];
  if (usernameFilter) {
    conds.push(ilike(loginLogs.username, `%${usernameFilter}%`));
  }
  if (statusFilter && statusFilter !== "all") {
    conds.push(eq(loginLogs.status, statusFilter));
  }

  const rows = await db
    .select({
      id: loginLogs.id,
      userId: loginLogs.userId,
      username: loginLogs.username,
      displayName: users.displayName,
      latitude: loginLogs.latitude,
      longitude: loginLogs.longitude,
      accuracy: loginLogs.accuracy,
      gpsSource: loginLogs.gpsSource,
      ipAddress: loginLogs.ipAddress,
      userAgent: loginLogs.userAgent,
      status: loginLogs.status,
      loggedInAt: loginLogs.loggedInAt,
    })
    .from(loginLogs)
    .leftJoin(users, eq(loginLogs.userId, users.id))
    .where(conds.length > 0 ? and(...conds) : undefined)
    .orderBy(desc(loginLogs.loggedInAt))
    .limit(limit);

  return NextResponse.json({ logs: rows });
}
