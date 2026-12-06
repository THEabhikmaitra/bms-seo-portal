"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FilterX,
  FolderKanban,
  GitCompare,
  Globe,
  Layers,
  ListChecks,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Tag,
  Trash2,
  Upload,
} from "lucide-react";
import {
  copyTextToClipboard,
  formatBacklinkRowsForCopy,
} from "@/lib/clipboard";
import {
  type BacklinkRow,
  type MetaPayload,
  type SessionUser,
  getHttpStatusBadge,
  getPillClass,
  getQaStatusBadge,
  getRelBadge,
} from "@/lib/types";
import { BulkImportModal } from "./BulkImportModal";
import { DiffHistoryModal } from "./DiffHistoryModal";
import { EditBacklinkModal } from "./EditBacklinkModal";
import { MultiTypePicker } from "./MultiTypePicker";
import { SearchSelect } from "./SearchSelect";

interface DomainTypeStat {
  id: number;
  name: string;
  color: string;
  count: number;
}

interface DomainBreakdownItem {
  employeeId: number;
  employeeName: string;
  employeeUsername: string;
  projectId: number;
  projectName: string;
  projectDomain: string;
  count: number;
  lastAddedAt: string;
}

interface DomainSummaryRow {
  domain: string;
  faviconData: string | null;
  siteName: string | null;
  linksCount: number;
  liveCount: number;
  firstAddedAt: string;
  lastAddedAt: string;
  lastBacklinkUrl: string | null;
  lastBacklinkId: number | null;
  types: DomainTypeStat[];
  breakdown: DomainBreakdownItem[];
}

export interface BacklinksTableFilterSeed {
  projectId?: string;
  domain?: string;
  employeeId?: string;
  backlinkTypeId?: string;
  qaStatus?: string;
  viewMode?: "summary" | "all";
  nonce?: number;
}

interface AdminBacklinksTableTabProps {
  currentUser: SessionUser;
  meta: MetaPayload;
  syncVersion?: number;
  initialFilter?: BacklinksTableFilterSeed | null;
  onRefreshAll: () => void;
  onJumpToProject: (projectId: number) => void;
  onOpenManageTypes?: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const PAGE_SIZE_OPTIONS = [50, 100, 200, 500, 1000];

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AdminBacklinksTableTab({
  currentUser,
  meta,
  syncVersion = 0,
  initialFilter,
  onRefreshAll,
  onJumpToProject,
  onOpenManageTypes,
  onNotify,
}: AdminBacklinksTableTabProps) {
  const [viewMode, setViewMode] = useState<"summary" | "all">(
    initialFilter?.viewMode || "summary"
  );
  const [q, setQ] = useState("");
  const [projectId, setProjectId] = useState(initialFilter?.projectId || "");
  const [targetLinkId, setTargetLinkId] = useState("");
  const [employeeId, setEmployeeId] = useState(initialFilter?.employeeId || "");
  const [backlinkTypeId, setBacklinkTypeId] = useState(
    initialFilter?.backlinkTypeId || ""
  );
  const [domain, setDomain] = useState(initialFilter?.domain || "");
  const [httpStatusGroup, setHttpStatusGroup] = useState("all");
  const [qaStatus, setQaStatus] = useState("all");
  const [preset, setPreset] = useState("all");
  const [sortMode, setSortMode] = useState("freq_desc");
  const [sortCol, setSortCol] = useState("publish_date");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Apply external filter jumps when nonce changes
  useEffect(() => {
    if (!initialFilter) return;
    setProjectId(initialFilter.projectId || "");
    setDomain(initialFilter.domain || "");
    setEmployeeId(initialFilter.employeeId || "");
    setBacklinkTypeId(initialFilter.backlinkTypeId || "");
    setQaStatus(initialFilter.qaStatus || "all");
    setTargetLinkId("");
    setPage(1);
    if (initialFilter.viewMode) {
      setViewMode(initialFilter.viewMode);
    } else if (initialFilter.domain || initialFilter.projectId || initialFilter.qaStatus) {
      setViewMode("all");
    }
  }, [initialFilter]);

  // Summary data
  const [summaryRows, setSummaryRows] = useState<DomainSummaryRow[]>([]);
  const [summaryTotals, setSummaryTotals] = useState({
    uniqueDomains: 0,
    totalLinks: 0,
  });
  const [summaryLoading, setSummaryLoading] = useState(false);

  // All Backlinks E2E rows
  const [rows, setRows] = useState<BacklinkRow[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 50,
    totalCount: 0,
    filteredCount: 0,
    totalPages: 1,
  });
  const [rowsLoading, setRowsLoading] = useState(false);

