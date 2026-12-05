"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Download,
  FilterX,
  GitCompareArrows,
  Link2,
  LogOut,
  Search,
  ShieldCheck,
  Table2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { SortColumn, SortMode } from "@/lib/backlinks-query";
import type {
  BacklinkRow,
  MetaPayload,
  SessionUser,
  TargetProgressSummary,
} from "@/lib/types";
import { BacklinksTable } from "./BacklinksTable";
import { BulkImportModal } from "./BulkImportModal";
import { CalendarDayCell, CalendarView } from "./CalendarView";
import { DiffHistoryModal } from "./DiffHistoryModal";
import { EditBacklinkModal } from "./EditBacklinkModal";
import { QuickAddBar } from "./QuickAddBar";
import { TargetsProgressBar } from "./TargetsProgressBar";

interface PortalShellProps {
  user: SessionUser;
  initialToday: string;
}

interface ComparisonData {
  previousCount: number;
  deltaPercent: number | null;
  prevStartDate: string;
  prevEndDate: string;
}

export function PortalShell({ user, initialToday }: PortalShellProps) {
  const router = useRouter();
  const [meta, setMeta] = useState<MetaPayload>({
    today: initialToday,
    projects: [],
    backlinkTypes: [],
    targetLinks: [],
    employees: [],
    domains: [],
  });

  const [viewMode, setViewMode] = useState<"table" | "calendar">("table");
  const [calendarMonth, setCalendarMonth] = useState(initialToday.slice(0, 7));
  const [calendarDays, setCalendarDays] = useState<CalendarDayCell[]>([]);
  const [calendarLoading, setCalendarLoading] = useState(false);

  // Filters
  const [projectId, setProjectId] = useState<string>("");
  const [employeeId, setEmployeeId] = useState<string>("");
  const [backlinkTypeId, setBacklinkTypeId] = useState<string>("");
  const [domain, setDomain] = useState<string>("");
  const [httpStatusGroup, setHttpStatusGroup] = useState<string>("all");
  const [q, setQ] = useState<string>("");

  const [preset, setPreset] = useState<string>("all");
  const [dayDate, setDayDate] = useState<string>(initialToday);
  const [weekDate, setWeekDate] = useState<string>(initialToday);
  const [monthStr, setMonthStr] = useState<string>(initialToday.slice(0, 7));
  const [lastDays, setLastDays] = useState<string>("7");
  const [startDate, setStartDate] = useState<string>(initialToday);
  const [endDate, setEndDate] = useState<string>(initialToday);
  const [compare, setCompare] = useState<boolean>(false);

  // Sort & Pagination
  const [sortMode, setSortMode] = useState<SortMode>("newest");
  const [sortCol, setSortCol] = useState<SortColumn>("publish_date");
  const [page, setPage] = useState<number>(1);
  const [nextCursor, setNextCursor] = useState<{ date: string; id: number } | null>(
    null
  );

  // Data
  const [rows, setRows] = useState<BacklinkRow[]>([]);
  const [tableLoading, setTableLoading] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const [filteredCount, setFilteredCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [comparison, setComparison] = useState<ComparisonData | null>(null);
  const [targetSummary, setTargetSummary] = useState<TargetProgressSummary | null>(
    null
  );

  // Modals
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<BacklinkRow | null>(null);
  const [diffBacklinkId, setDiffBacklinkId] = useState<number | null>(null);

  const loadMeta = useCallback(async () => {
    const res = await fetch("/api/meta");
    if (res.status === 401) {
      router.replace("/login");
      return;
    }
    if (res.ok) {
      const data = (await res.json()) as MetaPayload;
      setMeta(data);
    }
  }, [router]);

  const buildFilterQuery = useCallback(
    (overrides?: {
      targetPage?: number;
      useCursor?: boolean;
      format?: string;
    }) => {
      const sp = new URLSearchParams();
      if (projectId) sp.set("projectId", projectId);
      if (employeeId && user.role === "admin") sp.set("employeeId", employeeId);
      if (backlinkTypeId) sp.set("backlinkTypeId", backlinkTypeId);
      if (domain) sp.set("domain", domain);
      if (httpStatusGroup !== "all") sp.set("httpStatusGroup", httpStatusGroup);
      if (q.trim()) sp.set("q", q.trim());

      sp.set("preset", preset);
      if (preset === "day") sp.set("day", dayDate);
      if (preset === "week") sp.set("week", weekDate);
      if (preset === "month") sp.set("month", monthStr);
      if (preset === "last_x_days") sp.set("lastDays", lastDays);
      if (preset === "custom") {
        if (startDate) sp.set("startDate", startDate);
        if (endDate) sp.set("endDate", endDate);
      }

      if (compare) sp.set("compare", "true");
      sp.set("sortMode", sortMode);
      sp.set("sortCol", sortCol);

      const targetPage = overrides?.targetPage ?? page;
      sp.set("page", String(targetPage));

      if (
        overrides?.useCursor &&
        nextCursor &&
        (sortMode === "newest" || sortMode === "oldest")
      ) {
        sp.set("cursorDate", nextCursor.date);
        sp.set("cursorId", String(nextCursor.id));
      }

      if (overrides?.format) sp.set("format", overrides.format);
      return sp.toString();
    },
    [
      projectId,
      employeeId,
      user.role,
      backlinkTypeId,
      domain,
      httpStatusGroup,
      q,
      preset,
      dayDate,
      weekDate,
      monthStr,
      lastDays,
      startDate,
      endDate,
      compare,
      sortMode,
      sortCol,
      page,
      nextCursor,
    ]
  );

  const loadBacklinks = useCallback(
    async (opts?: { targetPage?: number; useCursor?: boolean }) => {
      setTableLoading(true);
      try {
        const qs = buildFilterQuery({
          targetPage: opts?.targetPage ?? page,
          useCursor: opts?.useCursor,
        });
        const res = await fetch(`/api/backlinks?${qs}`);
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          rows: BacklinkRow[];
          pagination: {
            page: number;
            totalCount: number;
            filteredCount: number;
            totalPages: number;
            nextCursor: { date: string; id: number } | null;
          };
          comparison: ComparisonData | null;
        };
        setRows(data.rows);
        setTotalCount(data.pagination.totalCount);
        setFilteredCount(data.pagination.filteredCount);
        setTotalPages(data.pagination.totalPages);
        setNextCursor(data.pagination.nextCursor);
        setComparison(data.comparison);
      } finally {
        setTableLoading(false);
      }
    },
    [buildFilterQuery, page, router]
  );

  const loadTargets = useCallback(async () => {
    const sp = new URLSearchParams();
    if (projectId) sp.set("projectId", projectId);
    if (employeeId && user.role === "admin") sp.set("employeeId", employeeId);
    if (backlinkTypeId) sp.set("backlinkTypeId", backlinkTypeId);
    if (domain) sp.set("domain", domain);

    const res = await fetch(`/api/targets?${sp.toString()}`);
    if (res.ok) {
      const data = (await res.json()) as { progress: TargetProgressSummary };
      setTargetSummary(data.progress);
    }
  }, [projectId, employeeId, user.role, backlinkTypeId, domain]);

  const loadCalendar = useCallback(async () => {
    setCalendarLoading(true);
    try {
      const sp = new URLSearchParams();
      sp.set("month", calendarMonth);
      if (projectId) sp.set("projectId", projectId);
      if (employeeId && user.role === "admin") sp.set("employeeId", employeeId);
      if (backlinkTypeId) sp.set("backlinkTypeId", backlinkTypeId);
      if (domain) sp.set("domain", domain);
      if (httpStatusGroup !== "all") sp.set("httpStatusGroup", httpStatusGroup);
      if (q.trim()) sp.set("q", q.trim());

      const res = await fetch(`/api/backlinks/calendar?${sp.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as {
          days: CalendarDayCell[];
          targetProgress: TargetProgressSummary;
        };
        setCalendarDays(data.days);
        setTargetSummary(data.targetProgress);
      }
    } finally {
      setCalendarLoading(false);
    }
  }, [
    calendarMonth,
    projectId,
    employeeId,
    user.role,
    backlinkTypeId,
    domain,
    httpStatusGroup,
    q,
  ]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    void loadBacklinks({ targetPage: page, useCursor: false });
  }, [
    projectId,
    employeeId,
    backlinkTypeId,
    domain,
    httpStatusGroup,
    q,
    preset,
    dayDate,
    weekDate,
    monthStr,
    lastDays,
    startDate,
    endDate,
    compare,
    sortMode,
    sortCol,
    page,
  ]);

  useEffect(() => {
    void loadTargets();
  }, [loadTargets]);

  useEffect(() => {
    if (viewMode === "calendar") {
      void loadCalendar();
    }
  }, [viewMode, loadCalendar]);

  const refreshAll = () => {
    void loadMeta();
    void loadBacklinks({ targetPage: page });
    void loadTargets();
    if (viewMode === "calendar") void loadCalendar();
  };

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  async function handleToggleVisibility(row: BacklinkRow) {
    const res = await fetch(`/api/backlinks/${row.id}/visibility`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isVisibleInReport: !row.isVisibleInReport }),
    });
    if (res.ok) {
      const data = (await res.json()) as { isVisibleInReport: boolean };
      setRows((prev) =>
        prev.map((item) =>
          item.id === row.id
            ? { ...item, isVisibleInReport: data.isVisibleInReport }
            : item
        )
      );
    }
  }

  async function handleCheckStatus(row: BacklinkRow) {
    const res = await fetch(`/api/backlinks/${row.id}/check-status`, {
      method: "POST",
    });
    if (res.ok) {
      const data = (await res.json()) as {
        httpStatus: number;
        httpError: string | null;
        checkedAt: string;
      };
      setRows((prev) =>
        prev.map((item) =>
          item.id === row.id
            ? {
                ...item,
                httpStatus: data.httpStatus,
                httpError: data.httpError,
                httpStatusCheckedAt: data.checkedAt,
              }
            : item
        )
      );
    }
  }

  async function handleDelete(row: BacklinkRow) {
    const res = await fetch(`/api/backlinks/${row.id}`, { method: "DELETE" });
    if (res.ok) {
      refreshAll();
    }
  }

  function resetFilters() {
    setProjectId("");
    setEmployeeId("");
    setBacklinkTypeId("");
    setDomain("");
    setHttpStatusGroup("all");
    setQ("");
    setPreset("all");
    setCompare(false);
    setPage(1);
  }

  function triggerExport(format: "csv" | "xlsx" | "pdf") {
    const qs = buildFilterQuery({ format });
    window.location.href = `/api/export?${qs}`;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Compact Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Link2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-sm font-bold leading-tight text-slate-900">
                BMS SEO Portal
              </h1>
              <p className="text-[11px] text-slate-500">
                {user.displayName} (@{user.username}) ·{" "}
                <span className="font-semibold uppercase">{user.role}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* View Switch */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                title="Data Table View"
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                  viewMode === "table"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode("calendar")}
                title="Monthly Calendar vs Targets"
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                  viewMode === "calendar"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                Calendar
              </button>
            </div>

            {user.role === "admin" && (
              <Link
                href="/admin"
                title="Admin E2E Panel"
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Admin
              </Link>
            )}

            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-3 p-3 sm:p-5">
        {/* Working-Day Targets Strip */}
        <TargetsProgressBar summary={targetSummary} />

        {/* Single Add + Bulk Trigger */}
        <QuickAddBar
          meta={meta}
          onAdded={refreshAll}
          onOpenBulk={() => setBulkOpen(true)}
        />

        {/* Filters, Live Counts, Compare & Export */}
        <search>
          <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="tabular-nums rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
                  Total: {totalCount}
                </span>
                <span className="tabular-nums rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-700">
                  Filtered: {filteredCount}
                </span>

                <button
                  type="button"
                  disabled={preset === "all"}
                  onClick={() => setCompare((v) => !v)}
                  title={
                    preset === "all"
                      ? "Select a Date Preset to compare against previous period"
                      : "Compare against previous equal period"
                  }
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition disabled:opacity-40 ${
                    compare && preset !== "all"
                      ? "border-violet-300 bg-violet-100 text-violet-800"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <GitCompareArrows className="h-3 w-3" aria-hidden="true" />
                  Compare
                </button>

                {compare && comparison && preset !== "all" && (
                  <span
                    title={`Previous (${comparison.prevStartDate} to ${comparison.prevEndDate}): ${comparison.previousCount}`}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                      (comparison.deltaPercent ?? 0) >= 0
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {(comparison.deltaPercent ?? 0) >= 0 ? (
                      <TrendingUp className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <TrendingDown className="h-3 w-3" aria-hidden="true" />
                    )}
                    {(comparison.deltaPercent ?? 0) > 0 ? "+" : ""}
                    {comparison.deltaPercent}% vs prev ({comparison.previousCount})
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Clear all filters"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                >
                  <FilterX className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </button>

                <div className="inline-flex items-center gap-1 border-l border-slate-200 pl-2">
                  <span className="text-[11px] font-medium text-slate-500">
                    <Download className="inline h-3 w-3 mr-0.5" aria-hidden="true" />
                    Visible:
                  </span>
                  <button
                    type="button"
                    onClick={() => triggerExport("csv")}
                    title="Export visible rows as CSV"
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerExport("xlsx")}
                    title="Export visible rows as Excel (.xlsx)"
                    className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    XLSX
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerExport("pdf")}
                    title="Export visible rows as PDF"
                    className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    PDF
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7">
              <div className="relative col-span-2 sm:col-span-1">
                <Search
                  className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search URL / domain..."
                  className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-2 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter by project"
                value={projectId}
                onChange={(e) => {
                  setProjectId(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="">All Projects</option>
                {meta.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              {user.role === "admin" && (
                <select
                  aria-label="Filter by employee"
                  value={employeeId}
                  onChange={(e) => {
                    setEmployeeId(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="">All Employees</option>
                  {meta.employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.displayName}
                    </option>
                  ))}
                </select>
              )}

              <select
                aria-label="Filter by backlink type"
                value={backlinkTypeId}
                onChange={(e) => {
                  setBacklinkTypeId(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="">All Types</option>
                {meta.backlinkTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by backlink domain"
                value={domain}
                onChange={(e) => {
                  setDomain(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="">All Domains</option>
                {meta.domains.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by HTTP status"
                value={httpStatusGroup}
                onChange={(e) => {
                  setHttpStatusGroup(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="all">HTTP: All</option>
                <option value="2xx">HTTP: 2xx Live</option>
                <option value="3xx">HTTP: 3xx Redirect</option>
                <option value="4xx_5xx">HTTP: 4xx/5xx Dead</option>
                <option value="error">HTTP: Network Error</option>
                <option value="pending">HTTP: Pending</option>
              </select>

              <select
                aria-label="Date preset"
                value={preset}
                onChange={(e) => {
                  setPreset(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium"
              >
                <option value="all">Date: All Time</option>
                <option value="today">Today</option>
                <option value="day">Day-wise</option>
                <option value="week">Week-wise</option>
                <option value="month">Month-wise</option>
                <option value="last_x_days">Last X Days</option>
                <option value="custom">Custom Range</option>
              </select>
            </div>

            {/* Dynamic Date Preset Sub-Controls */}
            {preset !== "all" && preset !== "today" && (
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-xs">
                {preset === "day" && (
                  <label className="inline-flex items-center gap-1.5">
                    <span className="text-slate-600">Day:</span>
                    <input
                      type="date"
                      value={dayDate}
                      onChange={(e) => {
                        setDayDate(e.target.value);
                        setPage(1);
                      }}
                      className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                    />
                  </label>
                )}

                {preset === "week" && (
                  <label className="inline-flex items-center gap-1.5">
                    <span className="text-slate-600">Any day in week:</span>
                    <input
                      type="date"
                      value={weekDate}
                      onChange={(e) => {
                        setWeekDate(e.target.value);
                        setPage(1);
                      }}
                      className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                    />
                  </label>
                )}

                {preset === "month" && (
                  <label className="inline-flex items-center gap-1.5">
                    <span className="text-slate-600">Month:</span>
                    <input
                      type="month"
                      value={monthStr}
                      onChange={(e) => {
                        setMonthStr(e.target.value);
                        setPage(1);
                      }}
                      className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                    />
                  </label>
                )}

                {preset === "last_x_days" && (
                  <label className="inline-flex items-center gap-1.5">
                    <span className="text-slate-600">Last N Days:</span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={lastDays}
                      onChange={(e) => {
                        setLastDays(e.target.value);
                        setPage(1);
                      }}
                      className="w-20 rounded-md border border-slate-300 px-2 py-1 text-xs"
                    />
                  </label>
                )}

                {preset === "custom" && (
                  <>
                    <label className="inline-flex items-center gap-1.5">
                      <span className="text-slate-600">From:</span>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => {
                          setStartDate(e.target.value);
                          setPage(1);
                        }}
                        className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <span className="text-slate-600">To:</span>
                      <input
                        type="date"
                        value={endDate}
                        onChange={(e) => {
                          setEndDate(e.target.value);
                          setPage(1);
                        }}
                        className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                      />
                    </label>
                  </>
                )}
              </div>
            )}
          </section>
        </search>

        {/* Main Workspace View */}
        {viewMode === "table" ? (
          <BacklinksTable
            rows={rows}
            loading={tableLoading}
            user={user}
            page={page}
            totalPages={totalPages}
            filteredCount={filteredCount}
            sortMode={sortMode}
            sortCol={sortCol}
            onChangeSort={(m, c) => {
              setSortMode(m);
              setSortCol(c);
              setPage(1);
            }}
            onPageChange={(nextP, useCursor) => {
              setPage(nextP);
              if (useCursor) {
                void loadBacklinks({ targetPage: nextP, useCursor: true });
              }
            }}
            onToggleVisibility={handleToggleVisibility}
            onCheckStatus={handleCheckStatus}
            onEdit={(r) => setEditingRow(r)}
            onOpenVersions={(id) => setDiffBacklinkId(id)}
            onDelete={handleDelete}
          />
        ) : (
          <CalendarView
            month={calendarMonth}
            today={meta.today}
            days={calendarDays}
            loading={calendarLoading}
            onChangeMonth={(m) => setCalendarMonth(m)}
            onSelectDay={(d) => {
              setPreset("day");
              setDayDate(d);
              setPage(1);
              setViewMode("table");
            }}
          />
        )}
      </main>

      <BulkImportModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        meta={meta}
        onImported={refreshAll}
      />

      <EditBacklinkModal
        row={editingRow}
        onClose={() => setEditingRow(null)}
        meta={meta}
        user={user}
        onSaved={refreshAll}
      />

      <DiffHistoryModal
        backlinkId={diffBacklinkId}
        onClose={() => setDiffBacklinkId(null)}
      />
    </div>
  );
}
