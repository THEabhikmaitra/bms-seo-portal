"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { copyTextToClipboard } from "@/lib/clipboard";
import { ModuleHeader } from "./ModuleHeader";

export interface RankingProjectRow {
  id: number;
  name: string;
  domain: string;
  groupName: string | null;
  tags: string[];
  country: string;
  kwCount: number;
  top10Count: number;
  droppedCount: number;
}

export interface RankingKeywordRow {
  id: number;
  projectId: number;
  projectName: string;
  projectDomain: string;
  keyword: string;
  targetUrl: string;
  country: string;
  currentPos: number | null;
  previousPos: number | null;
  bestPos: number | null;
  gscClicks: number;
  gscImpressions: number;
  priority: string;
}

type KwFilter = "all" | "top3" | "top10" | "up" | "drops" | "high";

export function RankingsWorkspace({
  user,
  initialProjects,
  initialKeywords,
  initialProjectId = 0,
}: {
  user: SessionUser;
  initialProjects: RankingProjectRow[];
  initialKeywords: RankingKeywordRow[];
  initialProjectId?: number;
}) {
  const [projects] = useState<RankingProjectRow[]>(initialProjects);
  const [keywords, setKeywords] = useState<RankingKeywordRow[]>(initialKeywords);
  const [selectedPid, setSelectedPid] = useState<number>(initialProjectId);
  const [projSearch, setProjSearch] = useState("");
  const [projFilter, setProjFilter] = useState<"all" | "tracked" | "drops">("all");
  const [groupFilter, setGroupFilter] = useState<string>("__all__");
  const [tagFilter, setTagFilter] = useState<string>("");
  const [kwSearch, setKwSearch] = useState("");
  const [kwFilter, setKwFilter] = useState<KwFilter>("all");

  // Quick Add state
  const [addPid, setAddPid] = useState<number>(
    initialProjectId || initialProjects[0]?.id || 0
  );
  const [newKw, setNewKw] = useState("");
  const [newUrl, setNewUrl] = useState("/");
  const [newPos, setNewPos] = useState("");
  const [newPriority, setNewPriority] = useState<"Normal" | "High">("Normal");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [fullUrlModal, setFullUrlModal] = useState<{
    keyword: string;
    url: string;
  } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const groupsList = useMemo(() => {
    const s = new Set<string>();
    for (const p of projects) {
      if (p.groupName) s.add(p.groupName);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [projects]);

  const tagsList = useMemo(() => {
    const s = new Set<string>();
    for (const p of projects) {
      for (const t of p.tags) s.add(t);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = projSearch.trim().toLowerCase();
    return projects.filter((p) => {
      if (projFilter === "tracked" && p.kwCount === 0) return false;
      if (projFilter === "drops" && p.droppedCount === 0) return false;
      if (groupFilter === "__ungrouped__" && p.groupName) return false;
      if (
        groupFilter !== "__all__" &&
        groupFilter !== "__ungrouped__" &&
        p.groupName !== groupFilter
      ) {
        return false;
      }
      if (tagFilter && !p.tags.includes(tagFilter)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.domain.toLowerCase().includes(q) ||
        (p.groupName || "").toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [projects, projFilter, groupFilter, tagFilter, projSearch]);

  const scopedKeywords = useMemo(() => {
    const base = selectedPid
      ? keywords.filter((k) => k.projectId === selectedPid)
      : keywords;
    const q = kwSearch.trim().toLowerCase();
    return base.filter((k) => {
      if (kwFilter === "top3" && (k.currentPos === null || k.currentPos > 3)) {
        return false;
      }
      if (kwFilter === "top10" && (k.currentPos === null || k.currentPos > 10)) {
        return false;
      }
      if (kwFilter === "up") {
        if (k.currentPos === null || k.previousPos === null) return false;
        if (k.previousPos - k.currentPos <= 0) return false;
      }
      if (kwFilter === "drops") {
        if (k.currentPos === null || k.previousPos === null) return false;
        if (k.currentPos - k.previousPos <= 0) return false;
      }
      if (kwFilter === "high" && k.priority !== "High") return false;
      if (!q) return true;
      return (
        k.keyword.toLowerCase().includes(q) ||
        k.targetUrl.toLowerCase().includes(q) ||
        k.projectName.toLowerCase().includes(q)
      );
    });
  }, [keywords, selectedPid, kwSearch, kwFilter]);

  const stats = useMemo(() => {
    const pool = selectedPid
      ? keywords.filter((k) => k.projectId === selectedPid)
      : keywords;
    let top3 = 0;
    let top10 = 0;
    let up = 0;
    let drops = 0;
    for (const k of pool) {
      if (k.currentPos !== null && k.currentPos <= 3) top3 += 1;
      if (k.currentPos !== null && k.currentPos <= 10) top10 += 1;
      if (k.currentPos !== null && k.previousPos !== null) {
        if (k.previousPos > k.currentPos) up += 1;
        else if (k.currentPos > k.previousPos) drops += 1;
      }
    }
    return { total: pool.length, top3, top10, up, drops };
  }, [keywords, selectedPid]);

  const activeAddPid = selectedPid || addPid || projects[0]?.id || 0;

  function showNotice(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2200);
  }

  async function addKeyword(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAddPid || !newKw.trim() || saving) return;
    setSaving(true);
    try {
      const proj = projects.find((p) => p.id === activeAddPid);
      const res = await fetch("/api/modules/rankings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_keyword",
          projectId: activeAddPid,
          keyword: newKw.trim(),
          targetUrl: newUrl.trim() || "/",
          country: proj?.country || "US",
          currentPos: newPos ? Number(newPos) : null,
          priority: newPriority,
        }),
      });
      const data = (await res.json()) as {
        keyword?: RankingKeywordRow;
        error?: string;
      };
      if (res.ok && data.keyword) {
        setKeywords((prev) => [data.keyword!, ...prev]);
        setNewKw("");
        setNewPos("");
        showNotice("Added");
      } else if (data.error) {
        showNotice(data.error);
      }
    } finally {
      setSaving(false);
    }
  }

  async function bulkAddKeywords(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAddPid || !bulkText.trim() || saving) return;
    setSaving(true);
    try {
      const proj = projects.find((p) => p.id === activeAddPid);
      const res = await fetch("/api/modules/rankings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_keywords",
          projectId: activeAddPid,
          rawLines: bulkText,
          country: proj?.country || "US",
        }),
      });
      const data = (await res.json()) as {
        keywords?: RankingKeywordRow[];
        error?: string;
      };
      if (res.ok && data.keywords) {
        setKeywords((prev) => [...data.keywords!, ...prev]);
        setBulkText("");
        setBulkOpen(false);
        showNotice(`Added ${data.keywords.length}`);
      } else if (data.error) {
        showNotice(data.error);
      }
    } finally {
      setSaving(false);
    }
  }

  async function updateKeywordPos(kw: RankingKeywordRow, rawPos: string) {
    const val = rawPos.trim() === "" ? null : Number(rawPos);
    if (val !== null && (!Number.isInteger(val) || val < 1 || val > 200)) return;
    if (val === kw.currentPos) return;

    const res = await fetch("/api/modules/rankings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_keyword",
        id: kw.id,
        projectId: kw.projectId,
        currentPos: val,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { keyword: RankingKeywordRow };
      setKeywords((prev) =>
        prev.map((k) => (k.id === kw.id ? data.keyword : k))
      );
      showNotice("Updated");
    }
  }

  async function togglePriority(kw: RankingKeywordRow) {
    const nextPriority = kw.priority === "High" ? "Normal" : "High";
    const res = await fetch("/api/modules/rankings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_keyword",
        id: kw.id,
        projectId: kw.projectId,
        priority: nextPriority,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { keyword: RankingKeywordRow };
      setKeywords((prev) =>
        prev.map((k) => (k.id === kw.id ? data.keyword : k))
      );
    }
  }

  async function deleteKeyword(kw: RankingKeywordRow) {
    const res = await fetch("/api/modules/rankings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "delete_keyword",
        id: kw.id,
        projectId: kw.projectId,
      }),
    });
    if (res.ok) {
      setKeywords((prev) => prev.filter((k) => k.id !== kw.id));
    }
  }

  function resolveDisplayUrl(kw: RankingKeywordRow): string {
    if (kw.targetUrl.startsWith("http://") || kw.targetUrl.startsWith("https://")) {
      return kw.targetUrl;
    }
    const cleanPath = kw.targetUrl.startsWith("/")
      ? kw.targetUrl
      : `/${kw.targetUrl}`;
    return kw.projectDomain
      ? `https://${kw.projectDomain}${cleanPath}`
      : cleanPath;
  }

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Rankings"
        badgeClassName="border-emerald-200 bg-emerald-50 text-emerald-700"
        rightSlot={
          <div className="flex items-center gap-1.5">
            {notice && (
              <span className="rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                {notice}
              </span>
            )}
            <span className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold tabular-nums text-slate-700">
              {stats.total} KW
            </span>
            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold tabular-nums text-emerald-700">
              Top 10: {stats.top10}
            </span>
            {stats.drops > 0 && (
              <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold tabular-nums text-rose-700">
                Drops: {stats.drops}
              </span>
            )}
          </div>
        }
      />

      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-2.5 p-2.5 lg:grid-cols-12">
        {/* Left: Site Picker */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-3">
          <div className="space-y-2 border-b border-slate-100 p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={projSearch}
                onChange={(e) => setProjSearch(e.target.value)}
                placeholder="Search sites..."
                className="h-7.5 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs outline-none focus:border-slate-400 focus:bg-white"
              />
            </div>
            <div className="flex gap-1">
              {(
                [
                  ["all", "All"],
                  ["tracked", "Tracked"],
                  ["drops", "Drops"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setProjFilter(k)}
                  className={`flex-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
                    projFilter === k
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            {(groupsList.length > 0 || tagsList.length > 0) && (
              <div className="flex gap-1.5">
                {groupsList.length > 0 && (
                  <select
                    aria-label="Filter by group"
                    value={groupFilter}
                    onChange={(e) => setGroupFilter(e.target.value)}
                    className="h-7 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700"
                  >
                    <option value="__all__">All Groups</option>
                    {groupsList.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                    <option value="__ungrouped__">Ungrouped</option>
                  </select>
                )}
                {tagsList.length > 0 && (
                  <select
                    aria-label="Filter by tag"
                    value={tagFilter}
                    onChange={(e) => setTagFilter(e.target.value)}
                    className="h-7 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700"
                  >
                    <option value="">All Tags</option>
                    {tagsList.map((t) => (
                      <option key={t} value={t}>
                        #{t}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          <div className="max-h-[calc(100vh-220px)] divide-y divide-slate-100 overflow-y-auto">
            <button
              type="button"
              onClick={() => setSelectedPid(0)}
              className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs ${
                selectedPid === 0
                  ? "bg-emerald-50/70 font-semibold text-emerald-900"
                  : "hover:bg-slate-50 text-slate-700"
              }`}
            >
              <span>All Sites ({projects.length})</span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-slate-700">
                {keywords.length}
              </span>
            </button>

            {filteredProjects.map((p) => {
              const liveKwCount = keywords.filter((k) => k.projectId === p.id).length;
              const liveDrops = keywords.filter(
                (k) =>
                  k.projectId === p.id &&
                  k.currentPos !== null &&
                  k.previousPos !== null &&
                  k.currentPos > k.previousPos + 5
              ).length;
              const active = p.id === selectedPid;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedPid(p.id);
                    setAddPid(p.id);
                  }}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs ${
                    active ? "bg-emerald-50/80" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-900">
                      {p.name}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {p.domain}
                    </div>
                    {(p.groupName || p.tags.length > 0) && (
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {p.groupName && (
                          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[9px] font-semibold text-blue-700">
                            {p.groupName}
                          </span>
                        )}
                        {p.tags.map((t) => (
                          <span
                            key={t}
                            className="rounded-full border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] text-slate-600"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1 tabular-nums">
                    {liveDrops > 0 && (
                      <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                        -{liveDrops}
                      </span>
                    )}
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                      {liveKwCount}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Keywords & Rankings Workspace */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-9">
          {/* Quick Filter + Add Bar */}
          <div className="space-y-2 border-b border-slate-100 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative min-w-[180px] flex-1 max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={kwSearch}
                  onChange={(e) => setKwSearch(e.target.value)}
                  placeholder="Search keyword or page..."
                  className="h-7.5 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs outline-none focus:border-slate-400 focus:bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ["all", "All"],
                    ["top3", `Top 3 (${stats.top3})`],
                    ["top10", `Top 10 (${stats.top10})`],
                    ["up", `Up (${stats.up})`],
                    ["drops", `Drops (${stats.drops})`],
                    ["high", "High"],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKwFilter(k)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                      kwFilter === k
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={addKeyword} className="flex flex-wrap items-center gap-1.5">
              {selectedPid === 0 && projects.length > 0 && (
                <select
                  aria-label="Project"
                  value={activeAddPid}
                  onChange={(e) => setAddPid(Number(e.target.value))}
                  className="h-8 max-w-[160px] rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
              <input
                required
                value={newKw}
                onChange={(e) => setNewKw(e.target.value)}
                placeholder="Add keyword..."
                className="h-8 min-w-[170px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
              />
              <input
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="/target-page"
                className="h-8 w-44 rounded-lg border border-slate-200 px-2.5 text-xs"
              />
              <input
                type="number"
                min={1}
                max={200}
                value={newPos}
                onChange={(e) => setNewPos(e.target.value)}
                placeholder="Pos"
                className="h-8 w-16 rounded-lg border border-slate-200 px-2 text-xs tabular-nums"
              />
              <select
                aria-label="Priority"
                value={newPriority}
                onChange={(e) =>
                  setNewPriority(e.target.value as "Normal" | "High")
                }
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
              >
                <option value="Normal">Normal</option>
                <option value="High">High</option>
              </select>
              <button
                type="submit"
                disabled={saving || !activeAddPid}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add
              </button>
              <button
                type="button"
                onClick={() => setBulkOpen((v) => !v)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Bulk
              </button>
            </form>

            {bulkOpen && (
              <form
                onSubmit={bulkAddKeywords}
                className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/40 p-2.5"
              >
                <textarea
                  rows={4}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder="keyword, /page, position (one per line)"
                  className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs"
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBulkOpen(false)}
                    className="h-7 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || !activeAddPid}
                    className="h-7 rounded-md bg-blue-600 px-3 text-xs font-semibold text-white"
                  >
                    Import
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Keywords Table */}
          <div className="flex-1 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <tr>
                  {selectedPid === 0 && <th className="px-3 py-2">Site</th>}
                  <th className="px-3 py-2">Keyword</th>
                  <th className="px-3 py-2">Page</th>
                  <th className="px-3 py-2">Geo</th>
                  <th className="px-3 py-2">Priority</th>
                  <th className="px-3 py-2">Pos</th>
                  <th className="px-3 py-2">Change</th>
                  <th className="px-3 py-2">Best</th>
                  <th className="px-3 py-2 text-right">Act</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedKeywords.length === 0 ? (
                  <tr>
                    <td
                      colSpan={selectedPid === 0 ? 9 : 8}
                      className="px-3 py-10 text-center text-xs text-slate-400"
                    >
                      No keywords found
                    </td>
                  </tr>
                ) : (
                  scopedKeywords.map((kw) => {
                    const diff =
                      kw.currentPos !== null && kw.previousPos !== null
                        ? kw.previousPos - kw.currentPos
                        : null;
                    const fullUrl = resolveDisplayUrl(kw);
                    return (
                      <tr key={kw.id} className="hover:bg-slate-50/70">
                        {selectedPid === 0 && (
                          <td className="px-3 py-2 font-medium text-slate-700">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPid(kw.projectId);
                                setAddPid(kw.projectId);
                              }}
                              className="max-w-[130px] truncate text-left hover:text-blue-700 hover:underline"
                            >
                              {kw.projectName}
                            </button>
                          </td>
                        )}
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          {kw.keyword}
                        </td>
                        <td className="max-w-[200px] px-3 py-2">
                          <button
                            type="button"
                            onClick={() => {
                              setCopiedUrl(false);
                              setFullUrlModal({ keyword: kw.keyword, url: fullUrl });
                            }}
                            title={`${fullUrl} (click for full URL)`}
                            className="block w-full truncate text-left text-slate-600 hover:text-blue-700"
                          >
                            {kw.targetUrl}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-500">
                          {kw.country}
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => void togglePriority(kw)}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              kw.priority === "High"
                                ? "border border-amber-200 bg-amber-50 text-amber-800"
                                : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {kw.priority}
                          </button>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={1}
                            max={200}
                            defaultValue={kw.currentPos ?? ""}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.currentTarget.blur();
                              }
                            }}
                            onBlur={(e) => void updateKeywordPos(kw, e.target.value)}
                            className="h-6 w-14 rounded border border-slate-200 px-1.5 text-xs font-semibold tabular-nums focus:border-blue-600 focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {diff === null || diff === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : diff > 0 ? (
                            <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                              <ArrowUp className="h-3 w-3" aria-hidden="true" />
                              {diff}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 font-semibold text-rose-600">
                              <ArrowDown className="h-3 w-3" aria-hidden="true" />
                              {Math.abs(diff)}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 tabular-nums font-medium text-slate-700">
                          {kw.bestPos ?? "—"}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => void deleteKeyword(kw)}
                            aria-label={`Delete ${kw.keyword}`}
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {fullUrlModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4"
          onClick={() => setFullUrlModal(null)}
        >
          <div
            className="w-full max-w-md space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">
                {fullUrlModal.keyword}
              </span>
              <button
                type="button"
                onClick={() => setFullUrlModal(null)}
                aria-label="Close"
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <a
              href={fullUrlModal.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block break-all select-all rounded-lg bg-slate-50 p-2 text-xs font-medium text-blue-700 hover:underline"
            >
              {fullUrlModal.url}
            </a>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextToClipboard(fullUrlModal.url);
                  if (ok) {
                    setCopiedUrl(true);
                    setTimeout(() => setCopiedUrl(false), 1500);
                  }
                }}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copiedUrl ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copiedUrl ? "Copied" : "Copy"}
              </button>
              <a
                href={fullUrlModal.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Open
              </a>
            </div>
            {(groupsList.length > 0 || tagsList.length > 0) && (
              <div className="flex gap-1.5">
                {groupsList.length > 0 && (
                  <select
                    aria-label="Filter by group"
                    value={groupFilter}
                    onChange={(e) => setGroupFilter(e.target.value)}
                    className="h-7 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700"
                  >
                    <option value="__all__">All Groups</option>
                    {groupsList.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                    <option value="__ungrouped__">Ungrouped</option>
                  </select>
                )}
                {tagsList.length > 0 && (
                  <select
                    aria-label="Filter by tag"
                    value={tagFilter}
                    onChange={(e) => setTagFilter(e.target.value)}
                    className="h-7 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700"
                  >
                    <option value="">All Tags</option>
                    {tagsList.map((t) => (
                      <option key={t} value={t}>
                        #{t}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
