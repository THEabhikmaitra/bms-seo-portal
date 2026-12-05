import { and, eq, gte, isNull, lte, or, sql, SQL } from "drizzle-orm";
import { db } from "@/db";
import { backlinks, targets } from "@/db/schema";
import { getTargetPeriodWindows, getTodayDateString } from "./dates";
import { SessionUser } from "./auth";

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

export async function computeTargetProgress(
  session: SessionUser,
  scope: TargetScopeFilter
) {
  const effectiveEmployeeId =
    session.role === "employee" ? session.id : scope.employeeId ?? null;

  const refDate = scope.referenceDate || getTodayDateString();
  const windows = getTargetPeriodWindows(refDate);

  // Build rule filter conditions
  const ruleConds: SQL[] = [];
  if (effectiveEmployeeId) {
    ruleConds.push(
      or(eq(targets.employeeId, effectiveEmployeeId), isNull(targets.employeeId))!
    );
  }
  if (scope.projectId) {
    ruleConds.push(
      or(eq(targets.projectId, scope.projectId), isNull(targets.projectId))!
    );
  }
  if (scope.backlinkTypeId) {
    ruleConds.push(
      or(eq(targets.backlinkTypeId, scope.backlinkTypeId), isNull(targets.backlinkTypeId))!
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
      or(eq(targets.targetLinkId, scope.targetLinkId), isNull(targets.targetLinkId))!
    );
  }

  const allMatchingRules = await db
    .select()
    .from(targets)
    .where(ruleConds.length > 0 ? and(...ruleConds) : undefined);

  // If employee-specific rules exist, prefer them over wildcard employee rules
  let selectedRules = allMatchingRules;
  if (effectiveEmployeeId) {
    const empSpecific = allMatchingRules.filter(
      (r) => r.employeeId === effectiveEmployeeId
    );
    if (empSpecific.length > 0) {
      selectedRules = empSpecific;
    }
  }

  // Similarly prefer exact dimension matches over wildcard if specific filter is set
  const refineByDim = <T extends number | string>(
    list: typeof selectedRules,
    filterVal: T | null | undefined,
    getter: (r: (typeof selectedRules)[number]) => T | null
  ) => {
    if (!filterVal) return list;
    const exact = list.filter((r) => getter(r) === filterVal);
    return exact.length > 0 ? exact : list;
  };

  selectedRules = refineByDim(selectedRules, scope.projectId, (r) => r.projectId);
  selectedRules = refineByDim(selectedRules, scope.backlinkTypeId, (r) => r.backlinkTypeId);
  selectedRules = refineByDim(
    selectedRules,
    scope.domain?.toLowerCase() ?? null,
    (r) => r.backlinkDomain
  );
  selectedRules = refineByDim(selectedRules, scope.targetLinkId, (r) => r.targetLinkId);

  const dailyTarget = selectedRules.reduce((acc, r) => acc + r.dailyTarget, 0);

  // Query actual counts in a single scan over the 6-month window!
  const actualConds: SQL[] = [
    gte(backlinks.publishDate, windows.sixMonth.start),
    lte(backlinks.publishDate, windows.sixMonth.end),
  ];
  if (effectiveEmployeeId) {
    actualConds.push(eq(backlinks.employeeId, effectiveEmployeeId));
  }
  if (scope.projectId) {
    actualConds.push(eq(backlinks.projectId, scope.projectId));
  }
  if (scope.backlinkTypeId) {
    const typeId = scope.backlinkTypeId;
    actualConds.push(
      or(
        eq(backlinks.backlinkTypeId, typeId),
        sql`EXISTS (SELECT 1 FROM backlink_link_types blt WHERE blt.backlink_id = ${backlinks.id} AND blt.backlink_type_id = ${typeId})`
      )!
    );
  }
  if (scope.domain) {
    actualConds.push(eq(backlinks.backlinkDomain, scope.domain.toLowerCase()));
  }
  if (scope.targetLinkId) {
    actualConds.push(eq(backlinks.targetLinkId, scope.targetLinkId));
  }

  const [counts] = await db
    .select({
      daily: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.publishDate} = ${windows.daily.start})::int`,
      weekly: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.publishDate} >= ${windows.weekly.start} AND ${backlinks.publishDate} <= ${windows.weekly.end})::int`,
      monthly: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.publishDate} >= ${windows.monthly.start} AND ${backlinks.publishDate} <= ${windows.monthly.end})::int`,
      threeMonth: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.publishDate} >= ${windows.threeMonth.start} AND ${backlinks.publishDate} <= ${windows.threeMonth.end})::int`,
      sixMonth: sql<number>`COUNT(*)::int`,
    })
    .from(backlinks)
    .where(and(...actualConds));

  const makePeriod = (
    label: string,
    win: { start: string; end: string; workingDays: number },
    actual: number
  ): PeriodProgress => {
    const target = dailyTarget * win.workingDays;
    const percent =
      target <= 0 ? (actual > 0 ? 100 : 0) : Math.min(999, Math.round((actual / target) * 100));
    return {
      label,
      startDate: win.start,
      endDate: win.end,
      workingDays: win.workingDays,
      target,
      actual,
      percent,
    };
  };

  return {
    referenceDate: windows.referenceDate,
    dailyTarget,
    rulesCount: selectedRules.length,
    periods: {
      daily: makePeriod("Daily", windows.daily, counts?.daily ?? 0),
      weekly: makePeriod("Weekly (5d)", windows.weekly, counts?.weekly ?? 0),
      monthly: makePeriod("Monthly", windows.monthly, counts?.monthly ?? 0),
      threeMonth: makePeriod("3-Month", windows.threeMonth, counts?.threeMonth ?? 0),
      sixMonth: makePeriod("6-Month", windows.sixMonth, counts?.sixMonth ?? 0),
    },
  };
}
