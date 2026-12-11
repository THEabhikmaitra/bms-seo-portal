"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FileEdit,
  FileText,
  ListChecks,
  Loader2,
  Plus,
  Search,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Users,
  Wand2,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { scoreContentTrafficLight } from "@/lib/agency-workflows";
import { copyTextToClipboard } from "@/lib/clipboard";
import {
  auditContentAgainstChecklist,
  buildExportHtml,
  countWordsClean,
  DEFAULT_CONTENT_REQUIREMENTS,
  type ContentGeoTarget,
  type ContentRequirements,
  type ContentSeoBundle,
  type ContentTone,
  type ContentType,
} from "@/lib/content-engine";
import { ContentAiSettingsModal } from "./ContentAiSettingsModal";
import { ContentChecklistPanel } from "./ContentChecklistPanel";
import { ModuleHeader } from "./ModuleHeader";

export type ContentStage = "brief" | "writing" | "review" | "qa" | "published";

export interface ContentProjectOption {
  id: number;
  name: string;
  domain: string;
}

export interface ContentItemRow {
  id: number;
  projectId: number;
  authorUserId?: number | null;
  reviewerUserId?: number | null;
  title: string;
  targetKeyword: string;
  stage: ContentStage;
  wordCount: number;
  docUrl: string | null;
  bodyText: string | null;
  liveUrl: string | null;
  seoCheck: {
    status?: number;
    titleOk?: boolean;
    h1Ok?: boolean;
    metaOk?: boolean;
    noindex?: boolean;
  } | null;
  requirements?: ContentRequirements;
  seoBundle?: ContentSeoBundle;
  customChecklist?: Record<string, boolean>;
  generationStatus?: string;
  generationProgress?: number;
  generationStep?: string | null;
  generationError?: string | null;
  reviewNote: string | null;
}

const STAGE_META: Record<
  ContentStage,
  { label: string; badge: string; icon: React.ComponentType<{ className?: string }> }
> = {
  brief: { label: "Brief", badge: "border-slate-200 bg-slate-100 text-slate-700", icon: FileText },
  writing: { label: "Writing", badge: "border-blue-200 bg-blue-50 text-blue-700", icon: FileEdit },
  review: { label: "Review", badge: "border-amber-200 bg-amber-50 text-amber-800", icon: Send },
  qa: { label: "QA", badge: "border-violet-200 bg-violet-50 text-violet-700", icon: ClipboardCheck },
  published: {
    label: "Live",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
    icon: CheckCircle2,
  },
};

type EditorTab = "brief" | "writer" | "checklist" | "export";

