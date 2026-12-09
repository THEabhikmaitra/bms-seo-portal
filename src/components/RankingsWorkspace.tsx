"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  MapPin,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { copyTextToClipboard } from "@/lib/clipboard";
import {
  CHANNEL_MAP,
  computeChannelRollups,
  getEngineLabel,
  RANKING_CHANNELS,
  type RankingChannelId,
} from "@/lib/ranking-channels";
import type {
  RankingKeywordRow,
  RankingLocationRow,
  RankingProjectRow,
  RankingSlotRow,
} from "@/lib/rankings-data";
import { ModuleHeader } from "./ModuleHeader";

type ChannelTab = "all" | RankingChannelId;
type KwFilter = "all" | "top10" | "cited" | "drops" | "high";

export function RankingsWorkspace({
  user,
  initialProjects,
  initialLocations,
  initialKeywords,
  initialRankings,
  initialProjectId = 0,
}: {
  user: SessionUser;
  initialProjects: RankingProjectRow[];
  initialLocations: RankingLocationRow[];
  initialKeywords: RankingKeywordRow[];
  initialRankings: RankingSlotRow[];
  initialProjectId?: number;
}) {
  const [projects] = useState<RankingProjectRow[]>(initialProjects);
  const [locations, setLocations] =
    useState<RankingLocationRow[]>(initialLocations);
  const [keywords, setKeywords] = useState<RankingKeywordRow[]>(initialKeywords);
  const [rankings, setRankings] = useState<RankingSlotRow[]>(initialRankings);

  const [selectedPid, setSelectedPid] = useState<number>(initialProjectId);
  const [projSearch, setProjSearch] = useState("");
  const [projFilter, setProjFilter] = useState<"all" | "tracked" | "drops">("all");
  const [groupFilter, setGroupFilter] = useState<string>("__all__");
  const [tagFilter, setTagFilter] = useState<string>("");

  const [channelTab, setChannelTab] = useState<ChannelTab>("all");
  const [engineFilter, setEngineFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"matrix" | "flat">("matrix");
  const [expandedKwIds, setExpandedKwIds] = useState<number[]>([]);

  const [kwSearch, setKwSearch] = useState("");
  const [kwFilter, setKwFilter] = useState<KwFilter>("all");

  // Locations manager toggle
  const [locOpen, setLocOpen] = useState(false);
  const [newLocLabel, setNewLocLabel] = useState("");
  const [newLocCity, setNewLocCity] = useState("");

  // Quick Add keyword state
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

  const activeAddPid = selectedPid || addPid || projects[0]?.id || 0;

  const projectLocationsMap = useMemo(() => {
    const map = new Map<number, RankingLocationRow[]>();
    for (const loc of locations) {
      const list = map.get(loc.projectId) ?? [];
      list.push(loc);
      map.set(loc.projectId, list);
    }
    return map;
  }, [locations]);

  const rankingsByKwMap = useMemo(() => {
    const map = new Map<number, RankingSlotRow[]>();
    for (const r of rankings) {
      const list = map.get(r.keywordId) ?? [];
      list.push(r);
      map.set(r.keywordId, list);
    }
    return map;
  }, [rankings]);

  const slotLookupMap = useMemo(() => {
    const map = new Map<string, RankingSlotRow>();
    for (const r of rankings) {
      map.set(`${r.keywordId}:${r.locationId ?? 0}:${r.channel}:${r.engine}`, r);
    }
    return map;
  }, [rankings]);

  const scopedKeywords = useMemo(() => {
    const base = selectedPid
      ? keywords.filter((k) => k.projectId === selectedPid)
      : keywords;
    const q = kwSearch.trim().toLowerCase();
    return base.filter((k) => {
      const kwSlots = rankingsByKwMap.get(k.id) ?? [];
      const rollups = computeChannelRollups(kwSlots);

      if (kwFilter === "high" && k.priority !== "High") return false;
      if (kwFilter === "top10") {
        const hasTop10 =
          (k.currentPos !== null && k.currentPos <= 10) ||
          RANKING_CHANNELS.some((c) => {
            const b = rollups[c.id].bestPos;
            return b !== null && b <= 10;
          });
        if (!hasTop10) return false;
      }
      if (kwFilter === "cited") {
        const totalCited =
          rollups.aeo.citedCount +
          rollups.geo.citedCount +
          rollups.aao.citedCount;
        if (totalCited === 0) return false;
      }
      if (kwFilter === "drops") {
        const hasDrop = RANKING_CHANNELS.some((c) => rollups[c.id].droppedCount > 0);
        if (!hasDrop) return false;
      }

      if (!q) return true;
      return (
        k.keyword.toLowerCase().includes(q) ||
        k.targetUrl.toLowerCase().includes(q) ||
        k.projectName.toLowerCase().includes(q)
      );
    });
  }, [keywords, selectedPid, kwSearch, kwFilter, rankingsByKwMap]);

  const stats = useMemo(() => {
    const kwPool = selectedPid
      ? keywords.filter((k) => k.projectId === selectedPid)
      : keywords;
    const kwSet = new Set(kwPool.map((k) => k.id));
    let mapTop3 = 0;
    let seoTop10 = 0;
    let aiCited = 0;
    let drops = 0;
    for (const r of rankings) {
      if (!kwSet.has(r.keywordId)) continue;
      if (r.channel === "map" && r.currentPos !== null && r.currentPos <= 3) {
        mapTop3 += 1;
      }
      if (r.channel === "seo" && r.currentPos !== null && r.currentPos <= 10) {
        seoTop10 += 1;
      }
      if (
        (r.channel === "aeo" || r.channel === "geo" || r.channel === "aao") &&
        r.cited
      ) {
        aiCited += 1;
      }
      if (
        r.currentPos !== null &&
        r.previousPos !== null &&
        r.currentPos > r.previousPos
      ) {
        drops += 1;
      }
    }
    return { total: kwPool.length, mapTop3, seoTop10, aiCited, drops };
  }, [keywords, rankings, selectedPid]);

  const activeChannelDef =
    channelTab !== "all" ? CHANNEL_MAP.get(channelTab) ?? null : null;

  const activeEngines = useMemo(() => {
    if (!activeChannelDef) return [];
    if (engineFilter === "all") return activeChannelDef.engines;
    return activeChannelDef.engines.filter((e) => e.id === engineFilter);
  }, [activeChannelDef, engineFilter]);

  function showNotice(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2200);
  }

  function resolveDisplayUrl(kw: RankingKeywordRow): string {
    if (kw.targetUrl.startsWith("http://") || kw.targetUrl.startsWith("https://")) {
      return kw.targetUrl;
    }
    const cleanPath = kw.targetUrl.startsWith("/")
      ? kw.targetUrl
      : `/${kw.targetUrl}`;
    return kw.projectDomain ? `https://${kw.projectDomain}${cleanPath}` : cleanPath;
  }

  async function addLocation(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAddPid || !newLocLabel.trim() || saving) return;
    setSaving(true);
    try {
      const proj = projects.find((p) => p.id === activeAddPid);
      const res = await fetch("/api/modules/rankings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_location",
          projectId: activeAddPid,
          label: newLocLabel.trim(),
          city: newLocCity.trim() || null,
          country: proj?.country || "US",
        }),
      });
      const data = (await res.json()) as {
        location?: RankingLocationRow;
        error?: string;
      };
      if (res.ok && data.location) {
        setLocations((prev) =>
          prev.some((l) => l.id === data.location!.id)
            ? prev
            : [...prev, data.location!]
        );
        setNewLocLabel("");
        setNewLocCity("");
        showNotice("Location saved");
      } else if (data.error) {
        showNotice(data.error);
      }
    } finally {
      setSaving(false);
    }
  }

  async function deleteLocation(loc: RankingLocationRow) {
    const res = await fetch("/api/modules/rankings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "delete_location",
        id: loc.id,
        projectId: loc.projectId,
      }),
    });
    if (res.ok) {
      setLocations((prev) => prev.filter((l) => l.id !== loc.id));
      setRankings((prev) => prev.filter((r) => r.locationId !== loc.id));
    }
  }

  async function upsertRankSlot(params: {
    kw: RankingKeywordRow;
    locationId: number | null;
    channel: RankingChannelId;
    engine: string;
    currentPos?: number | null;
    cited?: boolean;
  }) {
    const res = await fetch("/api/modules/rankings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "upsert_rank",
        keywordId: params.kw.id,
        projectId: params.kw.projectId,
        locationId: params.locationId,
        channel: params.channel,
        engine: params.engine,
        ...(params.currentPos !== undefined
          ? { currentPos: params.currentPos }
          : {}),
        ...(params.cited !== undefined ? { cited: params.cited } : {}),
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { ranking?: RankingSlotRow };
      if (data.ranking) {
        const saved = data.ranking;
        setRankings((prev) => {
          const idx = prev.findIndex((r) => r.id === saved.id);
          if (idx !== -1) {
            return prev.map((r) => (r.id === saved.id ? saved : r));
          }
          return [...prev, saved];
        });
        if (
          saved.locationId === null &&
          saved.channel === "seo" &&
          saved.engine === "google"
        ) {
          setKeywords((prev) =>
            prev.map((k) =>
              k.id === params.kw.id
                ? {
                    ...k,
                    currentPos: saved.currentPos,
                    previousPos: saved.previousPos,
                    bestPos: saved.bestPos,
                  }
                : k
            )
          );
        }
        showNotice("Saved");
      }
    }
  }

  async function addKeyword(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAddPid || !newKw.trim() || saving) return;
    setSaving(true);
    try {
      const proj = projects.find((p) => p.id === activeAddPid);
      const seedChannel: RankingChannelId =
        channelTab === "all" ? "seo" : channelTab;
      const seedEngine =
        activeChannelDef && engineFilter !== "all"
          ? engineFilter
          : CHANNEL_MAP.get(seedChannel)!.engines[0].id;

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
          channel: seedChannel,
          engine: seedEngine,
          locationId: null,
          priority: newPriority,
        }),
      });
      const data = (await res.json()) as {
        keyword?: RankingKeywordRow;
        ranking?: RankingSlotRow | null;
        error?: string;
      };
      if (res.ok && data.keyword) {
        setKeywords((prev) => [data.keyword!, ...prev]);
        if (data.ranking) {
          setRankings((prev) => [...prev, data.ranking!]);
        }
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
        rankings?: RankingSlotRow[];
        error?: string;
      };
      if (res.ok && data.keywords) {
        setKeywords((prev) => [...data.keywords!, ...prev]);
        if (data.rankings && data.rankings.length > 0) {
          setRankings((prev) => [...prev, ...data.rankings!]);
        }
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
      setRankings((prev) => prev.filter((r) => r.keywordId !== kw.id));
    }
  }

  const activeLocations = projectLocationsMap.get(activeAddPid) ?? [];

  function renderMatrixTable(
    kw: RankingKeywordRow,
    channel: RankingChannelId,
    engines: typeof activeEngines
  ) {
    const projLocs = projectLocationsMap.get(kw.projectId) ?? [];
    const locRows: Array<{ id: number | null; label: string }> = [
      { id: null, label: `National (${kw.country})` },
      ...projLocs.map((l) => ({ id: l.id, label: l.label })),
    ];

    return (
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
            <tr>
              <th className="min-w-[160px] px-3 py-1.5">Location</th>
              {engines.map((eng) => (
                <th key={eng.id} className="min-w-[115px] px-2.5 py-1.5">
                  {eng.shortLabel}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {locRows.map((loc) => (
              <tr key={loc.id ?? 0} className="hover:bg-slate-50/70">
                <td className="px-3 py-1.5 font-medium text-slate-700">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    {loc.label}
                  </span>
                </td>
                {engines.map((eng) => {
                  const slot = slotLookupMap.get(
                    `${kw.id}:${loc.id ?? 0}:${channel}:${eng.id}`
                  );
                  const diff =
                    slot &&
                    slot.currentPos !== null &&
                    slot.previousPos !== null
                      ? slot.previousPos - slot.currentPos
                      : null;

                  return (
                    <td key={eng.id} className="px-2.5 py-1.5">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={1}
                          max={200}
                          placeholder="—"
                          defaultValue={slot?.currentPos ?? ""}
                          key={`${kw.id}-${loc.id ?? 0}-${channel}-${eng.id}-${slot?.currentPos ?? "x"}`}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                          }}
                          onBlur={(e) => {
                            const raw = e.target.value.trim();
                            const nextPos = raw === "" ? null : Number(raw);
                            if (
                              nextPos !== null &&
                              (!Number.isInteger(nextPos) ||
                                nextPos < 1 ||
                                nextPos > 200)
                            ) {
                              return;
                            }
                            if (nextPos === (slot?.currentPos ?? null)) return;
                            void upsertRankSlot({
                              kw,
                              locationId: loc.id,
                              channel,
                              engine: eng.id,
                              currentPos: nextPos,
                            });
                          }}
                          className="h-6 w-12 rounded border border-slate-200 px-1 text-center text-xs font-semibold tabular-nums focus:border-blue-600 focus:outline-none"
                        />

                        {eng.supportsCited && (
                          <button
                            type="button"
                            onClick={() =>
                              void upsertRankSlot({
                                kw,
                                locationId: loc.id,
                                channel,
                                engine: eng.id,
                                cited: !(slot?.cited ?? false),
                              })
                            }
                            title={
                              slot?.cited ? "Cited (click to unset)" : "Mark Cited"
                            }
                            className={`inline-flex h-6 items-center gap-0.5 rounded border px-1.5 text-[10px] font-semibold ${
                              slot?.cited
                                ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                                : "border-slate-200 bg-white text-slate-400 hover:text-slate-700"
                            }`}
                          >
                            <Check className="h-2.5 w-2.5" aria-hidden="true" />
                          </button>
                        )}

                        {diff !== null && diff !== 0 && (
                          <span
                            className={`inline-flex items-center text-[10px] font-bold tabular-nums ${
                              diff > 0 ? "text-emerald-700" : "text-rose-600"
                            }`}
                          >
                            {diff > 0 ? (
                              <ArrowUp className="h-2.5 w-2.5" aria-hidden="true" />
                            ) : (
                              <ArrowDown className="h-2.5 w-2.5" aria-hidden="true" />
                            )}
                            {Math.abs(diff)}
                          </span>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const flatEntries = useMemo(() => {
    if (channelTab === "all") return [];
    const kwMap = new Map(scopedKeywords.map((k) => [k.id, k]));
    const allowedEngineSet = new Set(activeEngines.map((e) => e.id));
    return rankings
      .filter(
        (r) =>
          kwMap.has(r.keywordId) &&
          r.channel === channelTab &&
          allowedEngineSet.has(r.engine)
      )
      .map((r) => ({
        slot: r,
        kw: kwMap.get(r.keywordId)!,
        locLabel:
          r.locationId === null
            ? `National (${kwMap.get(r.keywordId)!.country})`
            : locations.find((l) => l.id === r.locationId)?.label ?? `#${r.locationId}`,
      }))
      .sort(
        (a, b) =>
          (a.slot.currentPos ?? 999) - (b.slot.currentPos ?? 999)
      );
  }, [channelTab, scopedKeywords, activeEngines, rankings, locations]);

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
              Map Top 3: {stats.mapTop3}
            </span>
            <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold tabular-nums text-blue-700">
              SEO Top 10: {stats.seoTop10}
            </span>
            <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] font-semibold tabular-nums text-violet-700">
              AI Cited: {stats.aiCited}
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
              const locCount = (projectLocationsMap.get(p.id) ?? []).length;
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
                    {locCount > 0 && (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                        {locCount}loc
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

        {/* Right: Multi-Channel x Multi-Location Rankings */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-9">
          {/* Channel Switcher + Filters */}
          <div className="space-y-2 border-b border-slate-100 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setChannelTab("all");
                    setEngineFilter("all");
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                    channelTab === "all"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  All
                </button>
                {RANKING_CHANNELS.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setChannelTab(ch.id);
                      setEngineFilter("all");
                    }}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                      channelTab === ch.id
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {channelTab !== "all" && (
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setViewMode("matrix")}
                      className={`rounded px-2 py-0.5 ${
                        viewMode === "matrix"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-500"
                      }`}
                    >
                      Matrix
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("flat")}
                      className={`rounded px-2 py-0.5 ${
                        viewMode === "flat"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-500"
                      }`}
                    >
                      Flat
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setLocOpen((v) => !v)}
                  className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-semibold ${
                    locOpen
                      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <MapPin className="h-3 w-3" aria-hidden="true" />
                  Locations ({activeLocations.length})
                </button>
              </div>
            </div>

            {activeChannelDef && (
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setEngineFilter("all")}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    engineFilter === "all"
                      ? "bg-slate-800 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  All Engines
                </button>
                {activeChannelDef.engines.map((eng) => (
                  <button
                    key={eng.id}
                    type="button"
                    onClick={() => setEngineFilter(eng.id)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      engineFilter === eng.id
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {eng.label}
                  </button>
                ))}
              </div>
            )}

            {/* Inline Project Locations Bar */}
            {locOpen && (
              <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-2.5">
                <form
                  onSubmit={addLocation}
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {selectedPid === 0 && projects.length > 0 && (
                    <select
                      aria-label="Location Project"
                      value={activeAddPid}
                      onChange={(e) => setAddPid(Number(e.target.value))}
                      className="h-7.5 max-w-[150px] rounded-md border border-slate-200 bg-white px-2 text-xs"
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
                    value={newLocLabel}
                    onChange={(e) => setNewLocLabel(e.target.value)}
                    placeholder="Location (e.g. Salt Lake, Kolkata)"
                    className="h-7.5 min-w-[190px] flex-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
                  />
                  <input
                    value={newLocCity}
                    onChange={(e) => setNewLocCity(e.target.value)}
                    placeholder="City (optional)"
                    className="h-7.5 w-36 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={saving || !activeAddPid}
                    className="inline-flex h-7.5 items-center gap-1 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Location
                  </button>
                </form>

                {activeLocations.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {activeLocations.map((loc) => (
                      <span
                        key={loc.id}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        <MapPin
                          className="h-3 w-3 text-emerald-600"
                          aria-hidden="true"
                        />
                        {loc.label}
                        <button
                          type="button"
                          onClick={() => void deleteLocation(loc)}
                          aria-label={`Remove ${loc.label}`}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Search + Status Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative min-w-[180px] flex-1 max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={kwSearch}
                  onChange={(e) => setKwSearch(e.target.value)}
                  placeholder="Search keyword or target URL..."
                  className="h-7.5 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs outline-none focus:border-slate-400 focus:bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ["all", "All"],
                    ["top10", "Top 10"],
                    ["cited", "Cited"],
                    ["drops", "Drops"],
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

            {/* Quick Add Keyword */}
            <form
              onSubmit={addKeyword}
              className="flex flex-wrap items-center gap-1.5"
            >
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
                placeholder="Add keyword or AI prompt..."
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

          {/* Workspace Body */}
          <div className="flex-1 overflow-x-auto">
            {channelTab === "all" ? (
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <tr>
                    <th className="w-8 px-2 py-2"></th>
                    {selectedPid === 0 && <th className="px-2.5 py-2">Site</th>}
                    <th className="px-2.5 py-2">Keyword / Prompt</th>
                    <th className="px-2.5 py-2">Target URL</th>
                    <th className="px-2 py-2">Locs</th>
                    {RANKING_CHANNELS.map((ch) => (
                      <th key={ch.id} className="px-2 py-2">
                        {ch.label}
                      </th>
                    ))}
                    <th className="px-2.5 py-2">Priority</th>
                    <th className="px-2.5 py-2 text-right">Act</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scopedKeywords.length === 0 ? (
                    <tr>
                      <td
                        colSpan={selectedPid === 0 ? 12 : 11}
                        className="px-3 py-10 text-center text-xs text-slate-400"
                      >
                        No keywords found
                      </td>
                    </tr>
                  ) : (
                    scopedKeywords.map((kw) => {
                      const kwSlots = rankingsByKwMap.get(kw.id) ?? [];
                      const rollups = computeChannelRollups(kwSlots);
                      const locCount = (projectLocationsMap.get(kw.projectId) ?? []).length;
                      const expanded = expandedKwIds.includes(kw.id);
                      const fullUrl = resolveDisplayUrl(kw);

                      return (
                        <React.Fragment key={kw.id}>
                          <tr className="hover:bg-slate-50/70">
                            <td className="px-2 py-2 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedKwIds((prev) =>
                                    prev.includes(kw.id)
                                      ? prev.filter((x) => x !== kw.id)
                                      : [...prev, kw.id]
                                  )
                                }
                                aria-label={expanded ? "Collapse matrix" : "Expand matrix"}
                                className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-500 hover:bg-slate-100"
                              >
                                {expanded ? (
                                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </button>
                            </td>

                            {selectedPid === 0 && (
                              <td className="px-2.5 py-2 font-medium text-slate-700">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedPid(kw.projectId);
                                    setAddPid(kw.projectId);
                                  }}
                                  className="max-w-[110px] truncate text-left hover:text-blue-700 hover:underline"
                                >
                                  {kw.projectName}
                                </button>
                              </td>
                            )}

                            <td className="px-2.5 py-2 font-semibold text-slate-900">
                              {kw.keyword}
                            </td>

                            <td className="max-w-[170px] px-2.5 py-2">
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

                            <td className="px-2 py-2 tabular-nums text-[11px] text-slate-500">
                              {locCount + 1}
                            </td>

                            {RANKING_CHANNELS.map((ch) => {
                              const r = rollups[ch.id];
                              const posLabel =
                                r.bestPos !== null
                                  ? `#${r.bestPos}`
                                  : r.citedCount > 0
                                  ? `✓${r.citedCount}`
                                  : "—";
                              const hasData = r.bestPos !== null || r.citedCount > 0;
                              return (
                                <td key={ch.id} className="px-2 py-2 tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setChannelTab(ch.id);
                                      setEngineFilter("all");
                                    }}
                                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                      hasData
                                        ? ch.badgeClass
                                        : "border-slate-200 bg-slate-50 text-slate-400 hover:text-slate-700"
                                    }`}
                                  >
                                    <span>{posLabel}</span>
                                    {r.bestPos !== null && r.citedCount > 0 && (
                                      <span className="text-[10px]">
                                        ✓{r.citedCount}
                                      </span>
                                    )}
                                  </button>
                                </td>
                              );
                            })}

                            <td className="px-2.5 py-2">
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

                            <td className="px-2.5 py-2 text-right">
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

                          {expanded && (
                            <tr className="bg-slate-50/70">
                              <td
                                colSpan={selectedPid === 0 ? 12 : 11}
                                className="space-y-2.5 p-3"
                              >
                                {RANKING_CHANNELS.map((ch) => (
                                  <div key={ch.id} className="space-y-1">
                                    <div className="flex items-center gap-2">
                                      <span
                                        className={`rounded border px-2 py-0.5 text-[10px] font-bold ${ch.badgeClass}`}
                                      >
                                        {ch.label}
                                      </span>
                                    </div>
                                    {renderMatrixTable(kw, ch.id, ch.engines)}
                                  </div>
                                ))}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            ) : viewMode === "matrix" && activeChannelDef ? (
              <div className="space-y-3 p-3">
                {scopedKeywords.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No keywords found
                  </div>
                ) : (
                  scopedKeywords.map((kw) => {
                    const fullUrl = resolveDisplayUrl(kw);
                    return (
                      <div
                        key={kw.id}
                        className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            {selectedPid === 0 && (
                              <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                {kw.projectName}
                              </span>
                            )}
                            <span className="text-xs font-bold text-slate-900">
                              {kw.keyword}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setCopiedUrl(false);
                                setFullUrlModal({ keyword: kw.keyword, url: fullUrl });
                              }}
                              className="max-w-[280px] truncate text-[11px] font-medium text-blue-700 hover:underline"
                            >
                              {kw.targetUrl}
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void togglePriority(kw)}
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                kw.priority === "High"
                                  ? "border border-amber-200 bg-amber-50 text-amber-800"
                                  : "border border-slate-200 bg-white text-slate-600"
                              }`}
                            >
                              {kw.priority}
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteKeyword(kw)}
                              aria-label={`Delete ${kw.keyword}`}
                              className="text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {renderMatrixTable(kw, activeChannelDef.id, activeEngines)}
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Site</th>
                    <th className="px-3 py-2">Keyword</th>
                    <th className="px-3 py-2">Target URL</th>
                    <th className="px-3 py-2">Location</th>
                    <th className="px-3 py-2">Engine</th>
                    <th className="px-3 py-2">Pos</th>
                    <th className="px-3 py-2">Cited</th>
                    <th className="px-3 py-2">Change</th>
                    <th className="px-3 py-2">Best</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {flatEntries.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-3 py-10 text-center text-xs text-slate-400">
                        No tracked entries yet — use Matrix view to enter positions
                      </td>
                    </tr>
                  ) : (
                    flatEntries.map(({ slot, kw, locLabel }) => {
                      const diff =
                        slot.currentPos !== null && slot.previousPos !== null
                          ? slot.previousPos - slot.currentPos
                          : null;
                      return (
                        <tr key={slot.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 text-slate-700">{kw.projectName}</td>
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            {kw.keyword}
                          </td>
                          <td className="max-w-[180px] truncate px-3 py-2 text-slate-500">
                            {kw.targetUrl}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{locLabel}</td>
                          <td className="px-3 py-2 font-medium text-slate-800">
                            {getEngineLabel(slot.channel as RankingChannelId, slot.engine)}
                          </td>
                          <td className="px-3 py-2 font-bold tabular-nums text-slate-900">
                            {slot.currentPos ?? "—"}
                          </td>
                          <td className="px-3 py-2">
                            {slot.cited ? (
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                ✓ Cited
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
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
                          <td className="px-3 py-2 tabular-nums text-slate-600">
                            {slot.bestPos ?? "—"}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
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
          </div>
        </div>
      )}
    </div>
  );
}
