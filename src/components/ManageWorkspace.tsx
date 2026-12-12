"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileBarChart,
  FolderKanban,
  Globe,
  KeyRound,
  ListChecks,
  Loader2,
  PauseCircle,
  Play,
  Plus,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { TIER_QUOTA_PRESETS } from "@/lib/agency-workflows";
import { copyTextToClipboard } from "@/lib/clipboard";
import { normalizeProjectGroup, parseProjectTags } from "@/lib/project-tags";
import { getProjectLifecycleStatus, PROJECT_STATUS_BADGE, type ProjectLifecycleStatus } from "./ProjectManageModal";
import { OsmBrandIcon, PageSpeedBrandIcon } from "./BrandIcons";
import { ModuleHeader } from "./ModuleHeader";

export interface ManageProjectSummary {
  id: number;
  name: string;
  domain: string;
  status?: ProjectLifecycleStatus;
  isActive: boolean;
  reportToken: string | null;
  groupName: string | null;
  tags: string[];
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
  project: {
    id: number;
    name: string;
    domain: string;
    status?: ProjectLifecycleStatus;
    isActive?: boolean;
    reportToken: string | null;
    groupName: string | null;
    tags: string[];
  };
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
    monthlyLinksQuota?: number;
    monthlyArticlesQuota?: number;
  };
  canViewSecrets: boolean;
  keywords: KeywordRow[];
  linkStats: { total: number; verified: number; broken: number; lastDate: string | null };
  contentStats: { total: number; published: number };
}

