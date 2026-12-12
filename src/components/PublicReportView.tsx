"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  Link2,
  Loader2,
  Printer,
  ShieldCheck,
} from "lucide-react";
import { GscBrandIcon } from "./BrandIcons";
import {
  getHttpStatusBadge,
  getPillClass,
  getQaStatusBadge,
  getRelBadge,
} from "@/lib/types";

interface ReportPayload {
  project: {
    name: string;
    domain: string;
    siteName: string | null;
    faviconData: string | null;
  };
  activeMonth: string;
  availableMonths: Array<{ month: string; count: number }>;
  stats: {
    totalLinks: number;
    uniqueDomains: number;
    uniqueTargets: number;
    verifiedCount: number;
    dofollowCount: number;
  };
  gscSummary?: {
    trackedKeywords: number;
    top10Count: number;
    totalClicks: number;
    totalImpressions: number;
  };
  typeBreakdown: Array<{ name: string; color: string; count: number }>;
  rows: Array<{
    id: number;
    publishDate: string;
    targetUrl: string;
    publishedUrl: string;
    backlinkDomain: string;
    domainFaviconData: string | null;
    types: Array<{ id: number; name: string; color: string }>;
    httpStatus: number | null;
    qaStatus: string;
    anchorText: string | null;
    linkRel: string | null;
  }>;
}