export function ContentWorkspace({
  user,
  initialItems,
  projects,
  initialUserNameMap = {},
}: {
  user: SessionUser;
  initialItems: ContentItemRow[];
  projects: ContentProjectOption[];
  initialUserNameMap?: Record<number, string>;
}) {
  const [items, setItems] = useState<ContentItemRow[]>(initialItems);
  const [userNameMap, setUserNameMap] = useState<Record<number, string>>(initialUserNameMap);
  const [stageFilter, setStageFilter] = useState<"all" | ContentStage>("all");
  const [projectFilter, setProjectFilter] = useState<number>(0);
  const [ownerScope, setOwnerScope] = useState<"all" | "mine">("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number>(initialItems[0]?.id ?? 0);
  const [activeTab, setActiveTab] = useState<EditorTab>("brief");

  // Modals & Drawers
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [showDiscover, setShowDiscover] = useState(false);

  // Add brief state
  const [newProjectId, setNewProjectId] = useState<number>(projects[0]?.id ?? 0);
  const [newTitle, setNewTitle] = useState("");
  const [newKeyword, setNewKeyword] = useState("");
  const [newWords, setNewWords] = useState("1500");
  const [newContentType, setNewContentType] = useState<ContentType>("guide");

  // Topic Discovery + Bulk CSV state
  const [seedQuery, setSeedQuery] = useState("");
  const [discoverGeo, setDiscoverGeo] = useState<ContentGeoTarget>("GLOBAL");
  const [discoveredTopics, setDiscoveredTopics] = useState<
    Array<{ keyword: string; suggestedType: ContentType }>
  >([]);
  const [discovering, setDiscovering] = useState(false);
  const [bulkLines, setBulkLines] = useState("");

  // Quick FAQ append
  const [newFaqQ, setNewFaqQ] = useState("");
  const [newFaqA, setNewFaqA] = useState("");

  const [busy, setBusy] = useState(false);
  const [copiedMode, setCopiedMode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const activeGeneratingCount = useMemo(
    () => items.filter((i) => i.generationStatus === "generating").length,
    [items]
  );

  // Auto-poll live generation progress whenever any job is active (supports 50 concurrent workers smoothly)
  useEffect(() => {
    if (activeGeneratingCount === 0) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/modules/content");
        if (!res.ok) return;
        const data = (await res.json()) as {
          items?: ContentItemRow[];
          userNameMap?: Record<number, string>;
        };
        if (data.items) {
          setItems(
            data.items.map((r) => ({
              ...r,
              requirements: r.requirements ?? DEFAULT_CONTENT_REQUIREMENTS,
              seoBundle: r.seoBundle ?? {},
              customChecklist: r.customChecklist ?? {},
            }))
          );
        }
        if (data.userNameMap) setUserNameMap(data.userNameMap);
      } catch {
        // Retry next tick
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [activeGeneratingCount]);

  const counts = useMemo(() => {
    const map: Record<ContentStage, number> = {
      brief: 0,
      writing: 0,
      review: 0,
      qa: 0,
      published: 0,
    };
    for (const it of items) map[it.stage] += 1;
    return map;
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (stageFilter !== "all" && it.stage !== stageFilter) return false;
      if (projectFilter > 0 && it.projectId !== projectFilter) return false;
      if (ownerScope === "mine" && it.authorUserId !== user.id) return false;
      if (!q) return true;
      const proj = projectMap.get(it.projectId);
      return (
        it.title.toLowerCase().includes(q) ||
        it.targetKeyword.toLowerCase().includes(q) ||
        (proj?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [items, stageFilter, projectFilter, ownerScope, user.id, search, projectMap]);

  const active = useMemo(
    () => items.find((it) => it.id === selectedId) ?? filtered[0] ?? items[0],
    [items, selectedId, filtered]
  );

  const activeReqs = useMemo<ContentRequirements>(
    () => active?.requirements ?? DEFAULT_CONTENT_REQUIREMENTS,
    [active]
  );

  const activeBundle = useMemo<ContentSeoBundle>(
    () => active?.seoBundle ?? {},
    [active]
  );

  const liveAudit = useMemo(() => {
    if (!active) return null;
    return (
      activeBundle.auditReport ??
      auditContentAgainstChecklist({
        title: active.title,
        targetKeyword: active.targetKeyword,
        bodyText: active.bodyText,
        liveUrl: active.liveUrl,
        seoCheck: active.seoCheck,
        requirements: activeReqs,
        bundle: activeBundle,
        customChecklist: active.customChecklist,
      })
    );
  }, [active, activeReqs, activeBundle]);

  function normalizeServerRow(raw: Record<string, unknown>): ContentItemRow {
    const r = raw as unknown as ContentItemRow & {
      requirementsJson?: ContentRequirements;
      seoBundleJson?: ContentSeoBundle;
    };
    return {
      ...r,
      requirements: r.requirements ?? r.requirementsJson ?? DEFAULT_CONTENT_REQUIREMENTS,
      seoBundle: r.seoBundle ?? r.seoBundleJson ?? {},
      customChecklist: r.customChecklist ?? {},
    };
  }

  function updateLocal(patch: Partial<ContentItemRow>) {
    if (!active) return;
    setItems((prev) => prev.map((it) => (it.id === active.id ? { ...it, ...patch } : it)));
  }

  function updateLocalReqs(patch: Partial<ContentRequirements>) {
    if (!active) return;
    updateLocal({ requirements: { ...activeReqs, ...patch } });
  }

  function updateLocalBundle(patch: Partial<ContentSeoBundle>) {
    if (!active) return;
    updateLocal({ seoBundle: { ...activeBundle, ...patch } });
  }

  async function saveActive(opts?: {
    stage?: ContentStage;
    checkLive?: boolean;
    humanize?: boolean;
    signOffReview?: boolean;
    customChecklistPatch?: Record<string, boolean>;
  }) {
    if (!active || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const nextChecklist = opts?.customChecklistPatch
        ? { ...(active.customChecklist ?? {}), ...opts.customChecklistPatch }
        : active.customChecklist ?? {};

      const res = await fetch("/api/modules/content", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: active.id,
          title: active.title,
          targetKeyword: active.targetKeyword,
          stage: opts?.stage ?? active.stage,
          wordCount: active.wordCount,
          docUrl: active.docUrl,
          bodyText: active.bodyText,
          liveUrl: active.liveUrl,
          reviewNote: active.reviewNote,
          requirements: activeReqs,
          seoBundle: activeBundle,
          customChecklist: nextChecklist,
          checkLive: opts?.checkLive,
          humanize: opts?.humanize,
          signOffReview: opts?.signOffReview,
        }),
      });
      const data = (await res.json()) as {
        item?: Record<string, unknown>;
        error?: string;
      };
      if (res.ok && data.item) {
        const mapped = normalizeServerRow(data.item);
        setItems((prev) => prev.map((it) => (it.id === mapped.id ? mapped : it)));
        setNotice(
          opts?.humanize
            ? "Humanized & Re-Audited ✓"
            : opts?.signOffReview
            ? "Reviewer Signed Off ✓"
            : opts?.checkLive
            ? "Live Page Checked"
            : opts?.stage
            ? `Moved to ${STAGE_META[opts.stage].label}`
            : "Saved & Audited"
        );
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function startAiGeneration(targetId?: number) {
    const id = targetId ?? active?.id;
    if (!id) return;
    setNotice(null);
    // Persist any unsaved requirement tweaks before queueing
    if (active && id === active.id) {
      await fetch("/api/modules/content", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: active.id,
          title: active.title,
          targetKeyword: active.targetKeyword,
          requirements: activeReqs,
        }),
      });
    }
    const res = await fetch("/api/modules/content/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentItemId: id }),
    });
    const data = (await res.json()) as { started?: boolean; error?: string };
    if (res.ok && data.started) {
      setItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? {
                ...it,
                generationStatus: "generating",
                generationProgress: 12,
                generationStep: "Generating with Free AI...",
              }
            : it
        )
      );
      setNotice("AI Generation Started");
    } else if (data.error) {
      setNotice(data.error);
    }
  }

  async function runTopicDiscovery(e: React.FormEvent) {
    e.preventDefault();
    if (!seedQuery.trim() || discovering) return;
    setDiscovering(true);
    try {
      const res = await fetch("/api/modules/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "discover_topics",
          seedQuery: seedQuery.trim(),
          geoTarget: discoverGeo,
        }),
      });
      const data = (await res.json()) as {
        topics?: Array<{ keyword: string; suggestedType: ContentType }>;
      };
      if (res.ok && data.topics) setDiscoveredTopics(data.topics);
    } finally {
      setDiscovering(false);
    }
  }

  async function quickCreateFromDiscovery(kw: string, ct: ContentType) {
    const pid = projectFilter || newProjectId || projects[0]?.id;
    if (!pid) return;
    const title = kw.replace(/\b\w/g, (c) => c.toUpperCase());
    const res = await fetch("/api/modules/content", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: pid,
        title,
        targetKeyword: kw,
        wordCount: 1500,
        requirements: {
          ...DEFAULT_CONTENT_REQUIREMENTS,
          contentType: ct,
          geoTarget: discoverGeo,
        },
      }),
    });
    const data = (await res.json()) as { item?: Record<string, unknown> };
    if (res.ok && data.item) {
      const mapped = normalizeServerRow(data.item);
      setItems((prev) => [mapped, ...prev]);
      setSelectedId(mapped.id);
      setNotice(`Added "${kw}"`);
    }
  }

  async function importBulkBriefs(e: React.FormEvent) {
    e.preventDefault();
    const pid = projectFilter || newProjectId || projects[0]?.id;
    if (!pid || !bulkLines.trim() || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/modules/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_briefs",
          projectId: pid,
          rawLines: bulkLines.trim(),
          requirements: DEFAULT_CONTENT_REQUIREMENTS,
        }),
      });
      const data = (await res.json()) as { items?: Array<Record<string, unknown>>; error?: string };
      if (res.ok && data.items) {
        const mapped = data.items.map(normalizeServerRow);
        setItems((prev) => [...mapped, ...prev]);
        setBulkLines("");
        setShowDiscover(false);
        setNotice(`Added ${mapped.length} briefs`);
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjectId || !newTitle.trim() || !newKeyword.trim() || busy) return;
    setBusy(true);
    try {
      const wc = Math.max(400, Number(newWords) || 1500);
      const res = await fetch("/api/modules/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: newProjectId,
          title: newTitle.trim(),
          targetKeyword: newKeyword.trim(),
          wordCount: wc,
          requirements: {
            ...DEFAULT_CONTENT_REQUIREMENTS,
            contentType: newContentType,
            wordFloor: wc,
          },
        }),
      });
      const data = (await res.json()) as { item?: Record<string, unknown>; error?: string };
      if (res.ok && data.item) {
        const mapped = normalizeServerRow(data.item);
        setItems((prev) => [mapped, ...prev]);
        setSelectedId(mapped.id);
        setNewTitle("");
        setNewKeyword("");
        setShowAdd(false);
        setActiveTab("brief");
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function removeItem(id: number) {
    const res = await fetch(`/api/modules/content?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      setItems((prev) => prev.filter((it) => it.id !== id));
    }
  }

  function triggerDownload(filename: string, content: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  const activeWordCount = active?.bodyText ? countWordsClean(active.bodyText) : active?.wordCount ?? 0;

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Content Studio"
        badgeClassName="border-violet-200 bg-violet-50 text-violet-700"
        rightSlot={
          <div className="flex flex-wrap items-center gap-1.5">
            {activeGeneratingCount > 0 && (
              <span className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 text-[11px] font-semibold text-blue-700">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>{activeGeneratingCount} Generating</span>
              </span>
            )}
            {notice && (
              <span className="rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                {notice}
              </span>
            )}
            <button
              type="button"
              onClick={() => setAiSettingsOpen(true)}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Settings2 className="h-3.5 w-3.5 text-violet-600" />
              <span>Free AI Models</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowDiscover((v) => !v);
                setShowAdd(false);
              }}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2.5 text-[11px] font-semibold text-violet-700 hover:bg-violet-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Discover / CSV</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAdd((v) => !v);
                setShowDiscover(false);
              }}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-[11px] font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Brief</span>
            </button>
          </div>
        }
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-2.5 p-2.5">
        {showAdd && (
          <form
            onSubmit={handleCreate}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-white p-2.5 shadow-2xs"
          >
            <select
              value={newProjectId}
              onChange={(e) => setNewProjectId(Number(e.target.value))}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Article Title"
              className="h-8 min-w-[220px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
            <input
              required
              value={newKeyword}
              onChange={(e) => setNewKeyword(e.target.value)}
              placeholder="Primary Target Keyword"
              className="h-8 w-52 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
            <select
              value={newContentType}
              onChange={(e) => setNewContentType(e.target.value as ContentType)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
            >
              <option value="guide">Guide</option>
              <option value="comparison">Comparison</option>
              <option value="service">Service Page</option>
              <option value="listicle">Listicle</option>
              <option value="local">Local Landing</option>
              <option value="custom">Custom</option>
            </select>
            <input
              type="number"
              min={400}
              max={8000}
              value={newWords}
              onChange={(e) => setNewWords(e.target.value)}
              placeholder="Words"
              className="h-8 w-24 rounded-lg border border-slate-200 px-2.5 text-xs tabular-nums"
            />
            <button
              type="submit"
              disabled={busy}
              className="h-8 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Create Brief
            </button>
          </form>
        )}

        {showDiscover && (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-violet-200 bg-white p-3 lg:grid-cols-2">
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-800">
                Free Google Suggest Topic Discovery
              </div>
              <form onSubmit={runTopicDiscovery} className="flex flex-wrap gap-1.5">
                <input
                  value={seedQuery}
                  onChange={(e) => setSeedQuery(e.target.value)}
                  placeholder="Enter any topic / niche seed..."
                  className="h-8 min-w-[180px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
                />
                <select
                  value={discoverGeo}
                  onChange={(e) => setDiscoverGeo(e.target.value as ContentGeoTarget)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                >
                  <option value="GLOBAL">Global</option>
                  <option value="US">US</option>
                  <option value="UK">UK</option>
                  <option value="IN">IN</option>
                  <option value="AU">AU</option>
                  <option value="EU">EU</option>
                </select>
                <button
                  type="submit"
                  disabled={discovering || !seedQuery.trim()}
                  className="h-8 rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                >
                  {discovering ? "Searching..." : "Discover"}
                </button>
              </form>
              {discoveredTopics.length > 0 && (
                <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                  {discoveredTopics.map((t) => (
                    <div
                      key={t.keyword}
                      className="flex items-center justify-between rounded-md border border-slate-100 px-2 py-1 text-xs"
                    >
                      <span className="truncate font-medium text-slate-800">
                        {t.keyword}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void quickCreateFromDiscovery(t.keyword, t.suggestedType)
                        }
                        className="shrink-0 rounded bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800"
                      >
                        + {t.suggestedType}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={importBulkBriefs} className="space-y-2">
              <div className="text-xs font-bold text-slate-800">
                Bulk Add Content Briefs (1 per line: keyword, optional title)
              </div>
              <textarea
                rows={4}
                value={bulkLines}
                onChange={(e) => setBulkLines(e.target.value)}
                placeholder="crm automation workflow, Best CRM Automation Workflow&#10;b2b email deliverability checklist"
                className="w-full rounded-lg border border-slate-200 p-2 text-xs"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy || !bulkLines.trim()}
                  className="h-7.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  Import Briefs
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Stage Counter Strip */}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {(
            Object.entries(STAGE_META) as Array<
              [ContentStage, (typeof STAGE_META)[ContentStage]]
            >
          ).map(([key, meta]) => {
            const Icon = meta.icon;
            const selected = stageFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setStageFilter(key)}
                className={`flex items-center justify-between rounded-lg border px-3 py-1.5 text-left transition-colors ${
                  selected
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-semibold">
                  <Icon className="h-3.5 w-3.5" />
                  {meta.label}
                </span>
                <span className="tabular-nums text-sm font-bold">{counts[key]}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setStageFilter("all")}
            className={`flex items-center justify-between rounded-lg border px-3 py-1.5 text-left transition-colors ${
              stageFilter === "all"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <span className="text-xs font-semibold">All</span>
            <span className="tabular-nums text-sm font-bold">{items.length}</span>
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12">
          {/* Left Queue Sidebar */}
          <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4">
            <div className="space-y-1.5 border-b border-slate-100 p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search keyword, title, project..."
                  className="h-7.5 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs outline-none focus:border-slate-400 focus:bg-white"
                />
              </div>
              <div className="flex gap-1.5">
                <select
                  aria-label="Filter by project"
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(Number(e.target.value))}
                  className="h-7 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
                >
                  <option value={0}>All Projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setOwnerScope((s) => (s === "all" ? "mine" : "all"))}
                  title="Toggle All Team vs My Briefs"
                  className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold ${
                    ownerScope === "mine"
                      ? "border-violet-300 bg-violet-50 text-violet-800"
                      : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  <Users className="h-3 w-3" />
                  {ownerScope === "mine" ? "Mine" : "Team"}
                </button>
              </div>
            </div>

            <div className="max-h-[calc(100vh-270px)] divide-y divide-slate-100 overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No briefs in this view.
                </div>
              ) : (
                filtered.map((it) => {
                  const proj = projectMap.get(it.projectId);
                  const tl = scoreContentTrafficLight({
                    wordCount: it.wordCount,
                    hasDraftOrDoc: Boolean(
                      it.docUrl?.trim() || (it.bodyText && it.bodyText.trim().length > 50)
                    ),
                    seoCheck: it.seoCheck,
                  });
                  const dotCls =
                    tl.color === "green"
                      ? "bg-emerald-500"
                      : tl.color === "amber"
                      ? "bg-amber-500"
                      : "bg-rose-500";
                  const grade = it.seoBundle?.auditReport?.grade;
                  const generating = it.generationStatus === "generating";
                  const authorLabel = it.authorUserId ? userNameMap[it.authorUserId] : null;

                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => setSelectedId(it.id)}
                      className={`flex w-full flex-col gap-1 p-2.5 text-left transition-colors ${
                        active?.id === it.id ? "bg-violet-50/70" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-xs font-bold text-slate-900">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${dotCls}`}
                            title={`SEO Readiness ${tl.score}%`}
                          />
                          <span className="truncate">{it.title}</span>
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          {grade && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                              {grade}
                            </span>
                          )}
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STAGE_META[it.stage].badge}`}
                          >
                            {STAGE_META[it.stage].label}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="truncate">
                          {proj?.name || "Project"}
                          {authorLabel ? ` · ${authorLabel}` : ""}
                        </span>
                        <span className="tabular-nums">{it.wordCount}w</span>
                      </div>
                      {generating && (
                        <div className="mt-0.5 space-y-0.5">
                          <div className="flex justify-between text-[10px] font-semibold text-blue-700">
                            <span className="truncate">{it.generationStep || "Generating..."}</span>
                            <span>{it.generationProgress ?? 15}%</span>
                          </div>
                          <div className="h-1 w-full overflow-hidden rounded-full bg-blue-100">
                            <div
                              className="h-full bg-blue-600 transition-all"
                              style={{ width: `${it.generationProgress ?? 15}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {/* Right Multi-Tab Content Studio */}
          <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5 lg:col-span-8">
            {!active ? (
              <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
                Select or create a content brief
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-3">
                {/* Item Header & Sub-Tabs */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {projectMap.get(active.projectId)?.name || "Project"}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STAGE_META[active.stage].badge}`}
                    >
                      {STAGE_META[active.stage].label}
                    </span>
                    {liveAudit && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          liveAudit.readyToPublish
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-amber-200 bg-amber-50 text-amber-800"
                        }`}
                      >
                        Grade {liveAudit.grade} ({liveAudit.pct}%)
                      </span>
                    )}
                    {activeBundle.engineUsed && (
                      <span className="rounded bg-violet-50 px-2 py-0.5 text-[10px] font-medium text-violet-700">
                        {activeBundle.engineUsed}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={active.generationStatus === "generating"}
                      onClick={() => void startAiGeneration(active.id)}
                      className="inline-flex h-7 items-center gap-1 rounded-lg bg-violet-600 px-2.5 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                    >
                      {active.generationStatus === "generating" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {active.generationStatus === "generating"
                          ? `${active.generationProgress ?? 15}%`
                          : "Generate (Free AI)"}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveActive()}
                      className="h-7 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeItem(active.id)}
                      aria-label="Delete brief"
                      className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {active.generationError && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
                    Generation note: {active.generationError}
                  </div>
                )}

                {/* 4 Studio Tabs */}
                <div className="flex flex-wrap gap-1 border-b border-slate-100 pb-2">
                  {(
                    [
                      ["brief", "1. Brief & Requirements"],
                      ["writer", `2. Writer & SEO (${activeWordCount}w)`],
                      [
                        "checklist",
                        `3. Full Checklist (${liveAudit?.checks.filter((c) => c.status === "PASS").length ?? 0}/${liveAudit?.checks.length ?? 0})`,
                      ],
                      ["export", "4. Publish & Backlinks"],
                    ] as const
                  ).map(([tId, lbl]) => (
                    <button
                      key={tId}
                      type="button"
                      onClick={() => setActiveTab(tId)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        activeTab === tId
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {/* Tab 1: Brief & Requirements */}
                {activeTab === "brief" && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Article Title
                        </label>
                        <input
                          value={active.title}
                          onChange={(e) => updateLocal({ title: e.target.value })}
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Primary Keyword
                        </label>
                        <input
                          value={active.targetKeyword}
                          onChange={(e) => updateLocal({ targetKeyword: e.target.value })}
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Format
                        </label>
                        <select
                          value={activeReqs.contentType}
                          onChange={(e) =>
                            updateLocalReqs({ contentType: e.target.value as ContentType })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                        >
                          <option value="guide">Authority Guide</option>
                          <option value="comparison">Comparison / VS</option>
                          <option value="service">Service / Money Page</option>
                          <option value="listicle">Listicle / Top Tools</option>
                          <option value="local">Local Landing Page</option>
                          <option value="custom">Custom Spec</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Market / Geo
                        </label>
                        <select
                          value={activeReqs.geoTarget}
                          onChange={(e) =>
                            updateLocalReqs({ geoTarget: e.target.value as ContentGeoTarget })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                        >
                          <option value="GLOBAL">Global</option>
                          <option value="US">US</option>
                          <option value="UK">UK</option>
                          <option value="IN">India</option>
                          <option value="AU">Australia</option>
                          <option value="EU">Europe</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Tone
                        </label>
                        <select
                          value={activeReqs.tone}
                          onChange={(e) =>
                            updateLocalReqs({ tone: e.target.value as ContentTone })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                        >
                          <option value="authoritative">Authoritative</option>
                          <option value="conversational">Conversational</option>
                          <option value="technical">Technical</option>
                          <option value="executive">Executive</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Target Word Floor
                        </label>
                        <input
                          type="number"
                          min={400}
                          max={8000}
                          value={activeReqs.wordFloor}
                          onChange={(e) =>
                            updateLocalReqs({
                              wordFloor: Math.max(400, Number(e.target.value) || 1500),
                            })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Primary Internal Target URL
                        </label>
                        <input
                          value={activeReqs.targetUrl}
                          onChange={(e) => updateLocalReqs({ targetUrl: e.target.value })}
                          placeholder="/features or https://client.com/service"
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Google Doc URL (Optional)
                        </label>
                        <input
                          value={active.docUrl ?? ""}
                          onChange={(e) => updateLocal({ docUrl: e.target.value })}
                          placeholder="https://docs.google.com/document/..."
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                      {(
                        [
                          ["includeTables", "Include Comparison Tables"],
                          ["includeFaqs", "Include FAQ Bank"],
                          ["includeSchema", "Include Article + FAQ JSON-LD"],
                          ["requireReviewerSignoff", "Require HITL Reviewer Sign-Off"],
                        ] as const
                      ).map(([k, lbl]) => (
                        <label key={k} className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                          <input
                            type="checkbox"
                            checked={Boolean(activeReqs[k])}
                            onChange={(e) => updateLocalReqs({ [k]: e.target.checked })}
                            className="h-3.5 w-3.5 accent-violet-600"
                          />
                          {lbl}
                        </label>
                      ))}
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Custom Client Content Requirements / Outline Notes
                      </label>
                      <textarea
                        rows={4}
                        value={activeReqs.customInstructions}
                        onChange={(e) =>
                          updateLocalReqs({ customInstructions: e.target.value })
                        }
                        placeholder="Audience persona, mandatory points to cover, pricing/SLA facts, banned phrases, CTA..."
                        className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* Tab 2: Writer & SEO */}
                {activeTab === "writer" && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-600">
                          <span>Meta Title</span>
                          <span>{(activeBundle.metaTitle ?? "").length}/65</span>
                        </div>
                        <input
                          value={activeBundle.metaTitle ?? ""}
                          onChange={(e) => updateLocalBundle({ metaTitle: e.target.value })}
                          placeholder="SEO Meta Title (35-65 chars)"
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-600">
                          <span>Meta Description</span>
                          <span>{(activeBundle.metaDesc ?? "").length}/165</span>
                        </div>
                        <input
                          value={activeBundle.metaDesc ?? ""}
                          onChange={(e) => updateLocalBundle({ metaDesc: e.target.value })}
                          placeholder="SEO Meta Description (110-165 chars)"
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-600">
                        <span>TL;DR Direct Snippet Answer (Target 35-85w)</span>
                        <span>{countWordsClean(activeBundle.tldrAnswer ?? "")}w</span>
                      </div>
                      <textarea
                        rows={2}
                        value={activeBundle.tldrAnswer ?? ""}
                        onChange={(e) => updateLocalBundle({ tldrAnswer: e.target.value })}
                        placeholder="Concise direct answer for featured snippets and AI citations..."
                        className="w-full rounded-lg border border-slate-200 p-2 text-xs"
                      />
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Article Markdown Body ({activeWordCount}w / {activeReqs.wordFloor}w target)
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void saveActive({ humanize: true })}
                            className="inline-flex h-6 items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 text-[11px] font-semibold text-violet-700 hover:bg-violet-100"
                          >
                            <Wand2 className="h-3 w-3" />
                            Humanize & Re-Audit
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={11}
                        value={active.bodyText ?? ""}
                        onChange={(e) => updateLocal({ bodyText: e.target.value })}
                        placeholder="Generate with Free AI or paste/write Markdown content..."
                        className="w-full rounded-lg border border-slate-200 p-2.5 font-mono text-xs leading-relaxed"
                      />
                    </div>

                    {/* Structured FAQs */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                        <span className="inline-flex items-center gap-1">
                          <ListChecks className="h-3.5 w-3.5 text-violet-600" />
                          FAQs ({(activeBundle.faqs ?? []).length})
                        </span>
                      </div>
                      {(activeBundle.faqs ?? []).length > 0 && (
                        <div className="max-h-36 space-y-1 overflow-y-auto">
                          {(activeBundle.faqs ?? []).map((f, i) => (
                            <div
                              key={i}
                              className="flex items-start justify-between gap-2 rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                            >
                              <div>
                                <div className="font-semibold text-slate-800">{f.question}</div>
                                <div className="text-slate-600">{f.answer}</div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  updateLocalBundle({
                                    faqs: (activeBundle.faqs ?? []).filter((_, idx) => idx !== i),
                                  })
                                }
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        <input
                          value={newFaqQ}
                          onChange={(e) => setNewFaqQ(e.target.value)}
                          placeholder="FAQ Question..."
                          className="h-7 flex-1 rounded border border-slate-200 bg-white px-2 text-xs"
                        />
                        <input
                          value={newFaqA}
                          onChange={(e) => setNewFaqA(e.target.value)}
                          placeholder="FAQ Answer..."
                          className="h-7 flex-1 rounded border border-slate-200 bg-white px-2 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newFaqQ.trim() || !newFaqA.trim()) return;
                            updateLocalBundle({
                              faqs: [
                                ...(activeBundle.faqs ?? []),
                                { question: newFaqQ.trim(), answer: newFaqA.trim() },
                              ],
                            });
                            setNewFaqQ("");
                            setNewFaqA("");
                          }}
                          className="h-7 rounded bg-slate-900 px-2.5 text-[11px] font-semibold text-white"
                        >
                          + FAQ
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Tab 3: Full Checklist (Audit + Manual + Live QA) */}
                {activeTab === "checklist" && liveAudit && (
                  <ContentChecklistPanel
                    audit={liveAudit}
                    customChecklist={active.customChecklist ?? {}}
                    onToggleManual={(key) => {
                      const nextVal = !(active.customChecklist?.[key] ?? false);
                      void saveActive({ customChecklistPatch: { [key]: nextVal } });
                    }}
                    reviewerName={activeBundle.reviewerName}
                    reviewedAt={activeBundle.reviewedAt}
                    onSignOff={() => void saveActive({ signOffReview: true })}
                    liveUrl={active.liveUrl ?? ""}
                    seoCheck={active.seoCheck}
                    onChangeLiveUrl={(v) => updateLocal({ liveUrl: v })}
                    onCheckLive={() => void saveActive({ checkLive: true })}
                    busy={busy}
                  />
                )}

                {/* Tab 4: Publish, Export & Cross-Module Links */}
                {activeTab === "export" && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                        <div className="text-xs font-bold text-slate-800">
                          Export Ready Package
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              const md = `# ${active.title}\n\n${
                                activeBundle.tldrAnswer ? `> ${activeBundle.tldrAnswer}\n\n` : ""
                              }${active.bodyText ?? ""}`;
                              if (await copyTextToClipboard(md)) {
                                setCopiedMode("md");
                                setTimeout(() => setCopiedMode(null), 1500);
                              }
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            {copiedMode === "md" ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            Copy Markdown
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              triggerDownload(
                                `${active.targetKeyword.replace(/\s+/g, "-")}.md`,
                                `# ${active.title}\n\n${active.bodyText ?? ""}`,
                                "text/markdown"
                              )
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download .md
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              triggerDownload(
                                `${active.targetKeyword.replace(/\s+/g, "-")}.html`,
                                buildExportHtml({
                                  title: active.title,
                                  metaTitle: activeBundle.metaTitle,
                                  metaDesc: activeBundle.metaDesc,
                                  tldrAnswer: activeBundle.tldrAnswer,
                                  bodyText: active.bodyText,
                                  faqs: activeBundle.faqs,
                                  jsonLd: activeBundle.jsonLd,
                                }),
                                "text/html"
                              )
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download HTML + Schema
                          </button>
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                        <div className="text-xs font-bold text-slate-800">
                          Live URL & Stage Workflow
                        </div>
                        <input
                          value={active.liveUrl ?? ""}
                          onChange={(e) => updateLocal({ liveUrl: e.target.value })}
                          placeholder="https://client.com/published-article-url"
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void saveActive({ stage: "writing" })}
                            className="h-7 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-semibold text-blue-700"
                          >
                            Writing
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void saveActive({ stage: "review" })}
                            className="h-7 rounded-md border border-amber-200 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-800"
                          >
                            Review
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void saveActive({ stage: "qa" })}
                            className="h-7 rounded-md border border-violet-200 bg-violet-50 px-2.5 text-[11px] font-semibold text-violet-700"
                          >
                            QA
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void saveActive({ stage: "published" })}
                            className="h-7 rounded-md bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            Publish Live
                          </button>
                        </div>
                      </div>
                    </div>

                    {activeBundle.jsonLd && (
                      <div>
                        <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-600">
                          <span>JSON-LD Structured Schema (Article + FAQPage)</span>
                          <button
                            type="button"
                            onClick={() => void copyTextToClipboard(activeBundle.jsonLd!)}
                            className="text-violet-700 hover:underline"
                          >
                            Copy Schema
                          </button>
                        </div>
                        <pre className="max-h-40 overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-2.5 text-[11px] text-emerald-300">
                          {activeBundle.jsonLd}
                        </pre>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                      <input
                        value={active.reviewNote ?? ""}
                        onChange={(e) => updateLocal({ reviewNote: e.target.value })}
                        placeholder="Editorial review note..."
                        className="h-8 min-w-[200px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <a
                          href={`/backlinks?projectId=${active.projectId}`}
                          className="inline-flex h-8 items-center rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          Build Backlinks →
                        </a>
                        <a
                          href={`/outreach?projectId=${active.projectId}`}
                          className="inline-flex h-8 items-center rounded-lg border border-violet-200 bg-violet-50 px-2.5 text-xs font-semibold text-violet-700 hover:bg-violet-100"
                        >
                          Pitch Outreach →
                        </a>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>

      <ContentAiSettingsModal
        open={aiSettingsOpen}
        onClose={() => setAiSettingsOpen(false)}
        onSaved={(summary) => setNotice(summary)}
      />
    </div>
  );
}