type DetailTab = "overview" | "access" | "checklist" | "report";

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
  initialProjectId,
}: {
  user: SessionUser;
  initialProjects: ManageProjectSummary[];
  staff: ManageStaffRow[];
  initialProjectId?: number;
}) {
  const [projectsList, setProjectsList] = useState<ManageProjectSummary[]>(initialProjects);
  const [filterMode, setFilterMode] = useState<"all" | "alerts" | "tierA">("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number>(
    initialProjectId && initialProjects.some((p) => p.id === initialProjectId)
      ? initialProjectId
      : initialProjects[0]?.id ?? 0
  );
  const [detail, setDetail] = useState<ProjectDetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [tab, setTab] = useState<DetailTab>("overview");
  const [saving, setSaving] = useState(false);
  const [auditing, setAuditing] = useState(false);
  const [freeAuditData, setFreeAuditData] = useState<{
    gscVerified?: boolean;
    sitemapUrlsFound?: number;
    pageSpeed?: { seoScore?: number; performanceScore?: number; lcpMs?: number; cls?: number; error?: string };
    domainSignals?: { registeredAt?: string; hasMx?: boolean; hasSpf?: boolean; hasDmarc?: boolean; waybackSnapshots?: number };
  } | null>(null);
  const [osmLocInput, setOsmLocInput] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState<string>("__all__");
  const [tagFilter, setTagFilter] = useState<string>("");
  const [tagDraft, setTagDraft] = useState("");

  const groupsList = useMemo(() => {
    const s = new Set<string>();
    for (const p of projectsList) {
      if (p.groupName) s.add(p.groupName);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [projectsList]);

  const tagsList = useMemo(() => {
    const s = new Set<string>();
    for (const p of projectsList) {
      for (const t of p.tags) s.add(t);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [projectsList]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projectsList.filter((p) => {
      if (filterMode === "alerts" && !p.hasAlert) return false;
      if (filterMode === "tierA" && p.tier !== "A") return false;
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
        p.niche.toLowerCase().includes(q) ||
        (p.groupName || "").toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [projectsList, filterMode, groupFilter, tagFilter, search]);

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
    const cleanGroup = normalizeProjectGroup(detail.project.groupName);
    const cleanTags = parseProjectTags(detail.project.tags);
    setDetail({
      ...detail,
      project: { ...detail.project, groupName: cleanGroup, tags: cleanTags },
      profile: merged,
    });
    try {
      const res = await fetch("/api/modules/manage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...merged,
          name: detail.project.name.trim(),
          domain: detail.project.domain.trim(),
          ...(user.role === "admin" && detail.project.status
            ? { status: detail.project.status }
            : {}),
          groupName: cleanGroup,
          tags: cleanTags,
        }),
      });
      if (res.ok) {
        setProjectsList((prev) =>
          prev.map((p) =>
            p.id === detail.project.id
              ? {
                  ...p,
                  name: detail.project.name.trim(),
                  domain: detail.project.domain.trim(),
                  status: detail.project.status ?? p.status,
                  isActive:
                    detail.project.status !== undefined
                      ? detail.project.status === "active"
                      : p.isActive,
                  groupName: cleanGroup,
                  tags: cleanTags,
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
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setNotice(err.error || "Failed");
      }
    } finally {
      setSaving(false);
    }
  }

  function addTagDraft() {
    if (!detail) return;
    const next = parseProjectTags([...detail.project.tags, tagDraft]);
    setDetail({
      ...detail,
      project: { ...detail.project, tags: next },
    });
    setTagDraft("");
  }

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Projects"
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
                    {(p.groupName || p.tags.length > 0) && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {p.groupName && (
                          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                            {p.groupName}
                          </span>
                        )}
                        {p.tags.map((t) => (
                          <span
                            key={t}
                            className="rounded-full border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}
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
                <div className="flex flex-wrap items-center gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-sm font-bold text-slate-900">
                        {detail.project.name}
                      </h2>
                      {(() => {
                        const st = getProjectLifecycleStatus({
                          status: detail.project.status,
                          isActive: detail.project.isActive ?? true,
                        });
                        if (st === "active") return null;
                        return (
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${PROJECT_STATUS_BADGE[st].cls}`}>
                            {PROJECT_STATUS_BADGE[st].label}
                          </span>
                        );
                      })()}
                    </div>
                    <p className="text-[11px] text-slate-500">{detail.project.domain}</p>
                  </div>

                  {user.role === "admin" && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          const curSt = getProjectLifecycleStatus({
                            status: detail.project.status,
                            isActive: detail.project.isActive ?? true,
                          });
                          const nextSt = curSt === "paused" ? "active" : "paused";
                          const r = await fetch(`/api/admin/projects/${detail.project.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ status: nextSt }),
                          });
                          if (r.ok) {
                            setDetail({
                              ...detail,
                              project: { ...detail.project, status: nextSt, isActive: nextSt === "active" },
                            });
                            setProjectsList((prev) =>
                              prev.map((p) =>
                                p.id === detail.project.id
                                  ? { ...p, status: nextSt, isActive: nextSt === "active" }
                                  : p
                              )
                            );
                            setNotice(nextSt === "paused" ? "Paused" : "Resumed");
                          }
                        }}
                        className="inline-flex h-6.5 items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 text-[10px] font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        {getProjectLifecycleStatus({
                          status: detail.project.status,
                          isActive: detail.project.isActive ?? true,
                        }) === "paused" ? (
                          <><Play className="h-3 w-3" /> Resume</>
                        ) : (
                          <><PauseCircle className="h-3 w-3" /> Pause</>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const curSt = getProjectLifecycleStatus({
                            status: detail.project.status,
                            isActive: detail.project.isActive ?? true,
                          });
                          const nextSt = curSt === "archived" ? "active" : "archived";
                          const r = await fetch(`/api/admin/projects/${detail.project.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ status: nextSt }),
                          });
                          if (r.ok) {
                            setDetail({
                              ...detail,
                              project: { ...detail.project, status: nextSt, isActive: nextSt === "active" },
                            });
                            setProjectsList((prev) =>
                              prev.map((p) =>
                                p.id === detail.project.id
                                  ? { ...p, status: nextSt, isActive: nextSt === "active" }
                                  : p
                              )
                            );
                            setNotice(nextSt === "archived" ? "Archived" : "Restored");
                          }
                        }}
                        className="inline-flex h-6.5 items-center gap-1 rounded border border-slate-200 bg-slate-100 px-2 text-[10px] font-semibold text-slate-700 hover:bg-slate-200"
                      >
                        {getProjectLifecycleStatus({
                          status: detail.project.status,
                          isActive: detail.project.isActive ?? true,
                        }) === "archived" ? (
                          <><RotateCcw className="h-3 w-3" /> Restore</>
                        ) : (
                          <><Archive className="h-3 w-3" /> Archive</>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm(`Delete project "${detail.project.name}"?`)) return;
                          const r = await fetch(`/api/admin/projects/${detail.project.id}`, {
                            method: "DELETE",
                          });
                          if (r.ok) {
                            const rem = projectsList.filter((p) => p.id !== detail.project.id);
                            setProjectsList(rem);
                            setSelectedId(rem[0]?.id ?? 0);
                            if (rem.length === 0) setDetail(null);
                            setNotice("Deleted");
                          }
                        }}
                        className="inline-flex h-6.5 items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ["overview", "Overview", FolderKanban],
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
                      <Link
                        href={`/rankings?projectId=${detail.project.id}`}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 hover:border-blue-300 hover:bg-blue-50/40"
                      >
                        <div className="text-[10px] font-semibold text-slate-500">
                          Rankings
                        </div>
                        <div className="text-lg font-bold tabular-nums text-blue-700">
                          {detail.keywords.length} KW
                        </div>
                      </Link>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Project Name
                        </label>
                        <input
                          value={detail.project.name}
                          onChange={(e) =>
                            setDetail({
                              ...detail,
                              project: { ...detail.project, name: e.target.value },
                            })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Project Link / Domain
                        </label>
                        <input
                          value={detail.project.domain}
                          onChange={(e) =>
                            setDetail({
                              ...detail,
                              project: { ...detail.project, domain: e.target.value },
                            })
                          }
                          placeholder="domain.com"
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Tier (auto-sets quota)
                        </label>
                        <select
                          value={detail.profile.tier}
                          onChange={(e) => {
                            const nextTier = e.target.value as "A" | "B" | "C";
                            const preset = TIER_QUOTA_PRESETS[nextTier];
                            setDetail({
                              ...detail,
                              profile: {
                                ...detail.profile,
                                tier: nextTier,
                                monthlyLinksQuota: preset.monthlyLinksQuota,
                                monthlyArticlesQuota: preset.monthlyArticlesQuota,
                              },
                            });
                          }}
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        >
                          <option value="A">Tier A (Priority · 40 links/mo)</option>
                          <option value="B">Tier B (Standard · 20 links/mo)</option>
                          <option value="C">Tier C (Starter · 10 links/mo)</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            Links Quota / Mo
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={2000}
                            value={detail.profile.monthlyLinksQuota ?? 20}
                            onChange={(e) =>
                              setDetail({
                                ...detail,
                                profile: {
                                  ...detail.profile,
                                  monthlyLinksQuota: Number(e.target.value) || 20,
                                },
                              })
                            }
                            className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            Articles Quota / Mo
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={500}
                            value={detail.profile.monthlyArticlesQuota ?? 4}
                            onChange={(e) =>
                              setDetail({
                                ...detail,
                                profile: {
                                  ...detail.profile,
                                  monthlyArticlesQuota: Number(e.target.value) || 0,
                                },
                              })
                            }
                            className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs tabular-nums"
                          />
                        </div>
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
                          Group
                        </label>
                        <input
                          list="bms-project-groups"
                          value={detail.project.groupName ?? ""}
                          onChange={(e) =>
                            setDetail({
                              ...detail,
                              project: {
                                ...detail.project,
                                groupName: e.target.value,
                              },
                            })
                          }
                          placeholder="US SaaS, Local, Priority..."
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                        <datalist id="bms-project-groups">
                          {groupsList.map((g) => (
                            <option key={g} value={g} />
                          ))}
                        </datalist>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Tags
                        </label>
                        <div className="flex gap-1">
                          <input
                            value={tagDraft}
                            onChange={(e) => setTagDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                addTagDraft();
                              }
                            }}
                            placeholder="Add tag..."
                            className="h-8 flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={addTagDraft}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        {detail.project.tags.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {detail.project.tags.map((t) => (
                              <span
                                key={t}
                                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                              >
                                <Tag className="h-2.5 w-2.5 text-slate-400" aria-hidden="true" />
                                {t}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDetail({
                                      ...detail,
                                      project: {
                                        ...detail.project,
                                        tags: detail.project.tags.filter((x) => x !== t),
                                      },
                                    })
                                  }
                                  aria-label={`Remove ${t}`}
                                  className="text-slate-400 hover:text-rose-600"
                                >
                                  <X className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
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

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={async () => {
                          setSaving(true);
                          setNotice(null);
                          try {
                            const r = await fetch("/api/modules/manage", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                action: "import_sitemap_targets",
                                projectId: detail.project.id,
                              }),
                            });
                            const d = (await r.json()) as { addedCount?: number; totalFound?: number };
                            setNotice(
                              r.ok
                                ? `Imported ${d.addedCount ?? 0} target URLs (${d.totalFound ?? 0} scanned)`
                                : "Scan failed"
                            );
                          } finally {
                            setSaving(false);
                          }
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                      >
                        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                        Auto-Import Site URLs → Targets
                      </button>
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
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/50 p-2.5">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-950" title="Checks Search Console, PageSpeed, Sitemap, RDAP & DNS">
                        <PageSpeedBrandIcon className="h-3.5 w-3.5 shrink-0" />
                        Site Check
                      </span>
                      <button
                        type="button"
                        disabled={auditing}
                        onClick={async () => {
                          setAuditing(true);
                          setNotice(null);
                          try {
                            const r = await fetch("/api/modules/manage", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                action: "free_site_audit",
                                projectId: detail.project.id,
                              }),
                            });
                            const d = (await r.json()) as {
                              audit?: typeof freeAuditData;
                              checklist?: Record<string, boolean>;
                              error?: string;
                            };
                            if (!r.ok) {
                              setNotice(d.error || "Check failed");
                              return;
                            }
                            if (d.audit) setFreeAuditData(d.audit);
                            if (d.checklist) {
                              setDetail({
                                ...detail,
                                profile: { ...detail.profile, checklist: d.checklist },
                              });
                            }
                            setNotice("Site Check done ✓");
                          } finally {
                            setAuditing(false);
                          }
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-md bg-indigo-600 px-3 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {auditing && <Loader2 className="h-3 w-3 animate-spin" />}
                        {auditing ? "Checking..." : "Run Check"}
                      </button>
                    </div>

                    {freeAuditData && (
                      <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] sm:grid-cols-4">
                        <div>
                          <div className="text-slate-500">GSC</div>
                          <div className="font-bold text-slate-900">{freeAuditData.gscVerified ? "Yes ✓" : "No"}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">Speed</div>
                          <div className="font-bold text-slate-900">
                            {freeAuditData.pageSpeed?.error
                              ? "Retry"
                              : `${freeAuditData.pageSpeed?.seoScore ?? 0}% / ${freeAuditData.pageSpeed?.performanceScore ?? 0}%`}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">DNS</div>
                          <div className="font-bold text-slate-900">
                            {[
                              freeAuditData.domainSignals?.hasMx ? "MX" : null,
                              freeAuditData.domainSignals?.hasSpf ? "SPF" : null,
                              freeAuditData.domainSignals?.hasDmarc ? "DMARC" : null,
                            ]
                              .filter(Boolean)
                              .join("·") || "None"}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Sitemap</div>
                          <div className="font-bold text-slate-900">
                            {freeAuditData.sitemapUrlsFound ?? 0} URLs · {freeAuditData.domainSignals?.waybackSnapshots ?? 0} snaps
                          </div>
                        </div>
                      </div>
                    )}

                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!osmLocInput.trim() || saving) return;
                        setSaving(true);
                        try {
                          const r = await fetch("/api/modules/manage", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              action: "add_osm_location",
                              projectId: detail.project.id,
                              query: osmLocInput.trim(),
                            }),
                          });
                          const d = (await r.json()) as { location?: { label: string }; error?: string };
                          if (r.ok) {
                            setOsmLocInput("");
                            setNotice(`Added Location: ${d.location?.label || "Map"} ✓`);
                          } else {
                            setNotice(d.error || "Map lookup failed");
                          }
                        } finally {
                          setSaving(false);
                        }
                      }}
                      className="flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/40 p-2 text-xs"
                    >
                      <OsmBrandIcon className="h-4 w-4 shrink-0" />
                      <input
                        value={osmLocInput}
                        onChange={(e) => setOsmLocInput(e.target.value)}
                        placeholder="City / Area (e.g. Texas City, TX)"
                        className="h-7 flex-1 rounded border border-emerald-200 bg-white px-2 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={saving || !osmLocInput.trim()}
                        className="h-7 rounded bg-emerald-700 px-3 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        + Map
                      </button>
                    </form>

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
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/report/${detail.project.reportToken}`}
                            target="_blank"
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            <span>Open Client Report</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                          <button
                            type="button"
                            onClick={async () => {
                              const origin =
                                typeof window !== "undefined" ? window.location.origin : "";
                              const ok = await copyTextToClipboard(
                                `${origin}/report/${detail.project.reportToken}`
                              );
                              setNotice(ok ? "Report link copied" : "Copy failed");
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Copy Link
                          </button>
                        </div>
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
