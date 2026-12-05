"use client";

import React, { useState } from "react";
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  GitCommitHorizontal,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { SortColumn, SortMode } from "@/lib/backlinks-query";
import {
  type BacklinkRow,
  getHttpStatusBadge,
  getPillClass,
  type SessionUser,
} from "@/lib/types";

interface BacklinksTableProps {
  rows: BacklinkRow[];
  loading: boolean;
  user: SessionUser;
  page: number;
  totalPages: number;
  filteredCount: number;
  sortMode: SortMode;
  sortCol: SortColumn;
  onChangeSort: (mode: SortMode, col: SortColumn) => void;
  onPageChange: (nextPage: number, useCursor?: boolean) => void;
  onToggleVisibility: (row: BacklinkRow) => Promise<void>;
  onCheckStatus: (row: BacklinkRow) => Promise<void>;
  onEdit: (row: BacklinkRow) => void;
  onOpenVersions: (id: number) => void;
  onDelete: (row: BacklinkRow) => Promise<void>;
}

const SORT_COLUMNS: Array<{ key: SortColumn; label: string }> = [
  { key: "publish_date", label: "Date" },
  { key: "project", label: "Project" },
  { key: "backlink_type", label: "Type" },
  { key: "target_link", label: "Target Link" },
  { key: "published_url", label: "Published URL" },
  { key: "backlink_domain", label: "Domain" },
  { key: "employee", label: "Employee" },
  { key: "http_status", label: "HTTP Status" },
];

