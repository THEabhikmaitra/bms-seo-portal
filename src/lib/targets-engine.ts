import { and, asc, eq, gte, isNull, lte, or, sql, SQL } from "drizzle-orm";
import { db } from "@/db";
import { backlinks, targets, users } from "@/db/schema";
import { SessionUser } from "./auth";
import { getTargetPeriodWindows, getTodayDateString } from "./dates";
import { resolveScopedTargetRules } from "./targets-rules";
import type { UserTargetPeriodCell, UserTargetProgressItem } from "./types";

export interface TargetScopeFilter {
  employeeId?: number | null;
  projectId?: number | null;
  backlinkTypeId?: number | null;
  domain?: string | null;
  targetLinkId?: number | null;
  referenceDate?: string | null;
}

export interface PeriodProgress {
  label: string;
  startDate: string;
  endDate: string;
  workingDays: number;
  target: number;
  actual: number;
  percent: number;
}

function calcPercent(actual: number, target: number): number {
  if (target <= 0) return actual > 0 ? 100 : 0;
  return Math.min(999, Math.round((actual / target) * 100));
}

export async function computeTargetProgress(
  session: SessionUser,
  scope: TargetScopeFilter
) {
  const effectiveEmployeeId =
    session.role === "employee" ? session.id : scope.employeeId ?? null;

  const canSeeAllUsers =
    session.role === "admin" || session.permissions?.rankingScope === "full";

  const refDate = scope.referenceDate || getTodayDateString();
  const windows = getTargetPeriodWindows(refDate);

  const ruleConds: SQL[] = [];
  if (scope.projectId) {
    ruleConds.push(
      or(eq(targets.projectId, scope.projectId), isNull(targets.projectId))!
    );
  }
  if (scope.backlinkTypeId) {
    ruleConds.push(
      or(
        eq(targets.backlinkTypeId, scope.backlinkTypeId),
        isNull(targets.backlinkTypeId)
      )!
    );
  }
  if (scope.domain) {
    ruleConds.push(
      or(
        eq(targets.backlinkDomain, scope.domain.toLowerCase()),
        isNull(targets.backlinkDomain)
      )!
    );
  }
  if (scope.targetLinkId) {
    ruleConds.push(
      or(
        eq(targets.targetLinkId, scope.targetLinkId),
        isNull(targets.targetLinkId)
      )!
    );
  }

  const sharedActualConds: SQL[] = [
    gte(backlinks.publishDate, windows.sixMonth.start),
    lte(backlinks.publishDate, windows.sixMonth.end),
  ];
  if (scope.projectId) {
    sharedActualConds.push(eq(backlinks.projectId, scope.projectId));
  }
  if (scope.backlinkTypeId) {
    const typeId = scope.backlinkTypeId;
    sharedActualConds.push(
      or(
        eq(backlinks.backlinkTypeId, typeId),
        sql`EXISTS (SELECT 1 FROM backlink_link_types blt WHERE blt.backlink_id = ${backlinks.id} AND blt.backlink_type_id = ${typeId})`
      )!
    );
  }
  if (scope.domain) {
    sharedActualConds.push(
      eq(backlinks.backlinkDomain, scope.domain.toLowerCase())
    );
  }
  if (scope.targetLinkId) {
    sharedActualConds.push(eq(backlinks.targetLinkId, scope.targetLinkId));
  }

  const [allMatchingRules, userActualRows, activeUserRows] = await Promise.all([
    db
      .select()
      .from(targets)
      .where(ruleConds.length > 0 ? and(...ruleConds) : undefined),
    db
      .select({
        employeeId: backlinks.employeeId,
        daily: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.publishDate} = ${windows.daily.start})::int`,
        weekly: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.publishDate} >= ${windows.weekly.start} AND ${backlinks.publishDate} <= ${windows.weekly.end})::int`,
        monthly: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.publishDate} >= ${windows.monthly.start} AND ${backlinks.publishDate} <= ${windows.monthly.end})::int`,
        threeMonth: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.publishDate} >= ${windows.threeMonth.start} AND ${backlinks.publishDate} <= ${windows.threeMonth.end})::int`,
        sixMonth: sql<number>`COUNT(*)::int`,
      })
      .from(backlinks)
      .where(
        and(
          ...sharedActualConds,
          !canSeeAllUsers ? eq(backlinks.employeeId, session.id) : undefined
        )
      )
      .groupBy(backlinks.employeeId),
    canSeeAllUsers
      ? db
          .select({
            id: users.id,
            username: users.username,
            displayName: users.displayName,
          })
          .from(users)
          .where(eq(users.isActive, true))
          .orderBy(asc(users.displayName))
      : Promise.resolve([
          {
            id: session.id,
            username: session.username,
            displayName: session.displayName,
          },
        ]),
  ]);

  const { selectedRules, dailyTarget } = resolveScopedTargetRules(
    allMatchingRules,
    {
      employeeId: effectiveEmployeeId,
      projectId: scope.projectId,
      backlinkTypeId: scope.backlinkTypeId,
      domain: scope.domain,
      targetLinkId: scope.targetLinkId,
    }
  );

  const actualByUserId = new Map<
    number,
    {
      daily: number;
      weekly: number;
      monthly: number;
      threeMonth: number;
      sixMonth: number;
    }
  >();
  let totalDaily = 0;
  let totalWeekly = 0;
  let totalMonthly = 0;
  let totalThreeMonth = 0;
  let totalSixMonth = 0;

  for (const row of userActualRows) {
    actualByUserId.set(row.employeeId, row);
    if (!effectiveEmployeeId || row.employeeId === effectiveEmployeeId) {
      totalDaily += row.daily;
      totalWeekly += row.weekly;
      totalMonthly += row.monthly;
      totalThreeMonth += row.threeMonth;
      totalSixMonth += row.sixMonth;
    }
  }

  const makePeriod = (
    label: string,
    win: { start: string; end: string; workingDays: number },
    actual: number
  ): PeriodProgress => {
    const target = dailyTarget * win.workingDays;
    return {
      label,
      startDate: win.start,
      endDate: win.end,
      workingDays: win.workingDays,
      target,
      actual,
      percent: calcPercent(actual, target),
    };
  };

  const makeCell = (workingDays: number, uDaily: number, actual: number): UserTargetPeriodCell => {
    const target = uDaily * workingDays;
    return {
      target,
      actual,
      percent: calcPercent(actual, target),
    };
  };

  const scopedUsers = effectiveEmployeeId
    ? activeUserRows.filter((u) => u.id === effectiveEmployeeId)
    : activeUserRows;

  const byUser: UserTargetProgressItem[] = scopedUsers.map((u) => {
    const uDailyTarget = resolveScopedTargetRules(allMatchingRules, {
      employeeId: u.id,
      projectId: scope.projectId,
      backlinkTypeId: scope.backlinkTypeId,
      domain: scope.domain,
      targetLinkId: scope.targetLinkId,
    }).dailyTarget;

    const uActuals = actualByUserId.get(u.id) ?? {
      daily: 0,
      weekly: 0,
      monthly: 0,
      threeMonth: 0,
      sixMonth: 0,
    };

    return {
      userId: u.id,
      displayName: u.displayName,
      username: u.username,
      dailyTarget: uDailyTarget,
      periods: {
        daily: makeCell(windows.daily.workingDays, uDailyTarget, uActuals.daily),
        weekly: makeCell(windows.weekly.workingDays, uDailyTarget, uActuals.weekly),
        monthly: makeCell(windows.monthly.workingDays, uDailyTarget, uActuals.monthly),
        threeMonth: makeCell(windows.threeMonth.workingDays, uDailyTarget, uActuals.threeMonth),
        sixMonth: makeCell(windows.sixMonth.workingDays, uDailyTarget, uActuals.sixMonth),
      },
    };
  });

  return {
    referenceDate: windows.referenceDate,
    dailyTarget,
    rulesCount: selectedRules.length,
    periods: {
      daily: makePeriod("Daily", windows.daily, totalDaily),
      weekly: makePeriod("Weekly (5d)", windows.weekly, totalWeekly),
      monthly: makePeriod("Monthly", windows.monthly, totalMonthly),
      threeMonth: makePeriod("3-Month", windows.threeMonth, totalThreeMonth),
      sixMonth: makePeriod("6-Month", windows.sixMonth, totalSixMonth),
    },
    byUser,
  };
}
