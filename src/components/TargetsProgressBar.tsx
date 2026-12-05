"use client";

import React from "react";
import { Target } from "lucide-react";
import type { TargetProgressSummary } from "@/lib/types";

interface TargetsProgressBarProps {
  summary: TargetProgressSummary | null;
}

const SHORT_CODES: Record<string, string> = {
  Daily: "D",
  "Weekly (5d)": "W",
  Monthly: "M",
  "3-Month": "3M",
  "6-Month": "6M",
};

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
      className="grid grid-cols-5 gap-1.5"
    >
      {items.map((p) => {
        const clampedWidth = Math.min(100, Math.max(0, p.percent));
        const barColor =
          p.target <= 0
            ? "bg-slate-300"
            : p.percent >= 100
            ? "bg-emerald-500"
            : p.percent >= 60
            ? "bg-blue-500"
            : "bg-amber-500";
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
              {p.target > 0 && (
                <span
                  className={`rounded px-1 text-[10px] font-bold ${
                    p.percent >= 100
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {p.percent}%
                </span>
              )}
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
