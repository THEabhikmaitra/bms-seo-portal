"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  FileEdit,
  FileText,
  Globe,
  Loader2,
  Plus,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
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
  reviewNote: string | null;
}

const STAGE_META: Record<ContentStage, { label: string; badge: string }> = {
  brief: { label: "Brief", badge: "border-slate-200 bg-slate-100 text-slate-700" },
  writing: { label: "Writing", badge: "border-blue-200 bg-blue-50 text-blue-700" },
  review: { label: "Review", badge: "border-amber-200 bg-amber-50 text-amber-800" },
  qa: { label: "QA", badge: "border-violet-200 bg-violet-50 text-violet-700" },
  published: {
    label: "Live",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
};

export function ContentWorkspace({
  user,
  initialItems,
  projects,
}: {
  user: SessionUser;
  initialItems: ContentItemRow[];
  projects: ContentProjectOption[];
}) {
  const [items, setItems] = useState<ContentItemRow[]>(initialItems);
  const [stageFilter, setStageFilter] = useState<"all" | ContentStage>("all");
  const [projectFilter, setProjectFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number>(initialItems[0]?.id ?? 0);
  const [showAdd, setShowAdd] = useState(false);
  const [newProjectId, setNewProjectId] = useState<number>(projects[0]?.id ?? 0);
  const [newTitle, setNewTitle] = useState("");
  const [newKw, setNewKw] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const counts = useMemo(() => {
    const map: Record<ContentStage, number> = {
      brief: 0,
      writing: 0,
      review: 0,
      qa: 0,
      published: 0,
    };
    for (const item of items) map[item.stage] += 1;
    return map;
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (stageFilter !== "all" && it.stage !== stageFilter) return false;
      if (projectFilter && String(it.projectId) !== projectFilter) return false;
      if (!q) return true;
      return (
        it.title.toLowerCase().includes(q) ||
        it.targetKeyword.toLowerCase().includes(q)
      );
    });
  }, [items, stageFilter, projectFilter, search]);

  const active = useMemo(
    () => items.find((i) => i.id === selectedId) ?? filtered[0] ?? items[0],
    [items, selectedId, filtered]
  );

  function updateLocal(patch: Partial<ContentItemRow>) {
    if (!active) return;
    setItems((prev) => prev.map((it) => (it.id === active.id ? { ...it, ...patch } : it)));
  }

  async function saveActive(opts?: { stage?: ContentStage; checkLive?: boolean }) {
    if (!active || busy) return;
    setBusy(true);
    setNotice(null);
    try {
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
          checkLive: opts?.checkLive,
        }),
      });
      const data = (await res.json()) as { item?: ContentItemRow; error?: string };
      if (!res.ok || !data.item) {
        setNotice(data.error || "Save failed");
        return;
      }
      setItems((prev) =>
        prev.map((it) => (it.id === data.item!.id ? data.item! : it))
      );
      setNotice(opts?.checkLive ? "Checked" : opts?.stage === "published" ? "Live" : "Saved");
    } finally {
      setBusy(false);
    }
  }

  async function createItem(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjectId || !newTitle.trim() || !newKw.trim() || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: newProjectId,
          title: newTitle.trim(),
          targetKeyword: newKw.trim(),
        }),
      });
      const data = (await res.json()) as { item?: ContentItemRow; error?: string };
      if (!res.ok || !data.item) {
        setNotice(data.error || "Failed");
        return;
      }
      setItems((prev) => [data.item!, ...prev]);
      setSelectedId(data.item.id);
      setNewTitle("");
      setNewKw("");
      setShowAdd(false);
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

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Content"
        badgeClassName="border-violet-200 bg-violet-50 text-violet-700"
        rightSlot={
          <div className="flex items-center gap-1.5">
            {notice && (
              <span className="rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                {notice}
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-[11px] font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Brief</span>
            </button>
          </div>
        }
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-2 p-2.5">
        {showAdd && (
          <form
            onSubmit={createItem}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-white p-2 shadow-2xs"
          >
            <select
              value={newProjectId}
              onChange={(e) => setNewProjectId(Number(e.target.value))}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium"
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
              placeholder="Article title"
              className="h-8 min-w-[200px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
            <input
              required
              value={newKw}
              onChange={(e) => setNewKw(e.target.value)}
              placeholder="Target keyword"
              className="h-8 min-w-[160px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
            <button
              type="submit"
              disabled={busy || !newProjectId}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create
            </button>
          </form>
        )}

        {/* Stage Tabs */}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {(
            [
              ["brief", "Brief", FileText],
              ["writing", "Writing", FileEdit],
              ["review", "Review", Send],
              ["qa", "QA", ClipboardCheck],
              ["published", "Live", CheckCircle2],
            ] as const
          ).map(([key, label, Icon]) => {
            const selected = stageFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setStageFilter(key)}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${
                  selected
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-semibold">
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {label}
                </span>
                <span className="tabular-nums text-sm font-bold">{counts[key]}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setStageFilter("all")}
            className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${
              stageFilter === "all"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <span className="text-xs font-semibold">All</span>
            <span className="tabular-nums text-sm font-bold">{items.length}</span>
          </button>
        </div>

        {/* Queue + Workspace */}
        <div className="grid flex-1 grid-cols-1 gap-2 lg:grid-cols-12">
          <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4">
            <div className="space-y-1.5 border-b border-slate-100 p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search..."
                  className="h-7.5 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs outline-none focus:border-slate-400 focus:bg-white"
                />
              </div>
              <select
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                aria-label="Filter by project"
                className="h-7 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
              >
                <option value="">All Projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No briefs in this view.
                </div>
              ) : (
                filtered.map((it) => {
                  const proj = projectMap.get(it.projectId);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => setSelectedId(it.id)}
                      className={`flex w-full flex-col gap-1 p-3 text-left transition-colors ${
                        active?.id === it.id ? "bg-violet-50/70" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-slate-900">
                          {it.title}
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STAGE_META[it.stage].badge}`}
                        >
                          {STAGE_META[it.stage].label}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="truncate">{proj?.name || "Project"}</span>
                        <span className="tabular-nums">{it.wordCount}w</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5 lg:col-span-8">
            {!active ? (
              <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
                Select or create a content brief
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {projectMap.get(active.projectId)?.name || "Project"}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STAGE_META[active.stage].badge}`}
                    >
                      {STAGE_META[active.stage].label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeItem(active.id)}
                    aria-label="Delete brief"
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Title
                    </label>
                    <input
                      value={active.title}
                      onChange={(e) => updateLocal({ title: e.target.value })}
                      className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Keyword
                    </label>
                    <input
                      value={active.targetKeyword}
                      onChange={(e) => updateLocal({ targetKeyword: e.target.value })}
                      className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Doc Link (Optional)
                    </label>
                    <input
                      value={active.docUrl ?? ""}
                      onChange={(e) => updateLocal({ docUrl: e.target.value })}
                      placeholder="https://docs.google.com/document/..."
                      className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Words
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={20000}
                      value={active.wordCount}
                      onChange={(e) =>
                        updateLocal({ wordCount: Math.max(100, Number(e.target.value) || 1200) })
                      }
                      className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex flex-1 flex-col">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Content / Outline
                  </label>
                  <textarea
                    rows={8}
                    value={active.bodyText ?? ""}
                    onChange={(e) => updateLocal({ bodyText: e.target.value })}
                    placeholder="Write outline or article body here..."
                    className="w-full flex-1 rounded-lg border border-slate-200 p-2.5 text-xs leading-relaxed"
                  />
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Globe className="h-3.5 w-3.5 text-slate-500" />
                    <input
                      value={active.liveUrl ?? ""}
                      onChange={(e) => updateLocal({ liveUrl: e.target.value })}
                      placeholder="Live URL (after publishing)"
                      className="h-7.5 min-w-[220px] flex-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy || !active.liveUrl?.trim()}
                      onClick={() => void saveActive({ checkLive: true })}
                      className="h-7.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    >
                      Check Page
                    </button>
                  </div>

                  {active.seoCheck && (
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                      <span className="rounded bg-white px-2 py-0.5 border border-slate-200">
                        HTTP {active.seoCheck.status ?? "—"}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 ${
                          active.seoCheck.titleOk
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        Title {active.seoCheck.titleOk ? "✓" : "✕"}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 ${
                          active.seoCheck.h1Ok
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        H1 {active.seoCheck.h1Ok ? "✓" : "✕"}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 ${
                          active.seoCheck.metaOk
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        Meta {active.seoCheck.metaOk ? "✓" : "✕"}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 ${
                          !active.seoCheck.noindex
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {!active.seoCheck.noindex ? "Indexed ✓" : "NoIndex !"}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <input
                    value={active.reviewNote ?? ""}
                    onChange={(e) => updateLocal({ reviewNote: e.target.value })}
                    placeholder="Review note (optional)"
                    className="h-8 min-w-[200px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveActive()}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveActive({ stage: "writing" })}
                      className="h-8 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      Start Writing
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveActive({ stage: "review" })}
                      className="h-8 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                    >
                      Send Review
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveActive({ stage: "qa" })}
                      className="h-8 rounded-lg border border-violet-200 bg-violet-50 px-3 text-xs font-semibold text-violet-700 hover:bg-violet-100"
                    >
                      QA
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveActive({ stage: "published" })}
                      className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Publish
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
