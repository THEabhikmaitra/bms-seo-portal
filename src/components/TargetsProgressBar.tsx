"use client";

import React, { useMemo, useState } from "react";
import { CalendarDays, Clock, Target, Users } from "lucide-react";
import type { TargetProgressSummary } from "@/lib/types";

interface TargetsProgressBarProps {
  summary: TargetProgressSummary | null;
  variant?: "grid" | "nav";
}

type PeriodKey = "daily" | "weekly" | "monthly" | "threeMonth" | "sixMonth";

const SHORT_CODES: Record<string, string> = {
  Daily: "D",
  "Weekly (5d)": "W",
  Monthly: "M",
  "3-Month": "3M",
  "6-Month": "6M",
};

const PERIOD_TABS: Array<{ key: PeriodKey; code: string; label: string }> = [
  { key: "daily", code: "D", label: "Daily" },
  { key: "weekly", code: "W", label: "Weekly" },
  { key: "monthly", code: "M", label: "Monthly" },
  { key: "threeMonth", code: "3M", label: "3-Month" },
  { key: "sixMonth", code: "6M", label: "6-Month" },
];

function getBarColor(target: number, percent: number): string {
  if (target <= 0) return "bg-slate-300";
  if (percent >= 100) return "bg-emerald-500";
  if (percent >= 60) return "bg-blue-500";
  return "bg-amber-500";
}