  // Selection & bulk controls
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [copiedRowId, setCopiedRowId] = useState<number | null>(null);
  const [bulkEmployeeId, setBulkEmployeeId] = useState("");
  const [bulkTypeIds, setBulkTypeIds] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Modals & row action state
  const [importOpen, setImportOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<BacklinkRow | null>(null);
  const [diffBacklinkId, setDiffBacklinkId] = useState<number | null>(null);
  const [rowBusyId, setRowBusyId] = useState<number | null>(null);
  const [downloadHover, setDownloadHover] = useState(false);

  const filteredTargets = useMemo(() => {
    if (!projectId) return meta.targetLinks;
    return meta.targetLinks.filter((t) => String(t.projectId) === projectId);
  }, [meta.targetLinks, projectId]);

  const buildFilterQuery = useCallback(
    (includePaging: boolean) => {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set("q", q.trim());
      if (projectId) sp.set("projectId", projectId);
      if (targetLinkId) sp.set("targetLinkId", targetLinkId);
      if (employeeId) sp.set("employeeId", employeeId);
      if (backlinkTypeId) sp.set("backlinkTypeId", backlinkTypeId);
      if (domain) sp.set("domain", domain);
      if (httpStatusGroup !== "all") sp.set("httpStatusGroup", httpStatusGroup);
      if (qaStatus !== "all") sp.set("qaStatus", qaStatus);
      if (preset !== "all") sp.set("preset", preset);
      sp.set("sortMode", sortMode);
      if (includePaging) {
        sp.set("sortCol", sortCol);
        sp.set("page", String(page));
        sp.set("pageSize", String(pageSize));
      }
      return sp.toString();
    },
    [
      q,
      projectId,
      targetLinkId,
      employeeId,
      backlinkTypeId,
      domain,
      httpStatusGroup,
      qaStatus,
      preset,
      sortMode,
      sortCol,
      page,
      pageSize,
    ]
  );

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const qs = buildFilterQuery(false);
      const res = await fetch(`/api/admin/backlinks-analytics?${qs}`);
      const data = await res.json();
      if (res.ok) {
        setSummaryRows(data.domainSummary || []);
        setSummaryTotals(
          data.totals || { uniqueDomains: 0, totalLinks: 0 }
        );
      } else {
        onNotify(data.error || "Failed to load domain analytics", true);
      }
    } catch {
      onNotify("Network error loading domain analytics", true);
    } finally {
      setSummaryLoading(false);
    }
  }, [buildFilterQuery, onNotify]);

  const loadAllRows = useCallback(async () => {
    setRowsLoading(true);
    try {
      const qs = buildFilterQuery(true);
      const res = await fetch(`/api/backlinks?${qs}`);
      const data = await res.json();
      if (res.ok) {
        setRows(data.rows || []);
        setPagination(
          data.pagination || {
            page: 1,
            pageSize,
            totalCount: 0,
            filteredCount: 0,
            totalPages: 1,
          }
        );
        setSelectedIds([]);
      } else {
        onNotify(data.error || "Failed to load backlinks", true);
      }
    } catch {
      onNotify("Network error loading backlinks", true);
    } finally {
      setRowsLoading(false);
    }
  }, [buildFilterQuery, onNotify, pageSize]);

  useEffect(() => {
    if (viewMode === "summary") {
      loadSummary();
    } else {
      loadAllRows();
    }
  }, [viewMode, loadSummary, loadAllRows, syncVersion]);

  function refreshCurrent() {
    if (viewMode === "summary") loadSummary();
    else loadAllRows();
    onRefreshAll();
  }

  function clearFilters() {
    setQ("");
    setProjectId("");
    setTargetLinkId("");
    setEmployeeId("");
    setBacklinkTypeId("");
    setDomain("");
    setHttpStatusGroup("all");
    setQaStatus("all");
    setPreset("all");
    setPage(1);
  }

  function toggleRow(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleAllVisible() {
    const visibleIds = rows.map((r) => r.id);
    if (
      visibleIds.length > 0 &&
      visibleIds.every((id) => selectedIds.includes(id))
    ) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleIds);
    }
  }

  async function runBulkAction(
    action: "delete" | "show" | "hide" | "reassign_employee" | "set_types"
  ) {
    if (selectedIds.length === 0) return;
    if (
      action === "delete" &&
      !window.confirm(`Delete ${selectedIds.length} selected backlinks?`)
    ) {
      return;
    }
    if (action === "reassign_employee" && !bulkEmployeeId) {
      onNotify("Select an employee first", true);
      return;
    }
    if (action === "set_types" && bulkTypeIds.length === 0) {
      onNotify("Select at least one type first", true);
      return;
    }

    setBulkBusy(true);
    try {
      const res = await fetch("/api/admin/backlinks/bulk-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          backlinkIds: selectedIds,
          action,
          employeeId:
            action === "reassign_employee" ? Number(bulkEmployeeId) : undefined,
          backlinkTypeIds: action === "set_types" ? bulkTypeIds : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || "Bulk action failed", true);
      } else {
        onNotify(`Updated ${data.affected ?? selectedIds.length} backlinks`);
        setSelectedIds([]);
        loadAllRows();
        onRefreshAll();
      }
    } catch {
      onNotify("Network error running bulk action", true);
    } finally {
      setBulkBusy(false);
    }
  }

  async function toggleVisibility(row: BacklinkRow) {
    setRowBusyId(row.id);
    try {
      const res = await fetch(`/api/backlinks/${row.id}/visibility`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isVisibleInReport: !row.isVisibleInReport }),
      });
      if (res.ok) {
        setRows((prev) =>
          prev.map((r) =>
            r.id === row.id
              ? { ...r, isVisibleInReport: !row.isVisibleInReport }
              : r
          )
        );
      }
    } finally {
      setRowBusyId(null);
    }
  }

  async function recheckHttp(row: BacklinkRow) {
    setRowBusyId(row.id);
    try {
      const res = await fetch(`/api/backlinks/${row.id}/check-status`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data) {
        setRows((prev) =>
          prev.map((r) =>
            r.id === row.id
              ? {
                  ...r,
                  httpStatus: data.httpStatus,
                  httpStatusCheckedAt: data.checkedAt,
                  httpError: data.httpError,
                  qaStatus: data.qaStatus ?? r.qaStatus,
                  linkFound: data.linkFound ?? r.linkFound,
                  anchorText: data.anchorText ?? r.anchorText,
                  linkRel: data.linkRel ?? r.linkRel,
                  isNoindex: data.isNoindex ?? r.isNoindex,
                  isCanonicalOk: data.isCanonicalOk ?? r.isCanonicalOk,
                  canonicalUrl: data.canonicalUrl ?? r.canonicalUrl,
                  isRobotsBlocked: data.isRobotsBlocked ?? r.isRobotsBlocked,
                }
              : r
          )
        );
      }
    } finally {
      setRowBusyId(null);
    }
  }

  async function deleteSingle(row: BacklinkRow) {
    if (!window.confirm(`Delete ${row.publishedUrl}?`)) return;
    setRowBusyId(row.id);
    try {
      const res = await fetch(`/api/backlinks/${row.id}`, { method: "DELETE" });
      if (res.ok) {
        onNotify("Backlink deleted");
        loadAllRows();
        onRefreshAll();
      }
    } finally {
      setRowBusyId(null);
    }
  }

  function triggerExport(format: "csv" | "xlsx" | "pdf") {
    const qs = buildFilterQuery(false);
    window.open(`/api/export?format=${format}&${qs}`, "_blank");
  }

  const hasActiveFilters = Boolean(
    q ||
      projectId ||
      targetLinkId ||
      employeeId ||
      backlinkTypeId ||
      domain ||
      httpStatusGroup !== "all" ||
      qaStatus !== "all" ||
      preset !== "all"
  );

  return (
    <div className="space-y-1.5">
      {/* Unified Inline Toolbar */}
      <div className="m-0 flex flex-wrap items-center gap-1 p-0">
        {/* Sub-view Switcher */}
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setViewMode("summary")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
              viewMode === "summary"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Domains ({summaryTotals.uniqueDomains})
          </button>
          <button
            type="button"
            onClick={() => setViewMode("all")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
              viewMode === "all"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ListChecks className="h-3.5 w-3.5" />
            All Links ({pagination.filteredCount || summaryTotals.totalLinks})
          </button>
        </div>

        {/* Search */}
        <div className="relative min-w-[160px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search domain, URL, target, employee..."
            className="h-8 w-full rounded-lg border border-slate-300 bg-white pr-2.5 pl-8 text-xs text-slate-900 outline-none focus:border-blue-600"
          />
        </div>

        {/* Project */}
        <div className="w-[140px]">
          <SearchSelect
            ariaLabel="Filter by Project"
            placeholder="All Projects"
            searchPlaceholder="Search project..."
            options={[
              { value: "", label: "All Projects" },
              ...meta.projects.map((p) => ({
                value: String(p.id),
                label: p.name,
                subLabel: p.domain,
                iconUrl: p.faviconData,
                keywords: `${p.name} ${p.domain}`,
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

        {/* Target Link */}
        <div className="w-[145px]">
          <SearchSelect
            ariaLabel="Filter by Target Link"
            placeholder="All Targets"
            searchPlaceholder="Search target..."
            options={[
              { value: "", label: "All Targets" },
              ...filteredTargets.map((t) => ({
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

        {/* Employee */}
        <div className="w-[130px]">
          <SearchSelect
            ariaLabel="Filter by Employee"
            placeholder="All Users"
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

        {/* Type */}
        <div className="w-[125px]">
          <SearchSelect
            ariaLabel="Filter by Type"
            placeholder="All Types"
            searchPlaceholder="Search type..."
            options={[
              { value: "", label: "All Types" },
              ...meta.backlinkTypes.map((bt) => ({
                value: String(bt.id),
                label: bt.name,
              })),
            ]}
            value={backlinkTypeId}
            onChange={(val) => {
              setBacklinkTypeId(val);
              setPage(1);
            }}
          />
        </div>

        {/* Domain */}
        <div className="w-[140px]">
          <SearchSelect
            ariaLabel="Filter by Domain"
            placeholder="All Domains"
            searchPlaceholder="Search domain..."
            options={[
              { value: "", label: "All Domains" },
              ...meta.domains.map((d) => ({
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

        {/* HTTP */}
        <select
          value={httpStatusGroup}
          onChange={(e) => {
            setHttpStatusGroup(e.target.value);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-600"
          title="Filter by HTTP Status"
        >
          <option value="all">HTTP: All</option>
          <option value="2xx">2xx Live</option>
          <option value="3xx">3xx Redir</option>
          <option value="4xx_5xx">4xx/5xx</option>
          <option value="error">ERR</option>
          <option value="pending">Unchecked</option>
        </select>

        {/* QA */}
        <select
          value={qaStatus}
          onChange={(e) => {
            setQaStatus(e.target.value);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-600"
          title="Filter by HTML QA Status"
        >
          <option value="all">QA: All</option>
          <option value="alerts">Alerts ({meta.alertsCount ?? 0})</option>
          <option value="verified">Verified</option>
          <option value="lost">Lost</option>
          <option value="link_missing">Link Missing</option>
          <option value="noindex">Noindex</option>
          <option value="robots_blocked">Robots Block</option>
          <option value="canonical_mismatch">Canonical Mismatch</option>
          <option value="broken">Broken</option>
          <option value="pending">Pending</option>
        </select>

        {/* Date Preset */}
        <select
          value={preset}
          onChange={(e) => {
            setPreset(e.target.value);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-600"
          title="Date Range"
        >
          <option value="all">All Dates</option>
          <option value="today">Today</option>
          <option value="week">This Week</option>
          <option value="month">This Month</option>
          <option value="3m">3 Months</option>
          <option value="6m">6 Months</option>
        </select>

        {/* Sort */}
        <select
          value={sortMode}
          onChange={(e) => {
            setSortMode(e.target.value);
            setPage(1);
          }}
          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-600"
          title="Sort Order"
        >
          <option value="freq_desc">Count: High→Low</option>
          <option value="freq_asc">Count: Low→High</option>
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
          <option value="az">Domain A→Z</option>
          <option value="za">Domain Z→A</option>
        </select>

        {viewMode === "all" && (
          <select
            value={sortCol}
            onChange={(e) => {
              setSortCol(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-600"
            title="Sort Column"
          >
            <option value="publish_date">By Date</option>
            <option value="domain">By Domain</option>
            <option value="project">By Project</option>
            <option value="employee">By Employee</option>
            <option value="http_status">By HTTP</option>
          </select>
        )}

        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearFilters}
            title="Clear All Filters"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
          >
            <FilterX className="h-3.5 w-3.5" />
          </button>
        )}

        {/* Refresh */}
        <button
          type="button"
          onClick={refreshCurrent}
          title="Refresh"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${summaryLoading || rowsLoading ? "animate-spin" : ""}`}
          />
        </button>

        {/* Import */}
        <button
          type="button"
          onClick={() => setImportOpen(true)}
          title="Bulk Import"
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Upload className="h-3.5 w-3.5" />
          Import
        </button>

        {onOpenManageTypes && (
          <button
            type="button"
            onClick={onOpenManageTypes}
            title="Manage Backlink Types & Domain Mappings"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <Tag className="h-3.5 w-3.5" />
            Types &amp; Domains
          </button>
        )}

        {/* Hover Export */}
        <div
          className="relative"
          onMouseEnter={() => setDownloadHover(true)}
          onMouseLeave={() => setDownloadHover(false)}
        >
          <button
            type="button"
            title="Export Filtered Backlinks"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          {downloadHover && (
            <div className="absolute top-full right-0 z-30 mt-1 flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
              <button
                type="button"
                onClick={() => triggerExport("csv")}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <FileText className="h-3.5 w-3.5 text-slate-500" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => triggerExport("xlsx")}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                XLS
              </button>
              <button
                type="button"
                onClick={() => triggerExport("pdf")}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
              >
                <FileText className="h-3.5 w-3.5" />
                PDF
              </button>
            </div>
          )}
        </div>
      </div>

      {/* SUMMARY VIEW (Unique Backlinks -> Types + Count -> Employee x Project Breakdown -> Added / Last Time) */}
      {viewMode === "summary" ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                  <th scope="col" className="px-3 py-2.5">
                    Backlink Domain
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Types (Count)
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Links
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Employees &times; Projects
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Added Time
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Last Backlink
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    Drill
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summaryLoading ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      <Loader2 className="mr-1.5 inline h-4 w-4 animate-spin" />
                      Loading backlink domain analytics...
                    </td>
                  </tr>
                ) : summaryRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No backlinks match current filters.
                    </td>
                  </tr>
                ) : (
                  summaryRows.map((item) => (
                    <tr
                      key={item.domain}
                      className="transition hover:bg-slate-50/80"
                    >
                      <td className="px-3 py-2.5 align-top">
                        <button
                          type="button"
                          onClick={() => {
                            setDomain(item.domain);
                            setViewMode("all");
                            setPage(1);
                          }}
                          className="group flex items-center gap-2 text-left"
                        >
                          {item.faviconData ? (
                            <img
                              src={item.faviconData}
                              alt=""
                              className="h-4 w-4 shrink-0 rounded-xs object-contain"
                            />
                          ) : (
                            <Globe className="h-4 w-4 shrink-0 text-slate-400" />
                          )}
                          <div>
                            <div className="font-semibold text-slate-900 group-hover:text-blue-700 group-hover:underline">
                              {item.domain}
                            </div>
                            {item.siteName && (
                              <div className="max-w-[180px] truncate text-[11px] text-slate-500">
                                {item.siteName}
                              </div>
                            )}
                          </div>
                        </button>
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        <div className="flex max-w-[220px] flex-wrap gap-1">
                          {item.types.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => {
                                setBacklinkTypeId(String(t.id));
                                setDomain(item.domain);
                                setViewMode("all");
                                setPage(1);
                              }}
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${getPillClass(t.color)}`}
                              title={`Filter ${item.domain} + ${t.name}`}
                            >
                              <span>{t.name}</span>
                              <span className="font-bold opacity-80">
                                {t.count}
                              </span>
                            </button>
                          ))}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 align-top whitespace-nowrap">
                        <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">
                          {item.linksCount}
                        </span>
                        <div className="mt-0.5 text-[10px] text-emerald-700">
                          {item.liveCount} live 2xx
                        </div>
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        <div className="flex max-w-[340px] flex-wrap gap-1">
                          {item.breakdown.map((b) => (
                            <div
                              key={`${b.employeeId}-${b.projectId}`}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px]"
                              title={`Last added ${formatDateTime(b.lastAddedAt)}`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setDomain(item.domain);
                                  setEmployeeId(String(b.employeeId));
                                  setProjectId(String(b.projectId));
                                  setViewMode("all");
                                  setPage(1);
                                }}
                                className="font-medium text-slate-800 hover:text-blue-700"
                              >
                                {b.employeeName} &rarr; {b.projectName} (
                                {b.count})
                              </button>
                              <button
                                type="button"
                                onClick={() => onJumpToProject(b.projectId)}
                                title={`Open ${b.projectName} in Project Table`}
                                className="rounded p-0.5 text-slate-400 hover:bg-blue-100 hover:text-blue-700"
                              >
                                <FolderKanban className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 align-top whitespace-nowrap text-slate-600">
                        <div className="inline-flex items-center gap-1 text-[11px]">
                          <Clock className="h-3 w-3 text-slate-400" />
                          {formatDateTime(item.firstAddedAt)}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        <div className="text-[11px] font-medium whitespace-nowrap text-slate-900">
                          {formatDateTime(item.lastAddedAt)}
                        </div>
                        {item.lastBacklinkUrl && (
                          <a
                            href={item.lastBacklinkUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-0.5 inline-flex max-w-[200px] items-center gap-1 truncate text-[11px] text-blue-600 hover:underline"
                          >
                            <span className="truncate">
                              {item.lastBacklinkUrl.replace(/^https?:\/\//, "")}
                            </span>
                            <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                          </a>
                        )}
                      </td>

                      <td className="px-3 py-2.5 text-right align-top">
                        <button
                          type="button"
                          onClick={() => {
                            setDomain(item.domain);
                            setViewMode("all");
                            setPage(1);
                          }}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Links &rarr;
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ALL BACKLINKS E2E VIEW */
        <div className="space-y-2">
          {/* Bulk Actions Sticky Bar */}
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/90 px-3 py-2 text-xs shadow-xs">
              <span className="font-semibold text-blue-900">
                {selectedIds.length} selected
              </span>

              <div className="h-4 w-px bg-blue-200" />

              {/* Reassign employee */}
              <div className="flex items-center gap-1">
                <select
                  value={bulkEmployeeId}
                  onChange={(e) => setBulkEmployeeId(e.target.value)}
                  className="h-7 rounded-md border border-blue-300 bg-white px-2 text-xs text-slate-800"
                >
                  <option value="">Reassign User...</option>
                  {meta.employees.map((e) => (
                    <option key={e.id} value={String(e.id)}>
                      {e.displayName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={bulkBusy || !bulkEmployeeId}
                  onClick={() => runBulkAction("reassign_employee")}
                  className="h-7 rounded-md bg-slate-900 px-2.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  Apply
                </button>
              </div>

              <div className="h-4 w-px bg-blue-200" />

              {/* Multi-type overwrite */}
              <div className="flex items-center gap-1">
                <MultiTypePicker
                  types={meta.backlinkTypes}
                  selectedIds={bulkTypeIds}
                  onChange={setBulkTypeIds}
                  compact
                  allowEmpty
                  placeholder="Set Types..."
                />
                <button
                  type="button"
                  disabled={bulkBusy || bulkTypeIds.length === 0}
                  onClick={() => runBulkAction("set_types")}
                  className="h-7 rounded-md bg-blue-700 px-2.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  Set
                </button>
              </div>

              <div className="ml-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const chosen = rows.filter((r) => selectedIds.includes(r.id));
                    if (chosen.length === 0) return;
                    const text = formatBacklinkRowsForCopy(chosen, {
                      includeHeader: true,
                      includeEmployee: true,
                    });
                    if (await copyTextToClipboard(text)) {
                      onNotify(`Copied ${chosen.length} row(s)`);
                    }
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-300 bg-white px-2 text-xs font-medium text-blue-800 hover:bg-blue-100/60"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Rows
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const chosen = rows.filter((r) => selectedIds.includes(r.id));
                    if (chosen.length === 0) return;
                    if (
                      await copyTextToClipboard(
                        chosen.map((r) => r.publishedUrl).join("\n")
                      )
                    ) {
                      onNotify(`Copied ${chosen.length} URL(s)`);
                    }
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy URLs
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkAction("show")}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Show
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkAction("hide")}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  Hide
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkAction("delete")}
                  className="inline-flex h-7 items-center gap-1 rounded-md bg-rose-600 px-2.5 text-xs font-medium text-white hover:bg-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                    <th scope="col" className="w-8 px-2.5 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={
                          rows.length > 0 &&
                          rows.every((r) => selectedIds.includes(r.id))
                        }
                        onChange={toggleAllVisible}
                        aria-label="Select all visible backlinks"
                      />
                    </th>
                    <th scope="col" className="px-2.5 py-2.5">
                      Date &amp; Time
                    </th>
                    <th scope="col" className="px-2.5 py-2.5">
                      Project
                    </th>
                    <th scope="col" className="px-2.5 py-2.5">
                      Employee
                    </th>
                    <th scope="col" className="px-2.5 py-2.5">
                      Types
                    </th>
                    <th scope="col" className="px-2.5 py-2.5">
                      Target URL
                    </th>
                    <th scope="col" className="px-2.5 py-2.5">
                      Published URL &amp; Domain
                    </th>
                    <th scope="col" className="px-2.5 py-2.5">
                      HTTP
                    </th>
                    <th scope="col" className="px-2.5 py-2.5 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rowsLoading ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        <Loader2 className="mr-1.5 inline h-4 w-4 animate-spin" />
                        Loading backlinks...
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        No backlinks match current filters.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => {
                      const httpBadge = getHttpStatusBadge(row.httpStatus);
                      const rowTypes =
                        row.types && row.types.length > 0
                          ? row.types
                          : [
                              {
                                id: row.backlinkTypeId,
                                name: row.backlinkTypeName,
                                color: row.backlinkTypeColor,
                              },
                            ];
                      const isBusy = rowBusyId === row.id;
                      return (
                        <tr
                          key={row.id}
                          className={`transition hover:bg-slate-50/80 ${
                            !row.isVisibleInReport ? "opacity-60" : ""
                          }`}
                        >
                          <td className="px-2.5 py-2 text-center align-top">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(row.id)}
                              onChange={() => toggleRow(row.id)}
                              aria-label={`Select backlink ${row.id}`}
                            />
                          </td>

                          <td className="px-2.5 py-2 align-top whitespace-nowrap">
                            <div className="font-mono text-[11px] font-medium text-slate-900">
                              {row.publishDate}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {formatDateTime(row.createdAt)}
                            </div>
                          </td>

                          <td className="px-2.5 py-2 align-top whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onJumpToProject(row.projectId)}
                              title={`Open ${row.projectName} in Project Table`}
                              className="inline-flex items-center gap-1.5 font-medium text-slate-900 hover:text-blue-700 hover:underline"
                            >
                              {row.projectFaviconData && (
                                <img
                                  src={row.projectFaviconData}
                                  alt=""
                                  className="h-3.5 w-3.5 rounded-xs object-contain"
                                />
                              )}
                              <span>{row.projectName}</span>
                            </button>
                          </td>

                          <td className="px-2.5 py-2 align-top whitespace-nowrap text-slate-700">
                            <button
                              type="button"
                              onClick={() => {
                                setEmployeeId(String(row.employeeId));
                                setPage(1);
                              }}
                              className="hover:text-blue-700 hover:underline"
                            >
                              {row.employeeName}
                            </button>
                          </td>

                          <td className="px-2.5 py-2 align-top">
                            <div className="flex max-w-[170px] flex-wrap gap-1">
                              {rowTypes.map((t) => (
                                <span
                                  key={t.id}
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${getPillClass(t.color)}`}
                                >
                                  {t.name}
                                </span>
                              ))}
                            </div>
                          </td>

                          <td className="max-w-[180px] px-2.5 py-2 align-top">
                            <a
                              href={row.targetUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="block truncate text-[11px] text-slate-600 hover:text-blue-700 hover:underline"
                              title={row.targetUrl}
                            >
                              {row.targetUrl.replace(/^https?:\/\//, "")}
                            </a>
                          </td>

                          <td className="max-w-[240px] px-2.5 py-2 align-top">
                            <a
                              href={row.publishedUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex max-w-full items-center gap-1 font-medium text-blue-700 hover:underline"
                              title={row.publishedUrl}
                            >
                              <span className="truncate">
                                {row.publishedUrl.replace(/^https?:\/\//, "")}
                              </span>
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                            <div className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-500">
                              {row.domainFaviconData && (
                                <img
                                  src={row.domainFaviconData}
                                  alt=""
                                  className="h-3 w-3 rounded-xs object-contain"
                                />
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setDomain(row.backlinkDomain);
                                  setPage(1);
                                }}
                                className="hover:text-slate-900 hover:underline"
                              >
                                {row.backlinkDomain}
                              </button>
                            </div>
                          </td>

                          <td className="px-2.5 py-2 align-top whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => recheckHttp(row)}
                                title={
                                  row.httpError ||
                                  (row.httpStatusCheckedAt
                                    ? `Checked ${formatDateTime(row.httpStatusCheckedAt)} — click to recheck`
                                    : "Click to run HTML + HTTP check")
                                }
                                className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${httpBadge.className}`}
                              >
                                {httpBadge.label}
                              </button>
                              <span
                                className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9px] font-semibold ${getQaStatusBadge(row.qaStatus).className}`}
                                title={`QA Status: ${row.qaStatus || "pending"}${row.canonicalUrl ? ` | Canon: ${row.canonicalUrl}` : ""}`}
                              >
                                {getQaStatusBadge(row.qaStatus).label}
                              </span>
                              {getRelBadge(row.linkRel) && (
                                <span
                                  className={`inline-flex items-center rounded border px-1 py-0.5 text-[9px] font-semibold ${getRelBadge(row.linkRel)!.className}`}
                                  title={`Link rel: ${row.linkRel}`}
                                >
                                  {getRelBadge(row.linkRel)!.label}
                                </span>
                              )}
                              <a
                                href={`https://www.google.com/search?q=${encodeURIComponent(`site:${row.publishedUrl}`)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Check Google index: site:${row.publishedUrl}`}
                                className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-200 bg-white text-[10px] font-bold text-blue-600 hover:bg-blue-50"
                              >
                                G
                              </a>
                            </div>
                            {row.anchorText && (
                              <div
                                className="mt-0.5 max-w-[140px] truncate text-[10px] text-slate-500"
                                title={`Anchor: ${row.anchorText}`}
                              >
                                &ldquo;{row.anchorText}&rdquo;
                              </div>
                            )}
                          </td>

                          <td className="px-2.5 py-2 text-right align-top whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  const text = formatBacklinkRowsForCopy([row], {
                                    includeHeader: false,
                                    includeEmployee: true,
                                  });
                                  if (await copyTextToClipboard(text)) {
                                    setCopiedRowId(row.id);
                                    setTimeout(
                                      () =>
                                        setCopiedRowId((prev) =>
                                          prev === row.id ? null : prev
                                        ),
                                      1500
                                    );
                                  }
                                }}
                                title="Copy row"
                                aria-label={`Copy backlink row #${row.id}`}
                                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              >
                                {copiedRowId === row.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => toggleVisibility(row)}
                                title={
                                  row.isVisibleInReport
                                    ? "Visible in report (click to hide)"
                                    : "Hidden from report (click to show)"
                                }
                                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                              >
                                {row.isVisibleInReport ? (
                                  <Eye className="h-3.5 w-3.5" />
                                ) : (
                                  <EyeOff className="h-3.5 w-3.5 text-amber-600" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setDiffBacklinkId(row.id)}
                                title={`Edit History (${row.versionCount})`}
                                className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100"
                              >
                                <GitCompare className="h-3.5 w-3.5" />
                                {row.versionCount > 0 && (
                                  <span>{row.versionCount}</span>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingRow(row)}
                                title="Edit Backlink"
                                className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-blue-700"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => deleteSingle(row)}
                                title="Delete Backlink"
                                className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <span>
                  {pagination.filteredCount} / {pagination.totalCount} links
                </span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="h-7 rounded border border-slate-300 bg-white px-1.5 text-xs text-slate-800"
                >
                  {PAGE_SIZE_OPTIONS.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}/pg
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 disabled:opacity-40"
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
                  className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <BulkImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        meta={meta}
        onImported={() => {
          refreshCurrent();
        }}
      />
      <EditBacklinkModal
        row={editingRow}
        onClose={() => setEditingRow(null)}
        meta={meta}
        user={currentUser}
        onSaved={() => {
          setEditingRow(null);
          refreshCurrent();
        }}
      />
      <DiffHistoryModal
        backlinkId={diffBacklinkId}
        onClose={() => setDiffBacklinkId(null)}
      />
    </div>
  );
}
