"use client";

import React, { useMemo, useRef, useState } from "react";
import { Check, ClipboardPaste, Loader2, Save } from "lucide-react";
import { readClipboardText } from "@/lib/clipboard";
import type { BacklinkRow, MetaPayload, SessionUser } from "@/lib/types";
import { ModalDialog } from "./ModalDialog";
import { MultiTypePicker } from "./MultiTypePicker";
import { SearchSelect } from "./SearchSelect";

interface EditBacklinkModalProps {
  row: BacklinkRow | null;
  onClose: () => void;
  meta: MetaPayload;
  user: SessionUser;
  onSaved: () => void;
}

export function EditBacklinkModal({
  row,
  onClose,
  meta,
  user,
  onSaved,
}: EditBacklinkModalProps) {
  const [projectId, setProjectId] = useState(row?.projectId ?? 0);
  const [backlinkTypeIds, setBacklinkTypeIds] = useState<number[]>(
    row?.types?.map((t) => t.id) ?? (row ? [row.backlinkTypeId] : [])
  );
  const [targetLinkId, setTargetLinkId] = useState(row?.targetLinkId ?? 0);
  const [publishedUrl, setPublishedUrl] = useState(row?.publishedUrl ?? "");
  const [publishDate, setPublishDate] = useState(row?.publishDate ?? meta.today);
  const [anchorText, setAnchorText] = useState(row?.anchorText ?? "");
  const [linkRel, setLinkRel] = useState(row?.linkRel ?? "");
  const [alertDismissed, setAlertDismissed] = useState(row?.alertDismissed ?? false);
  const [isVisibleInReport, setIsVisibleInReport] = useState(
    row?.isVisibleInReport ?? true
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pastedFlash, setPastedFlash] = useState(false);
  const urlInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!row) return;
    setProjectId(row.projectId);
    setBacklinkTypeIds(
      row.types && row.types.length > 0
        ? row.types.map((t) => t.id)
        : [row.backlinkTypeId]
    );
    setTargetLinkId(row.targetLinkId);
    setPublishedUrl(row.publishedUrl);
    setPublishDate(row.publishDate);
    setAnchorText(row.anchorText ?? "");
    setLinkRel(row.linkRel ?? "");
    setAlertDismissed(row.alertDismissed ?? false);
    setIsVisibleInReport(row.isVisibleInReport);
    setErrorMsg(null);
  }, [row]);

  const filteredTargets = useMemo(
    () => meta.targetLinks.filter((t) => t.projectId === projectId),
    [meta.targetLinks, projectId]
  );

  React.useEffect(() => {
    if (
      filteredTargets.length > 0 &&
      !filteredTargets.some((t) => t.id === targetLinkId)
    ) {
      setTargetLinkId(filteredTargets[0].id);
    }
  }, [filteredTargets, targetLinkId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!row) return;
    setErrorMsg(null);

    if (
      user.role === "employee" &&
      publishDate !== row.publishDate &&
      publishDate < meta.today
    ) {
      setErrorMsg(`Cannot backdate publish date before ${meta.today}.`);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/backlinks/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          backlinkTypeIds,
          targetLinkId,
          publishedUrl,
          publishDate,
          anchorText: anchorText.trim() || null,
          linkRel: linkRel || null,
          alertDismissed,
          isVisibleInReport,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || "Update failed");
        return;
      }
      onSaved();
      onClose();
    } catch {
      setErrorMsg("Network error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog
      open={Boolean(row)}
      onClose={onClose}
      title={row ? `Edit Backlink #${row.id} (v${row.versionCount})` : "Edit"}
      maxWidthClass="max-w-lg"
    >
      {row && (
        <form onSubmit={handleSubmit} className="space-y-3">
          {errorMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {errorMsg}
            </div>
          )}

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
              value={String(projectId)}
              onChange={(val) => setProjectId(Number(val))}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Backlink Types (Multi-Select)
              </label>
              <MultiTypePicker
                types={meta.backlinkTypes}
                selectedIds={backlinkTypeIds}
                onChange={setBacklinkTypeIds}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Publish Date
              </label>
              <input
                type="date"
                value={publishDate}
                min={user.role === "employee" ? meta.today : undefined}
                onChange={(e) => setPublishDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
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
              value={String(targetLinkId)}
              onChange={(val) => setTargetLinkId(Number(val))}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Published URL
            </label>
            <div className="relative">
              <input
                ref={urlInputRef}
                type="text"
                required
                spellCheck={false}
                value={publishedUrl}
                onChange={(e) => setPublishedUrl(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 pr-8 text-xs"
              />
              <button
                type="button"
                title="Paste URL from clipboard"
                aria-label="Paste Published URL from clipboard"
                onClick={async () => {
                  const clip = await readClipboardText();
                  if (clip === null) {
                    urlInputRef.current?.focus();
                    setErrorMsg("Clipboard blocked by browser — paste manually");
                    return;
                  }
                  const trimmed = clip.trim();
                  if (!trimmed) {
                    setErrorMsg("Clipboard is empty");
                    return;
                  }
                  setErrorMsg(null);
                  setPublishedUrl(trimmed);
                  setPastedFlash(true);
                  setTimeout(() => setPastedFlash(false), 1200);
                }}
                className="absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                {pastedFlash ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                ) : (
                  <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Anchor Text (auto-extracted / optional)
              </label>
              <input
                type="text"
                maxLength={300}
                value={anchorText}
                onChange={(e) => setAnchorText(e.target.value)}
                placeholder="Extracted from HTML on check"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Link Rel
              </label>
              <select
                value={linkRel}
                onChange={(e) => setLinkRel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              >
                <option value="">Auto</option>
                <option value="dofollow">dofollow</option>
                <option value="nofollow">nofollow</option>
                <option value="sponsored">sponsored</option>
                <option value="ugc">ugc</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={isVisibleInReport}
                onChange={(e) => setIsVisibleInReport(e.target.checked)}
                className="rounded border-slate-300"
              />
              Visible in Report Exports
            </label>
            {row.qaStatus &&
              [
                "lost",
                "broken",
                "link_missing",
                "noindex",
                "robots_blocked",
                "canonical_mismatch",
              ].includes(row.qaStatus) && (
                <label className="flex items-center gap-2 text-xs text-amber-700">
                  <input
                    type="checkbox"
                    checked={alertDismissed}
                    onChange={(e) => setAlertDismissed(e.target.checked)}
                    className="rounded border-amber-300"
                  />
                  Dismiss QA Alert
                </label>
              )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save & Record Diff
            </button>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
