"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  FileUp,
  FolderKanban,
  Link2,
  Loader2,
  Plus,
  Target,
  Zap,
} from "lucide-react";
import { inferBacklinkTypeIds } from "@/lib/backlink-type-infer";
import { readClipboardText, shouldAutoFocusInput } from "@/lib/clipboard";
import { VOICE_ACTION_EVENT, type VoiceActionDetail } from "@/lib/voice-browser";
import type { MetaPayload } from "@/lib/types";
import { MultiTypePicker } from "./MultiTypePicker";
import { SearchSelect, type SearchSelectOption } from "./SearchSelect";

interface QuickAddBarProps {
  meta: MetaPayload;
  onAdded: () => void;
  onOpenBulk: () => void;
  variant?: "standalone" | "nav";
  canBulkImport?: boolean;
}

const COOKIE_PROJECT = "bms_last_project";
const COOKIE_TYPES = "bms_last_types";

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
  canBulkImport = true,
}: QuickAddBarProps) {
  const [projectId, setProjectId] = useState<number>(0);
  const [backlinkTypeIds, setBacklinkTypeIds] = useState<number[]>([]);
  const [targetLinkId, setTargetLinkId] = useState<number>(0);
  const [publishedUrl, setPublishedUrl] = useState("");
  const [pastedFlash, setPastedFlash] = useState(false);
  const [publishDate, setPublishDate] = useState(meta.today);
  const [submitting, setSubmitting] = useState(false);

  const typesBtnRef = useRef<HTMLButtonElement>(null);
  const targetBtnRef = useRef<HTMLButtonElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  function focusUrlInput(onlyIfIdle = false) {
    if (!shouldAutoFocusInput()) return;
    if (onlyIfIdle && typeof document !== "undefined") {
      if (document.querySelector('[role="dialog"], [role="listbox"], [aria-modal="true"]')) {
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        active !== document.body &&
        active !== urlInputRef.current &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          active.isContentEditable)
      ) {
        return;
      }
    }
    requestAnimationFrame(() => {
      urlInputRef.current?.focus({ preventScroll: true });
    });
  }

  // Auto-focus Published URL on desktop open/return so user can immediately paste & submit
  useEffect(() => {
    focusUrlInput(true);
    const onVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        focusUrlInput(true);
      }
    };
    const onWinFocus = () => focusUrlInput(true);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onWinFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onWinFocus);
    };
  }, []);

  // Restore saved Project from cookie once meta.projects loads
  useEffect(() => {
    if (meta.projects.length === 0) return;
    if (projectId && meta.projects.some((p) => p.id === projectId)) return;

    const saved = Number(readCookie(COOKIE_PROJECT));
    const match = meta.projects.find((p) => p.id === saved);
    setProjectId(match ? match.id : meta.projects[0].id);
  }, [meta.projects, projectId]);

  // Restore saved Backlink Types (or infer from pre-typed URL) once meta.backlinkTypes loads
  useEffect(() => {
    if (meta.backlinkTypes.length === 0) return;
    const validIds = new Set(meta.backlinkTypes.map((t) => t.id));
    if (backlinkTypeIds.length > 0 && backlinkTypeIds.every((id) => validIds.has(id))) {
      return;
    }

    if (publishedUrl.trim()) {
      const inferredIds = inferBacklinkTypeIds(
        publishedUrl,
        meta.backlinkTypes,
        meta.domainMappings
      );
      if (inferredIds && inferredIds.length > 0) {
        setBacklinkTypeIds(inferredIds);
        writeCookie(COOKIE_TYPES, inferredIds.join(","));
        return;
      }
    }

    const rawSaved = readCookie(COOKIE_TYPES) || "";
    const parsed = rawSaved
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && validIds.has(n));

    setBacklinkTypeIds(
      parsed.length > 0 ? parsed : [meta.backlinkTypes[0].id]
    );
  }, [meta.backlinkTypes, meta.domainMappings, backlinkTypeIds, publishedUrl]);

  const filteredTargets = useMemo(
    () => meta.targetLinks.filter((t) => t.projectId === projectId),
    [meta.targetLinks, projectId]
  );

  const projectOptions = useMemo<SearchSelectOption[]>(
    () =>
      meta.projects.map((p) => ({
        value: String(p.id),
        label: p.name,
        subLabel: `${p.domain}${p.groupName ? ` · ${p.groupName}` : ""}`,
        iconUrl: p.faviconData,
        keywords: `${p.name} ${p.domain} ${p.siteName || ""} ${
          p.groupName || ""
        } ${(p.tags || []).join(" ")}`,
      })),
    [meta.projects]
  );

  const targetOptions = useMemo<SearchSelectOption[]>(
    () =>
      filteredTargets.map((t) => ({
        value: String(t.id),
        label: t.label ? t.label : t.url.replace(/^https?:\/\//, ""),
        subLabel: t.url,
        keywords: `${t.label || ""} ${t.url}`,
      })),
    [filteredTargets]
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

  function handleUrlChange(raw: string): number[] | null {
    setPublishedUrl(raw);
    const inferredIds = inferBacklinkTypeIds(
      raw,
      meta.backlinkTypes,
      meta.domainMappings
    );
    if (inferredIds && inferredIds.length > 0) {
      setBacklinkTypeIds(inferredIds);
      writeCookie(COOKIE_TYPES, inferredIds.join(","));
    }
    return inferredIds;
  }

  async function pasteFromClipboard(): Promise<{
    url: string;
    inferredIds: number[] | null;
  } | null> {
    const clip = await readClipboardText();
    if (clip === null) {
      urlInputRef.current?.focus();
      setFeedback({
        type: "err",
        text: "Clipboard blocked by browser — hold/right-click input to paste",
      });
      setTimeout(() => setFeedback(null), 3000);
      return null;
    }
    const trimmed = clip.trim();
    if (!trimmed) {
      setFeedback({ type: "err", text: "Clipboard is empty" });
      setTimeout(() => setFeedback(null), 2000);
      return null;
    }
    const inferredIds = handleUrlChange(trimmed);
    focusUrlInput(false);
    setPastedFlash(true);
    setTimeout(() => setPastedFlash(false), 1200);
    return { url: trimmed, inferredIds };
  }

  async function submitBacklink(opts?: {
    urlOverride?: string;
    typeIdsOverride?: number[];
  }) {
    setFeedback(null);
    if (submitting) return;

    const effectiveUrl = (opts?.urlOverride ?? publishedUrl).trim();
    const effectiveTypeIds =
      opts?.typeIdsOverride && opts.typeIdsOverride.length > 0
        ? opts.typeIdsOverride
        : backlinkTypeIds;

    if (publishDate < meta.today) {
      setFeedback({
        type: "err",
        text: `Backdating blocked (min ${meta.today})`,
      });
      setTimeout(() => setFeedback(null), 3500);
      return;
    }

    if (!projectId || effectiveTypeIds.length === 0 || !targetLinkId || !effectiveUrl) {
      setFeedback({
        type: "err",
        text: !effectiveUrl
          ? "Enter or paste Published URL"
          : "Select Project, Type(s) & Target",
      });
      focusUrlInput(false);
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
          backlinkTypeIds: effectiveTypeIds,
          targetLinkId,
          publishedUrl: effectiveUrl,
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
      focusUrlInput(false);
      onAdded();
      setTimeout(() => setFeedback(null), 2000);
    } catch {
      setFeedback({ type: "err", text: "Network error" });
      setTimeout(() => setFeedback(null), 3000);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitBacklink();
  }

  const voiceHandlerRef = useRef<(action: VoiceActionDetail["action"]) => void>(
    () => {}
  );
  voiceHandlerRef.current = async (action) => {
    if (action === "paste") {
      const pasted = await pasteFromClipboard();
      if (pasted) {
        setFeedback({ type: "ok", text: "Pasted!" });
        setTimeout(() => setFeedback(null), 1500);
      }
      return;
    }
    if (action === "add") {
      await submitBacklink();
      return;
    }
    if (action === "paste_and_add") {
      const pasted = await pasteFromClipboard();
      if (!pasted) return;
      await submitBacklink({
        urlOverride: pasted.url,
        typeIdsOverride:
          pasted.inferredIds && pasted.inferredIds.length > 0
            ? pasted.inferredIds
            : backlinkTypeIds,
      });
    }
  };

  useEffect(() => {
    const onVoiceAction = (ev: Event) => {
      const detail = (ev as CustomEvent<VoiceActionDetail>).detail;
      if (detail?.action) {
        void voiceHandlerRef.current(detail.action);
      }
    };
    window.addEventListener(VOICE_ACTION_EVENT, onVoiceAction);
    return () => window.removeEventListener(VOICE_ACTION_EVENT, onVoiceAction);
  }, []);

  const typedDomainCooldown = useMemo(() => {
    const raw = publishedUrl.trim();
    if (!raw || !projectId || !meta.domainCooldowns?.length) return null;
    try {
      const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      const host = new URL(normalized).hostname.toLowerCase().replace(/^www\./, "");
      if (!host) return null;
      return meta.domainCooldowns.some(
        (c) => c.projectId === projectId && c.domain === host
      )
        ? host
        : null;
    } catch {
      return null;
    }
  }, [publishedUrl, projectId, meta.domainCooldowns]);

  const formEl = (
    <form
      onSubmit={handleSubmit}
      aria-label="Quick add backlink"
      className="flex flex-wrap items-center gap-1 xl:flex-nowrap"
    >
      <div
        className="relative min-w-[125px] flex-1 xl:max-w-[165px]"
        title="Project (type to search, saved in cookie)"
      >
        <SearchSelect
          compact
          ariaLabel="Project"
          placeholder="Project..."
          searchPlaceholder="Search projects..."
          buttonRef={undefined}
          leadingIcon={
            <FolderKanban
              className="h-3.5 w-3.5 text-slate-400"
              aria-hidden="true"
            />
          }
          options={projectOptions}
          value={projectId ? String(projectId) : ""}
          onChange={(val) => {
            const next = Number(val);
            setProjectId(next);
            writeCookie(COOKIE_PROJECT, String(next));
          }}
          onSelectDone={() => {
            if (shouldAutoFocusInput()) typesBtnRef.current?.focus();
          }}
        />
      </div>

      {meta.nextQuotaProjectId && meta.nextQuotaProjectId !== projectId && (
        <button
          type="button"
          onClick={() => {
            const next = meta.nextQuotaProjectId!;
            setProjectId(next);
            writeCookie(COOKIE_PROJECT, String(next));
          }}
          title="Jump to project most behind monthly link quota"
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-1.5 text-[10px] font-bold text-amber-800 hover:bg-amber-100"
        >
          <Zap className="h-3 w-3" aria-hidden="true" />
          Need
        </button>
      )}

      <div className="w-[130px] shrink-0" title="Backlink Types (type to search, Enter toggle, saved in cookie)">
        <MultiTypePicker
          compact
          buttonRef={typesBtnRef}
          types={meta.backlinkTypes}
          selectedIds={backlinkTypeIds}
          onChange={(nextIds) => {
            setBacklinkTypeIds(nextIds);
            writeCookie(COOKIE_TYPES, nextIds.join(","));
          }}
          onDone={() => {
            if (shouldAutoFocusInput()) targetBtnRef.current?.focus();
          }}
        />
      </div>

      <div
        className="relative min-w-[140px] flex-1 xl:max-w-[205px]"
        title="Target Link (type to search)"
      >
        <SearchSelect
          compact
          wrapSubLabel
          dropdownWidthClass="min-w-[300px] w-max max-w-[90vw] sm:max-w-[520px]"
          ariaLabel="Target Link"
          placeholder="Target..."
          searchPlaceholder="Search target URLs..."
          buttonRef={targetBtnRef}
          leadingIcon={
            <Target
              className="h-3.5 w-3.5 text-slate-400"
              aria-hidden="true"
            />
          }
          options={targetOptions}
          value={targetLinkId ? String(targetLinkId) : ""}
          onChange={(val) => setTargetLinkId(Number(val))}
          onSelectDone={() => {
            if (shouldAutoFocusInput()) urlInputRef.current?.focus();
          }}
        />
      </div>

      <div className="relative min-w-[165px] flex-[2]" title="Published URL">
        <Link2
          className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400"
          aria-hidden="true"
        />
        <input
          ref={urlInputRef}
          aria-label="Published URL"
          type="text"
          required
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          value={publishedUrl}
          onChange={(e) => handleUrlChange(e.target.value)}
          placeholder="https://site.com/post"
          className={`h-7 w-full rounded-md border bg-white pl-7 text-xs text-slate-900 focus:outline-none ${
            typedDomainCooldown
              ? "border-amber-400 pr-20 focus:border-amber-600"
              : "border-slate-300 pr-7 focus:border-blue-600"
          }`}
        />
        {typedDomainCooldown && (
          <span
            title={`${typedDomainCooldown} already built link for this project in last 90 days`}
            className="pointer-events-none absolute right-7 top-1 inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800"
          >
            <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
            90d
          </span>
        )}
        <button
          type="button"
          title="Paste URL from clipboard"
          aria-label="Paste Published URL from clipboard"
          onClick={() => void pasteFromClipboard()}
          className="absolute right-0.5 top-0.5 inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          {pastedFlash ? (
            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          ) : (
            <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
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
        {canBulkImport && (
          <button
            type="button"
            onClick={onOpenBulk}
            title="Bulk Import"
            aria-label="Bulk Import"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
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
