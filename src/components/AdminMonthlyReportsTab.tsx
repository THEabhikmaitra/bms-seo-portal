"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { BacklinksTableFilterSeed } from "./AdminBacklinksTableTab";

interface MonthlyProjectRow {
  id: number;
  name: string;
  domain: string;
  siteName: string | null;
  faviconData: string | null;
  isActive: boolean;
  reportToken: string | null;
  month: string;
  totalLinks: number;
  visibleLinks: number;
  verifiedLinks: number;
  dofollowLinks: number;
  alertLinks: number;
  lostLinks: number;
  pendingLinks: number;
  uniqueDomains: number;
  lastBuiltAt: string | null;
  dailyTarget: number;
  monthlyQuota: number;
  quotaPercent: number | null;
}

interface MonthlySummary {
  month: string;
  workingDays: number;
  globalDailyQuota: number;
  activeProjects: number;
  projectsWithLinks: number;
  projectsZeroLinks: number;
  projectsWithAlerts: number;
  projectsWithToken: number;
  totalMonthLinks: number;
  totalVisibleLinks: number;
  totalAlerts: number;
}

interface AdminMonthlyReportsTabProps {
  defaultMonth: string;
  syncVersion?: number;
  shareBaseOrigin?: string | null;
  onRefreshAll?: () => void;
  onJumpToBacklinks: (filter: BacklinksTableFilterSeed) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminMonthlyReportsTab({
  defaultMonth,
  syncVersion = 0,
  shareBaseOrigin = null,
  onRefreshAll,
  onJumpToBacklinks,
  onNotify,
}: AdminMonthlyReportsTabProps) {
  const [month, setMonth] = useState(defaultMonth);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("links_desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);

  const [summary, setSummary] = useState<MonthlySummary | null>(null);
  const [rows, setRows] = useState<MonthlyProjectRow[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 100,
    totalFiltered: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [downloadHover, setDownloadHover] = useState(false);

  const loadMonthly = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({
        month,
        status,
        sort,
        page: String(page),
        pageSize: String(pageSize),
      });
      if (q.trim()) sp.set("q", q.trim());

      const res = await fetch(`/api/admin/monthly-reports?${sp.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setSummary(data.summary);
        setRows(data.projects || []);
        setPagination(data.pagination);
      } else {
        onNotify(data.error || "Failed to load monthly reports", true);
      }
    } catch {
      onNotify("Network error loading monthly reports", true);
    } finally {
      setLoading(false);
    }
  }, [month, q, status, sort, page, pageSize, onNotify]);

  useEffect(() => {
    void loadMonthly();
  }, [loadMonthly, syncVersion]);

  async function handleGenerateAllTokens() {
    setBusyAction(true);
    try {
      const res = await fetch("/api/admin/monthly-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_tokens" }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || "Token generation failed", true);
      } else {
        onNotify(`Generated share report links for ${data.updated ?? 0} project(s)`);
        void loadMonthly();
        onRefreshAll?.();
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function handleVerifyMonthBatch() {
    setBusyAction(true);
    try {
      const res = await fetch("/api/admin/monthly-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify_month_qa", month, limit: 50 }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || "QA check batch failed", true);
      } else {
        onNotify(`Verified HTML/HTTP status on ${data.checkedCount ?? 0} link(s)`);
        void loadMonthly();
        onRefreshAll?.();
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function handleProjectToken(projectId: number) {
    const res = await fetch(`/api/admin/projects/${projectId}/report-token`, {
      method: "POST",
    });
    if (res.ok) {
      const d = (await res.json()) as { reportToken: string };
      setRows((prev) =>
        prev.map((r) =>
          r.id === projectId ? { ...r, reportToken: d.reportToken } : r
        )
      );
      onNotify("Share link generated / rotated");
    }
  }

  function buildSafeReportPath(token: string | null): string | null {
    if (!token || !/^[a-fA-F0-9]{16,64}$/.test(token)) return null;
    const safeMonth = /^\d{4}-\d{2}$/.test(month) ? month : "";
    return `/report/${encodeURIComponent(token)}${safeMonth ? `?month=${encodeURIComponent(safeMonth)}` : ""}`;
  }

  function copyShareLink(row: MonthlyProjectRow) {
    const path = buildSafeReportPath(row.reportToken);
    if (!path) return;
    const base =
      (shareBaseOrigin && shareBaseOrigin.trim().replace(/\/+$/, "")) ||
      window.location.origin;
    const url = `${base}${path}`;
    void navigator.clipboard.writeText(url);
    setCopiedId(row.id);
    setTimeout(() => setCopiedId((prev) => (prev === row.id ? null : prev)), 1800);
  }

  function exportRollup(format: "csv" | "xlsx" | "pdf") {
    const sp = new URLSearchParams({ month, status, sort, format });
    if (q.trim()) sp.set("q", q.trim());
    window.open(`/api/admin/monthly-reports?${sp.toString()}`, "_blank");
  }

  function exportSingleProject(projectId: number, format: "csv" | "xlsx" | "pdf") {
    const sp = new URLSearchParams({
      format,
      projectId: String(projectId),
      preset: "month",
      month,
    });
    window.open(`/api/export?${sp.toString()}`, "_blank");
  }

  return (
    <div className="space-y-3">
      {/* Executive Monthly Rollup Cards (optimized for 1000+ projects) */}
      {summary && (
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">
              Active Projects
            </div>
            <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {summary.activeProjects}
            </div>
            <div className="text-[10px] text-slate-400">
              {summary.workingDays} workdays
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">
              Covered This Month
            </div>
            <div className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
              {summary.projectsWithLinks}
            </div>
            <div className="text-[10px] text-amber-700">
              {summary.projectsZeroLinks} zero links
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">
              Month Backlinks
            </div>
            <div className="mt-1 text-xl font-bold text-blue-700 tabular-nums">
              {summary.totalMonthLinks}
            </div>
            <div className="text-[10px] text-slate-500">
              {summary.totalVisibleLinks} visible
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">
              QA / Lost Alerts
            </div>
            <div className="mt-1 text-xl font-bold text-rose-700 tabular-nums">
              {summary.totalAlerts}
            </div>
            <div className="text-[10px] text-slate-500">
              {summary.projectsWithAlerts} projects
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">
              Share Links Ready
            </div>
            <div className="mt-1 text-xl font-bold text-indigo-700 tabular-nums">
              {summary.projectsWithToken} / {summary.activeProjects}
            </div>
          </div>

          <div className="flex flex-col justify-center gap-1.5 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
            <button
              type="button"
              disabled={busyAction}
              onClick={handleGenerateAllTokens}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <KeyRound className="h-3 w-3" />
              Gen Missing Links
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={handleVerifyMonthBatch}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
            >
              <Sparkles className="h-3 w-3" />
              QA Check 50 Links
            </button>
          </div>
        </div>
      )}

      {/* Filter & Bulk Export Bar */}
      <div className="m-0 flex flex-wrap items-center gap-1 p-0">
        <input
          type="month"
          value={month}
          onChange={(e) => {
            setMonth(e.target.value);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900"
          title="Report Month"
        />

        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search among 1000+ projects..."
            className="h-8 w-full rounded-lg border border-slate-300 bg-white pr-2.5 pl-8 text-xs text-slate-900 outline-none focus:border-blue-600"
          />
        </div>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800"
        >
          <option value="all">All Projects</option>
          <option value="ready">Ready (Visible &amp; No Alerts)</option>
          <option value="has_alerts">Has Lost / Broken Alerts</option>
          <option value="missing_links">0 Links This Month</option>
          <option value="has_links">Has Links (&gt;0)</option>
          <option value="has_token">Has Share URL</option>
          <option value="no_token">Missing Share URL</option>
        </select>

        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800"
        >
          <option value="links_desc">Built: High→Low</option>
          <option value="links_asc">Built: Low→High</option>
          <option value="alerts_desc">Alerts: High→Low</option>
          <option value="quota_pct">Quota %: High→Low</option>
          <option value="az">Project A→Z</option>
        </select>

        <button
          type="button"
          onClick={() => void loadMonthly()}
          title="Refresh"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>

        <div
          className="relative"
          onMouseEnter={() => setDownloadHover(true)}
          onMouseLeave={() => setDownloadHover(false)}
        >
          <button
            type="button"
            title="Export Master Monthly Rollup (All Projects)"
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            All Rollup
          </button>
          {downloadHover && (
            <div className="absolute top-full right-0 z-30 mt-1 flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
              <button
                type="button"
                onClick={() => exportRollup("csv")}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <FileText className="h-3.5 w-3.5 text-slate-500" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => exportRollup("xlsx")}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                XLS
              </button>
              <button
                type="button"
                onClick={() => exportRollup("pdf")}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
              >
                <FileText className="h-3.5 w-3.5" />
                PDF
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Paginated Monthly Dispatch Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                <th scope="col" className="px-3 py-2.5">
                  Project
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Built / Monthly Quota
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Visible / Domains
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Verified / Dofollow
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Alerts
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Client Share Report
                </th>
                <th scope="col" className="px-3 py-2.5 text-right">
                  Month Export
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    <Loader2 className="mr-1.5 inline h-4 w-4 animate-spin" />
                    Aggregating monthly reports...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No projects match filter.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        {row.faviconData ? (
                          <img
                            src={row.faviconData}
                            alt=""
                            className="h-4 w-4 shrink-0 rounded-xs object-contain"
                          />
                        ) : (
                          <Globe className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                        <div>
                          <div className="font-semibold text-slate-900">
                            {row.name}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {row.domain}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900">
                        <span>{row.totalLinks}</span>
                        {row.monthlyQuota > 0 && (
                          <span className="text-[11px] font-normal text-slate-500">
                            / {row.monthlyQuota} ({row.quotaPercent}%)
                          </span>
                        )}
                      </div>
                      {row.monthlyQuota > 0 && (
                        <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full ${
                              (row.quotaPercent ?? 0) >= 100
                                ? "bg-emerald-600"
                                : "bg-blue-600"
                            }`}
                            style={{
                              width: `${Math.min(100, row.quotaPercent ?? 0)}%`,
                            }}
                          />
                        </div>
                      )}
                    </td>

                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">
                        {row.visibleLinks} visible
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {row.uniqueDomains} unique domains
                      </div>
                    </td>

                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1 text-emerald-700">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span className="font-semibold">{row.verifiedLinks} OK</span>
                        {row.pendingLinks > 0 && (
                          <span className="text-[10px] text-slate-400">
                            ({row.pendingLinks} pending)
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-indigo-700">
                        {row.dofollowLinks} dofollow
                      </div>
                    </td>

                    <td className="px-3 py-2 whitespace-nowrap">
                      {row.alertLinks > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            onJumpToBacklinks({
                              projectId: String(row.id),
                              qaStatus: "alerts",
                              viewMode: "all",
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          {row.alertLinks} Alert(s)
                        </button>
                      ) : (
                        <span className="text-[11px] text-emerald-600">Clean</span>
                      )}
                    </td>

                    <td className="px-3 py-2 whitespace-nowrap">
                      {buildSafeReportPath(row.reportToken) ? (
                        <div className="inline-flex items-center gap-1">
                          <Link
                            href={buildSafeReportPath(row.reportToken)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            <ExternalLink className="h-3 w-3" />
                            View
                          </Link>
                          <button
                            type="button"
                            onClick={() => copyShareLink(row)}
                            title="Copy Client Report URL"
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {copiedId === row.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copy URL
                              </>
                            )}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleProjectToken(row.id)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Link2 className="h-3 w-3" />
                          Create Link
                        </button>
                      )}
                    </td>

                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => exportSingleProject(row.id, "csv")}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => exportSingleProject(row.id, "xlsx")}
                          className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-100"
                        >
                          XLS
                        </button>
                        <button
                          type="button"
                          onClick={() => exportSingleProject(row.id, "pdf")}
                          className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 hover:bg-rose-100"
                        >
                          PDF
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span>{pagination.totalFiltered} projects</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-7 rounded border border-slate-300 bg-white px-1.5 text-xs"
            >
              {[50, 100, 200, 500, 1000].map((s) => (
                <option key={s} value={s}>
                  {s}/pg
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="font-medium">
              {pagination.page} / {pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() =>
                setPage((p) => Math.min(pagination.totalPages, p + 1))
              }
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white disabled:opacity-40"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
