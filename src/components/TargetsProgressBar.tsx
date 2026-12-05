"use client";

import React from "react";
import { CalendarDays, Target } from "lucide-react";
import type { TargetProgressSummary } from "@/lib/types";

interface TargetsProgressBarProps {
  summary: TargetProgressSummary | null;
}

export function TargetsProgressBar({ summary }: TargetsProgressBarProps) {
  if (!summary) return null;

  const items = [
    summary.periods.daily,
    summary.periods.weekly,
    summary.periods.monthly,
    summary.periods.threeMonth,
    summary.periods.sixMonth,
  ];

  return (
    <section
      aria-label="Working-day target progress"
      className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
    >
      {items.map((p) => {
        const clampedWidth = Math.min(100, Math.max(0, p.percent));
        const barColor =
          p.target <= 0
            ? "bg-slate-400"
            : p.percent >= 100
            ? "bg-emerald-500"
            : p.percent >= 60
            ? "bg-blue-500"
            : "bg-amber-500";

        return (
          <div
            key={p.label}
            title={`${p.label}: ${p.startDate} to ${p.endDate} (${p.workingDays} Mon–Fri working days × ${summary.dailyTarget}/day)`}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-xs"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                <Target className="h-3 w-3 text-slate-400" aria-hidden="true" />
                {p.label}
              </span>
              <span
                className={`tabular-nums rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  p.percent >= 100
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {p.target > 0 ? `${p.percent}%` : "No target"}
              </span>
            </div>

            <div className="mt-1 flex items-baseline justify-between text-xs tabular-nums">
              <span className="font-bold text-slate-900">
                {p.actual}
                <span className="font-normal text-slate-400">
                  {" "}
                  / {p.target}
                </span>
              </span>
              <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400">
                <CalendarDays className="h-2.5 w-2.5" aria-hidden="true" />
                {p.workingDays}d
              </span>
            </div>

            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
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
