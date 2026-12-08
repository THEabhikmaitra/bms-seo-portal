import { NextResponse } from "next/server";
import { and, eq, gte, lte, sql, SQL } from "drizzle-orm";
import { db } from "@/db";
import { backlinks, targets, users } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { ADMIN_FULL_PERMISSIONS } from "@/lib/rbac";
import {
  countWorkingDaysMonFri,
  getMonthBounds,
  getTodayDateString,
  getWeekBoundsMonSun,
  parseDateParts,
} from "@/lib/dates";
import {
  encodeMsgpack,
  encodeRankingColumnar,
  resolveWireFormat,
  WIRE_MIME,
} from "@/lib/wire";

export async function GET(request: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const perms = auth.user.permissions ?? ADMIN_FULL_PERMISSIONS;
  if (auth.user.role === "employee" && perms.rankingScope === "off") {
    return NextResponse.json(
      { error: "Performance leaderboard is disabled for your account by Administrator." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const period = searchParams.get("period") || "month";
  const rawProjectId = Number(searchParams.get("projectId"));
  const projectId =
    Number.isInteger(rawProjectId) && rawProjectId > 0 ? rawProjectId : null;

  const today = getTodayDateString();
  const todayParts = parseDateParts(today)!;
  let startDate: string | null = null;
  let endDate: string | null = null;
  let workingDays = 1;

  if (period === "today") {
    startDate = today;
    endDate = today;
    workingDays = 1;
  } else if (period === "week") {
    const w = getWeekBoundsMonSun(today);
    startDate = w.start;
    endDate = w.end;
    workingDays = 5;
  } else if (period === "month") {
    const m = getMonthBounds(todayParts.year, todayParts.month);
    startDate = m.start;
    endDate = m.end;
    workingDays = countWorkingDaysMonFri(m.start, m.end);
  } else {
    // all time
    workingDays = 0;
  }

  const linkConds: SQL[] = [];
  if (startDate && endDate) {
    linkConds.push(gte(backlinks.publishDate, startDate));
    linkConds.push(lte(backlinks.publishDate, endDate));
  }
  if (projectId) {
    linkConds.push(eq(backlinks.projectId, projectId));
  }

  const [allUsers, aggRows, targetRows] = await Promise.all([
    db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        role: users.role,
        avatarData: users.avatarData,
      })
      .from(users)
      .where(eq(users.isActive, true)),
    db
      .select({
        employeeId: backlinks.employeeId,
        totalLinks: sql<number>`COUNT(*)::int`,
        liveLinks: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.httpStatus} >= 200 AND ${backlinks.httpStatus} < 300)::int`,
        deadLinks: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.httpStatus} >= 400 OR ${backlinks.httpStatus} = 0)::int`,
        uniqueDomains: sql<number>`COUNT(DISTINCT ${backlinks.backlinkDomain})::int`,
      })
      .from(backlinks)
      .where(linkConds.length > 0 ? and(...linkConds) : undefined)
      .groupBy(backlinks.employeeId),
    db.select().from(targets),
  ]);

  const aggMap = new Map<number, (typeof aggRows)[number]>();
  for (const r of aggRows) {
    aggMap.set(r.employeeId, r);
  }

  const globalDailyFallback = targetRows
    .filter((t) => t.employeeId === null && (!projectId || t.projectId === projectId || t.projectId === null))
    .reduce((acc, t) => acc + t.dailyTarget, 0);

  const ranked = allUsers
    .map((u) => {
      const stats = aggMap.get(u.id);
      const empSpecific = targetRows.filter(
        (t) =>
          t.employeeId === u.id &&
          (!projectId || t.projectId === projectId || t.projectId === null)
      );
      const dailyTarget =
        empSpecific.length > 0
          ? empSpecific.reduce((acc, t) => acc + t.dailyTarget, 0)
          : globalDailyFallback;

      const periodTarget = workingDays > 0 ? dailyTarget * workingDays : 0;
      const totalLinks = stats?.totalLinks ?? 0;
      const liveLinks = stats?.liveLinks ?? 0;
      const deadLinks = stats?.deadLinks ?? 0;
      const uniqueDomains = stats?.uniqueDomains ?? 0;
      const targetPercent =
        periodTarget > 0
          ? Math.min(999, Math.round((totalLinks / periodTarget) * 100))
          : 0;

      return {
        userId: u.id,
        username: u.username,
        displayName: u.displayName,
        role: u.role,
        avatarData: u.avatarData,
        totalLinks,
        liveLinks,
        deadLinks,
        uniqueDomains,
        dailyTarget,
        periodTarget,
        targetPercent,
        isMe: u.id === auth.user.id,
      };
    })
    .sort((a, b) => {
      if (b.totalLinks !== a.totalLinks) return b.totalLinks - a.totalLinks;
      if (b.liveLinks !== a.liveLinks) return b.liveLinks - a.liveLinks;
      return a.displayName.localeCompare(b.displayName);
    })
    .map((item, idx) => ({
      rank: idx + 1,
      ...item,
    }));

  const visibleRankings =
    auth.user.role === "employee" && perms.rankingScope === "self_only"
      ? ranked.filter((item) => item.isMe)
      : ranked;

  const payload = {
    period,
    startDate,
    endDate,
    workingDays,
    rankings: visibleRankings,
  };

  const format = resolveWireFormat(request);
  if (format === "columnar") {
    const bin = encodeRankingColumnar(
      visibleRankings.map((r) => ({
        userId: r.userId,
        displayName: r.displayName,
        actualCount: r.totalLinks,
        targetCount: r.periodTarget,
        verifiedCount: r.liveLinks,
      }))
    );
    return new NextResponse(Buffer.from(bin), {
      status: 200,
      headers: {
        "Content-Type": WIRE_MIME.columnar,
        "X-Wire-Format": "columnar",
      },
    });
  }
  if (format === "msgpack") {
    return new NextResponse(Buffer.from(encodeMsgpack(payload)), {
      status: 200,
      headers: {
        "Content-Type": WIRE_MIME.msgpack,
        "X-Wire-Format": "msgpack",
      },
    });
  }

  return NextResponse.json(payload);
}