export function PublicReportView({
  token,
  initialMonth,
}: {
  token: string;
  initialMonth?: string;
}) {
  const [month, setMonth] = useState(initialMonth || "");
  const [data, setData] = useState<ReportPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(
    async (selectedMonth: string) => {
      setLoading(true);
      setError(null);
      try {
        const sp = new URLSearchParams();
        if (selectedMonth) sp.set("month", selectedMonth);
        const res = await fetch(
          `/api/public/report/${encodeURIComponent(token)}?${sp.toString()}`
        );
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || "Report unavailable");
          setData(null);
        } else {
          setData(json as ReportPayload);
          if (!selectedMonth && json.activeMonth) {
            setMonth(json.activeMonth);
          }
        }
      } catch {
        setError("Failed to load report");
      } finally {
        setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    void loadReport(month);
  }, [loadReport, month]);

  function downloadExport(format: "csv" | "xlsx" | "pdf") {
    const sp = new URLSearchParams({ format });
    if (month) sp.set("month", month);
    window.open(
      `/api/public/report/${encodeURIComponent(token)}?${sp.toString()}`,
      "_blank"
    );
  }

  if (loading && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-xs text-slate-600">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading Monthly Backlink Report...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-xl border border-rose-200 bg-white p-6 text-center shadow-sm">
          <div className="text-sm font-bold text-slate-900">
            Report Link Unavailable
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {error || "This report link has expired or been revoked."}
          </p>
        </div>
      </div>
    );
  }

  const verifiedPct =
    data.stats.totalLinks > 0
      ? Math.round((data.stats.verifiedCount / data.stats.totalLinks) * 100)
      : 0;
  const dofollowPct =
    data.stats.totalLinks > 0
      ? Math.round((data.stats.dofollowCount / data.stats.totalLinks) * 100)
      : 0;

  return (
    <div className="min-h-screen bg-slate-50 py-6 print:bg-white print:py-0">
      <div className="mx-auto max-w-[1280px] space-y-4 px-4">
        {/* Header Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            {data.project.faviconData ? (
              <img
                src={data.project.faviconData}
                alt=""
                className="h-9 w-9 rounded-lg border border-slate-200 object-contain p-1"
              />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-100">
                <Globe className="h-5 w-5 text-slate-500" />
              </div>
            )}
            <div>
              <h1 className="text-base font-bold text-slate-900">
                {data.project.name} — SEO Backlink Report
              </h1>
              <div className="text-xs text-slate-500">
                {data.project.domain}
                {data.project.siteName ? ` · ${data.project.siteName}` : ""}
                {" · "}
                <span className="font-semibold text-slate-700">
                  Period: {data.activeMonth === "all" ? "All Time" : data.activeMonth}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 print:hidden">
            <select
              value={month || data.activeMonth}
              onChange={(e) => setMonth(e.target.value)}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
            >
              <option value="all">All Time</option>
              {data.availableMonths.map((m) => (
                <option key={m.month} value={m.month}>
                  {m.month} ({m.count})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => downloadExport("csv")}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileText className="h-3.5 w-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => downloadExport("xlsx")}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              XLSX
            </button>
            <button
              type="button"
              onClick={() => downloadExport("pdf")}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
            >
              <Download className="h-3.5 w-3.5" />
              PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </header>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="text-[11px] font-semibold text-slate-500 uppercase">
              Backlinks Delivered
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-slate-900 tabular-nums">
                {data.stats.totalLinks}
              </span>
              <Link2 className="h-4 w-4 text-blue-600" />
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="text-[11px] font-semibold text-slate-500 uppercase">
              Referring Domains
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {data.stats.uniqueDomains}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="text-[11px] font-semibold text-slate-500 uppercase">
              Target Pages Covered
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {data.stats.uniqueTargets}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="text-[11px] font-semibold text-slate-500 uppercase">
              Verified Live
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-emerald-700 tabular-nums">
                {verifiedPct}%
              </span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span className="text-xs text-slate-500">
                ({data.stats.verifiedCount})
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="text-[11px] font-semibold text-slate-500 uppercase">
              Dofollow Ratio
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-indigo-700 tabular-nums">
                {dofollowPct}%
              </span>
              <ShieldCheck className="h-4 w-4 text-indigo-600" />
              <span className="text-xs text-slate-500">
                ({data.stats.dofollowCount})
              </span>
            </div>
          </div>
        </section>

        {/* Search & GSC Performance Banner */}
        {data.gscSummary && data.gscSummary.trackedKeywords > 0 && (
          <section className="flex flex-wrap items-center gap-4 rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-2.5 text-xs text-indigo-950 shadow-2xs">
            <span className="inline-flex items-center gap-1.5 font-bold">
              <GscBrandIcon className="h-4 w-4 shrink-0" />
              Search
            </span>
            <span className="tabular-nums">
              <strong>{data.gscSummary.top10Count}</strong>/{data.gscSummary.trackedKeywords} Top 10
            </span>
            {data.gscSummary.totalClicks > 0 && (
              <span className="tabular-nums">
                <strong>{data.gscSummary.totalClicks.toLocaleString()}</strong> Clicks
              </span>
            )}
            {data.gscSummary.totalImpressions > 0 && (
              <span className="tabular-nums">
                <strong>{data.gscSummary.totalImpressions.toLocaleString()}</strong> Views
              </span>
            )}
          </section>
        )}

        {/* Link Types Breakdown */}
        {data.typeBreakdown.length > 0 && (
          <section className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-2xs">
            <span className="mr-1 text-xs font-semibold text-slate-600">
              Mix:
            </span>
            {data.typeBreakdown.map((t) => (
              <span
                key={t.name}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getPillClass(t.color)}`}
              >
                <span>{t.name}</span>
                <span className="font-bold opacity-80">{t.count}</span>
              </span>
            ))}
          </section>
        )}

        {/* Backlinks Table */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                  <th scope="col" className="px-3 py-2.5">
                    #
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Date
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Published Backlink URL
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Domain
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Types
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Target Page
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Anchor Text
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      No visible backlinks recorded for this period.
                    </td>
                  </tr>
                ) : (
                  data.rows.map((r, idx) => {
                    const httpB = getHttpStatusBadge(r.httpStatus);
                    const qaB = getQaStatusBadge(r.qaStatus);
                    const relB = getRelBadge(r.linkRel);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 font-mono whitespace-nowrap text-slate-700">
                          {r.publishDate}
                        </td>
                        <td className="max-w-[280px] px-3 py-2">
                          <a
                            href={r.publishedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex max-w-full items-center gap-1 font-medium text-blue-700 hover:underline"
                          >
                            <span className="truncate">
                              {r.publishedUrl.replace(/^https?:\/\//, "")}
                            </span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-slate-700">
                            {r.domainFaviconData && (
                              <img
                                src={r.domainFaviconData}
                                alt=""
                                className="h-3.5 w-3.5 rounded-xs object-contain"
                              />
                            )}
                            {r.backlinkDomain}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-1">
                            {r.types.map((t) => (
                              <span
                                key={t.id}
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getPillClass(t.color)}`}
                              >
                                {t.name}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="max-w-[210px] truncate px-3 py-2 text-slate-600">
                          {r.targetUrl.replace(/^https?:\/\//, "")}
                        </td>
                        <td className="max-w-[180px] truncate px-3 py-2 text-slate-700">
                          {r.anchorText || "—"}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <span
                              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${httpB.className}`}
                            >
                              {httpB.label}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${qaB.className}`}
                            >
                              {qaB.label}
                            </span>
                            {relB && (
                              <span
                                className={`rounded border px-1 py-0.5 text-[9px] font-semibold ${relB.className}`}
                              >
                                {relB.label}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
