"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpDown,
  CalendarDays,
  Download,
  FilterX,
  GitCompareArrows,
  Pencil,
  Search,
  Table2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { SortColumn, SortMode } from "@/lib/backlinks-query";
import { ADMIN_FULL_PERMISSIONS } from "@/lib/rbac";
import { decodeMsgpack } from "@/lib/wire";
import type {
  BacklinkRow,
  MetaPayload,
  SessionUser,
  TargetProgressSummary,
} from "@/lib/types";
import { BacklinksTable } from "./BacklinksTable";
import { BmsLogo } from "./BmsLogo";
import { BulkImportModal } from "./BulkImportModal";
import { CalendarDayCell, CalendarView } from "./CalendarView";
import { DiffHistoryModal } from "./DiffHistoryModal";
import { EditBacklinkModal } from "./EditBacklinkModal";
import { ProfileMenu } from "./ProfileMenu";
import { ProjectManageModal } from "./ProjectManageModal";
import { QuickAddBar } from "./QuickAddBar";
import { SearchSelect } from "./SearchSelect";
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
  const [targetLinkId, setTargetLinkId] = useState<string>("");
  const [employeeId, setEmployeeId] = useState<string>("");
  const [backlinkTypeId, setBacklinkTypeId] = useState<string>("");
  const [domain, setDomain] = useState<string>("");
  const [httpStatusGroup, setHttpStatusGroup] = useState<string>("all");
  const [qaStatus, setQaStatus] = useState<string>("all");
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
  const [pageSize, setPageSize] = useState<number>(50);
  const [nextCursor, setNextCursor] = useState<{ date: string; id: number } | null>(
    null
  );

  useEffect(() => {
    const match = /(?:^|;\s*)bms_page_size=(\d+)/.exec(document.cookie);
    const val = match ? Number(match[1]) : 50;
    if ([50, 100, 200, 500, 1000].includes(val)) {
      setPageSize(val);
    }
    const sp = new URLSearchParams(window.location.search);
    const pParam = sp.get("projectId");
    if (pParam && /^\d+$/.test(pParam)) setProjectId(pParam);
    const qaParam = sp.get("qaStatus");
    if (qaParam) setQaStatus(qaParam);
    const domParam = sp.get("domain");
    if (domParam) setDomain(domParam);
    const qParam = sp.get("q");
    if (qParam) setQ(qParam);
  }, []);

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
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [projManageOpen, setProjManageOpen] = useState(false);

  const loadMeta = useCallback(async () => {
    const res = await fetch("/api/meta");
    if (res.status === 401) {
      router.replace("/login");
      return;
    }
    if (res.ok) {
      const data = (await res.json()) as MetaPayload;
      setMeta(data);
      const cap = data.permissions?.maxPageSize;
      if (cap && pageSize > cap) {
        setPageSize(cap);
      }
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
      if (targetLinkId) sp.set("targetLinkId", targetLinkId);
      if (employeeId && user.role === "admin") sp.set("employeeId", employeeId);
      if (backlinkTypeId) sp.set("backlinkTypeId", backlinkTypeId);
      if (domain) sp.set("domain", domain);
      if (httpStatusGroup !== "all") sp.set("httpStatusGroup", httpStatusGroup);
      if (qaStatus !== "all") sp.set("qaStatus", qaStatus);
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
      sp.set("pageSize", String(pageSize));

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
      targetLinkId,
      employeeId,
      user.role,
      backlinkTypeId,
      domain,
      httpStatusGroup,
      qaStatus,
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
      pageSize,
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
        const res = await fetch(`/api/backlinks?${qs}`, {
          headers:
            pageSize >= 200
              ? { Accept: "application/x-msgpack, application/json" }
              : undefined,
        });
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (!res.ok) return;
        const ct = (res.headers.get("content-type") || "").toLowerCase();
        const data = (ct.includes("x-msgpack")
          ? decodeMsgpack(new Uint8Array(await res.arrayBuffer()))
          : await res.json()) as {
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
    if (targetLinkId) sp.set("targetLinkId", targetLinkId);
    if (employeeId && user.role === "admin") sp.set("employeeId", employeeId);
    if (backlinkTypeId) sp.set("backlinkTypeId", backlinkTypeId);
    if (domain) sp.set("domain", domain);

    const res = await fetch(`/api/targets?${sp.toString()}`);
    if (res.ok) {
      const data = (await res.json()) as { progress: TargetProgressSummary };
      setTargetSummary(data.progress);
    }
  }, [projectId, targetLinkId, employeeId, user.role, backlinkTypeId, domain]);

  const loadCalendar = useCallback(async () => {
    setCalendarLoading(true);
    try {
      const sp = new URLSearchParams();
      sp.set("month", calendarMonth);
      if (projectId) sp.set("projectId", projectId);
      if (targetLinkId) sp.set("targetLinkId", targetLinkId);
      if (employeeId && user.role === "admin") sp.set("employeeId", employeeId);
      if (backlinkTypeId) sp.set("backlinkTypeId", backlinkTypeId);
      if (domain) sp.set("domain", domain);
      if (httpStatusGroup !== "all") sp.set("httpStatusGroup", httpStatusGroup);
      if (qaStatus !== "all") sp.set("qaStatus", qaStatus);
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
    targetLinkId,
    employeeId,
    user.role,
    backlinkTypeId,
    domain,
    httpStatusGroup,
    qaStatus,
    q,
  ]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    void loadBacklinks({ targetPage: page, useCursor: false });
  }, [
    projectId,
    targetLinkId,
    employeeId,
    backlinkTypeId,
    domain,
    httpStatusGroup,
    qaStatus,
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
    pageSize,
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
        qaStatus?: string;
        linkFound?: boolean | null;
        anchorText?: string | null;
        linkRel?: string | null;
        isNoindex?: boolean;
        isCanonicalOk?: boolean | null;
        canonicalUrl?: string | null;
        isRobotsBlocked?: boolean;
      };
      setRows((prev) =>
        prev.map((item) =>
          item.id === row.id
            ? {
                ...item,
                httpStatus: data.httpStatus,
                httpError: data.httpError,
                httpStatusCheckedAt: data.checkedAt,
                qaStatus: data.qaStatus ?? item.qaStatus,
                linkFound: data.linkFound ?? item.linkFound,
                anchorText: data.anchorText ?? item.anchorText,
                linkRel: data.linkRel ?? item.linkRel,
                isNoindex: data.isNoindex ?? item.isNoindex,
                isCanonicalOk: data.isCanonicalOk ?? item.isCanonicalOk,
                canonicalUrl: data.canonicalUrl ?? item.canonicalUrl,
                isRobotsBlocked: data.isRobotsBlocked ?? item.isRobotsBlocked,
              }
            : item
        )
      );
      void loadMeta();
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
    setTargetLinkId("");
    setEmployeeId("");
    setBacklinkTypeId("");
    setDomain("");
    setHttpStatusGroup("all");
    setQaStatus("all");
    setQ("");
    setPreset("all");
    setCompare(false);
    setPage(1);
  }

  const filteredTargetOptions = projectId
    ? meta.targetLinks.filter((t) => t.projectId === Number(projectId))
    : meta.targetLinks;

  const filteredDomainOptions =
    backlinkTypeId && meta.domainMappings
      ? meta.domainMappings
          .filter((dm) => dm.typeIds.includes(Number(backlinkTypeId)))
          .map((dm) => dm.domain)
      : meta.domains;

  const effectivePerms =
    meta.permissions ?? user.permissions ?? ADMIN_FULL_PERMISSIONS;

  function triggerExport(format: "csv" | "xlsx" | "pdf") {
    if (!effectivePerms.canExport) return;
    const qs = buildFilterQuery({ format });
    window.location.href = `/api/export?${qs}`;
  }

  return (
    <div
      className={`relative flex min-h-0 flex-1 flex-col bg-slate-50 ${
        effectivePerms.watermarkEnabled ? "select-none" : ""
      } ${effectivePerms.disablePrint ? "print:hidden" : ""}`}
    >
      {effectivePerms.watermarkEnabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-10 overflow-hidden opacity-[0.06]"
        >
          <div className="grid h-full w-full -rotate-12 scale-125 grid-cols-3 gap-10 p-10 text-sm font-bold tracking-widest text-slate-900">
            {Array.from({ length: 12 }).map((_, idx) => (
              <div key={idx} className="flex items-center justify-center whitespace-nowrap">
                @{user.username} · {meta.today} · INTERNAL ONLY
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Unified Top Nav + Creation Bar */}
      <header className="relative z-30 shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
          <div className="flex shrink-0 items-center gap-1.5">
            <BmsLogo size={24} className="rounded-md" />
            <h1 className="text-xs font-bold tracking-tight text-slate-900">
              BMS
            </h1>
          </div>

          <div className="order-3 w-full xl:order-2 xl:w-auto xl:min-w-0 xl:flex-1">
            <QuickAddBar
              variant="nav"
              meta={meta}
              onAdded={refreshAll}
              onOpenBulk={() => setBulkOpen(true)}
              canBulkImport={effectivePerms.canBulkImport}
            />
          </div>

          <div className="order-2 flex shrink-0 items-center gap-1 xl:order-3">
            <TargetsProgressBar summary={targetSummary} variant="nav" />

            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                title="Table View"
                aria-label="Table View"
                className={`inline-flex h-6 w-7 items-center justify-center rounded ${
                  viewMode === "table"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("calendar")}
                title="Calendar View"
                aria-label="Calendar View"
                className={`inline-flex h-6 w-7 items-center justify-center rounded ${
                  viewMode === "calendar"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <ProfileMenu user={user} onLogout={handleLogout} />
          </div>
        </div>
      </header>

      <main className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col space-y-1 p-1">
        {meta.maintenanceMessage && (
          <div
            role="status"
            className="flex shrink-0 items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"
          >
            <span>⚠ {meta.maintenanceMessage}</span>
          </div>
        )}
        {/* Single-Line Inline Filter + Sort + Count + Download Bar */}
        <search className="relative z-20 m-0 shrink-0 p-0">
          <section className="m-0 space-y-1 p-0">
            <div className="flex flex-wrap items-center gap-1 xl:flex-nowrap">
              {/* Live Counts & Compare */}
              <span
                title="Total records"
                className="shrink-0 tabular-nums rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
              >
                T:{totalCount}
              </span>
              <span
                title="Filtered records"
                className="shrink-0 tabular-nums rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700"
              >
                F:{filteredCount}
              </span>

              {(meta.alertsCount ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setQaStatus((prev) => (prev === "alerts" ? "all" : "alerts"));
                    setPage(1);
                  }}
                  title="Lost / Broken / Missing / Noindex links needing attention"
                  className={`shrink-0 tabular-nums rounded-full border px-2 py-0.5 text-[11px] font-bold transition ${
                    qaStatus === "alerts"
                      ? "border-rose-600 bg-rose-600 text-white"
                      : "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                  }`}
                >
                  !{meta.alertsCount}
                </button>
              )}

              <button
                type="button"
                disabled={preset === "all"}
                onClick={() => setCompare((v) => !v)}
                aria-label="Compare Period"
                title={
                  preset === "all"
                    ? "Select a Date Preset to compare vs previous period"
                    : "Compare vs previous equal period"
                }
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition disabled:opacity-40 ${
                  compare && preset !== "all"
                    ? "border-violet-300 bg-violet-100 text-violet-800"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              {compare && comparison && preset !== "all" && (
                <span
                  title={`Prev (${comparison.prevStartDate}..${comparison.prevEndDate}): ${comparison.previousCount}`}
                  className={`inline-flex shrink-0 items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums ${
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
                  {comparison.deltaPercent}%
                </span>
              )}

              {/* Search */}
              <div className="relative min-w-[110px] flex-1">
                <Search
                  className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search URL or domain"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search..."
                  className="h-7 w-full rounded-md border border-slate-300 pl-7 pr-2 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>

              {/* Filters (searchable keyboard comboboxes) */}
              <div className="flex shrink-0 items-center gap-0.5">
                <div className="w-[120px] shrink-0">
                  <SearchSelect
                    compact
                    ariaLabel="Filter by project"
                    placeholder="Project"
                    searchPlaceholder="Search project..."
                    options={[
                      { value: "", label: "All Projects" },
                      ...(meta.managedProjects ?? meta.projects).map((p) => ({
                        value: String(p.id),
                        label:
                          p.status && p.status !== "active"
                            ? `${p.name} (${p.status === "paused" ? "Paused" : "Archived"})`
                            : p.name,
                        subLabel: `${p.domain}${p.groupName ? ` · ${p.groupName}` : ""}`,
                        iconUrl: p.faviconData,
                        keywords: `${p.name} ${p.domain} ${p.groupName || ""} ${(p.tags || []).join(" ")} ${p.status || ""}`,
                      })),
                    ]}
                    value={projectId}
                    onChange={(val) => {
                      setProjectId(val);
                      setTargetLinkId("");
                      setPage(1);
                    }}
                  />
                </div>
                {user.role === "admin" && (
                  <button
                    type="button"
                    onClick={() => setProjManageOpen(true)}
                    title="Projects: Edit Name/Link, Pause, Archive, Delete"
                    aria-label="Manage Projects"
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span className="hidden sm:inline">Projects</span>
                  </button>
                )}
              </div>

              <div className="w-[125px] shrink-0">
                <SearchSelect
                  compact
                  wrapSubLabel
                  dropdownWidthClass="min-w-[300px] w-max max-w-[90vw] sm:max-w-[520px]"
                  ariaLabel="Filter by target link"
                  placeholder="Target"
                  searchPlaceholder="Search target..."
                  options={[
                    { value: "", label: "All Targets" },
                    ...filteredTargetOptions.map((t) => ({
                      value: String(t.id),
                      label: t.label || t.url.replace(/^https?:\/\//, ""),
                      subLabel: t.url,
                      keywords: `${t.label || ""} ${t.url}`,
                    })),
                  ]}
                  value={targetLinkId}
                  onChange={(val) => {
                    setTargetLinkId(val);
                    setPage(1);
                  }}
                />
              </div>

              {user.role === "admin" && (
                <div className="w-[110px] shrink-0">
                  <SearchSelect
                    compact
                    ariaLabel="Filter by employee"
                    placeholder="User"
                    searchPlaceholder="Search user..."
                    options={[
                      { value: "", label: "All Users" },
                      ...meta.employees.map((emp) => ({
                        value: String(emp.id),
                        label: emp.displayName,
                        subLabel: `@${emp.username}`,
                        keywords: `${emp.displayName} ${emp.username}`,
                      })),
                    ]}
                    value={employeeId}
                    onChange={(val) => {
                      setEmployeeId(val);
                      setPage(1);
                    }}
                  />
                </div>
              )}

              <div className="w-[110px] shrink-0">
                <SearchSelect
                  compact
                  ariaLabel="Filter by backlink type"
                  placeholder="Type"
                  searchPlaceholder="Search type..."
                  options={[
                    { value: "", label: "All Types" },
                    ...meta.backlinkTypes.map((t) => ({
                      value: String(t.id),
                      label: t.name,
                    })),
                  ]}
                  value={backlinkTypeId}
                  onChange={(nextType) => {
                    setBacklinkTypeId(nextType);
                    if (nextType && domain && meta.domainMappings) {
                      const dm = meta.domainMappings.find((m) => m.domain === domain);
                      if (dm && !dm.typeIds.includes(Number(nextType))) {
                        setDomain("");
                      }
                    }
                    setPage(1);
                  }}
                />
              </div>

              <div className="w-[120px] shrink-0">
                <SearchSelect
                  compact
                  ariaLabel="Filter by domain"
                  placeholder="Domain"
                  searchPlaceholder="Search domain..."
                  options={[
                    { value: "", label: "All Domains" },
                    ...filteredDomainOptions.map((d) => ({
                      value: d,
                      label: d,
                    })),
                  ]}
                  value={domain}
                  onChange={(val) => {
                    setDomain(val);
                    setPage(1);
                  }}
                />
              </div>

              <select
                aria-label="Filter by HTTP status"
                title="HTTP status filter"
                value={httpStatusGroup}
                onChange={(e) => {
                  setHttpStatusGroup(e.target.value);
                  setPage(1);
                }}
                className="h-7 w-[68px] shrink-0 rounded-md border border-slate-300 bg-white px-1.5 text-xs"
              >
                <option value="all">HTTP</option>
                <option value="2xx">2xx</option>
                <option value="3xx">3xx</option>
                <option value="4xx_5xx">4xx/5xx</option>
                <option value="error">ERR</option>
                <option value="pending">...</option>
              </select>

              <select
                aria-label="Filter by QA status"
                title="HTML Link QA filter"
                value={qaStatus}
                onChange={(e) => {
                  setQaStatus(e.target.value);
                  setPage(1);
                }}
                className="h-7 w-[72px] shrink-0 rounded-md border border-slate-300 bg-white px-1.5 text-xs"
              >
                <option value="all">QA</option>
                <option value="alerts">Alerts</option>
                <option value="verified">OK</option>
                <option value="lost">Lost</option>
                <option value="link_missing">NoLink</option>
                <option value="noindex">NoIdx</option>
                <option value="robots_blocked">Robots</option>
                <option value="canonical_mismatch">Canon</option>
                <option value="broken">Broken</option>
                <option value="pending">...</option>
              </select>

              <select
                aria-label="Date preset"
                title="Date filter"
                value={preset}
                onChange={(e) => {
                  setPreset(e.target.value);
                  setPage(1);
                }}
                className="h-7 w-[88px] shrink-0 rounded-md border border-slate-300 bg-white px-1.5 text-xs font-medium"
              >
                <option value="all">All Dates</option>
                <option value="today">Today</option>
                <option value="day">Day</option>
                <option value="week">Week</option>
                <option value="month">Month</option>
                <option value="last_x_days">Last Xd</option>
                <option value="custom">Range</option>
              </select>

              {/* Sort */}
              <div className="inline-flex shrink-0 items-center gap-1 border-l border-slate-200 pl-1">
                <ArrowUpDown className="h-3 w-3 text-slate-400" aria-hidden="true" />
                <select
                  aria-label="Sort mode"
                  title="Sort order"
                  value={sortMode}
                  onChange={(e) => {
                    setSortMode(e.target.value as SortMode);
                    setPage(1);
                  }}
                  className="h-7 rounded-md border border-slate-300 bg-white px-1 text-xs"
                >
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                  <option value="az">A–Z</option>
                  <option value="za">Z–A</option>
                  <option value="freq_desc">Freq ↓</option>
                  <option value="freq_asc">Freq ↑</option>
                </select>
                <select
                  aria-label="Sort column"
                  title="Sort column"
                  value={sortCol}
                  onChange={(e) => {
                    setSortCol(e.target.value as SortColumn);
                    setPage(1);
                  }}
                  className="h-7 rounded-md border border-slate-300 bg-white px-1 text-xs"
                >
                  <option value="publish_date">Date</option>
                  <option value="project">Project</option>
                  <option value="backlink_type">Type</option>
                  <option value="target_link">Target</option>
                  <option value="published_url">URL</option>
                  <option value="backlink_domain">Domain</option>
                  {user.role === "admin" && <option value="employee">User</option>}
                  <option value="http_status">HTTP</option>
                </select>
              </div>

              {/* Reset + Single Hover Download Icon */}
              <button
                type="button"
                onClick={resetFilters}
                title="Reset filters"
                aria-label="Reset filters"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              >
                <FilterX className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              {effectivePerms.canExport && (
                <div
                  className="group relative shrink-0"
                  onMouseLeave={() => setDownloadMenuOpen(false)}
                >
                  <button
                    type="button"
                    onClick={() => setDownloadMenuOpen((v) => !v)}
                    aria-expanded={downloadMenuOpen}
                    aria-label="Export visible rows"
                    title="Export visible rows (CSV / XLSX / PDF)"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <div
                    className={`absolute right-0 top-full z-40 pt-1 ${
                      downloadMenuOpen
                        ? "block"
                        : "hidden group-hover:block group-focus-within:block"
                    }`}
                  >
                    <div className="flex w-24 flex-col gap-1 rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setDownloadMenuOpen(false);
                          triggerExport("csv");
                        }}
                        className="rounded px-2 py-1 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDownloadMenuOpen(false);
                          triggerExport("xlsx");
                        }}
                        className="rounded px-2 py-1 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                      >
                        XLSX
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDownloadMenuOpen(false);
                          triggerExport("pdf");
                        }}
                        className="rounded px-2 py-1 text-left text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        PDF
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Dynamic Date Preset Sub-Controls */}
            {preset !== "all" && preset !== "today" && (
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-1.5 text-xs">
                {preset === "day" && (
                  <input
                    type="date"
                    aria-label="Select day"
                    value={dayDate}
                    onChange={(e) => {
                      setDayDate(e.target.value);
                      setPage(1);
                    }}
                    className="h-7 rounded border border-slate-300 px-2 text-xs"
                  />
                )}

                {preset === "week" && (
                  <input
                    type="date"
                    aria-label="Any day in week"
                    title="Any day in target week"
                    value={weekDate}
                    onChange={(e) => {
                      setWeekDate(e.target.value);
                      setPage(1);
                    }}
                    className="h-7 rounded border border-slate-300 px-2 text-xs"
                  />
                )}

                {preset === "month" && (
                  <input
                    type="month"
                    aria-label="Select month"
                    value={monthStr}
                    onChange={(e) => {
                      setMonthStr(e.target.value);
                      setPage(1);
                    }}
                    className="h-7 rounded border border-slate-300 px-2 text-xs"
                  />
                )}

                {preset === "last_x_days" && (
                  <input
                    type="number"
                    aria-label="Last N days"
                    min={1}
                    max={365}
                    value={lastDays}
                    onChange={(e) => {
                      setLastDays(e.target.value);
                      setPage(1);
                    }}
                    className="h-7 w-20 rounded border border-slate-300 px-2 text-xs"
                  />
                )}

                {preset === "custom" && (
                  <>
                    <input
                      type="date"
                      aria-label="From date"
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value);
                        setPage(1);
                      }}
                      className="h-7 rounded border border-slate-300 px-2 text-xs"
                    />
                    <span className="text-slate-400">→</span>
                    <input
                      type="date"
                      aria-label="To date"
                      value={endDate}
                      onChange={(e) => {
                        setEndDate(e.target.value);
                        setPage(1);
                      }}
                      className="h-7 rounded border border-slate-300 px-2 text-xs"
                    />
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
            permissions={effectivePerms}
            page={page}
            pageSize={pageSize}
            totalPages={totalPages}
            filteredCount={filteredCount}
            sortMode={sortMode}
            sortCol={sortCol}
            onChangeSort={(m, c) => {
              setSortMode(m);
              setSortCol(c);
              setPage(1);
            }}
            onPageSizeChange={(nextSize) => {
              document.cookie = `bms_page_size=${nextSize}; path=/; max-age=31536000; SameSite=Lax`;
              setPageSize(nextSize);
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
          <div className="min-h-0 flex-1 overflow-y-auto">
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
          </div>
        )}
      </main>

      <BulkImportModal
        open={bulkOpen && effectivePerms.canBulkImport}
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

      {user.role === "admin" && (
        <ProjectManageModal
          open={projManageOpen}
          onClose={() => setProjManageOpen(false)}
          projects={meta.managedProjects ?? meta.projects}
          initialEditProjectId={projectId ? Number(projectId) : null}
          onChanged={refreshAll}
          onFilterByProject={(pid) => {
            setProjectId(pid);
            setTargetLinkId("");
            setPage(1);
          }}
        />
      )}
    </div>
  );
}
