"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  GitCommitHorizontal,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type { SortColumn, SortMode } from "@/lib/backlinks-query";
import {
  copyTextToClipboard,
  formatBacklinkRowsForCopy,
} from "@/lib/clipboard";
import { ADMIN_FULL_PERMISSIONS, type EmployeePermissions } from "@/lib/rbac";
import {
  type BacklinkRow,
  getHttpStatusBadge,
  getPillClass,
  getQaStatusBadge,
  getRelBadge,
  type SessionUser,
} from "@/lib/types";

interface BacklinksTableProps {
  rows: BacklinkRow[];
  loading: boolean;
  user: SessionUser;
  permissions?: EmployeePermissions;
  page: number;
  pageSize: number;
  totalPages: number;
  filteredCount: number;
  sortMode: SortMode;
  sortCol: SortColumn;
  onChangeSort: (mode: SortMode, col: SortColumn) => void;
  onPageSizeChange: (nextSize: number) => void;
  onPageChange: (nextPage: number, useCursor?: boolean) => void;
  onToggleVisibility: (row: BacklinkRow) => Promise<void>;
  onCheckStatus: (row: BacklinkRow) => Promise<void>;
  onEdit: (row: BacklinkRow) => void;
  onOpenVersions: (id: number) => void;
  onDelete: (row: BacklinkRow) => Promise<void>;
}

type ColKey =
  | "select"
  | "publish_date"
  | "project"
  | "backlink_type"
  | "target_link"
  | "published_url"
  | "backlink_domain"
  | "employee"
  | "http_status"
  | "vis"
  | "ver"
  | "act";

const COL_WIDTHS_STORAGE_KEY = "bms_backlinks_col_widths_v1";

const DEFAULT_COL_WIDTHS: Record<ColKey, number> = {
  select: 34,
  publish_date: 96,
  project: 140,
  backlink_type: 150,
  target_link: 190,
  published_url: 280,
  backlink_domain: 150,
  employee: 110,
  http_status: 165,
  vis: 46,
  ver: 54,
  act: 108,
};

const MIN_COL_WIDTHS: Record<ColKey, number> = {
  select: 30,
  publish_date: 72,
  project: 76,
  backlink_type: 76,
  target_link: 84,
  published_url: 100,
  backlink_domain: 76,
  employee: 72,
  http_status: 90,
  vis: 36,
  ver: 42,
  act: 82,
};