export function BacklinksTable({
  rows,
  loading,
  user,
  page,
  totalPages,
  filteredCount,
  sortMode,
  sortCol,
  onChangeSort,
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
    <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
      {/* Universal Sort Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
            <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            Sort:
          </span>
          <select
            aria-label="Sort mode"
            value={sortMode}
            onChange={(e) => onChangeSort(e.target.value as SortMode, sortCol)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="az">A–Z</option>
            <option value="za">Z–A</option>
            <option value="freq_desc">Frequency (High → Low)</option>
            <option value="freq_asc">Frequency (Low → High)</option>
          </select>

          <select
            aria-label="Sort column"
            value={sortCol}
            onChange={(e) => onChangeSort(sortMode, e.target.value as SortColumn)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
          >
            {SORT_COLUMNS.map((c) => (
              <option key={c.key} value={c.key}>
                Column: {c.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 tabular-nums text-[11px] text-slate-500">
          {loading && (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" aria-hidden="true" />
          )}
          <span>
            Page <strong>{page}</strong> / {totalPages} ({filteredCount} rows)
          </span>
        </div>
      </div>

      {/* Table Wrapper */}
      <div
        role="region"
        aria-label="Backlinks data table"
        tabIndex={0}
        className="overflow-x-auto"
      >
        <table className="w-full min-w-[1020px] border-collapse text-left text-xs">
          <caption className="sr-only">
            Off-Page SEO Backlinks ({filteredCount} matching rows)
          </caption>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <th scope="col" aria-sort={getAriaSort("publish_date")} className="p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("publish_date")}
                  className="flex w-full items-center gap-1 px-3 py-2.5 text-left hover:bg-slate-100"
                >
                  Date
                </button>
              </th>
              <th scope="col" aria-sort={getAriaSort("project")} className="p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("project")}
                  className="flex w-full items-center gap-1 px-3 py-2.5 text-left hover:bg-slate-100"
                >
                  Project
                </button>
              </th>
              <th scope="col" aria-sort={getAriaSort("backlink_type")} className="p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("backlink_type")}
                  className="flex w-full items-center gap-1 px-3 py-2.5 text-left hover:bg-slate-100"
                >
                  Type
                </button>
              </th>
              <th scope="col" aria-sort={getAriaSort("target_link")} className="p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("target_link")}
                  className="flex w-full items-center gap-1 px-3 py-2.5 text-left hover:bg-slate-100"
                >
                  Target Link
                </button>
              </th>
              <th scope="col" aria-sort={getAriaSort("published_url")} className="p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("published_url")}
                  className="flex w-full items-center gap-1 px-3 py-2.5 text-left hover:bg-slate-100"
                >
                  Published URL
                </button>
              </th>
              <th scope="col" aria-sort={getAriaSort("backlink_domain")} className="p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("backlink_domain")}
                  className="flex w-full items-center gap-1 px-3 py-2.5 text-left hover:bg-slate-100"
                >
                  Domain
                </button>
              </th>
              {user.role === "admin" && (
                <th scope="col" aria-sort={getAriaSort("employee")} className="p-0">
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => handleHeaderSort("employee")}
                    className="flex w-full items-center gap-1 px-3 py-2.5 text-left hover:bg-slate-100"
                  >
                    User
                  </button>
                </th>
              )}
              <th scope="col" aria-sort={getAriaSort("http_status")} className="p-0">
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleHeaderSort("http_status")}
                  className="flex w-full items-center gap-1 px-3 py-2.5 text-left hover:bg-slate-100"
                >
                  HTTP
                </button>
              </th>
              <th scope="col" className="px-3 py-2.5 text-center">
                Report
              </th>
              <th scope="col" className="px-3 py-2.5 text-center">
                Ver
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 && !loading && (
              <tr>
                <td
                  colSpan={user.role === "admin" ? 11 : 10}
                  className="px-4 py-10 text-center text-xs text-slate-400"
                >
                  No backlinks match the current filters.
                </td>
              </tr>
            )}

            {rows.map((r) => {
              const httpBadge = getHttpStatusBadge(r.httpStatus);
              return (
                <tr
                  key={r.id}
                  className={`hover:bg-slate-50/80 ${
                    !r.isVisibleInReport ? "bg-slate-50/60 opacity-70" : ""
                  }`}
                >
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums font-medium text-slate-700">
                    {r.publishDate}
                  </td>

                  <td className="max-w-[140px] truncate px-3 py-2 font-medium text-slate-900" title={`${r.projectName} (${r.projectDomain})`}>
                    {r.projectName}
                  </td>

                  <td className="whitespace-nowrap px-3 py-2">
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${getPillClass(
                        r.backlinkTypeColor
                      )}`}
                    >
                      {r.backlinkTypeName}
                    </span>
                  </td>

                  <td className="max-w-[180px] truncate px-3 py-2 text-slate-600" title={r.targetUrl}>
                    {r.targetUrl}
                  </td>

                  <td className="max-w-[260px] px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <a
                        href={r.publishedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={r.publishedUrl}
                        className="truncate font-medium text-blue-700 hover:underline"
                      >
                        {r.publishedUrl}
                      </a>
                      <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                    </div>
                  </td>

                  <td className="whitespace-nowrap px-3 py-2">
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                      {r.backlinkDomain}
                    </span>
                  </td>

                  {user.role === "admin" && (
                    <td className="whitespace-nowrap px-3 py-2 text-slate-700" title={`@${r.employeeUsername}`}>
                      {r.employeeName}
                    </td>
                  )}

                  <td className="whitespace-nowrap px-3 py-2">
                    <div className="inline-flex items-center gap-1">
                      <span
                        title={
                          r.httpError
                            ? r.httpError
                            : r.httpStatusCheckedAt
                            ? `Checked: ${new Date(r.httpStatusCheckedAt).toLocaleString()}`
                            : "Queued for background check"
                        }
                        className={`tabular-nums rounded-full border px-2 py-0.5 text-[11px] font-semibold ${httpBadge.className}`}
                      >
                        {httpBadge.label}
                      </span>
                      <button
                        type="button"
                        disabled={checkingId === r.id}
                        title="Check live HTTP status now"
                        aria-label={`Recheck HTTP status for ${r.publishedUrl}`}
                        onClick={async () => {
                          setCheckingId(r.id);
                          try {
                            await onCheckStatus(r);
                          } finally {
                            setCheckingId(null);
                          }
                        }}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            checkingId === r.id ? "animate-spin text-blue-600" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </td>

                  <td className="px-3 py-2 text-center">
                    <button
                      type="button"
                      disabled={togglingId === r.id}
                      title={
                        r.isVisibleInReport
                          ? "Visible in report exports (click to hide)"
                          : "Hidden from report exports (click to show)"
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
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition ${
                        r.isVisibleInReport
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "border-slate-200 bg-slate-100 text-slate-400 hover:bg-slate-200"
                      }`}
                    >
                      {r.isVisibleInReport ? (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </td>

                  <td className="px-3 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => onOpenVersions(r.id)}
                      title="View version diff history"
                      className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                        r.versionCount > 1
                          ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                          : "border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100"
                      }`}
                    >
                      <GitCommitHorizontal className="h-3 w-3" aria-hidden="true" />
                      v{r.versionCount}
                    </button>
                  </td>

                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEdit(r)}
                        title="Edit backlink (saves diff snapshot)"
                        aria-label={`Edit backlink #${r.id}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>

                      {user.role === "admin" && (
                        <button
                          type="button"
                          disabled={deletingId === r.id}
                          title="Hard Delete (Admin only)"
                          aria-label={`Delete backlink #${r.id}`}
                          onClick={async () => {
                            if (!window.confirm(`Hard delete backlink #${r.id}?`)) {
                              return;
                            }
                            setDeletingId(r.id);
                            try {
                              await onDelete(r);
                            } finally {
                              setDeletingId(null);
                            }
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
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

      {/* Pagination Bar (50 rows/page) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 text-xs">
        <span className="text-slate-500 tabular-nums">
          Showing {rows.length} rows (50 / page)
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => onPageChange(page - 1, false)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Prev
          </button>
          <span className="px-2 tabular-nums text-slate-700">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => onPageChange(page + 1, true)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
