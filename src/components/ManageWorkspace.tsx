"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  FileBarChart,
  FolderKanban,
  KeyRound,
  ListChecks,
  Loader2,
  Plus,
  Search,
  Trash2,
  TrendingUp,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { ModuleHeader } from "./ModuleHeader";

export interface ManageProjectSummary {
  id: number;
  name: string;
  domain: string;
  isActive: boolean;
  reportToken: string | null;
  tier: string;
  country: string;
  niche: string;
  leadUserId: number | null;
  totalLinks: number;
  brokenLinks: number;
  lastLinkDate: string | null;
  totalKeywords: number;
  droppedKeywords: number;
  hasAlert: boolean;
}

export interface ManageStaffRow {
  id: number;
  displayName: string;
  role: string;
}

interface KeywordRow {
  id: number;
  projectId: number;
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

interface ProjectDetailPayload {
  project: { id: number; name: string; domain: string; reportToken: string | null };
  profile: {
    projectId: number;
    leadUserId: number | null;
    tier: string;
    country: string;
    niche: string;
    clientName: string;
    clientEmail: string;
    cmsUrl: string;
    credentials: string;
    competitors: string;
    guidelines: string;
    checklist: Record<string, boolean>;
    monthlySummary: string;
  };
  canViewSecrets: boolean;
  keywords: KeywordRow[];
  linkStats: { total: number; verified: number; broken: number; lastDate: string | null };
  contentStats: { total: number; published: number };
}

type DetailTab = "overview" | "keywords" | "access" | "checklist" | "report";

const CHECKLIST_ITEMS: Array<{ key: string; label: string }> = [
  { key: "gsc", label: "Google Search Console Connected" },
  { key: "ga4", label: "Google Analytics (GA4) Connected" },
  { key: "sitemap", label: "Sitemap & Robots Checked" },
  { key: "meta", label: "Title & Meta Tags Updated" },
  { key: "schema", label: "Schema Markup Added" },
];

export function ManageWorkspace({
  user,
  initialProjects,
  staff,
}: {
  user: SessionUser;
  initialProjects: ManageProjectSummary[];
  staff: ManageStaffRow[];
}) {
  const [projectsList, setProjectsList] = useState<ManageProjectSummary[]>(initialProjects);
  const [filterMode, setFilterMode] = useState<"all" | "alerts" | "tierA">("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number>(initialProjects[0]?.id ?? 0);
  const [detail, setDetail] = useState<ProjectDetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [tab, setTab] = useState<DetailTab>("overview");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Keyword creation state
  const [newKw, setNewKw] = useState("");
  const [newUrl, setNewUrl] = useState("/");
  const [newPos, setNewPos] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projectsList.filter((p) => {
      if (filterMode === "alerts" && !p.hasAlert) return false;
      if (filterMode === "tierA" && p.tier !== "A") return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.domain.toLowerCase().includes(q) ||
        p.niche.toLowerCase().includes(q)
      );
    });
  }, [projectsList, filterMode, search]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    setLoadingDetail(true);
    fetch(`/api/modules/manage?projectId=${selectedId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { detail?: ProjectDetailPayload } | null) => {
        if (!cancelled && d?.detail) setDetail(d.detail);
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  async function saveProfile(patch?: Partial<ProjectDetailPayload["profile"]>) {
    if (!detail || saving) return;
    setSaving(true);
    setNotice(null);
    const merged = { ...detail.profile, ...patch };
    setDetail({ ...detail, profile: merged });
    try {
      const res = await fetch("/api/modules/manage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(merged),
      });
      if (res.ok) {
        setProjectsList((prev) =>
          prev.map((p) =>
            p.id === detail.project.id
              ? {
                  ...p,
                  tier: merged.tier,
                  country: merged.country,
                  niche: merged.niche,
                  leadUserId: merged.leadUserId,
                }
              : p
          )
        );
        setNotice("Saved");
      } else {
        setNotice("Failed");
      }
    } finally {
      setSaving(false);
    }
  }

  async function addKeyword(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !newKw.trim() || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_keyword",
          projectId: detail.project.id,
          keyword: newKw.trim(),
          targetUrl: newUrl.trim() || "/",
          country: detail.profile.country || "US",
          currentPos: newPos ? Number(newPos) : null,
        }),
      });
      const data = (await res.json()) as { keyword?: KeywordRow; error?: string };
      if (res.ok && data.keyword) {
        setDetail({
          ...detail,
          keywords: [data.keyword, ...detail.keywords],
        });
        setNewKw("");
        setNewPos("");
        setNotice("Added");
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setSaving(false);
    }
  }

  async function bulkAddKeywords(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !bulkText.trim() || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/modules/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_keywords",
          projectId: detail.project.id,
          rawLines: bulkText,
          country: detail.profile.country || "US",
        }),
      });
      const data = (await res.json()) as { keywords?: KeywordRow[]; error?: string };
      if (res.ok && data.keywords) {
        setDetail({
          ...detail,
          keywords: [...data.keywords, ...detail.keywords],
        });
        setBulkText("");
        setBulkOpen(false);
        setNotice(`Added ${data.keywords.length}`);
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setSaving(false);
    }
  }

  async function updateKeywordPos(kw: KeywordRow, rawPos: string) {
    if (!detail) return;
    const val = rawPos.trim() === "" ? null : Number(rawPos);
    if (val !== null && (!Number.isInteger(val) || val < 1 || val > 200)) return;
    if (val === kw.currentPos) return;

    const res = await fetch("/api/modules/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_keyword",
        id: kw.id,
        projectId: detail.project.id,
        currentPos: val,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { keyword: KeywordRow };
      setDetail({
        ...detail,
        keywords: detail.keywords.map((k) => (k.id === kw.id ? data.keyword : k)),
      });
    }
  }

  async function deleteKeyword(id: number) {
    if (!detail) return;
    const res = await fetch("/api/modules/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "delete_keyword",
        id,
        projectId: detail.project.id,
      }),
    });
    if (res.ok) {
      setDetail({
        ...detail,
        keywords: detail.keywords.filter((k) => k.id !== id),
      });
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Manage"
        badgeClassName="border-blue-200 bg-blue-50 text-blue-700"
        rightSlot={
          <div className="flex items-center gap-1.5">
            {notice && (
              <span className="rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                {notice}
              </span>
            )}
            <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-700">
              {projectsList.length} Sites
            </span>
          </div>
        }
      />

      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-2.5 p-2.5 lg:grid-cols-12">
        {/* Left: Project Selector */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4">
          <div className="space-y-2 border-b border-slate-100 p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search projects..."
                className="h-7.5 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs outline-none focus:border-slate-400 focus:bg-white"
              />
            </div>
            <div className="flex gap-1">
              {(
                [
                  ["all", "All"],
                  ["alerts", "Alerts"],
                  ["tierA", "Tier A"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilterMode(k)}
                  className={`flex-1 rounded-md py-1 text-[11px] font-semibold ${
                    filterMode === k
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[68vh] divide-y divide-slate-100 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No projects found.
              </div>
            ) : (
              filtered.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className={`flex w-full items-center justify-between gap-2 p-3 text-left transition-colors ${
                    selectedId === p.id ? "bg-blue-50/70" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-slate-900">
                        {p.name}
                      </span>
                      {p.hasAlert && (
                        <AlertTriangle
                          className="h-3 w-3 shrink-0 text-amber-500"
                          aria-label="Needs attention"
                        />
                      )}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">{p.domain}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 text-[10px] font-semibold tabular-nums">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                      {p.tier} · {p.country}
                    </span>
                    <span className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700">
                      {p.totalLinks}L
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </section>

        {/* Right: Project Workspace */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-8">
          {loadingDetail && !detail ? (
            <div className="flex flex-1 items-center justify-center p-10 text-xs text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading...
            </div>
          ) : !detail ? (
            <div className="flex flex-1 items-center justify-center p-10 text-xs text-slate-400">
              Select a project
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {detail.project.name}
                  </h2>
                  <p className="text-[11px] text-slate-500">{detail.project.domain}</p>
                </div>

                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ["overview", "Overview", FolderKanban],
                      ["keywords", "Keywords", TrendingUp],
                      ["access", "Access", KeyRound],
                      ["checklist", "Checklist", ListChecks],
                      ["report", "Report", FileBarChart],
                    ] as const
                  ).map(([key, label, Icon]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTab(key)}
                      className={`inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold ${
                        tab === key
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 p-3.5">
                {tab === "overview" && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <div className="text-[10px] font-semibold text-slate-500">
                          Backlinks
                        </div>
                        <div className="text-lg font-bold tabular-nums text-slate-900">
                          {detail.linkStats.total}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <div className="text-[10px] font-semibold text-slate-500">
                          Live
                        </div>
                        <div className="text-lg font-bold tabular-nums text-emerald-700">
                          {detail.linkStats.verified}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <div className="text-[10px] font-semibold text-slate-500">
                          Broken
                        </div>
                        <div className="text-lg font-bold tabular-nums text-rose-600">
                          {detail.linkStats.broken}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <div className="text-[10px] font-semibold text-slate-500">
                          Content
                        </div>
                        <div className="text-lg font-bold tabular-nums text-blue-700">
                          {detail.contentStats.published} / {detail.contentStats.total}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Tier
                        </label>
                        <select
                          value={detail.profile.tier}
                          onChange={(e) =>
                            setDetail({
                              ...detail,
                              profile: { ...detail.profile, tier: e.target.value },
                            })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        >
                          <option value="A">Tier A (Priority)</option>
                          <option value="B">Tier B (Standard)</option>
                          <option value="C">Tier C (Starter)</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Target Country
                        </label>
                        <input
                          value={detail.profile.country}
                          onChange={(e) =>
                            setDetail({
                              ...detail,
                              profile: { ...detail.profile, country: e.target.value },
                            })
                          }
                          placeholder="US, UK, IN"
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Team Lead
                        </label>
                        <select
                          value={detail.profile.leadUserId ?? ""}
                          onChange={(e) =>
                            setDetail({
                              ...detail,
                              profile: {
                                ...detail.profile,
                                leadUserId: e.target.value ? Number(e.target.value) : null,
                              },
                            })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        >
                          <option value="">Unassigned</option>
                          {staff.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.displayName}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Niche
                        </label>
                        <input
                          value={detail.profile.niche}
                          onChange={(e) =>
                            setDetail({
                              ...detail,
                              profile: { ...detail.profile, niche: e.target.value },
                            })
                          }
                          placeholder="SaaS, Local, Health..."
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Client Name
                        </label>
                        <input
                          value={detail.profile.clientName}
                          onChange={(e) =>
                            setDetail({
                              ...detail,
                              profile: { ...detail.profile, clientName: e.target.value },
                            })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Competitors
                        </label>
                        <input
                          value={detail.profile.competitors}
                          onChange={(e) =>
                            setDetail({
                              ...detail,
                              profile: { ...detail.profile, competitors: e.target.value },
                            })
                          }
                          placeholder="comp1.com, comp2.com"
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Notes / Rules
                      </label>
                      <textarea
                        rows={3}
                        value={detail.profile.guidelines}
                        onChange={(e) =>
                          setDetail({
                            ...detail,
                            profile: { ...detail.profile, guidelines: e.target.value },
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void saveProfile()}
                        className="h-8 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}

                {tab === "keywords" && (
                  <div className="space-y-3">
                    <form onSubmit={addKeyword} className="flex flex-wrap items-center gap-1.5">
                      <input
                        required
                        value={newKw}
                        onChange={(e) => setNewKw(e.target.value)}
                        placeholder="Keyword"
                        className="h-8 min-w-[160px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
                      />
                      <input
                        value={newUrl}
                        onChange={(e) => setNewUrl(e.target.value)}
                        placeholder="/target-page"
                        className="h-8 w-40 rounded-lg border border-slate-200 px-2.5 text-xs"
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
                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add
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
                        <button
                          type="submit"
                          className="h-7 rounded-md bg-blue-600 px-3 text-xs font-semibold text-white"
                        >
                          Import
                        </button>
                      </form>
                    )}

                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                          <tr>
                            <th className="px-3 py-2">Keyword</th>
                            <th className="px-3 py-2">Page</th>
                            <th className="px-3 py-2">Pos</th>
                            <th className="px-3 py-2">Change</th>
                            <th className="px-3 py-2">Best</th>
                            <th className="px-3 py-2 text-right">Act</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detail.keywords.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                                No keywords tracked yet.
                              </td>
                            </tr>
                          ) : (
                            detail.keywords.map((kw) => {
                              const diff =
                                kw.currentPos !== null && kw.previousPos !== null
                                  ? kw.previousPos - kw.currentPos
                                  : null;
                              return (
                                <tr key={kw.id}>
                                  <td className="px-3 py-2 font-semibold text-slate-900">
                                    {kw.keyword}
                                  </td>
                                  <td className="max-w-[180px] truncate px-3 py-2 text-slate-500">
                                    {kw.targetUrl}
                                  </td>
                                  <td className="px-3 py-2">
                                    <input
                                      type="number"
                                      min={1}
                                      max={200}
                                      defaultValue={kw.currentPos ?? ""}
                                      onBlur={(e) => void updateKeywordPos(kw, e.target.value)}
                                      className="h-6 w-14 rounded border border-slate-200 px-1.5 text-xs font-semibold tabular-nums"
                                    />
                                  </td>
                                  <td className="px-3 py-2 tabular-nums">
                                    {diff === null || diff === 0 ? (
                                      <span className="text-slate-400">—</span>
                                    ) : diff > 0 ? (
                                      <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                                        <ArrowUp className="h-3 w-3" /> {diff}
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-0.5 font-semibold text-rose-600">
                                        <ArrowDown className="h-3 w-3" /> {Math.abs(diff)}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 tabular-nums text-slate-600">
                                    {kw.bestPos ?? "—"}
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    <button
                                      type="button"
                                      onClick={() => void deleteKeyword(kw.id)}
                                      aria-label="Delete keyword"
                                      className="text-slate-400 hover:text-rose-600"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {tab === "access" && (
                  <div className="space-y-3">
                    {!detail.canViewSecrets ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
                        Project logins & client email are locked for your role.
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                              Client Email
                            </label>
                            <input
                              value={detail.profile.clientEmail}
                              onChange={(e) =>
                                setDetail({
                                  ...detail,
                                  profile: {
                                    ...detail.profile,
                                    clientEmail: e.target.value,
                                  },
                                })
                              }
                              className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                              Website Login URL
                            </label>
                            <input
                              value={detail.profile.cmsUrl}
                              onChange={(e) =>
                                setDetail({
                                  ...detail,
                                  profile: { ...detail.profile, cmsUrl: e.target.value },
                                })
                              }
                              placeholder="https://site.com/wp-admin"
                              className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            Credentials & Access Notes
                          </label>
                          <textarea
                            rows={5}
                            value={detail.profile.credentials}
                            onChange={(e) =>
                              setDetail({
                                ...detail,
                                profile: { ...detail.profile, credentials: e.target.value },
                              })
                            }
                            placeholder="User / Password / Hosting notes..."
                            className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"
                          />
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void saveProfile()}
                            className="h-8 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            Save Access
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {tab === "checklist" && (
                  <div className="space-y-2">
                    {CHECKLIST_ITEMS.map((item) => {
                      const done = Boolean(detail.profile.checklist[item.key]);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => {
                            const nextChecklist = {
                              ...detail.profile.checklist,
                              [item.key]: !done,
                            };
                            void saveProfile({ checklist: nextChecklist });
                          }}
                          className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-xs font-semibold ${
                            done
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <span>{item.label}</span>
                          <CheckCircle2
                            className={`h-4 w-4 ${done ? "text-emerald-600" : "text-slate-300"}`}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}

                {tab === "report" && (
                  <div className="space-y-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Monthly Summary Note
                      </label>
                      <textarea
                        rows={4}
                        value={detail.profile.monthlySummary}
                        onChange={(e) =>
                          setDetail({
                            ...detail,
                            profile: { ...detail.profile, monthlySummary: e.target.value },
                          })
                        }
                        placeholder="Key wins this month..."
                        className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {detail.project.reportToken ? (
                        <Link
                          href={`/report/${detail.project.reportToken}`}
                          target="_blank"
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          <span>Open Client Report</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      ) : (
                        <span className="text-xs text-slate-500">
                          Generate report link in Admin → Projects
                        </span>
                      )}

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void saveProfile()}
                        className="h-8 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Save Report Note
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
