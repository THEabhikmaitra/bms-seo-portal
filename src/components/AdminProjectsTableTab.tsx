"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Archive,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FilterX,
  GitCompare,
  Globe,
  Link2,
  Loader2,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Target,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import {
  type BacklinkRow,
  type MetaPayload,
  type SessionUser,
  getHttpStatusBadge,
  getPillClass,
} from "@/lib/types";
import { BulkImportModal } from "./BulkImportModal";
import { DiffHistoryModal } from "./DiffHistoryModal";
import { EditBacklinkModal } from "./EditBacklinkModal";
import { ModalDialog } from "./ModalDialog";
import {
  getProjectLifecycleStatus,
  PROJECT_STATUS_BADGE,
  ProjectManageModal,
  type ProjectLifecycleStatus,
} from "./ProjectManageModal";
import { SearchSelect } from "./SearchSelect";
import type { BacklinksTableFilterSeed } from "./AdminBacklinksTableTab";

interface ProjectTargetLink {
  id: number;
  projectId: number;
  url: string;
  label: string | null;
  isActive: boolean;
  createdAt: string;
}

interface ProjectAssignedUser {
  projectId: number;
  userId: number;
  username: string;
  displayName: string;
  assignedAt: string;
}

interface ProjectContributor {
  projectId: number;
  employeeId: number;
  username: string;
  displayName: string;
  linksCount: number;
  lastAddedAt: string;
}

interface ProjectDomainItem {
  domain: string;
  faviconData: string | null;
  siteName: string | null;
  linksCount: number;
  liveCount: number;
  firstAddedAt: string;
  lastAddedAt: string;
  types: Array<{ id: number; name: string; color: string }>;
}

interface ProjectOverviewRow {
  id: number;
  name: string;
  domain: string;
  siteName: string | null;
  faviconData: string | null;
  groupName?: string | null;
  tags?: string[];
  status?: ProjectLifecycleStatus;
  isActive: boolean;
  createdAt: string;
  targetLinks: ProjectTargetLink[];
  assignedUsers: ProjectAssignedUser[];
  contributors: ProjectContributor[];
  domainsBreakdown: ProjectDomainItem[];
  uniqueDomainsCount: number;
  totalLinks: number;
  lastBacklinkAt: string | null;
}

export interface ProjectJumpSeed {
  projectId?: string;
  nonce?: number;
}

interface AdminProjectsTableTabProps {
  currentUser: SessionUser;
  meta: MetaPayload;
  usersList: Array<{ id: number; username: string; displayName: string }>;
  syncVersion?: number;
  initialProjectSeed?: ProjectJumpSeed | null;
  onRefreshAll: () => void;
  onOpenTransfer: (projectId: number) => void;
  onOpenManageProjects?: (projectId?: number) => void;
  onJumpToBacklinks: (filter: BacklinksTableFilterSeed) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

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

export function AdminProjectsTableTab({
  currentUser,
  meta,
  usersList,
  syncVersion = 0,
  initialProjectSeed,
  onRefreshAll,
  onOpenTransfer,
  onOpenManageProjects,
  onJumpToBacklinks,
  onNotify,
}: AdminProjectsTableTabProps) {
  const [q, setQ] = useState("");
  const [projectId, setProjectId] = useState(
    initialProjectSeed?.projectId || ""
  );
  const [employeeId, setEmployeeId] = useState("");
  const [backlinkTypeId, setBacklinkTypeId] = useState("");
  const [domain, setDomain] = useState("");
  const [preset, setPreset] = useState("all");
  const [sortMode, setSortMode] = useState("freq_desc");

  const [projects, setProjects] = useState<ProjectOverviewRow[]>([]);
  const [totals, setTotals] = useState({ totalProjects: 0, totalLinks: 0 });
  const [loading, setLoading] = useState(false);
  const [projEditModalId, setProjEditModalId] = useState<number | null>(null);
  const [projManageOpen, setProjManageOpen] = useState(false);

  // Expansion states:
  // Level 1: expanded projects
  const [expandedProjects, setExpandedProjects] = useState<number[]>(
    initialProjectSeed?.projectId ? [Number(initialProjectSeed.projectId)] : []
  );
  // Expanded target links popover/drawer per project
  const [expandedTargetsProjects, setExpandedTargetsProjects] = useState<
    number[]
  >([]);
  // Level 2: expanded (projectId:domain) -> fetched backlink rows
  const [expandedDomainKeys, setExpandedDomainKeys] = useState<string[]>([]);
  const [domainLinksMap, setDomainLinksMap] = useState<
    Record<string, BacklinkRow[]>
  >({});
  const [loadingDomainKey, setLoadingDomainKey] = useState<string | null>(null);

  // Sync external jump seed
  useEffect(() => {
    if (!initialProjectSeed) return;
    setProjectId(initialProjectSeed.projectId || "");
    const numId = Number(initialProjectSeed.projectId || 0);
    if (numId > 0) {
      setExpandedProjects((prev) =>
        prev.includes(numId) ? prev : [...prev, numId]
      );
    }
  }, [initialProjectSeed]);

  // Bulk selection & actions
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignUserIds, setAssignUserIds] = useState<number[]>([]);

