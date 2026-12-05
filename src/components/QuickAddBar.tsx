"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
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
        text: `Backdating blocked (min ${meta.today})`,
      });
      return;
    }

    if (!projectId || !backlinkTypeId || !targetLinkId) {
      setFeedback({
        type: "err",
        text: "Select Project, Type & Target",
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
        setFeedback({ type: "err", text: data.error || "Failed" });
        return;
      }

      setPublishedUrl("");
      setFeedback({ type: "ok", text: "Added!" });
      onAdded();
      setTimeout(() => setFeedback(null), 2000);
    } catch {
      setFeedback({ type: "err", text: "Network error" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-1.5 shadow-2xs">
      <form
        onSubmit={handleSubmit}
        aria-label="Quick add backlink"
        className="flex flex-wrap items-center gap-1.5 lg:flex-nowrap"
      >
        <div className="relative flex-1 min-w-[130px] lg:max-w-[175px]" title="Project">
          <FolderKanban
            className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400"
            aria-hidden="true"
          />
          <select
            aria-label="Project"
            value={projectId}
            onChange={(e) => setProjectId(Number(e.target.value))}
            required
            className="h-8 w-full rounded-md border border-slate-300 bg-white pl-7 pr-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {meta.projects.length === 0 && <option value={0}>Project...</option>}
            {meta.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-[130px] shrink-0" title="Backlink Type">
          <Tag
            className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400"
            aria-hidden="true"
          />
          <select
            aria-label="Backlink Type"
            value={backlinkTypeId}
            onChange={(e) => setBacklinkTypeId(Number(e.target.value))}
            required
            className="h-8 w-full rounded-md border border-slate-300 bg-white pl-7 pr-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {meta.backlinkTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div className="relative flex-1 min-w-[150px] lg:max-w-[220px]" title="Target Link">
          <Target
            className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400"
            aria-hidden="true"
          />
          <select
            aria-label="Target Link"
            value={targetLinkId}
            onChange={(e) => setTargetLinkId(Number(e.target.value))}
            required
            className="h-8 w-full rounded-md border border-slate-300 bg-white pl-7 pr-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {filteredTargets.length === 0 && (
              <option value={0}>Target...</option>
            )}
            {filteredTargets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label ? `${t.label} — ${t.url}` : t.url}
              </option>
            ))}
          </select>
        </div>

        <div className="relative flex-[2] min-w-[190px]" title="Published URL">
          <Link2
            className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400"
            aria-hidden="true"
          />
          <input
            aria-label="Published URL"
            type="text"
            required
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={publishedUrl}
            onChange={(e) => setPublishedUrl(e.target.value)}
            placeholder="https://site.com/post"
            className="h-8 w-full rounded-md border border-slate-300 bg-white pl-7 pr-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <input
          aria-label="Publish Date"
          type="date"
          required
          min={meta.today}
          value={publishDate}
          onChange={(e) => setPublishDate(e.target.value)}
          title="Publish Date (Today or future)"
          className="h-8 w-[124px] shrink-0 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
        />

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="submit"
            disabled={submitting}
            title="Add Backlink"
            aria-label="Add Backlink"
            className="inline-flex h-8 items-center justify-center gap-1 rounded-md bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenBulk}
            title="Bulk Import (Projects, Targets, Backlinks)"
            aria-label="Bulk Import"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </form>

      {feedback && (
        <div
          role="status"
          className={`mt-1.5 rounded px-2 py-0.5 text-[11px] font-medium ${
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
