export function getAppTimezone(): string {
  return process.env.APP_TIMEZONE || "UTC";
}

export function getTodayDateString(timeZone = getAppTimezone()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

export function parseDateParts(dateStr: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function formatUtcDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, deltaDays: number): string {
  const parts = parseDateParts(dateStr);
  if (!parts) throw new Error(`Invalid date: ${dateStr}`);
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return formatUtcDate(dt);
}

export function diffDaysInclusive(startStr: string, endStr: string): number {
  const s = parseDateParts(startStr);
  const e = parseDateParts(endStr);
  if (!s || !e) return 0;
  const ms = Date.UTC(e.year, e.month - 1, e.day) - Date.UTC(s.year, s.month - 1, s.day);
  return Math.floor(ms / 86_400_000) + 1;
}

export function isTodayOrFuture(dateStr: string, timeZone = getAppTimezone()): boolean {
  if (!parseDateParts(dateStr)) return false;
  const today = getTodayDateString(timeZone);
  return dateStr >= today;
}

export function countWorkingDaysMonFri(startDateStr: string, endDateStr: string): number {
  const start = parseDateParts(startDateStr);
  const end = parseDateParts(endDateStr);
  if (!start || !end) return 0;

  let cur = Date.UTC(start.year, start.month - 1, start.day);
  const endMs = Date.UTC(end.year, end.month - 1, end.day);
  if (cur > endMs) return 0;

  let count = 0;
  while (cur <= endMs) {
    const dayOfWeek = new Date(cur).getUTCDay();
    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      count += 1;
    }
    cur += 86_400_000;
  }
  return count;
}

export function getMonthBounds(year: number, month: number): { start: string; end: string } {
  const start = formatUtcDate(new Date(Date.UTC(year, month - 1, 1)));
  const end = formatUtcDate(new Date(Date.UTC(year, month, 0)));
  return { start, end };
}

export function getWeekBoundsMonSun(dateStr: string): { start: string; end: string } {
  const parts = parseDateParts(dateStr);
  if (!parts) throw new Error(`Invalid date: ${dateStr}`);
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(dt.getTime() + diffToMon * 86_400_000);
  const sun = new Date(mon.getTime() + 6 * 86_400_000);
  return { start: formatUtcDate(mon), end: formatUtcDate(sun) };
}

export interface TargetPeriodsSummary {
  referenceDate: string;
  daily: { start: string; end: string; workingDays: number };
  weekly: { start: string; end: string; workingDays: number };
  monthly: { start: string; end: string; workingDays: number };
  threeMonth: { start: string; end: string; workingDays: number };
  sixMonth: { start: string; end: string; workingDays: number };
}

export function getTargetPeriodWindows(referenceDateStr = getTodayDateString()): TargetPeriodsSummary {
  const parts = parseDateParts(referenceDateStr) ?? parseDateParts(getTodayDateString())!;
  const week = getWeekBoundsMonSun(referenceDateStr);
  const month = getMonthBounds(parts.year, parts.month);

  const threeStartDt = new Date(Date.UTC(parts.year, parts.month - 3, 1));
  const sixStartDt = new Date(Date.UTC(parts.year, parts.month - 6, 1));
  const threeStart = formatUtcDate(threeStartDt);
  const sixStart = formatUtcDate(sixStartDt);

  return {
    referenceDate: referenceDateStr,
    daily: { start: referenceDateStr, end: referenceDateStr, workingDays: 1 },
    weekly: { start: week.start, end: week.end, workingDays: 5 },
    monthly: {
      start: month.start,
      end: month.end,
      workingDays: countWorkingDaysMonFri(month.start, month.end),
    },
    threeMonth: {
      start: threeStart,
      end: month.end,
      workingDays: countWorkingDaysMonFri(threeStart, month.end),
    },
    sixMonth: {
      start: sixStart,
      end: month.end,
      workingDays: countWorkingDaysMonFri(sixStart, month.end),
    },
  };
}

export type DatePreset =
  | "all"
  | "today"
  | "day"
  | "week"
  | "month"
  | "last_x_days"
  | "custom";

export interface ResolvedDateRange {
  startDate: string | null;
  endDate: string | null;
  prevStartDate: string | null;
  prevEndDate: string | null;
}

export function resolveDatePresetRange(params: {
  preset?: string | null;
  day?: string | null;
  week?: string | null;
  month?: string | null;
  lastDays?: number | null;
  startDate?: string | null;
  endDate?: string | null;
}): ResolvedDateRange {
  const today = getTodayDateString();
  const preset = (params.preset || "all") as DatePreset;

  let startDate: string | null = null;
  let endDate: string | null = null;

  if (preset === "today") {
    startDate = today;
    endDate = today;
  } else if (preset === "day") {
    const d = params.day && parseDateParts(params.day) ? params.day : today;
    startDate = d;
    endDate = d;
  } else if (preset === "week") {
    const ref = params.week && parseDateParts(params.week) ? params.week : today;
    const bounds = getWeekBoundsMonSun(ref);
    startDate = bounds.start;
    endDate = bounds.end;
  } else if (preset === "month") {
    const mMatch = /^(\d{4})-(\d{2})$/.exec(params.month || "");
    const parts = mMatch
      ? { year: Number(mMatch[1]), month: Number(mMatch[2]) }
      : parseDateParts(today)!;
    const bounds = getMonthBounds(parts.year, parts.month);
    startDate = bounds.start;
    endDate = bounds.end;
  } else if (preset === "last_x_days") {
    const days = Math.max(1, Math.min(365, Number(params.lastDays) || 7));
    endDate = today;
    startDate = addDays(today, -(days - 1));
  } else if (preset === "custom") {
    startDate = params.startDate && parseDateParts(params.startDate) ? params.startDate : null;
    endDate = params.endDate && parseDateParts(params.endDate) ? params.endDate : null;
    if (startDate && endDate && startDate > endDate) {
      [startDate, endDate] = [endDate, startDate];
    }
  }

  let prevStartDate: string | null = null;
  let prevEndDate: string | null = null;
  if (startDate && endDate) {
    const span = diffDaysInclusive(startDate, endDate);
    if (span > 0) {
      prevEndDate = addDays(startDate, -1);
      prevStartDate = addDays(prevEndDate, -(span - 1));
    }
  }

  return { startDate, endDate, prevStartDate, prevEndDate };
}
