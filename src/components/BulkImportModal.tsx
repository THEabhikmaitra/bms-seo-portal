"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  FolderPlus,
  Link2,
  Loader2,
  Target,
} from "lucide-react";
import type { MetaPayload } from "@/lib/types";
import { ModalDialog } from "./ModalDialog";
import { MultiTypePicker } from "./MultiTypePicker";
import { SearchSelect } from "./SearchSelect";

interface BulkImportModalProps {
  open: boolean;
  onClose: () => void;
  meta: MetaPayload;
  onImported: () => void;
}

type BulkMode =
  | "backlinks_single_project"
  | "backlinks_structured"
  | "projects"
  | "target_links";

interface BulkResult {
  totalLines: number;
  validCount: number;
  insertedCount: number;
  duplicateSkippedCount: number;
  errorCount: number;
  errors: Array<{ line: number; raw: string; reason: string }>;
}

export function BulkImportModal({
  open,
  onClose,
  meta,
  onImported,
}: BulkImportModalProps) {
  const [mode, setMode] = useState<BulkMode>("backlinks_single_project");
  const [projectId, setProjectId] = useState<number>(meta.projects[0]?.id ?? 0);
  const [backlinkTypeIds, setBacklinkTypeIds] = useState<number[]>(
    meta.backlinkTypes[0]?.id ? [meta.backlinkTypes[0].id] : []
  );
  const [targetLinkId, setTargetLinkId] = useState<number>(0);
  const [publishDate, setPublishDate] = useState<string>(meta.today);
  const [rawText, setRawText] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<BulkResult | null>(null);

  const filteredTargets = useMemo(
    () => meta.targetLinks.filter((t) => t.projectId === projectId),
    [meta.targetLinks, projectId]
  );

  const effectiveProjectId = projectId || meta.projects[0]?.id || 0;
  const effectiveTypeIds =
    backlinkTypeIds.length > 0
      ? backlinkTypeIds
      : meta.backlinkTypes[0]?.id
      ? [meta.backlinkTypes[0].id]
      : [];
  const effectiveTargetId =
    targetLinkId && filteredTargets.some((t) => t.id === targetLinkId)
      ? targetLinkId
      : filteredTargets[0]?.id ?? 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setResult(null);

    if (!rawText.trim()) {
      setErrorMsg("Paste at least one line.");
      return;
    }

    let body: Record<string, unknown>;
    if (mode === "projects") {
      body = { mode, rawText };
    } else if (mode === "target_links") {
      body = { mode, projectId: effectiveProjectId, rawText };
    } else if (mode === "backlinks_single_project") {
      body = {
        mode,
        projectId: effectiveProjectId,
        backlinkTypeIds: effectiveTypeIds,
        targetLinkId: effectiveTargetId,
        publishDate,
        rawText,
      };
    } else {
      body = { mode, rawText };
    }

    setLoading(true);
    try {
      const res = await fetch("/api/backlinks/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as BulkResult & { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || "Bulk import failed");
        return;
      }
      setResult(data);
      if (data.insertedCount > 0) {
        onImported();
      }
    } catch {
      setErrorMsg("Network error during bulk import.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Bulk Import (Deduplicated SQL Batch)"
      maxWidthClass="max-w-3xl"
    >
      <div className="mb-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setMode("backlinks_single_project");
            setResult(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium ${
            mode === "backlinks_single_project"
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
          Single Project
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("backlinks_structured");
            setResult(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium ${
            mode === "backlinks_structured"
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
          Pipe Format
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("projects");
            setResult(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium ${
            mode === "projects"
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
          Projects
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("target_links");
            setResult(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium ${
            mode === "target_links"
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <Target className="h-3.5 w-3.5" aria-hidden="true" />
          Target Links
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        {(mode === "backlinks_single_project" || mode === "target_links") && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Project
              </label>
              <SearchSelect
                ariaLabel="Project"
                placeholder="Project..."
                searchPlaceholder="Search projects..."
                options={meta.projects.map((p) => ({
                  value: String(p.id),
                  label: p.name,
                  subLabel: p.domain,
                  iconUrl: p.faviconData,
                  keywords: `${p.name} ${p.domain}`,
                }))}
                value={String(effectiveProjectId)}
                onChange={(val) => setProjectId(Number(val))}
              />
            </div>

            {mode === "backlinks_single_project" && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Backlink Types (Multi-Select)
                  </label>
                  <MultiTypePicker
                    types={meta.backlinkTypes}
                    selectedIds={effectiveTypeIds}
                    onChange={setBacklinkTypeIds}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Target Link
                  </label>
                  <SearchSelect
                    ariaLabel="Target Link"
                    placeholder="Target link..."
                    searchPlaceholder="Search target URL..."
                    options={filteredTargets.map((t) => ({
                      value: String(t.id),
                      label: t.label || t.url.replace(/^https?:\/\//, ""),
                      subLabel: t.url,
                      keywords: `${t.label || ""} ${t.url}`,
                    }))}
                    value={String(effectiveTargetId)}
                    onChange={(val) => setTargetLinkId(Number(val))}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Publish Date (Today or Future)
                  </label>
                  <input
                    type="date"
                    min={meta.today}
                    value={publishDate}
                    onChange={(e) => setPublishDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </>
            )}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            {mode === "backlinks_single_project" &&
              "Paste Published URLs (1 per line):"}
            {mode === "backlinks_structured" &&
              "Format per line: project_domain | type1, type2 | target_url | published_url | date(optional YYYY-MM-DD)"}
            {mode === "projects" &&
              "Format per line: domain  OR  Project Name | domain.com"}
            {mode === "target_links" &&
              "Format per line: https://target.com/page | Label  OR  /relative-path | Label"}
          </label>
          <textarea
            rows={8}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            spellCheck={false}
            placeholder={
              mode === "backlinks_structured"
                ? "example.com | Guest Post | https://example.com/blog | https://partner.org/post-1 | " +
                  meta.today
                : mode === "projects"
                ? "Acme Corp | acme.com\nglobex.io"
                : mode === "target_links"
                ? "https://acme.com/pricing | Pricing\nhttps://acme.com/blog"
                : "https://site-a.com/profile/user1\nhttps://site-b.com/post/123"
            }
            className="w-full rounded-lg border border-slate-300 p-2.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        {result && (
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Inserted: {result.insertedCount}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800">
                Duplicates Skipped: {result.duplicateSkippedCount}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 font-semibold text-rose-800">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Errors: {result.errorCount}
              </span>
              <span className="text-slate-500">
                Total lines: {result.totalLines}
              </span>
            </div>

            {result.errors.length > 0 && (
              <ul className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-rose-200 bg-white p-2 text-[11px] text-rose-700">
                {result.errors.map((err, i) => (
                  <li key={i}>
                    <strong>L{err.line}:</strong> {err.reason}{" "}
                    <span className="text-slate-400">({err.raw.slice(0, 60)})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Run Bulk Import
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
