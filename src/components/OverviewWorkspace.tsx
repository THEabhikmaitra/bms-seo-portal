"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ExternalLink,
  FileText,
  FolderKanban,
  Link2,
  Search,
  Tag,
  TrendingUp,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { computeQuotaMeter } from "@/lib/agency-workflows";
import { ModuleHeader } from "./ModuleHeader";

export interface OverviewSiteRow {
  id: number;
  name: string;
  domain: string;
  groupName: string | null;
  tags: string[];
  tier: string;
  country: string;
  niche: string;
  monthlyLinksQuota?: number;
  monthlyArticlesQuota?: number;
  status?: "active" | "paused" | "archived";
  leadName: string;
  reportToken: string | null;
  linksToday: number;
  linksMonth: number;
  linksTotal: number;
  brokenLinks: number;
  kwTotal: number;
  kwTop10: number;
  kwDrops: number;
  gscClicks?: number;
  gscImpressions?: number;
  contentPending: number;
  contentPublished: number;
  setupDone: number;
  setupTotal: number;
  needsAction: boolean;
}

type OverviewFilter = "all" | "action" | "tierA" | "idle";

export function OverviewWorkspace({
  user,
  sites,
  today,
}: {
  user: SessionUser;
  sites: OverviewSiteRow[];
  today: string;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<OverviewFilter>("all");
  const [tierFilter, setTierFilter] = useState<"all" | "A" | "B" | "C">("all");
  const [groupFilter, setGroupFilter] = useState<string>("__all__");
  const [tagFilter, setTagFilter] = useState<string>("");

  const groupsList = useMemo(() => {
    const s = new Set<string>();
    for (const site of sites) {
      if (site.groupName) s.add(site.groupName);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [sites]);

  const tagsList = useMemo(() => {
    const s = new Set<string>();
    for (const site of sites) {
      for (const t of site.tags) s.add(t);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [sites]);

  const totals = useMemo(() => {
    let linksToday = 0;
    let linksMonth = 0;
    let brokenLinks = 0;
    let kwDrops = 0;
    let contentPending = 0;
    let needsActionCount = 0;
    let behindQuota = 0;
    let pausedCount = 0;
    for (const s of sites) {
      linksToday += s.linksToday;
      linksMonth += s.linksMonth;
      brokenLinks += s.brokenLinks;
      kwDrops += s.kwDrops;
      contentPending += s.contentPending;
      if (s.needsAction) needsActionCount += 1;
      const qm = computeQuotaMeter(s.linksMonth, s.monthlyLinksQuota ?? 20);
      if (qm.tone === "red" && s.status !== "archived") behindQuota += 1;
      if (s.status === "paused") pausedCount += 1;
    }
    return {
      totalSites: sites.length,
      linksToday,
      linksMonth,
      brokenLinks,
      kwDrops,
      contentPending,
      needsActionCount,
      behindQuota,
      pausedCount,
    };
  }, [sites]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sites.filter((s) => {
      if (filter === "action" && !s.needsAction) return false;
      if (filter === "tierA" && s.tier !== "A") return false;
      if (filter === "idle" && s.linksMonth > 0) return false;
      if (tierFilter !== "all" && s.tier !== tierFilter) return false;
      if (groupFilter === "__ungrouped__" && s.groupName) return false;
      if (
        groupFilter !== "__all__" &&
        groupFilter !== "__ungrouped__" &&
        s.groupName !== groupFilter
      ) {
        return false;
      }
      if (tagFilter && !s.tags.includes(tagFilter)) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.domain.toLowerCase().includes(q) ||
        s.leadName.toLowerCase().includes(q) ||
        s.niche.toLowerCase().includes(q) ||
        (s.groupName || "").toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [sites, search, filter, tierFilter, groupFilter, tagFilter]);

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Overview"
        badgeClassName="border-indigo-200 bg-indigo-50 text-indigo-700"
        rightSlot={
          <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-600">
            {today}
          </span>
        }
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-2.5 p-2.5">
        {/* Top Agency Strip */}
        <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-500">Sites</div>
            <div className="text-lg font-bold tabular-nums text-slate-900">
              {totals.totalSites}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-500">Links Today</div>
            <div className="text-lg font-bold tabular-nums text-emerald-700">
              {totals.linksToday}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-500">Month Links</div>
            <div className="text-lg font-bold tabular-nums text-blue-700">
              {totals.linksMonth}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-500">Broken Links</div>
            <div className="text-lg font-bold tabular-nums text-rose-600">
              {totals.brokenLinks}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-500">Rank Drops</div>
            <div className="text-lg font-bold tabular-nums text-amber-700">
              {totals.kwDrops}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-500">Content Queue</div>
            <div className="text-lg font-bold tabular-nums text-slate-800">
              {totals.contentPending}
            </div>
          </div>
        </section>

        {/* Action Queue Strip */}
        {(totals.brokenLinks > 0 || totals.kwDrops > 0 || totals.behindQuota > 0 || totals.pausedCount > 0) && (
          <section className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs">
            <span className="font-bold text-amber-900">Today&apos;s Queue:</span>
            {totals.brokenLinks > 0 && (
              <Link
                href="/backlinks?qaStatus=alerts"
                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
              >
                {totals.brokenLinks} Broken Links → Fix
              </Link>
            )}
            {totals.kwDrops > 0 && (
              <Link
                href="/rankings"
                className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-50"
              >
                {totals.kwDrops} Rank Drops → Boost
              </Link>
            )}
            {totals.behindQuota > 0 && (
              <button
                type="button"
                onClick={() => setFilter("idle")}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                {totals.behindQuota} Sites Below Quota
              </button>
            )}
            {totals.pausedCount > 0 && (
              <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600">
                {totals.pausedCount} Paused
              </span>
            )}
          </section>
        )}

        {/* Controls */}
        <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search site, domain, lead..."
                className="h-7.5 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs outline-none focus:border-slate-400 focus:bg-white"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(
                [
                  ["all", `All (${sites.length})`],
                  ["action", `Needs Action (${totals.needsActionCount})`],
                  ["tierA", "Tier A"],
                  ["idle", "0 Links This Month"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                    filter === k
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {groupsList.length > 0 && (
              <select
                aria-label="Filter by Group"
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                className="h-7.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700"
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
                aria-label="Filter by Tag"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                className="h-7.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700"
              >
                <option value="">All Tags</option>
                {tagsList.map((t) => (
                  <option key={t} value={t}>
                    #{t}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Filter by Tier"
              value={tierFilter}
              onChange={(e) =>
                setTierFilter(e.target.value as "all" | "A" | "B" | "C")
              }
              className="h-7.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700"
            >
              <option value="all">All Tiers</option>
              <option value="A">Tier A</option>
              <option value="B">Tier B</option>
              <option value="C">Tier C</option>
            </select>
            <span className="text-[11px] font-medium tabular-nums text-slate-500">
              {filtered.length} shown
            </span>
          </div>
        </section>

        {/* Health Matrix */}
        <section className="flex-1 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[920px] border-collapse text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
              <tr>
                <th className="px-3 py-2">Site</th>
                <th className="px-3 py-2">Tier</th>
                <th className="px-3 py-2">Lead</th>
                <th className="px-3 py-2">Backlinks</th>
                <th className="px-3 py-2">Rankings</th>
                <th className="px-3 py-2">Content</th>
                <th className="px-3 py-2">Setup</th>
                <th className="px-3 py-2 text-right">Go</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-10 text-center text-slate-400">
                    No matching sites
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        {s.needsAction && (
                          <AlertTriangle
                            className="h-3.5 w-3.5 shrink-0 text-amber-500"
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-semibold text-slate-900">
                              {s.name}
                            </span>
                            {s.groupName && (
                              <button
                                type="button"
                                onClick={() =>
                                  setGroupFilter((prev) =>
                                    prev === s.groupName ? "__all__" : s.groupName!
                                  )
                                }
                                className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 hover:bg-blue-100"
                              >
                                {s.groupName}
                              </button>
                            )}
                            {s.tags.map((t) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() =>
                                  setTagFilter((prev) => (prev === t ? "" : t))
                                }
                                className="inline-flex items-center gap-0.5 rounded-full border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:border-slate-300"
                              >
                                <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                                {t}
                              </button>
                            ))}
                          </div>
                          <div className="truncate text-[11px] text-slate-500">
                            {s.domain}
                            {s.niche ? ` · ${s.niche}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          s.tier === "A"
                            ? "bg-indigo-50 text-indigo-700"
                            : s.tier === "B"
                            ? "bg-slate-100 text-slate-700"
                            : "bg-slate-50 text-slate-500"
                        }`}
                      >
                        {s.tier} · {s.country}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-700">{s.leadName}</td>
                    <td className="px-3 py-2 tabular-nums">
                      {(() => {
                        const qm = computeQuotaMeter(s.linksMonth, s.monthlyLinksQuota ?? 20);
                        return (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1">
                              <span className="font-semibold text-slate-900">
                                {s.linksMonth}/{s.monthlyLinksQuota ?? 20}
                              </span>
                              <span className="text-[10px] text-slate-400">({s.linksTotal} tot)</span>
                              {s.brokenLinks > 0 && (
                                <Link
                                  href={`/backlinks?projectId=${s.id}&qaStatus=alerts`}
                                  className="ml-1 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                                >
                                  {s.brokenLinks} broken
                                </Link>
                              )}
                            </div>
                            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${
                                  qm.tone === "green"
                                    ? "bg-emerald-500"
                                    : qm.tone === "amber"
                                    ? "bg-amber-500"
                                    : "bg-rose-500"
                                }`}
                                style={{ width: `${qm.pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      <span className="font-semibold text-slate-900">
                        {s.kwTop10}
                      </span>
                      <span className="text-slate-400">/{s.kwTotal} top10</span>
                      {s.kwDrops > 0 && (
                        <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                          -{s.kwDrops}
                        </span>
                      )}
                      {(s.gscClicks ?? 0) > 0 && (
                        <div className="text-[10px] text-indigo-700">
                          {s.gscClicks} clicks · {s.gscImpressions ?? 0} impr
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      <span className="font-semibold text-emerald-700">
                        {s.contentPublished}
                      </span>
                      <span className="text-slate-400"> pub</span>
                      {s.contentPending > 0 && (
                        <span className="ml-1.5 text-slate-500">
                          · {s.contentPending} open
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-slate-700">
                      {s.setupDone}/{s.setupTotal}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Link
                          href={`/projects?projectId=${s.id}`}
                          title="Open in Projects"
                          className="inline-flex h-6 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <FolderKanban className="h-3 w-3" aria-hidden="true" />
                          Projects
                        </Link>
                        <Link
                          href={`/rankings?projectId=${s.id}`}
                          title="Open Rankings"
                          className="inline-flex h-6 items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          <TrendingUp className="h-3 w-3" aria-hidden="true" />
                          KW
                        </Link>
                        <Link
                          href="/content"
                          title="Content Queue"
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        >
                          <FileText className="h-3 w-3" aria-hidden="true" />
                        </Link>
                        <Link
                          href={`/backlinks?projectId=${s.id}`}
                          title="Backlinks for this site"
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        >
                          <Link2 className="h-3 w-3" aria-hidden="true" />
                        </Link>
                        {s.reportToken && (
                          <Link
                            href={`/report/${s.reportToken}`}
                            target="_blank"
                            title="Client Report"
                            className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          >
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      </main>
    </div>
  );
}