export function TargetsProgressBar({
  summary,
  variant = "grid",
}: TargetsProgressBarProps) {
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const [viewTab, setViewTab] = useState<"time" | "users">("time");
  const [periodKey, setPeriodKey] = useState<PeriodKey>("daily");

  const sortedUsers = useMemo(() => {
    const list = summary?.byUser ?? [];
    return [...list].sort((a, b) => {
      const ca = a.periods[periodKey];
      const cb = b.periods[periodKey];
      const aActive = ca.actual > 0 || ca.target > 0 ? 1 : 0;
      const bActive = cb.actual > 0 || cb.target > 0 ? 1 : 0;
      if (bActive !== aActive) return bActive - aActive;
      if (cb.actual !== ca.actual) return cb.actual - ca.actual;
      if (cb.percent !== ca.percent) return cb.percent - ca.percent;
      if (cb.target !== ca.target) return cb.target - ca.target;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [summary?.byUser, periodKey]);

  if (!summary) return null;

  const items = [
    summary.periods.daily,
    summary.periods.weekly,
    summary.periods.monthly,
    summary.periods.threeMonth,
    summary.periods.sixMonth,
  ];

  if (variant === "nav") {
    const daily = summary.periods.daily;
    const metDaily = daily.target > 0 && daily.actual >= daily.target;
    const activePeriodInfo = summary.periods[periodKey];

    return (
      <div
        className="group relative"
        onMouseLeave={() => setPinnedOpen(false)}
      >
        <button
          type="button"
          onClick={() => setPinnedOpen((v) => !v)}
          aria-expanded={pinnedOpen}
          aria-label="Targets Progress (hover to view time and user targets)"
          title={`Daily: ${daily.actual}/${daily.target} — hover for Time & User targets`}
          className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold tabular-nums transition ${
            metDaily
              ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Target className="h-3.5 w-3.5" aria-hidden="true" />
          {daily.target > 0 && (
            <span>
              {daily.actual}/{daily.target}
            </span>
          )}
        </button>

        {/* Hover / Focus / Click Popover */}
        <div
          className={`absolute right-0 top-full z-40 w-80 pt-1.5 ${
            pinnedOpen
              ? "block"
              : "hidden group-hover:block group-focus-within:block"
          }`}
        >
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 text-[11px]">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setViewTab("time");
                    setPinnedOpen(true);
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    viewTab === "time"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  Time
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewTab("users");
                    setPinnedOpen(true);
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    viewTab === "users"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Users className="h-3 w-3" aria-hidden="true" />
                  Users
                </button>
              </div>
              <span className="tabular-nums text-[10px] font-medium text-slate-500">
                {summary.dailyTarget}/d (Mon–Fri)
              </span>
            </div>

            {viewTab === "time" ? (
              <div className="space-y-2">
                {items.map((p) => {
                  const clamped = Math.min(100, Math.max(0, p.percent));
                  const barColor = getBarColor(p.target, p.percent);

                  return (
                    <div key={p.label} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2 tabular-nums">
                        <span className="font-medium text-slate-700">
                          {p.label}{" "}
                          <span className="text-[10px] text-slate-400">
                            ({p.workingDays}d)
                          </span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">
                            {p.actual}
                            <span className="font-normal text-slate-400">
                              /{p.target}
                            </span>
                          </span>
                          <span
                            className={`rounded px-1 py-0.5 text-[10px] font-bold ${
                              p.target <= 0
                                ? "bg-slate-100 text-slate-400"
                                : p.percent >= 100
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {p.target > 0 ? `${p.percent}%` : "—"}
                          </span>
                        </div>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all ${barColor}`}
                          style={{ width: `${clamped}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-1">
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
                    {PERIOD_TABS.map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        title={t.label}
                        onClick={() => {
                          setPeriodKey(t.key);
                          setPinnedOpen(true);
                        }}
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                          periodKey === t.key
                            ? "bg-slate-900 text-white"
                            : "text-slate-600 hover:bg-white"
                        }`}
                      >
                        {t.code}
                      </button>
                    ))}
                  </div>
                  <span className="tabular-nums text-[10px] text-slate-500">
                    {activePeriodInfo.label} ({activePeriodInfo.workingDays}d)
                  </span>
                </div>

                {sortedUsers.length === 0 ? (
                  <div className="py-4 text-center text-xs text-slate-400">
                    No user data
                  </div>
                ) : (
                  <div className="max-h-60 space-y-2 overflow-y-auto pr-0.5">
                    {sortedUsers.map((u) => {
                      const cell = u.periods[periodKey];
                      const clamped = Math.min(100, Math.max(0, cell.percent));
                      const barColor = getBarColor(cell.target, cell.percent);

                      return (
                        <div key={u.userId} className="space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2 tabular-nums">
                            <span
                              className="truncate font-medium text-slate-800"
                              title={`${u.displayName} (@${u.username})`}
                            >
                              {u.displayName}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="font-semibold text-slate-900">
                                {cell.actual}
                                <span className="font-normal text-slate-400">
                                  /{cell.target}
                                </span>
                              </span>
                              <span
                                className={`rounded px-1 py-0.5 text-[10px] font-bold ${
                                  cell.target <= 0
                                    ? "bg-slate-100 text-slate-400"
                                    : cell.percent >= 100
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {cell.target > 0 ? `${cell.percent}%` : "—"}
                              </span>
                            </div>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full transition-all ${barColor}`}
                              style={{ width: `${clamped}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Grid variant (used in Admin Targets tab)
  return (
    <section
      aria-label="Working-day target progress"
      className="grid grid-cols-5 gap-1.5"
    >
      {items.map((p) => {
        const clampedWidth = Math.min(100, Math.max(0, p.percent));
        const barColor = getBarColor(p.target, p.percent);
        const shortCode = SHORT_CODES[p.label] || p.label;

        return (
          <div
            key={p.label}
            title={`${p.label}: ${p.actual}/${p.target} (${p.workingDays} Mon–Fri days × ${summary.dailyTarget}/d · ${p.startDate} to ${p.endDate})`}
            className="overflow-hidden rounded-lg border border-slate-200 bg-white px-2 py-1 shadow-2xs"
          >
            <div className="flex items-center justify-between gap-1 text-[11px] tabular-nums">
              <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                <Target className="h-3 w-3 text-slate-400" aria-hidden="true" />
                {shortCode}
              </span>
              <span className="font-semibold text-slate-900">
                {p.actual}
                <span className="font-normal text-slate-400">/{p.target}</span>
              </span>
              <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400">
                <CalendarDays className="h-2.5 w-2.5" aria-hidden="true" />
                {p.workingDays}d
              </span>
            </div>
            <div className="mt-1 h-0.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all ${barColor}`}
                style={{ width: `${clampedWidth}%` }}
              />
            </div>
          </div>
        );
      })}
    </section>
  );
}
