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
  variant?: "standalone" | "nav";
}

const COOKIE_PROJECT = "bms_last_project";
const COOKIE_TYPE = "bms_last_type";

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

function writeCookie(name: string, value: string): void {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=${encodeURIComponent(
    value
  )}; path=/; max-age=31536000; SameSite=Lax`;
}

export function QuickAddBar({
  meta,
  onAdded,
  onOpenBulk,
  variant = "standalone",
}: QuickAddBarProps) {
  const [projectId, setProjectId] = useState<number>(0);
  const [backlinkTypeId, setBacklinkTypeId] = useState<number>(0);
  const [targetLinkId, setTargetLinkId] = useState<number>(0);
  const [publishedUrl, setPublishedUrl] = useState("");
  const [publishDate, setPublishDate] = useState(meta.today);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Restore saved Project from cookie once meta.projects loads
  useEffect(() => {
    if (meta.projects.length === 0) return;
    if (projectId && meta.projects.some((p) => p.id === projectId)) return;

    const saved = Number(readCookie(COOKIE_PROJECT));
    const match = meta.projects.find((p) => p.id === saved);
    setProjectId(match ? match.id : meta.projects[0].id);
  }, [meta.projects, projectId]);

  // Restore saved Backlink Type from cookie once meta.backlinkTypes loads
  useEffect(() => {
    if (meta.backlinkTypes.length === 0) return;
    if (backlinkTypeId && meta.backlinkTypes.some((t) => t.id === backlinkTypeId))
      return;

    const saved = Number(readCookie(COOKIE_TYPE));
    const match = meta.backlinkTypes.find((t) => t.id === saved);
    setBacklinkTypeId(match ? match.id : meta.backlinkTypes[0].id);
  }, [meta.backlinkTypes, backlinkTypeId]);

  const filteredTargets = useMemo(
    () => meta.targetLinks.filter((t) => t.projectId === projectId),
    [meta.targetLinks, projectId]
  );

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

  function handleUrlChange(raw: string) {
    setPublishedUrl(raw);
    if (!meta.domainMappings || meta.domainMappings.length === 0) return;
    try {
      const candidate = raw.trim().includes("://")
        ? raw.trim()
        : `https://${raw.trim()}`;
      const host = new URL(candidate).hostname.toLowerCase().replace(/^www\./, "");
      if (!host.includes(".")) return;
      const mapped = meta.domainMappings.find((m) => m.domain === host);
      if (
        mapped?.backlinkTypeId &&
        meta.backlinkTypes.some((t) => t.id === mapped.backlinkTypeId)
      ) {
        setBacklinkTypeId(mapped.backlinkTypeId);
        writeCookie(COOKIE_TYPE, String(mapped.backlinkTypeId));
      }
    } catch {
      // Ignore partial URL while typing
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (publishDate < meta.today) {
      setFeedback({
        type: "err",
        text: `Backdating blocked (min ${meta.today})`,
      });
      setTimeout(() => setFeedback(null), 3500);
      return;
    }

    if (!projectId || !backlinkTypeId || !targetLinkId) {
      setFeedback({
        type: "err",
        text: "Select Project, Type & Target",
      });
      setTimeout(() => setFeedback(null), 3000);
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
        setTimeout(() => setFeedback(null), 3500);
        return;
      }

      setPublishedUrl("");
      setFeedback({ type: "ok", text: "Added!" });
      onAdded();
      setTimeout(() => setFeedback(null), 2000);
    } catch {
      setFeedback({ type: "err", text: "Network error" });
      setTimeout(() => setFeedback(null), 3000);
    } finally {
      setSubmitting(false);
    }
  }

  const formEl = (
    <form
      onSubmit={handleSubmit}
      aria-label="Quick add backlink"
      className="flex flex-wrap items-center gap-1 xl:flex-nowrap"
    >
      <div
        className="relative min-w-[110px] flex-1 xl:max-w-[155px]"
        title="Project (saved in cookie)"
      >
        <FolderKanban
          className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400"
          aria-hidden="true"
        />
        <select
          aria-label="Project"
          value={projectId}
          onChange={(e) => {
            const next = Number(e.target.value);
            setProjectId(next);
            writeCookie(COOKIE_PROJECT, String(next));
          }}
          required
          className="h-7 w-full rounded-md border border-slate-300 bg-white pl-7 pr-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
        >
          {meta.projects.length === 0 && <option value={0}>Project...</option>}
          {meta.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      <div
        className="relative w-[112px] shrink-0"
        title="Backlink Type (saved in cookie)"
      >
        <Tag
          className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400"
          aria-hidden="true"
        />
        <select
          aria-label="Backlink Type"
          value={backlinkTypeId}
          onChange={(e) => {
            const next = Number(e.target.value);
            setBacklinkTypeId(next);
            writeCookie(COOKIE_TYPE, String(next));
          }}
          required
          className="h-7 w-full rounded-md border border-slate-300 bg-white pl-7 pr-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
        >
          {meta.backlinkTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      <div
        className="relative min-w-[130px] flex-1 xl:max-w-[190px]"
        title="Target Link"
      >
        <Target
          className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400"
          aria-hidden="true"
        />
        <select
          aria-label="Target Link"
          value={targetLinkId}
          onChange={(e) => setTargetLinkId(Number(e.target.value))}
          required
          className="h-7 w-full rounded-md border border-slate-300 bg-white pl-7 pr-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
        >
          {filteredTargets.length === 0 && <option value={0}>Target...</option>}
          {filteredTargets.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label ? `${t.label} — ${t.url}` : t.url}
            </option>
          ))}
        </select>
      </div>

      <div className="relative min-w-[165px] flex-[2]" title="Published URL">
        <Link2
          className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400"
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
          onChange={(e) => handleUrlChange(e.target.value)}
          placeholder="https://site.com/post"
          className="h-7 w-full rounded-md border border-slate-300 bg-white pl-7 pr-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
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
        className="h-7 w-[116px] shrink-0 rounded-md border border-slate-300 bg-white px-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
      />

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="submit"
          disabled={submitting}
          title="Add Backlink"
          aria-label="Add Backlink"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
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
          title="Bulk Import"
          aria-label="Bulk Import"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
        >
          <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </form>
  );

  if (variant === "nav") {
    return (
      <div className="relative w-full">
        {formEl}
        {feedback && (
          <div
            role="status"
            className={`absolute left-1/2 top-full z-40 mt-1 -translate-x-1/2 whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-semibold shadow-md ${
              feedback.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-1.5 shadow-2xs">
      {formEl}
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
