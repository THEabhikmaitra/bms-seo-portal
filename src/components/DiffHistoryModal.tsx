"use client";

import React, { useEffect, useState } from "react";
import { Clock, GitCompare, Loader2, User } from "lucide-react";
import { ModalDialog } from "./ModalDialog";

interface VersionItem {
  id: number;
  versionNumber: number;
  oldData: Record<string, unknown>;
  newData: Record<string, unknown>;
  editedAt: string;
  editedByName: string;
  editedByUsername: string;
}

interface DiffHistoryModalProps {
  backlinkId: number | null;
  onClose: () => void;
}

const FIELD_LABELS: Record<string, string> = {
  project: "Project",
  backlinkType: "Backlink Type",
  targetUrl: "Target Link",
  publishedUrl: "Published URL",
  backlinkDomain: "Domain",
  publishDate: "Publish Date",
  isVisibleInReport: "Report Visible",
  anchorText: "Anchor Text",
  linkRel: "Link Rel",
};

export function DiffHistoryModal({ backlinkId, onClose }: DiffHistoryModalProps) {
  const [loading, setLoading] = useState(false);
  const [versions, setVersions] = useState<VersionItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!backlinkId) return;
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    fetch(`/api/backlinks/${backlinkId}/versions`)
      .then(async (r) => {
        const d = (await r.json()) as { versions?: VersionItem[]; error?: string };
        if (!r.ok) throw new Error(d.error || "Failed to load history");
        if (active) setVersions(d.versions || []);
      })
      .catch((err) => {
        if (active) setErrorMsg(err instanceof Error ? err.message : "Error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [backlinkId]);

  return (
    <ModalDialog
      open={Boolean(backlinkId)}
      onClose={onClose}
      title={`Version Diff History — Row #${backlinkId ?? ""}`}
      maxWidthClass="max-w-3xl"
    >
      {loading && (
        <div className="flex items-center justify-center py-10 text-xs text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading version snapshots...
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {!loading && !errorMsg && versions.length === 0 && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
          No edits recorded yet (original v1 record).
        </div>
      )}

      <div className="space-y-4">
        {versions.map((v) => {
          const keys = Array.from(
            new Set([...Object.keys(v.oldData), ...Object.keys(v.newData)])
          );
          return (
            <div
              key={v.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                  <GitCompare className="h-3.5 w-3.5 text-indigo-600" />
                  Version v{v.versionNumber}
                </span>
                <div className="flex items-center gap-3 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <User className="h-3 w-3" />
                    {v.editedByName} (@{v.editedByUsername})
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {new Date(v.editedAt).toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0 text-xs">
                <div className="bg-slate-50/70 px-3 py-1.5 font-semibold text-slate-600">
                  Field
                </div>
                <div className="bg-rose-50/60 px-3 py-1.5 font-semibold text-rose-700">
                  Before
                </div>
                <div className="bg-emerald-50/60 px-3 py-1.5 font-semibold text-emerald-700">
                  After
                </div>
              </div>

              <div className="divide-y divide-slate-100 text-xs">
                {keys.map((k) => {
                  const beforeVal = String(v.oldData[k] ?? "");
                  const afterVal = String(v.newData[k] ?? "");
                  const changed = beforeVal !== afterVal;
                  return (
                    <div
                      key={k}
                      className={`grid grid-cols-1 sm:grid-cols-3 sm:divide-x sm:divide-slate-100 ${
                        changed ? "bg-amber-50/30" : ""
                      }`}
                    >
                      <div className="px-3 py-2 font-medium text-slate-700">
                        {FIELD_LABELS[k] || k}
                      </div>
                      <div
                        className={`break-all px-3 py-2 ${
                          changed
                            ? "bg-rose-50/70 text-rose-800 line-through"
                            : "text-slate-500"
                        }`}
                      >
                        {beforeVal}
                      </div>
                      <div
                        className={`break-all px-3 py-2 ${
                          changed
                            ? "bg-emerald-50/70 font-medium text-emerald-800"
                            : "text-slate-500"
                        }`}
                      >
                        {afterVal}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </ModalDialog>
  );
}
