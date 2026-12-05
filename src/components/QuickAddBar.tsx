"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  FileUp,
  FolderKanban,
  Link2,
  Loader2,
  Plus,
  Tag,
  Target,
} from "lucide-react";
import type { MetaPayload } from "@/lib/types";

interface QuickAddBarProps {
  meta: MetaPayload;
  onAdded: () => void;
  onOpenBulk: () => void;
}

export function QuickAddBar({ meta, onAdded, onOpenBulk }: QuickAddBarProps) {
  const [projectId, setProjectId] = useState<number>(
    meta.projects[0]?.id ?? 0
  );
  const [backlinkTypeId, setBacklinkTypeId] = useState<number>(
    meta.backlinkTypes[0]?.id ?? 0
  );
  const [targetLinkId, setTargetLinkId] = useState<number>(0);
  const [publishedUrl, setPublishedUrl] = useState("");
  const [publishDate, setPublishDate] = useState(meta.today);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const filteredTargets = useMemo(
    () => meta.targetLinks.filter((t) => t.projectId === projectId),
    [meta.targetLinks, projectId]
  );

  useEffect(() => {
    if (!projectId && meta.projects.length > 0) {
      setProjectId(meta.projects[0].id);
    }
  }, [meta.projects, projectId]);

  useEffect(() => {
    if (!backlinkTypeId && meta.backlinkTypes.length > 0) {
      setBacklinkTypeId(meta.backlinkTypes[0].id);
    }
  }, [meta.backlinkTypes, backlinkTypeId]);

  useEffect(() => {
    if (
      filteredTargets.length > 0 &&
      !filteredTargets.some((t) => t.id === targetLinkId)
    ) {
      setTargetLinkId(filteredTargets[0].id);
    } else if (filteredTargets.length === 0) {
      setTargetLinkId(0);
    }
  }, [filteredTargets, targetLinkId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (publishDate < meta.today) {
      setFeedback({
        type: "err",
        text: `Backdating blocked. Choose Today (${meta.today}) or future.`,
      });
      return;
    }

    if (!projectId || !backlinkTypeId || !targetLinkId) {
      setFeedback({
        type: "err",
        text: "Select Project, Type, and Target Link.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/backlinks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          backlinkTypeId,
          targetLinkId,
          publishedUrl,
          publishDate,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Failed to add" });
        return;
      }

      setPublishedUrl("");
      setFeedback({ type: "ok", text: "Added!" });
      onAdded();
      setTimeout(() => setFeedback(null), 2500);
    } catch {
      setFeedback({ type: "err", text: "Network error" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
      <form
        onSubmit={handleSubmit}
        aria-label="Quick add backlink"
        className="grid grid-cols-1 gap-2 md:grid-cols-12 md:items-end"
      >
        <div className="md:col-span-2">
          <label
            htmlFor="qa-project"
            className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600"
          >
            <FolderKanban className="h-3 w-3 text-slate-400" aria-hidden="true" />
            Project
          </label>
          <select
            id="qa-project"
            value={projectId}
            onChange={(e) => setProjectId(Number(e.target.value))}
            required
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {meta.projects.length === 0 && <option value={0}>No projects</option>}
            {meta.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.domain})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="qa-type"
            className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600"
          >
            <Tag className="h-3 w-3 text-slate-400" aria-hidden="true" />
            Type
          </label>
          <select
            id="qa-type"
            value={backlinkTypeId}
            onChange={(e) => setBacklinkTypeId(Number(e.target.value))}
            required
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {meta.backlinkTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="qa-target"
            className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600"
          >
            <Target className="h-3 w-3 text-slate-400" aria-hidden="true" />
            Target Link
          </label>
          <select
            id="qa-target"
            value={targetLinkId}
            onChange={(e) => setTargetLinkId(Number(e.target.value))}
            required
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {filteredTargets.length === 0 && (
              <option value={0}>No targets for project</option>
            )}
            {filteredTargets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label ? `${t.label} — ${t.url}` : t.url}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <label
            htmlFor="qa-url"
            className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600"
          >
            <Link2 className="h-3 w-3 text-slate-400" aria-hidden="true" />
            Published URL
          </label>
          <input
            id="qa-url"
            type="text"
            required
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={publishedUrl}
            onChange={(e) => setPublishedUrl(e.target.value)}
            placeholder="https://site.com/your-post"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="md:col-span-1">
          <label
            htmlFor="qa-date"
            className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600"
          >
            <Calendar className="h-3 w-3 text-slate-400" aria-hidden="true" />
            Date
          </label>
          <input
            id="qa-date"
            type="date"
            required
            min={meta.today}
            value={publishDate}
            onChange={(e) => setPublishDate(e.target.value)}
            title="Today or future dates only"
            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 md:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            title="Add Backlink"
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Add
          </button>
          <button
            type="button"
            onClick={onOpenBulk}
            title="Bulk Import (Projects, Targets, or Backlinks)"
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            Bulk
          </button>
        </div>
      </form>

      {feedback && (
        <div
          role="status"
          className={`mt-2 rounded-md px-2.5 py-1 text-xs font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-50 text-emerald-700"
              : "bg-rose-50 text-rose-700"
          }`}
        >
          {feedback.text}
        </div>
      )}
    </section>
  );
}
