"use client";

import React, { useState } from "react";
import { CalendarDays, Target } from "lucide-react";
import type { TargetProgressSummary } from "@/lib/types";

interface TargetsProgressBarProps {
  summary: TargetProgressSummary | null;
  variant?: "grid" | "nav";
}

const SHORT_CODES: Record<string, string> = {
  Daily: "D",
  "Weekly (5d)": "W",
  Monthly: "M",
  "3-Month": "3M",
  "6-Month": "6M",
};

export function TargetsProgressBar({
  summary,
  variant = "grid",
}: TargetsProgressBarProps) {
  const [pinnedOpen, setPinnedOpen] = useState(false);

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

    return (
      <div
        className="group relative"
        onMouseLeave={() => setPinnedOpen(false)}
      >
        <button
          type="button"
          onClick={() => setPinnedOpen((v) => !v)}
          aria-expanded={pinnedOpen}
          aria-label="Targets Progress (hover to view all)"
          title={`Daily: ${daily.actual}/${daily.target} — hover for D/W/M/3M/6M targets`}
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
          className={`absolute right-0 top-full z-40 w-72 pt-1.5 ${
            pinnedOpen
              ? "block"
              : "hidden group-hover:block group-focus-within:block"
          }`}
        >
          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                <Target className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                Working-Day Targets
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                {summary.dailyTarget}/day (Mon–Fri)
              </span>
            </div>

            <div className="space-y-2">
              {items.map((p) => {
                const clamped = Math.min(100, Math.max(0, p.percent));
                const barColor =
                  p.target <= 0
                    ? "bg-slate-300"
                    : p.percent >= 100
                    ? "bg-emerald-500"
                    : p.percent >= 60
                    ? "bg-blue-500"
                    : "bg-amber-500";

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
