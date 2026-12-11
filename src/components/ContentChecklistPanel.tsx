"use client";

import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Globe,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  MANUAL_CONTENT_CHECKLIST,
  type ContentAuditReport,
} from "@/lib/content-engine";

export function ContentChecklistPanel({
  audit,
  customChecklist,
  onToggleManual,
  reviewerName,
  reviewedAt,
  onSignOff,
  liveUrl,
  seoCheck,
  onChangeLiveUrl,
  onCheckLive,
  busy,
}: {
  audit: ContentAuditReport;
  customChecklist: Record<string, boolean>;
  onToggleManual: (key: string) => void;
  reviewerName?: string;
  reviewedAt?: string;
  onSignOff: () => void;
  liveUrl: string;
  seoCheck: {
    status?: number;
    titleOk?: boolean;
    h1Ok?: boolean;
    metaOk?: boolean;
    noindex?: boolean;
  } | null;
  onChangeLiveUrl: (v: string) => void;
  onCheckLive: () => void;
  busy: boolean;
}) {
  const gradeTone =
    audit.grade === "A" || audit.grade === "B"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : audit.grade === "C"
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : "border-rose-200 bg-rose-50 text-rose-800";

  return (
    <div className="space-y-3">
      {/* Top Score & Blockers Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 items-center justify-center rounded-xl border text-lg font-black ${gradeTone}`}
          >
            {audit.grade}
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <span>
                Quality Score: {audit.totalScore}/{audit.maxScore} ({audit.pct}%)
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  audit.readyToPublish
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {audit.readyToPublish ? "Publish Ready ✓" : "Checklist Pending"}
              </span>
            </div>
            {audit.blockers.length > 0 ? (
              <p className="mt-0.5 text-[11px] font-medium text-rose-700">
                Blockers: {audit.blockers.join(" · ")}
              </p>
            ) : (
              <p className="mt-0.5 text-[11px] text-slate-500">
                All mandatory release gates clear.
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={onSignOff}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          {reviewerName
            ? `Re-Sign (${reviewerName}${reviewedAt ? ` · ${reviewedAt.slice(0, 10)}` : ""})`
            : "HITL Reviewer Sign-Off"}
        </button>
      </div>

      {/* Category Breakdown Grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {audit.categories.map((cat) => (
          <div
            key={cat.category}
            className="rounded-lg border border-slate-200 bg-white p-2"
          >
            <div className="truncate text-[10px] font-semibold text-slate-500">
              {cat.category}
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-sm font-bold tabular-nums text-slate-900">
                {cat.pct}%
              </span>
              <span className="text-[10px] tabular-nums text-slate-400">
                {cat.score}/{cat.maxScore}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full ${
                  cat.pct >= 80
                    ? "bg-emerald-500"
                    : cat.pct >= 55
                    ? "bg-amber-500"
                    : "bg-rose-500"
                }`}
                style={{ width: `${cat.pct}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {/* Automated Requirements + SEO/AI/Readability Checklist */}
        <div className="rounded-xl border border-slate-200 bg-white p-2.5">
          <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-800">
            <span className="inline-flex items-center gap-1.5">
              <ClipboardCheck className="h-3.5 w-3.5 text-violet-600" />
              Automated SEO & Content Checks ({audit.checks.length})
            </span>
          </div>
          <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
            {audit.checks.map((c, idx) => (
              <div
                key={`${c.category}-${idx}`}
                className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 px-2 py-1.5 text-[11px]"
              >
                <div className="flex min-w-0 items-start gap-1.5">
                  {c.status === "PASS" ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  ) : c.status === "WARN" ? (
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                  ) : (
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800">{c.check}</div>
                    <div className="text-[10px] text-slate-500">
                      {c.category} · {c.detail}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 tabular-nums text-[10px] font-bold text-slate-600">
                  {c.score}/{c.maxScore}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Interactive Team Manual Sign-Off Checklist */}
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 bg-white p-2.5">
            <div className="mb-2 text-xs font-bold text-slate-800">
              Editorial & Requirement Sign-Off Checklist
            </div>
            <div className="space-y-1.5">
              {MANUAL_CONTENT_CHECKLIST.map((item) => {
                const checked = Boolean(customChecklist[item.key]);
                return (
                  <label
                    key={item.key}
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] transition ${
                      checked
                        ? "border-emerald-200 bg-emerald-50/50"
                        : "border-slate-100 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleManual(item.key)}
                      className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
                    />
                    <div>
                      <div className="font-semibold text-slate-800">{item.label}</div>
                      <div className="text-[10px] text-slate-500">{item.hint}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Live URL Technical QA */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Globe className="h-3.5 w-3.5 text-slate-500" />
              <input
                value={liveUrl}
                onChange={(e) => onChangeLiveUrl(e.target.value)}
                placeholder="Live published URL to verify tags..."
                className="h-7.5 min-w-[200px] flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs"
              />
              <button
                type="button"
                disabled={busy || !liveUrl.trim()}
                onClick={onCheckLive}
                className="h-7.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                Check Live Page
              </button>
            </div>

            {seoCheck && (
              <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5">
                  HTTP {seoCheck.status ?? "—"}
                </span>
                <span
                  className={`rounded px-2 py-0.5 ${
                    seoCheck.titleOk
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  Title {seoCheck.titleOk ? "✓" : "✕"}
                </span>
                <span
                  className={`rounded px-2 py-0.5 ${
                    seoCheck.h1Ok
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  H1 {seoCheck.h1Ok ? "✓" : "✕"}
                </span>
                <span
                  className={`rounded px-2 py-0.5 ${
                    seoCheck.metaOk
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  Meta {seoCheck.metaOk ? "✓" : "✕"}
                </span>
                <span
                  className={`rounded px-2 py-0.5 ${
                    !seoCheck.noindex
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {!seoCheck.noindex ? "Indexed ✓" : "NoIndex !"}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
