"use client";

import React from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";

export interface CalendarDayCell {
  date: string;
  dayOfWeek: number;
  isWorkingDay: boolean;
  count: number;
  target: number;
}

interface CalendarViewProps {
  month: string;
  today: string;
  days: CalendarDayCell[];
  loading: boolean;
  onChangeMonth: (nextMonth: string) => void;
  onSelectDay: (date: string) => void;
}

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function CalendarView({
  month,
  today,
  days,
  loading,
  onChangeMonth,
  onSelectDay,
}: CalendarViewProps) {
  const firstDow = days[0]?.dayOfWeek ?? 1;
  // Convert 0=Sun..6=Sat to Mon-first offset (0=Mon..6=Sun)
  const leadingBlanks = firstDow === 0 ? 6 : firstDow - 1;

  const [y, m] = month.split("-").map(Number);
  const monthLabel = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(
    undefined,
    { month: "long", year: "numeric", timeZone: "UTC" }
  );

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-900">{monthLabel}</h2>
          {loading && (
            <Loader2
              className="h-3.5 w-3.5 animate-spin text-slate-400"
              aria-hidden="true"
            />
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(month, -1))}
            title="Previous Month"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(today.slice(0, 7))}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(month, 1))}
            title="Next Month"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">
        <div>Mon</div>
        <div>Tue</div>
        <div>Wed</div>
        <div>Thu</div>
        <div>Fri</div>
        <div className="text-slate-400">Sat</div>
        <div className="text-slate-400">Sun</div>
      </div>

      <div className="mt-1.5 grid grid-cols-7 gap-1">
        {Array.from({ length: leadingBlanks }).map((_, idx) => (
          <div
            key={`blank-${idx}`}
            className="h-20 rounded-lg bg-slate-50/50"
          />
        ))}

        {days.map((d) => {
          const dayNum = Number(d.date.slice(8, 10));
          const isToday = d.date === today;
          const pct =
            d.target > 0
              ? Math.min(100, Math.round((d.count / d.target) * 100))
              : d.count > 0
              ? 100
              : 0;
          const met = d.target > 0 && d.count >= d.target;

          return (
            <button
              key={d.date}
              type="button"
              onClick={() => onSelectDay(d.date)}
              title={`${d.date}: ${d.count} links${
                d.isWorkingDay ? ` / ${d.target} target` : " (Weekend)"
              } — click to filter table`}
              className={`flex h-20 flex-col justify-between rounded-lg border p-1.5 text-left transition hover:border-blue-400 ${
                isToday
                  ? "border-blue-600 bg-blue-50/40"
                  : d.isWorkingDay
                  ? "border-slate-200 bg-white"
                  : "border-slate-100 bg-slate-50 text-slate-400"
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`tabular-nums text-xs font-semibold ${
                    isToday ? "text-blue-700" : "text-slate-700"
                  }`}
                >
                  {dayNum}
                </span>
                {d.isWorkingDay && d.target > 0 && (
                  <span
                    className={`tabular-nums rounded px-1 py-0.5 text-[10px] font-bold ${
                      met
                        ? "bg-emerald-100 text-emerald-800"
                        : d.count > 0
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {d.count}/{d.target}
                  </span>
                )}
                {(!d.isWorkingDay || d.target === 0) && d.count > 0 && (
                  <span className="tabular-nums rounded bg-blue-100 px-1 py-0.5 text-[10px] font-bold text-blue-800">
                    {d.count}
                  </span>
                )}
              </div>

              {d.isWorkingDay && d.target > 0 ? (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${
                      met ? "bg-emerald-500" : "bg-blue-500"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              ) : (
                <span className="text-[10px] text-slate-400">
                  {d.isWorkingDay ? "No target" : "Off"}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