export function BacklinksTable({
  rows,
  loading,
  user,
  permissions = ADMIN_FULL_PERMISSIONS,
  page,
  pageSize,
  totalPages,
  filteredCount,
  sortMode,
  sortCol,
  onChangeSort,
  onPageSizeChange,
  onPageChange,
  onToggleVisibility,
  onCheckStatus,
  onEdit,
  onOpenVersions,
  onDelete,
}: BacklinksTableProps) {
  const [checkingId, setCheckingId] = useState<number | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkCopiedMode, setBulkCopiedMode] = useState<"rows" | "urls" | null>(
    null
  );
  const [revealedUrls, setRevealedUrls] = useState<Record<number, string>>({});
  const [revealingId, setRevealingId] = useState<number | null>(null);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [colWidths, setColWidths] = useState<Record<ColKey, number>>(
    DEFAULT_COL_WIDTHS
  );
  const [resizingCol, setResizingCol] = useState<ColKey | null>(null);
  const [targetPopover, setTargetPopover] = useState<{
    rowId: number;
    url: string;
    top: number;
    left: number;
  } | null>(null);
  const [targetCopied, setTargetCopied] = useState(false);
  const targetPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(COL_WIDTHS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<Record<ColKey, unknown>>;
      setColWidths((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(DEFAULT_COL_WIDTHS) as ColKey[]) {
          const v = parsed[k];
          if (typeof v === "number" && Number.isFinite(v)) {
            next[k] = Math.max(MIN_COL_WIDTHS[k], Math.min(900, Math.round(v)));
          }
        }
        return next;
      });
    } catch {
      // Ignore malformed stored column widths
    }
  }, []);

  useEffect(() => {
    if (!targetPopover) return;
    const onDown = (e: MouseEvent) => {
      if (
        targetPopoverRef.current &&
        !targetPopoverRef.current.contains(e.target as Node)
      ) {
        setTargetPopover(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTargetPopover(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [targetPopover]);

  const visibleCols = useMemo<ColKey[]>(() => {
    const cols: ColKey[] = [];
    if (permissions.canBulkCopy) cols.push("select");
    cols.push(
      "publish_date",
      "project",
      "backlink_type",
      "target_link",
      "published_url",
      "backlink_domain"
    );
    if (user.role === "admin") cols.push("employee");
    cols.push("http_status", "vis", "ver", "act");
    return cols;
  }, [permissions.canBulkCopy, user.role]);

  const totalTableWidth = useMemo(
    () => visibleCols.reduce((sum, key) => sum + colWidths[key], 0),
    [visibleCols, colWidths]
  );

  function startColResize(col: ColKey, e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = colWidths[col];
    let latestW = startW;
    setResizingCol(col);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: PointerEvent) => {
      latestW = Math.max(
        MIN_COL_WIDTHS[col],
        Math.min(900, Math.round(startW + (ev.clientX - startX)))
      );
      setColWidths((prev) => ({ ...prev, [col]: latestW }));
    };

    const onUp = () => {
      setResizingCol(null);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setColWidths((prev) => {
        const next = { ...prev, [col]: latestW };
        try {
          localStorage.setItem(COL_WIDTHS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function resetColWidth(col: ColKey, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setColWidths((prev) => {
      const next = { ...prev, [col]: DEFAULT_COL_WIDTHS[col] };
      try {
        localStorage.setItem(COL_WIDTHS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function renderResizeHandle(col: ColKey) {
    const active = resizingCol === col;
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        title="Drag to resize column (double-click to reset)"
        onPointerDown={(e) => startColResize(col, e)}
        onDoubleClick={(e) => resetColWidth(col, e)}
        onClick={(e) => e.stopPropagation()}
        className="group/resizer absolute right-0 top-0 z-10 flex h-full w-2.5 cursor-col-resize items-center justify-end"
      >
        <span
          className={`h-4 w-0.5 rounded-full transition-colors ${
            active
              ? "bg-blue-600"
              : "bg-transparent group-hover/resizer:bg-blue-400"
          }`}
        />
      </div>
    );
  }

  const handleRevealUrl = async (rowId: number) => {
    setRevealingId(rowId);
    setRevealError(null);
    try {
      const res = await fetch(`/api/backlinks/${rowId}/reveal`);
      const d = (await res.json()) as { publishedUrl?: string; error?: string };
      if (!res.ok || !d.publishedUrl) {
        setRevealError(d.error || "Unable to reveal URL");
        setTimeout(() => setRevealError(null), 3500);
        return;
      }
      setRevealedUrls((prev) => ({ ...prev, [rowId]: d.publishedUrl! }));
    } finally {
      setRevealingId(null);
    }
  };

  const selectedRows = useMemo(
    () => rows.filter((r) => selectedIds.includes(r.id)),
    [rows, selectedIds]
  );

  const allVisibleSelected =
    rows.length > 0 && rows.every((r) => selectedIds.includes(r.id));

  const toggleSelectRow = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = rows.map((r) => r.id);
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleCopySingleRow = async (row: BacklinkRow) => {
    const text = formatBacklinkRowsForCopy([row], {
      includeHeader: false,
      includeEmployee: user.role === "admin",
    });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedId(row.id);
      setTimeout(() => setCopiedId((prev) => (prev === row.id ? null : prev)), 1500);
    }
  };

  const handleBulkCopy = async (mode: "rows" | "urls") => {
    if (selectedRows.length === 0) return;
    const text =
      mode === "urls"
        ? selectedRows.map((r) => r.publishedUrl).join("\n")
        : formatBacklinkRowsForCopy(selectedRows, {
            includeHeader: true,
            includeEmployee: user.role === "admin",
          });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setBulkCopiedMode(mode);
      setTimeout(() => setBulkCopiedMode(null), 1500);
    }
  };

  const handleHeaderSort = (col: SortColumn) => {
    if (sortCol === col && (sortMode === "az" || sortMode === "newest")) {
      onChangeSort(sortCol === "publish_date" ? "oldest" : "za", col);
    } else {
      onChangeSort(col === "publish_date" ? "newest" : "az", col);
    }
  };

  const getAriaSort = (col: SortColumn): "ascending" | "descending" | undefined => {
    if (sortCol !== col) return undefined;
    if (sortMode === "oldest" || sortMode === "az" || sortMode === "freq_asc") {
      return "ascending";
    }
    return "descending";
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col rounded-lg border border-slate-200 bg-white shadow-2xs">
      {revealError && (
        <div
          role="alert"
          className="shrink-0 border-b border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700"
        >
          {revealError}
        </div>
      )}
      {permissions.canBulkCopy && selectedRows.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-blue-200 bg-blue-50/90 px-2.5 py-1.5 text-xs">
          <span className="font-semibold text-blue-900 tabular-nums">
            {selectedRows.length} selected
          </span>
          <button
            type="button"
            onClick={() => void handleBulkCopy("rows")}
            className="inline-flex h-6 items-center gap-1 rounded border border-blue-300 bg-white px-2 text-[11px] font-medium text-slate-800 hover:bg-blue-100/60"
          >
            {bulkCopiedMode === "rows" ? (
              <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="h-3 w-3 text-blue-700" aria-hidden="true" />
            )}
            {bulkCopiedMode === "rows" ? "Copied Rows" : "Copy Rows"}
          </button>
          <button
            type="button"
            onClick={() => void handleBulkCopy("urls")}
            className="inline-flex h-6 items-center gap-1 rounded border border-blue-300 bg-white px-2 text-[11px] font-medium text-slate-800 hover:bg-blue-100/60"
          >
            {bulkCopiedMode === "urls" ? (
              <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="h-3 w-3 text-slate-600" aria-hidden="true" />
            )}
            {bulkCopiedMode === "urls" ? "Copied URLs" : "Copy URLs"}
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds([])}
            className="ml-auto text-[11px] font-medium text-slate-500 hover:text-slate-900"
          >
            Clear
          </button>
        </div>
      )}

      <div
        role="region"
        aria-label="Backlinks data table"
        tabIndex={0}
        onScroll={() => {
          if (targetPopover) setTargetPopover(null);
        }}
        className="min-h-0 flex-1 overflow-auto"
      >
        <table
          className="table-fixed border-collapse text-left text-xs"
          style={{ width: `${totalTableWidth}px` }}
        >
          <colgroup>
            {visibleCols.map((key) => (
              <col key={key} style={{ width: `${colWidths[key]}px` }} />
            ))}
          </colgroup>
          <caption className="sr-only">
            Off-Page SEO Backlinks ({filteredCount} matching rows)
          </caption>
          <thead className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_rgba(226,232,240,1)]">
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              {permissions.canBulkCopy && (
                <th scope="col" className="relative px-2 py-2 text-center">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    aria-label="Select all visible backlinks"
                  />
                </th>
              )}
              <th scope="col" aria-sort={getAriaSort("publish_date")} className="relative p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("publish_date")}
                  className="flex w-full items-center truncate px-2.5 py-2 pr-3 text-left hover:bg-slate-100"
                >
                  Date
                </button>
                {renderResizeHandle("publish_date")}
              </th>
              <th scope="col" aria-sort={getAriaSort("project")} className="relative p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("project")}
                  className="flex w-full items-center truncate px-2.5 py-2 pr-3 text-left hover:bg-slate-100"
                >
                  Project
                </button>
                {renderResizeHandle("project")}
              </th>
              <th scope="col" aria-sort={getAriaSort("backlink_type")} className="relative p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("backlink_type")}
                  className="flex w-full items-center truncate px-2.5 py-2 pr-3 text-left hover:bg-slate-100"
                >
                  Type
                </button>
                {renderResizeHandle("backlink_type")}
              </th>
              <th scope="col" aria-sort={getAriaSort("target_link")} className="relative p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("target_link")}
                  className="flex w-full items-center truncate px-2.5 py-2 pr-3 text-left hover:bg-slate-100"
                >
                  Target
                </button>
                {renderResizeHandle("target_link")}
              </th>
              <th scope="col" aria-sort={getAriaSort("published_url")} className="relative p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("published_url")}
                  className="flex w-full items-center truncate px-2.5 py-2 pr-3 text-left hover:bg-slate-100"
                >
                  Published URL
                </button>
                {renderResizeHandle("published_url")}
              </th>
              <th scope="col" aria-sort={getAriaSort("backlink_domain")} className="relative p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("backlink_domain")}
                  className="flex w-full items-center truncate px-2.5 py-2 pr-3 text-left hover:bg-slate-100"
                >
                  Domain
                </button>
                {renderResizeHandle("backlink_domain")}
              </th>
              {user.role === "admin" && (
                <th scope="col" aria-sort={getAriaSort("employee")} className="relative p-0">
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => handleHeaderSort("employee")}
                    className="flex w-full items-center truncate px-2.5 py-2 pr-3 text-left hover:bg-slate-100"
                  >
                    User
                  </button>
                  {renderResizeHandle("employee")}
                </th>
              )}
              <th scope="col" aria-sort={getAriaSort("http_status")} className="relative p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("http_status")}
                  className="flex w-full items-center truncate px-2.5 py-2 pr-3 text-left hover:bg-slate-100"
                >
                  HTTP
                </button>
                {renderResizeHandle("http_status")}
              </th>
              <th scope="col" className="relative px-2 py-2 text-center" title="Report Visibility">
                <Eye className="mx-auto h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                {renderResizeHandle("vis")}
              </th>
              <th scope="col" className="relative px-2 py-2 text-center" title="Version History">
                Ver
                {renderResizeHandle("ver")}
              </th>
              <th scope="col" className="relative px-2.5 py-2 text-right">
                Act
                {renderResizeHandle("act")}
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 && !loading && (
              <tr>
                <td
                  colSpan={(user.role === "admin" ? 11 : 10) + (permissions.canBulkCopy ? 1 : 0)}
                  className="px-4 py-8 text-center text-xs text-slate-400"
                >
                  ∅
                </td>
              </tr>
            )}

            {rows.map((r) => {
              const httpBadge = getHttpStatusBadge(r.httpStatus);
              const qaBadge = getQaStatusBadge(r.qaStatus);
              const relBadge = getRelBadge(r.linkRel);
              return (
                <tr
                  key={r.id}
                  className={`hover:bg-slate-50/80 ${
                    !r.isVisibleInReport ? "bg-slate-50/60 opacity-70" : ""
                  }`}
                >
                  {permissions.canBulkCopy && (
                    <td className="px-2 py-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(r.id)}
                        onChange={() => toggleSelectRow(r.id)}
                        aria-label={`Select backlink #${r.id}`}
                      />
                    </td>
                  )}
                  <td className="overflow-hidden whitespace-nowrap px-2.5 py-1.5 tabular-nums font-medium text-slate-700">
                    {r.publishDate}
                  </td>

                  <td
                    className="overflow-hidden px-2.5 py-1.5 font-medium text-slate-900"
                    title={`${r.projectName} (${r.projectDomain})`}
                  >
                    <div className="flex items-center gap-1.5">
                      {r.projectFaviconData && (
                        <img
                          src={r.projectFaviconData}
                          alt=""
                          width={14}
                          height={14}
                          className="h-3.5 w-3.5 shrink-0 rounded-xs object-contain"
                        />
                      )}
                      <span className="truncate">{r.projectName}</span>
                    </div>
                  </td>

                  <td className="overflow-hidden px-2.5 py-1.5">
                    <div className="flex flex-wrap gap-1">
                      {(r.types && r.types.length > 0
                        ? r.types
                        : [
                            {
                              id: r.backlinkTypeId,
                              name: r.backlinkTypeName,
                              color: r.backlinkTypeColor,
                            },
                          ]
                      ).map((t) => (
                        <span
                          key={t.id}
                          className={`inline-block max-w-full truncate rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getPillClass(
                            t.color
                          )}`}
                        >
                          {t.name}
                        </span>
                      ))}
                    </div>
                  </td>

                  <td className="overflow-hidden px-2.5 py-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        if (targetPopover?.rowId === r.id) {
                          setTargetPopover(null);
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        const maxLeft =
                          typeof window !== "undefined"
                            ? window.innerWidth - 380
                            : rect.left;
                        const top =
                          typeof window !== "undefined" &&
                          rect.bottom + 115 > window.innerHeight
                            ? Math.max(12, rect.top - 96)
                            : rect.bottom + 4;
                        setTargetCopied(false);
                        setTargetPopover({
                          rowId: r.id,
                          url: r.targetUrl,
                          top,
                          left: Math.max(12, Math.min(rect.left, maxLeft)),
                        });
                      }}
                      title={`${r.targetUrl} (click for full URL)`}
                      className={`block w-full truncate text-left transition hover:text-blue-700 ${
                        targetPopover?.rowId === r.id
                          ? "font-medium text-blue-700"
                          : "text-slate-600"
                      }`}
                    >
                      {r.targetUrl}
                    </button>
                  </td>

                  <td className="overflow-hidden px-2.5 py-1.5">
                    {r.urlMasked && !revealedUrls[r.id] ? (
                      <div className="flex items-center gap-1.5">
                        <span
                          title="URL masked by Administrator"
                          className="truncate font-mono text-[11px] text-slate-500"
                        >
                          {r.publishedUrl}
                        </span>
                        <button
                          type="button"
                          disabled={revealingId === r.id}
                          onClick={() => void handleRevealUrl(r.id)}
                          title={`Reveal full URL (quota: ${permissions.revealQuotaPerMin}/min)`}
                          className="inline-flex shrink-0 items-center gap-0.5 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                        >
                          {revealingId === r.id ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          ) : (
                            <Eye className="h-2.5 w-2.5" />
                          )}
                          Reveal
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <a
                          href={revealedUrls[r.id] ?? r.publishedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={revealedUrls[r.id] ?? r.publishedUrl}
                          className="truncate font-medium text-blue-700 hover:underline"
                        >
                          {revealedUrls[r.id] ?? r.publishedUrl}
                        </a>
                        <ExternalLink
                          className="h-3 w-3 shrink-0 text-slate-400"
                          aria-hidden="true"
                        />
                      </div>
                    )}
                  </td>

                  <td className="overflow-hidden whitespace-nowrap px-2.5 py-1.5">
                    <span
                      title={r.domainSiteName || r.backlinkDomain}
                      className="inline-flex max-w-full items-center gap-1 overflow-hidden rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700"
                    >
                      {r.domainFaviconData && (
                        <img
                          src={r.domainFaviconData}
                          alt=""
                          width={12}
                          height={12}
                          className="h-3 w-3 shrink-0 rounded-xs object-contain"
                        />
                      )}
                      <span className="truncate">{r.backlinkDomain}</span>
                    </span>
                  </td>

                  {user.role === "admin" && (
                    <td
                      className="overflow-hidden truncate whitespace-nowrap px-2.5 py-1.5 text-slate-700"
                      title={`@${r.employeeUsername}`}
                    >
                      {r.employeeName}
                    </td>
                  )}

                  <td className="overflow-hidden whitespace-nowrap px-2.5 py-1.5">
                    <div className="inline-flex items-center gap-1">
                      <span
                        title={
                          r.httpError
                            ? r.httpError
                            : r.httpStatusCheckedAt
                            ? `Checked: ${new Date(
                                r.httpStatusCheckedAt
                              ).toLocaleString()}`
                            : "Queued"
                        }
                        className={`tabular-nums rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${httpBadge.className}`}
                      >
                        {httpBadge.label}
                      </span>
                      <span
                        title={`QA: ${r.qaStatus || "pending"}${r.canonicalUrl ? ` | Canon: ${r.canonicalUrl}` : ""}${r.anchorText ? ` | Anchor: ${r.anchorText}` : ""}`}
                        className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${qaBadge.className}`}
                      >
                        {qaBadge.label}
                      </span>
                      {relBadge && (
                        <span
                          title={`Rel: ${r.linkRel}`}
                          className={`rounded border px-1 py-0.5 text-[9px] font-semibold ${relBadge.className}`}
                        >
                          {relBadge.label}
                        </span>
                      )}
                      <a
                        href={`https://www.google.com/search?q=${encodeURIComponent(
                          r.urlMasked && !revealedUrls[r.id]
                            ? `site:${r.backlinkDomain}`
                            : `site:${revealedUrls[r.id] ?? r.publishedUrl}`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={
                          r.urlMasked && !revealedUrls[r.id]
                            ? `Check Google index: site:${r.backlinkDomain}`
                            : `Check Google index: site:${revealedUrls[r.id] ?? r.publishedUrl}`
                        }
                        className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-200 bg-white text-[10px] font-bold text-blue-600 hover:bg-blue-50"
                      >
                        G
                      </a>
                      <button
                        type="button"
                        disabled={checkingId === r.id}
                        title="Verify live HTTP + HTML target link, anchor & rel"
                        aria-label={`Recheck HTTP status for ${r.publishedUrl}`}
                        onClick={async () => {
                          setCheckingId(r.id);
                          try {
                            await onCheckStatus(r);
                          } finally {
                            setCheckingId(null);
                          }
                        }}
                        className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${
                            checkingId === r.id ? "animate-spin text-blue-600" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </td>

                  <td className="px-2 py-1.5 text-center">
                    <button
                      type="button"
                      disabled={togglingId === r.id}
                      title={
                        r.isVisibleInReport
                          ? "Visible in exports (click to hide)"
                          : "Hidden from exports (click to show)"
                      }
                      aria-label={
                        r.isVisibleInReport
                          ? "Hide row from report"
                          : "Show row in report"
                      }
                      onClick={async () => {
                        setTogglingId(r.id);
                        try {
                          await onToggleVisibility(r);
                        } finally {
                          setTogglingId(null);
                        }
                      }}
                      className={`inline-flex h-6 w-6 items-center justify-center rounded border transition ${
                        r.isVisibleInReport
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "border-slate-200 bg-slate-100 text-slate-400 hover:bg-slate-200"
                      }`}
                    >
                      {r.isVisibleInReport ? (
                        <Eye className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <EyeOff className="h-3 w-3" aria-hidden="true" />
                      )}
                    </button>
                  </td>

                  <td className="px-2 py-1.5 text-center">
                    <button
                      type="button"
                      onClick={() => onOpenVersions(r.id)}
                      title="Version diff history"
                      className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                        r.versionCount > 1
                          ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                          : "border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100"
                      }`}
                    >
                      <GitCommitHorizontal className="h-3 w-3" aria-hidden="true" />
                      {r.versionCount}
                    </button>
                  </td>

                  <td className="whitespace-nowrap px-2.5 py-1.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      {permissions.canCopyRow && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopySingleRow({
                              ...r,
                              publishedUrl: revealedUrls[r.id] ?? r.publishedUrl,
                            })
                          }
                          title="Copy row (tab-separated)"
                          aria-label={`Copy backlink row #${r.id}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        >
                          {copiedId === r.id ? (
                            <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onEdit(r)}
                        title="Edit"
                        aria-label={`Edit backlink #${r.id}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Edit3 className="h-3 w-3" aria-hidden="true" />
                      </button>

                      {(r.qaStatus === "lost" ||
                        r.qaStatus === "broken" ||
                        r.qaStatus === "link_missing" ||
                        (r.httpStatus !== null && r.httpStatus >= 400)) && (
                        <a
                          href={`/outreach?domain=${encodeURIComponent(r.backlinkDomain)}`}
                          title="Open Outreach to recover or replace dead link"
                          className="inline-flex h-6 items-center rounded border border-rose-200 bg-rose-50 px-1.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                        >
                          Fix
                        </a>
                      )}

                      {user.role === "admin" && (
                        <button
                          type="button"
                          disabled={deletingId === r.id}
                          title="Hard Delete"
                          aria-label={`Delete backlink #${r.id}`}
                          onClick={async () => {
                            if (!window.confirm(`Delete #${r.id}?`)) {
                              return;
                            }
                            setDeletingId(r.id);
                            try {
                              await onDelete(r);
                            } finally {
                              setDeletingId(null);
                            }
                          }}
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Floating Full Target URL Popover on Target Click */}
      {targetPopover && (
        <div
          ref={targetPopoverRef}
          role="dialog"
          aria-label="Full target URL"
          style={{
            top: `${targetPopover.top}px`,
            left: `${targetPopover.left}px`,
          }}
          className="fixed z-50 w-[360px] max-w-[calc(100vw-24px)] space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-2">
            <a
              href={targetPopover.url}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all select-all text-xs font-medium leading-snug text-blue-700 hover:underline"
            >
              {targetPopover.url}
            </a>
            <button
              type="button"
              onClick={() => setTargetPopover(null)}
              aria-label="Close"
              className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="flex items-center gap-1.5 border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={async () => {
                const ok = await copyTextToClipboard(targetPopover.url);
                if (ok) {
                  setTargetCopied(true);
                  setTimeout(() => setTargetCopied(false), 1500);
                }
              }}
              className="inline-flex h-6 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              {targetCopied ? (
                <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              {targetCopied ? "Copied" : "Copy"}
            </button>
            <a
              href={targetPopover.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-6 items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
            >
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
              Open
            </a>
          </div>
        </div>
      )}

      {/* Slim Pagination Footer */}
      <div className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-500 tabular-nums">
        <span className="inline-flex items-center gap-1.5">
          {loading && <Loader2 className="h-3 w-3 animate-spin text-blue-600" />}
          <span>
            {rows.length} / {filteredCount}
          </span>
          <select
            aria-label="Rows per page"
            title="Links per page"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="h-6 rounded border border-slate-200 bg-white px-1 text-[11px] font-medium text-slate-700"
          >
            {[25, 50, 100, 200, 500, 1000]
              .filter((n) => n <= permissions.maxPageSize)
              .map((n) => (
                <option key={n} value={n}>
                  {n}/pg
                </option>
              ))}
          </select>
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={page <= 1 || loading}
            aria-label="Previous page"
            title="Previous page"
            onClick={() => onPageChange(page - 1, false)}
            className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="px-1.5 font-medium text-slate-700">
            {page}/{totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            aria-label="Next page"
            title="Next page"
            onClick={() => onPageChange(page + 1, true)}
            className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