  // Modals & row tools
  const [importOpen, setImportOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<BacklinkRow | null>(null);
  const [diffBacklinkId, setDiffBacklinkId] = useState<number | null>(null);
  const [rowBusyId, setRowBusyId] = useState<number | null>(null);
  const [downloadHover, setDownloadHover] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set("q", q.trim());
      if (projectId) sp.set("projectId", projectId);
      if (employeeId) sp.set("employeeId", employeeId);
      if (backlinkTypeId) sp.set("backlinkTypeId", backlinkTypeId);
      if (domain) sp.set("domain", domain);
      if (preset !== "all") sp.set("preset", preset);
      sp.set("sortMode", sortMode);

      const res = await fetch(`/api/admin/projects-overview?${sp.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setProjects(data.projects || []);
        setTotals(data.totals || { totalProjects: 0, totalLinks: 0 });
        setSelectedIds([]);
      } else {
        onNotify(data.error || "Failed to load projects overview", true);
      }
    } catch {
      onNotify("Network error loading projects overview", true);
    } finally {
      setLoading(false);
    }
  }, [q, projectId, employeeId, backlinkTypeId, domain, preset, sortMode, onNotify]);

  useEffect(() => {
    loadOverview();
    setDomainLinksMap({});
  }, [loadOverview, syncVersion]);

  const fetchDomainBacklinks = useCallback(
    async (projId: number, dom: string) => {
      const key = `${projId}:${dom}`;
      setLoadingDomainKey(key);
      try {
        const sp = new URLSearchParams({
          projectId: String(projId),
          domain: dom,
          pageSize: "200",
          sortMode: "newest",
        });
        if (employeeId) sp.set("employeeId", employeeId);
        if (backlinkTypeId) sp.set("backlinkTypeId", backlinkTypeId);
        if (preset !== "all") sp.set("preset", preset);

        const res = await fetch(`/api/backlinks?${sp.toString()}`);
        const data = await res.json();
        if (res.ok) {
          setDomainLinksMap((prev) => ({ ...prev, [key]: data.rows || [] }));
        } else {
          onNotify(data.error || "Failed to load domain links", true);
        }
      } catch {
        onNotify("Network error loading domain links", true);
      } finally {
        setLoadingDomainKey(null);
      }
    },
    [employeeId, backlinkTypeId, preset, onNotify]
  );

  function toggleProjectExpand(projId: number) {
    setExpandedProjects((prev) =>
      prev.includes(projId)
        ? prev.filter((id) => id !== projId)
        : [...prev, projId]
    );
  }

  function toggleTargetsExpand(projId: number) {
    setExpandedTargetsProjects((prev) =>
      prev.includes(projId)
        ? prev.filter((id) => id !== projId)
        : [...prev, projId]
    );
  }

  function toggleDomainExpand(projId: number, dom: string) {
    const key = `${projId}:${dom}`;
    if (expandedDomainKeys.includes(key)) {
      setExpandedDomainKeys((prev) => prev.filter((k) => k !== key));
      return;
    }
    setExpandedDomainKeys((prev) => [...prev, key]);
    fetchDomainBacklinks(projId, dom);
  }

  function refreshEverything() {
    loadOverview();
    setDomainLinksMap({});
    setExpandedDomainKeys([]);
    onRefreshAll();
  }

  function clearFilters() {
    setQ("");
    setProjectId("");
    setEmployeeId("");
    setBacklinkTypeId("");
    setDomain("");
    setPreset("all");
  }

  function toggleSelect(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSelectAll() {
    const ids = projects.map((p) => p.id);
    if (ids.length > 0 && ids.every((id) => selectedIds.includes(id))) {
      setSelectedIds([]);
    } else {
      setSelectedIds(ids);
    }
  }

  async function runBulkAction(
    action: "activate" | "pause" | "archive" | "deactivate" | "delete" | "assign_users" | "refresh_meta",
    extraUserIds?: number[]
  ) {
    if (selectedIds.length === 0) return;
    if (
      action === "delete" &&
      !window.confirm(
        `Delete ${selectedIds.length} selected project(s) and all their links?`
      )
    ) {
      return;
    }
    setBulkBusy(true);
    try {
      const res = await fetch("/api/admin/projects/bulk-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectIds: selectedIds,
          action,
          assignedUserIds: extraUserIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || "Bulk project action failed", true);
      } else {
        onNotify(`Updated ${data.affected ?? selectedIds.length} projects`);
        setAssignModalOpen(false);
        setSelectedIds([]);
        loadOverview();
        onRefreshAll();
      }
    } catch {
      onNotify("Network error running project bulk action", true);
    } finally {
      setBulkBusy(false);
    }
  }

  async function toggleRowVisibility(row: BacklinkRow) {
    setRowBusyId(row.id);
    try {
      const res = await fetch(`/api/backlinks/${row.id}/visibility`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isVisibleInReport: !row.isVisibleInReport }),
      });
      if (res.ok) {
        fetchDomainBacklinks(row.projectId, row.backlinkDomain);
      }
    } finally {
      setRowBusyId(null);
    }
  }

  async function deleteSingleLink(row: BacklinkRow) {
    if (!window.confirm(`Delete ${row.publishedUrl}?`)) return;
    setRowBusyId(row.id);
    try {
      const res = await fetch(`/api/backlinks/${row.id}`, { method: "DELETE" });
      if (res.ok) {
        onNotify("Backlink deleted");
        fetchDomainBacklinks(row.projectId, row.backlinkDomain);
        loadOverview();
        onRefreshAll();
      }
    } finally {
      setRowBusyId(null);
    }
  }

  function triggerExport(format: "csv" | "xlsx" | "pdf") {
    const sp = new URLSearchParams({ format });
    if (q.trim()) sp.set("q", q.trim());
    if (projectId) sp.set("projectId", projectId);
    if (employeeId) sp.set("employeeId", employeeId);
    if (backlinkTypeId) sp.set("backlinkTypeId", backlinkTypeId);
    if (domain) sp.set("domain", domain);
    if (preset !== "all") sp.set("preset", preset);
    sp.set("sortMode", sortMode);
    window.open(`/api/admin/export-projects?${sp.toString()}`, "_blank");
  }

  const hasActiveFilters = Boolean(
    q || projectId || employeeId || backlinkTypeId || domain || preset !== "all"
  );

  return (
    <div className="space-y-1.5">
      {/* Unified Inline Toolbar */}
      <div className="m-0 flex flex-wrap items-center gap-1 p-0">
        <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">
          {totals.totalProjects} Projects &middot; {totals.totalLinks} Links
        </span>

        <div className="relative min-w-[160px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search project, domain, site name..."
            className="h-8 w-full rounded-lg border border-slate-300 bg-white pr-2.5 pl-8 text-xs text-slate-900 outline-none focus:border-blue-600"
          />
        </div>

        <div className="w-[145px]">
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
            onChange={setProjectId}
          />
        </div>

        <div className="w-[130px]">
          <SearchSelect
            ariaLabel="Filter by Working User"
            placeholder="All Users"
            searchPlaceholder="Search user..."
            options={[
              { value: "", label: "All Users" },
              ...meta.employees.map((e) => ({
                value: String(e.id),
                label: e.displayName,
                subLabel: `@${e.username}`,
                keywords: `${e.displayName} ${e.username}`,
              })),
            ]}
            value={employeeId}
            onChange={setEmployeeId}
          />
        </div>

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
            onChange={setBacklinkTypeId}
          />
        </div>

        <div className="w-[140px]">
          <SearchSelect
            ariaLabel="Filter by Created Backlink Domain"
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
            onChange={setDomain}
          />
        </div>

        <select
          value={preset}
          onChange={(e) => setPreset(e.target.value)}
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

        <select
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value)}
          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-600"
          title="Sort Projects"
        >
          <option value="freq_desc">Links: High→Low</option>
          <option value="freq_asc">Links: Low→High</option>
          <option value="newest">Last Activity</option>
          <option value="oldest">Oldest</option>
          <option value="az">Name A→Z</option>
          <option value="za">Name Z→A</option>
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearFilters}
            title="Clear Filters"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
          >
            <FilterX className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={refreshEverything}
          title="Refresh"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
          />
        </button>

        <button
          type="button"
          onClick={() => setImportOpen(true)}
          title="Import Projects / Targets / Links"
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Upload className="h-3.5 w-3.5" />
          Import
        </button>

        {onOpenManageProjects && (
          <button
            type="button"
            onClick={() =>
              onOpenManageProjects(projectId ? Number(projectId) : undefined)
            }
            title="Add Project & Manage Target Links"
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Projects &amp; Targets
          </button>
        )}

        <div
          className="relative"
          onMouseEnter={() => setDownloadHover(true)}
          onMouseLeave={() => setDownloadHover(false)}
        >
          <button
            type="button"
            title="Export Projects Table"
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

      {/* Bulk Project Actions */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/90 px-3 py-2 text-xs shadow-xs">
          <span className="font-semibold text-blue-900">
            {selectedIds.length} project(s) selected
          </span>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => {
              setAssignUserIds([]);
              setAssignModalOpen(true);
            }}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Users className="h-3.5 w-3.5" />
            Assign Users
          </button>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => runBulkAction("refresh_meta")}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Pull Meta / Favicons
          </button>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => runBulkAction("activate")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
            >
              <Power className="h-3.5 w-3.5" />
              Activate
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => runBulkAction("pause")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 text-xs font-medium text-amber-800 hover:bg-amber-100"
            >
              <PauseCircle className="h-3.5 w-3.5" />
              Pause
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => runBulkAction("archive")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2 text-xs font-medium text-slate-700 hover:bg-slate-200"
            >
              <Archive className="h-3.5 w-3.5" />
              Archive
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

      {/* Projects Drill-Down Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                <th scope="col" className="w-8 px-2.5 py-2.5 text-center">
                  <input
                    type="checkbox"
                    checked={
                      projects.length > 0 &&
                      projects.every((p) => selectedIds.includes(p.id))
                    }
                    onChange={toggleSelectAll}
                    aria-label="Select all projects"
                  />
                </th>
                <th scope="col" className="w-8 px-1 py-2.5 text-center">
                  &gt;
                </th>
                <th scope="col" className="px-2.5 py-2.5">
                  Project
                </th>
                <th scope="col" className="px-2.5 py-2.5">
                  Project Links (Targets)
                </th>
                <th scope="col" className="px-2.5 py-2.5">
                  Users Working On
                </th>
                <th scope="col" className="px-2.5 py-2.5">
                  Created Backlink Domains (Count)
                </th>
                <th scope="col" className="px-2.5 py-2.5">
                  Totals &amp; Last Activity
                </th>
                <th scope="col" className="px-2.5 py-2.5 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    <Loader2 className="mr-1.5 inline h-4 w-4 animate-spin" />
                    Loading projects overview...
                  </td>
                </tr>
              ) : projects.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    No projects match current filters.
                  </td>
                </tr>
              ) : (
                projects.map((proj) => {
                  const isExpanded = expandedProjects.includes(proj.id);
                  const targetsOpen = expandedTargetsProjects.includes(proj.id);
                  return (
                    <React.Fragment key={proj.id}>
                      <tr
                        className={`transition hover:bg-slate-50/80 ${
                          !proj.isActive ? "bg-slate-50/40 opacity-70" : ""
                        }`}
                      >
                        <td className="px-2.5 py-2.5 text-center align-top">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(proj.id)}
                            onChange={() => toggleSelect(proj.id)}
                            aria-label={`Select project ${proj.name}`}
                          />
                        </td>

                        <td className="px-1 py-2.5 text-center align-top">
                          <button
                            type="button"
                            onClick={() => toggleProjectExpand(proj.id)}
                            title={
                              isExpanded
                                ? "Collapse backlink domains"
                                : "Expand created backlink domains"
                            }
                            className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </td>

                        {/* Project Name + Favicon + Created Time */}
                        <td className="px-2.5 py-2.5 align-top">
                          <div className="flex items-start gap-2">
                            {proj.faviconData ? (
                              <img
                                src={proj.faviconData}
                                alt=""
                                className="mt-0.5 h-4 w-4 shrink-0 rounded-xs object-contain"
                              />
                            ) : (
                              <Globe className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                            )}
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-slate-900">
                                  {proj.name}
                                </span>
                                {getProjectLifecycleStatus(proj) !== "active" && (
                                  <span
                                    className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${
                                      PROJECT_STATUS_BADGE[getProjectLifecycleStatus(proj)].cls
                                    }`}
                                  >
                                    {PROJECT_STATUS_BADGE[getProjectLifecycleStatus(proj)].label}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-600">
                                {proj.domain}
                              </div>
                              {proj.siteName && (
                                <div className="max-w-[180px] truncate text-[10px] text-slate-400">
                                  {proj.siteName}
                                </div>
                              )}
                              <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-slate-400">
                                <Clock className="h-2.5 w-2.5" />
                                Added {formatDateTime(proj.createdAt)}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Project Links / Target Links */}
                        <td className="px-2.5 py-2.5 align-top">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => toggleTargetsExpand(proj.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                            >
                              <Target className="h-3 w-3 text-blue-600" />
                              <span>{proj.targetLinks.length} links</span>
                              {targetsOpen ? (
                                <ChevronDown className="h-3 w-3" />
                              ) : (
                                <ChevronRight className="h-3 w-3" />
                              )}
                            </button>
                            {onOpenManageProjects && (
                              <button
                                type="button"
                                onClick={() => onOpenManageProjects(proj.id)}
                                title={`Add Target Link(s) to ${proj.name}`}
                                className="inline-flex h-6 w-6 items-center justify-center rounded border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            )}
                          </div>

                          {targetsOpen && (
                            <div className="mt-1.5 max-h-40 max-w-[260px] space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-1.5">
                              {proj.targetLinks.length === 0 ? (
                                <div className="text-[10px] text-slate-400">
                                  No target links yet
                                </div>
                              ) : (
                                proj.targetLinks.map((t) => (
                                  <div
                                    key={t.id}
                                    className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[10px]"
                                  >
                                    <a
                                      href={t.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="flex items-center gap-1 font-medium text-blue-700 hover:underline"
                                    >
                                      <span className="truncate">
                                        {t.label ||
                                          t.url.replace(/^https?:\/\//, "")}
                                      </span>
                                      <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                                    </a>
                                    <div className="text-[9px] text-slate-400">
                                      {formatDateTime(t.createdAt)}
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </td>

                        {/* Users Working On (Assigned + Contributors) */}
                        <td className="px-2.5 py-2.5 align-top">
                          <div className="max-w-[230px] space-y-1">
                            {proj.assignedUsers.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {proj.assignedUsers.map((au) => (
                                  <span
                                    key={au.userId}
                                    title={`Assigned ${formatDateTime(au.assignedAt)}`}
                                    className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-800"
                                  >
                                    <CheckCircle2 className="h-2.5 w-2.5" />
                                    {au.displayName}
                                  </span>
                                ))}
                              </div>
                            )}
                            {proj.contributors.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {proj.contributors.map((c) => (
                                  <button
                                    key={c.employeeId}
                                    type="button"
                                    onClick={() =>
                                      onJumpToBacklinks({
                                        projectId: String(proj.id),
                                        employeeId: String(c.employeeId),
                                        viewMode: "all",
                                      })
                                    }
                                    title={`Last link ${formatDateTime(c.lastAddedAt)} — view links`}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700 hover:border-blue-400 hover:text-blue-700"
                                  >
                                    <span>{c.displayName}</span>
                                    <span className="font-bold text-slate-900">
                                      {c.linksCount}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                            {proj.assignedUsers.length === 0 &&
                              proj.contributors.length === 0 && (
                                <span className="text-[11px] text-slate-400">
                                  Unassigned
                                </span>
                              )}
                          </div>
                        </td>

                        {/* Created Backlink Domains (Clickable Preview Chips) */}
                        <td className="px-2.5 py-2.5 align-top">
                          {proj.domainsBreakdown.length === 0 ? (
                            <span className="text-[11px] text-slate-400">
                              No domains yet
                            </span>
                          ) : (
                            <div className="flex max-w-[300px] flex-wrap gap-1">
                              {proj.domainsBreakdown.slice(0, 6).map((dom) => (
                                <button
                                  key={dom.domain}
                                  type="button"
                                  onClick={() => {
                                    if (!isExpanded) {
                                      setExpandedProjects((prev) => [
                                        ...prev,
                                        proj.id,
                                      ]);
                                    }
                                    toggleDomainExpand(proj.id, dom.domain);
                                  }}
                                  title={`Expand ${dom.domain} (${dom.linksCount} links, last ${formatDateTime(dom.lastAddedAt)})`}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-800 hover:border-blue-400 hover:bg-blue-50"
                                >
                                  {dom.faviconData && (
                                    <img
                                      src={dom.faviconData}
                                      alt=""
                                      className="h-3 w-3 rounded-xs object-contain"
                                    />
                                  )}
                                  <span className="max-w-[110px] truncate font-medium">
                                    {dom.domain}
                                  </span>
                                  <span className="rounded bg-slate-900 px-1 text-[9px] font-bold text-white">
                                    {dom.linksCount}
                                  </span>
                                </button>
                              ))}
                              {proj.domainsBreakdown.length > 6 && (
                                <button
                                  type="button"
                                  onClick={() => toggleProjectExpand(proj.id)}
                                  className="rounded-md border border-dashed border-slate-300 px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100"
                                >
                                  +{proj.domainsBreakdown.length - 6} more
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Totals + Last Activity */}
                        <td className="px-2.5 py-2.5 align-top whitespace-nowrap">
                          <div className="font-mono text-xs font-bold text-slate-900">
                            {proj.totalLinks} links
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {proj.uniqueDomainsCount} domains
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-400">
                            Last: {formatDateTime(proj.lastBacklinkAt)}
                          </div>
                        </td>

                        {/* Actions */}
                        <td className="px-2.5 py-2.5 text-right align-top whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setProjEditModalId(proj.id);
                                setProjManageOpen(true);
                              }}
                              title="Edit Project Name, Link, Group, Status"
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                            >
                              <Pencil className="h-3 w-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const st = getProjectLifecycleStatus(proj);
                                await fetch(`/api/admin/projects/${proj.id}`, {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    status: st === "paused" ? "active" : "paused",
                                  }),
                                });
                                refreshEverything();
                              }}
                              title={getProjectLifecycleStatus(proj) === "paused" ? "Resume Project" : "Pause Project"}
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-1 text-[11px] font-medium ${
                                getProjectLifecycleStatus(proj) === "paused"
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                  : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                              }`}
                            >
                              {getProjectLifecycleStatus(proj) === "paused" ? (
                                <Play className="h-3 w-3" />
                              ) : (
                                <PauseCircle className="h-3 w-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const st = getProjectLifecycleStatus(proj);
                                await fetch(`/api/admin/projects/${proj.id}`, {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    status: st === "archived" ? "active" : "archived",
                                  }),
                                });
                                refreshEverything();
                              }}
                              title={getProjectLifecycleStatus(proj) === "archived" ? "Restore Project" : "Archive Project"}
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-1 text-[11px] font-medium ${
                                getProjectLifecycleStatus(proj) === "archived"
                                  ? "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                                  : "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200"
                              }`}
                            >
                              {getProjectLifecycleStatus(proj) === "archived" ? (
                                <RotateCcw className="h-3 w-3" />
                              ) : (
                                <Archive className="h-3 w-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenTransfer(proj.id)}
                              title="Transfer / Assign Users"
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                            >
                              <ArrowLeftRight className="h-3 w-3" />
                              Transfer
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToBacklinks({
                                  projectId: String(proj.id),
                                  viewMode: "all",
                                })
                              }
                              title="Open Project in Backlink Table"
                              className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                            >
                              <Link2 className="h-3 w-3" />
                              Links
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`Delete project "${proj.name}" (${proj.domain})?`)) return;
                                await fetch(`/api/admin/projects/${proj.id}`, { method: "DELETE" });
                                refreshEverything();
                              }}
                              title="Delete Project"
                              className="inline-flex items-center rounded border border-rose-200 bg-rose-50 px-1.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* LEVEL 1 DRILL-DOWN: Backlink Domains Created For This Project */}
                      {isExpanded && (
                        <tr>
                          <td
                            colSpan={8}
                            className="bg-slate-50/90 px-4 py-3 shadow-inner"
                          >
                            <div className="rounded-lg border border-slate-200 bg-white">
                              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100/70 px-3 py-1.5 text-[11px] font-semibold text-slate-700">
                                <span>
                                  Created Backlink Domains for {proj.name} (
                                  {proj.domainsBreakdown.length})
                                </span>
                                <span className="text-[10px] font-normal text-slate-500">
                                  Click &gt; on any domain to view all links &amp;
                                  timestamps
                                </span>
                              </div>

                              {proj.domainsBreakdown.length === 0 ? (
                                <div className="p-4 text-center text-xs text-slate-500">
                                  No backlinks created yet for this project.
                                </div>
                              ) : (
                                <table className="w-full border-collapse text-left text-xs">
                                  <thead>
                                    <tr className="border-b border-slate-200 text-[10px] font-semibold text-slate-500 uppercase">
                                      <th
                                        scope="col"
                                        className="w-8 px-2 py-1.5 text-center"
                                      >
                                        &gt;
                                      </th>
                                      <th scope="col" className="px-2.5 py-1.5">
                                        Backlink Domain
                                      </th>
                                      <th scope="col" className="px-2.5 py-1.5">
                                        Types
                                      </th>
                                      <th scope="col" className="px-2.5 py-1.5">
                                        Count
                                      </th>
                                      <th scope="col" className="px-2.5 py-1.5">
                                        First Added
                                      </th>
                                      <th scope="col" className="px-2.5 py-1.5">
                                        Last Added
                                      </th>
                                      <th
                                        scope="col"
                                        className="px-2.5 py-1.5 text-right"
                                      >
                                        Jump
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {proj.domainsBreakdown.map((dom) => {
                                      const domKey = `${proj.id}:${dom.domain}`;
                                      const domOpen =
                                        expandedDomainKeys.includes(domKey);
                                      const domLinks =
                                        domainLinksMap[domKey] || [];
                                      const isLoadingDom =
                                        loadingDomainKey === domKey;

                                      return (
                                        <React.Fragment key={domKey}>
                                          <tr className="hover:bg-blue-50/40">
                                            <td className="px-2 py-1.5 text-center">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  toggleDomainExpand(
                                                    proj.id,
                                                    dom.domain
                                                  )
                                                }
                                                className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                                              >
                                                {domOpen ? (
                                                  <ChevronDown className="h-3 w-3" />
                                                ) : (
                                                  <ChevronRight className="h-3 w-3" />
                                                )}
                                              </button>
                                            </td>

                                            <td className="px-2.5 py-1.5">
                                              <div className="flex items-center gap-1.5">
                                                {dom.faviconData ? (
                                                  <img
                                                    src={dom.faviconData}
                                                    alt=""
                                                    className="h-3.5 w-3.5 rounded-xs object-contain"
                                                  />
                                                ) : (
                                                  <Globe className="h-3.5 w-3.5 text-slate-400" />
                                                )}
                                                <span className="font-semibold text-slate-900">
                                                  {dom.domain}
                                                </span>
                                                {dom.siteName && (
                                                  <span className="max-w-[160px] truncate text-[10px] text-slate-400">
                                                    {dom.siteName}
                                                  </span>
                                                )}
                                              </div>
                                            </td>

                                            <td className="px-2.5 py-1.5">
                                              <div className="flex flex-wrap gap-1">
                                                {dom.types.map((t) => (
                                                  <span
                                                    key={t.id}
                                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${getPillClass(t.color)}`}
                                                  >
                                                    {t.name}
                                                  </span>
                                                ))}
                                              </div>
                                            </td>

                                            <td className="px-2.5 py-1.5 font-mono font-semibold text-slate-900">
                                              {dom.linksCount}{" "}
                                              <span className="font-sans text-[10px] font-normal text-emerald-700">
                                                ({dom.liveCount} live)
                                              </span>
                                            </td>

                                            <td className="px-2.5 py-1.5 whitespace-nowrap text-[11px] text-slate-600">
                                              {formatDateTime(dom.firstAddedAt)}
                                            </td>

                                            <td className="px-2.5 py-1.5 whitespace-nowrap text-[11px] font-medium text-slate-900">
                                              {formatDateTime(dom.lastAddedAt)}
                                            </td>

                                            <td className="px-2.5 py-1.5 text-right">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onJumpToBacklinks({
                                                    projectId: String(proj.id),
                                                    domain: dom.domain,
                                                    viewMode: "all",
                                                  })
                                                }
                                                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100"
                                              >
                                                In Backlink Table &rarr;
                                              </button>
                                            </td>
                                          </tr>

                                          {/* LEVEL 2 DRILL-DOWN: All Backlinks for (Project, Domain) with Date & Time */}
                                          {domOpen && (
                                            <tr>
                                              <td
                                                colSpan={7}
                                                className="bg-slate-100/70 px-4 py-2"
                                              >
                                                {isLoadingDom ? (
                                                  <div className="py-3 text-center text-[11px] text-slate-500">
                                                    <Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" />
                                                    Loading {dom.domain} links...
                                                  </div>
                                                ) : domLinks.length === 0 ? (
                                                  <div className="py-2 text-center text-[11px] text-slate-500">
                                                    No matching links found.
                                                  </div>
                                                ) : (
                                                  <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
                                                    <table className="w-full border-collapse text-left text-[11px]">
                                                      <thead>
                                                        <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase">
                                                          <th
                                                            scope="col"
                                                            className="px-2 py-1"
                                                          >
                                                            Date &amp; Time
                                                          </th>
                                                          <th
                                                            scope="col"
                                                            className="px-2 py-1"
                                                          >
                                                            Employee
                                                          </th>
                                                          <th
                                                            scope="col"
                                                            className="px-2 py-1"
                                                          >
                                                            Types
                                                          </th>
                                                          <th
                                                            scope="col"
                                                            className="px-2 py-1"
                                                          >
                                                            Target URL
                                                          </th>
                                                          <th
                                                            scope="col"
                                                            className="px-2 py-1"
                                                          >
                                                            Published Backlink
                                                          </th>
                                                          <th
                                                            scope="col"
                                                            className="px-2 py-1"
                                                          >
                                                            HTTP
                                                          </th>
                                                          <th
                                                            scope="col"
                                                            className="px-2 py-1 text-right"
                                                          >
                                                            Actions
                                                          </th>
                                                        </tr>
                                                      </thead>
                                                      <tbody className="divide-y divide-slate-100">
                                                        {domLinks.map((lnk) => {
                                                          const badge =
                                                            getHttpStatusBadge(
                                                              lnk.httpStatus
                                                            );
                                                          const lnkTypes =
                                                            lnk.types &&
                                                            lnk.types.length > 0
                                                              ? lnk.types
                                                              : [
                                                                  {
                                                                    id: lnk.backlinkTypeId,
                                                                    name: lnk.backlinkTypeName,
                                                                    color:
                                                                      lnk.backlinkTypeColor,
                                                                  },
                                                                ];
                                                          const busy =
                                                            rowBusyId ===
                                                            lnk.id;
                                                          return (
                                                            <tr
                                                              key={lnk.id}
                                                              className={`hover:bg-slate-50 ${
                                                                !lnk.isVisibleInReport
                                                                  ? "opacity-55"
                                                                  : ""
                                                              }`}
                                                            >
                                                              <td className="px-2 py-1.5 whitespace-nowrap">
                                                                <span className="font-mono font-medium text-slate-900">
                                                                  {
                                                                    lnk.publishDate
                                                                  }
                                                                </span>{" "}
                                                                <span className="text-[10px] text-slate-500">
                                                                  (
                                                                  {formatDateTime(
                                                                    lnk.createdAt
                                                                  )}
                                                                  )
                                                                </span>
                                                              </td>
                                                              <td className="px-2 py-1.5 whitespace-nowrap text-slate-700">
                                                                {
                                                                  lnk.employeeName
                                                                }
                                                              </td>
                                                              <td className="px-2 py-1.5">
                                                                <div className="flex flex-wrap gap-1">
                                                                  {lnkTypes.map(
                                                                    (t) => (
                                                                      <span
                                                                        key={
                                                                          t.id
                                                                        }
                                                                        className={`rounded-full border px-1.5 py-0.5 text-[9px] font-medium ${getPillClass(t.color)}`}
                                                                      >
                                                                        {t.name}
                                                                      </span>
                                                                    )
                                                                  )}
                                                                </div>
                                                              </td>
                                                              <td className="max-w-[160px] px-2 py-1.5">
                                                                <a
                                                                  href={
                                                                    lnk.targetUrl
                                                                  }
                                                                  target="_blank"
                                                                  rel="noreferrer"
                                                                  className="block truncate text-slate-600 hover:underline"
                                                                  title={
                                                                    lnk.targetUrl
                                                                  }
                                                                >
                                                                  {lnk.targetUrl.replace(
                                                                    /^https?:\/\//,
                                                                    ""
                                                                  )}
                                                                </a>
                                                              </td>
                                                              <td className="max-w-[230px] px-2 py-1.5">
                                                                <a
                                                                  href={
                                                                    lnk.publishedUrl
                                                                  }
                                                                  target="_blank"
                                                                  rel="noreferrer"
                                                                  className="inline-flex max-w-full items-center gap-1 font-medium text-blue-700 hover:underline"
                                                                  title={
                                                                    lnk.publishedUrl
                                                                  }
                                                                >
                                                                  <span className="truncate">
                                                                    {lnk.publishedUrl.replace(
                                                                      /^https?:\/\//,
                                                                      ""
                                                                    )}
                                                                  </span>
                                                                  <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                                                                </a>
                                                              </td>
                                                              <td className="px-2 py-1.5 whitespace-nowrap">
                                                                <span
                                                                  className={`rounded border px-1 py-0.5 font-mono text-[9px] font-semibold ${badge.className}`}
                                                                >
                                                                  {badge.label}
                                                                </span>
                                                              </td>
                                                              <td className="px-2 py-1.5 text-right whitespace-nowrap">
                                                                <div className="inline-flex items-center gap-1">
                                                                  <button
                                                                    type="button"
                                                                    disabled={
                                                                      busy
                                                                    }
                                                                    onClick={() =>
                                                                      toggleRowVisibility(
                                                                        lnk
                                                                      )
                                                                    }
                                                                    className="rounded p-0.5 text-slate-500 hover:bg-slate-100"
                                                                    title="Toggle Report Visibility"
                                                                  >
                                                                    {lnk.isVisibleInReport ? (
                                                                      <Eye className="h-3 w-3" />
                                                                    ) : (
                                                                      <EyeOff className="h-3 w-3 text-amber-600" />
                                                                    )}
                                                                  </button>
                                                                  <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                      setDiffBacklinkId(
                                                                        lnk.id
                                                                      )
                                                                    }
                                                                    className="rounded p-0.5 text-slate-500 hover:bg-slate-100"
                                                                    title="History"
                                                                  >
                                                                    <GitCompare className="h-3 w-3" />
                                                                  </button>
                                                                  <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                      setEditingRow(
                                                                        lnk
                                                                      )
                                                                    }
                                                                    className="rounded p-0.5 text-slate-500 hover:text-blue-700"
                                                                    title="Edit"
                                                                  >
                                                                    <Pencil className="h-3 w-3" />
                                                                  </button>
                                                                  <button
                                                                    type="button"
                                                                    disabled={
                                                                      busy
                                                                    }
                                                                    onClick={() =>
                                                                      deleteSingleLink(
                                                                        lnk
                                                                      )
                                                                    }
                                                                    className="rounded p-0.5 text-slate-500 hover:text-rose-700"
                                                                    title="Delete"
                                                                  >
                                                                    <Trash2 className="h-3 w-3" />
                                                                  </button>
                                                                </div>
                                                              </td>
                                                            </tr>
                                                          );
                                                        })}
                                                      </tbody>
                                                    </table>
                                                  </div>
                                                )}
                                              </td>
                                            </tr>
                                          )}
                                        </React.Fragment>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bulk Assign Users Modal */}
      <ModalDialog
        open={assignModalOpen}
        onClose={() => setAssignModalOpen(false)}
        title={`Assign Users to ${selectedIds.length} Project(s)`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3 text-xs">
          <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2">
            {usersList.map((u) => {
              const checked = assignUserIds.includes(u.id);
              return (
                <label
                  key={u.id}
                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setAssignUserIds((prev) =>
                        checked
                          ? prev.filter((x) => x !== u.id)
                          : [...prev, u.id]
                      )
                    }
                  />
                  <span className="font-medium text-slate-900">
                    {u.displayName}
                  </span>
                  <span className="text-slate-400">@{u.username}</span>
                </label>
              );
            })}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAssignModalOpen(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => runBulkAction("assign_users", assignUserIds)}
              className="rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white disabled:opacity-50"
            >
              Save Assignments
            </button>
          </div>
        </div>
      </ModalDialog>

      <BulkImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        meta={meta}
        onImported={refreshEverything}
      />
      <EditBacklinkModal
        row={editingRow}
        onClose={() => setEditingRow(null)}
        meta={meta}
        user={currentUser}
        onSaved={() => {
          const target = editingRow;
          setEditingRow(null);
          if (target) {
            fetchDomainBacklinks(target.projectId, target.backlinkDomain);
          }
          loadOverview();
          onRefreshAll();
        }}
      />
      <DiffHistoryModal
        backlinkId={diffBacklinkId}
        onClose={() => setDiffBacklinkId(null)}
      />
      <ProjectManageModal
        open={projManageOpen}
        onClose={() => {
          setProjManageOpen(false);
          setProjEditModalId(null);
        }}
        projects={projects.map((p) => ({
          id: p.id,
          name: p.name,
          domain: p.domain,
          siteName: p.siteName,
          faviconData: p.faviconData,
          groupName: p.groupName ?? null,
          tags: p.tags ?? [],
          status: p.status ?? (p.isActive ? "active" : "archived"),
          isActive: p.isActive,
        }))}
        initialEditProjectId={projEditModalId}
        onChanged={refreshEverything}
      />
    </div>
  );
}
