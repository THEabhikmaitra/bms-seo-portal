"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Copy,
  Download,
  ExternalLink,
  FilterX,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { parseBulkRankPasteGrid } from "@/lib/agency-workflows";
import { copyTextToClipboard } from "@/lib/clipboard";
import {
  CHANNEL_MAP,
  compareRankAgainstNext,
  getDefaultEngineForChannel,
  getEngineLabel,
  normalizeRankingChannels,
  RANKING_CHANNELS,
  sortCheckDatesDesc,
  type RankDeltaStatus,
  type RankingChannelId,
} from "@/lib/ranking-channels";
import type {
  RankingDateRow,
  RankingHistoryRow,
  RankingKeywordRow,
  RankingLocationRow,
  RankingProjectRow,
  RankingSlotRow,
} from "@/lib/rankings-data";
import { GoogleBrandIcon } from "./BrandIcons";
import { ModuleHeader } from "./ModuleHeader";

type ChannelTab = "all" | RankingChannelId;
type GlobalFilter = "all" | "improved" | "declined" | "same" | "na" | "top10" | "cited" | "high";
type DateColFilter =
  | "all"
  | "improved"
  | "declined"
  | "same"
  | "na"
  | "top3"
  | "top10"
  | "11_50"
  | "51_plus"
  | "cited";

interface TimelineRow {
  rowKey: string;
  kw: RankingKeywordRow;
  channel: RankingChannelId;
  engine: string;
  locationId: number | null;
  locationLabel: string;
  engineLabel: string;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatShortDate(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const m = Number(parts[1]) - 1;
  return `${monthNames[m] ?? parts[1]} ${Number(parts[2])}`;
}

export function RankingsWorkspace({
  user,
  initialProjects,
  initialLocations,
  initialKeywords,
  initialRankings,
  initialRankDates = [],
  initialHistory = [],
  initialProjectId = 0,
}: {
  user: SessionUser;
  initialProjects: RankingProjectRow[];
  initialLocations: RankingLocationRow[];
  initialKeywords: RankingKeywordRow[];
  initialRankings: RankingSlotRow[];
  initialRankDates?: RankingDateRow[];
  initialHistory?: RankingHistoryRow[];
  initialProjectId?: number;
}) {
  const canExport = user.role === "admin" || Boolean(user.permissions?.canExport);
  const todayIso = useMemo(() => getTodayIso(), []);

  const [projects] = useState<RankingProjectRow[]>(initialProjects);
  const [locations, setLocations] = useState<RankingLocationRow[]>(initialLocations);
  const [keywords, setKeywords] = useState<RankingKeywordRow[]>(initialKeywords);
  const [rankings, setRankings] = useState<RankingSlotRow[]>(initialRankings);
  const [rankDates, setRankDates] = useState<RankingDateRow[]>(initialRankDates);
  const [history, setHistory] = useState<RankingHistoryRow[]>(initialHistory);

  // Site sidebar state
  const [selectedPid, setSelectedPid] = useState<number>(initialProjectId);
  const [projSearch, setProjSearch] = useState("");
  const [projFilter, setProjFilter] = useState<"all" | "tracked" | "drops">("all");
  const [groupFilter, setGroupFilter] = useState<string>("__all__");
  const [tagFilter, setTagFilter] = useState<string>("");

  // Channel / View / Quick filters
  const [channelTab, setChannelTab] = useState<ChannelTab>("all");
  const [engineFilter, setEngineFilter] = useState<string>("all");
  const [locationFilter, setLocationFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"dates" | "matrix">("dates");
  const [kwSearch, setKwSearch] = useState("");
  const [globalFilter, setGlobalFilter] = useState<GlobalFilter>("all");

  // Per-column filters & sorting
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [colFilterSite, setColFilterSite] = useState("");
  const [colFilterKw, setColFilterKw] = useState("");
  const [colFilterUrl, setColFilterUrl] = useState("");
  const [colFilterCh, setColFilterCh] = useState<string>("all");
  const [colFilterLocEng, setColFilterLocEng] = useState("");
  const [colFilterPriority, setColFilterPriority] = useState<string>("all");
  const [colFilterDates, setColFilterDates] = useState<Record<string, DateColFilter>>({});
  const [showColFilters, setShowColFilters] = useState(false);

  // Add Keyword drawer (auto-open when workspace empty so first-time flow is obvious)
  const [addOpen, setAddOpen] = useState(initialKeywords.length === 0);

  // Add Date column popover
  const [dateAddOpen, setDateAddOpen] = useState(false);
  const [newCheckDate, setNewCheckDate] = useState<string>(todayIso);

  // Locations manager toggle
  const [locOpen, setLocOpen] = useState(false);
  const [newLocLabel, setNewLocLabel] = useState("");
  const [newLocCity, setNewLocCity] = useState("");

  // Quick Add keyword state
  const [addPid, setAddPid] = useState<number>(initialProjectId || initialProjects[0]?.id || 0);
  const [newKw, setNewKw] = useState("");
  const [newUrl, setNewUrl] = useState("/");
  const [newPos, setNewPos] = useState("");
  const [newPriority, setNewPriority] = useState<"Normal" | "High">("Normal");
  const [newChannels, setNewChannels] = useState<RankingChannelId[]>(["seo"]);
  const [newEngine, setNewEngine] = useState<string>("google");
  const [newLocationId, setNewLocationId] = useState<string>("0");
  const [newAddDate, setNewAddDate] = useState<string>(todayIso);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState<"keywords" | "grid">("keywords");
  const [bulkText, setBulkText] = useState("");

  // Row selection & Bulk action controls
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [bulkRankDate, setBulkRankDate] = useState<string>(todayIso);
  const [bulkRankPos, setBulkRankPos] = useState<string>("");

  // Inline edit keyword/url
  const [editingKw, setEditingKw] = useState<{
    id: number;
    projectId: number;
    keyword: string;
    targetUrl: string;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [syncingGsc, setSyncingGsc] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [fullUrlModal, setFullUrlModal] = useState<{ keyword: string; url: string } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const activeAddPid = selectedPid || addPid || projects[0]?.id || 0;
  const activeChannelDef = channelTab !== "all" ? CHANNEL_MAP.get(channelTab) ?? null : null;

  function showNotice(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2200);
  }

  function resolveDisplayUrl(kw: RankingKeywordRow): string {
    if (kw.targetUrl.startsWith("http://") || kw.targetUrl.startsWith("https://")) {
      return kw.targetUrl;
    }
    const cleanPath = kw.targetUrl.startsWith("/") ? kw.targetUrl : `/${kw.targetUrl}`;
    return kw.projectDomain ? `https://${kw.projectDomain}${cleanPath}` : cleanPath;
  }

  // Group / tag lists for left sidebar
  const groupsList = useMemo(() => {
    const s = new Set<string>();
    for (const p of projects) if (p.groupName) s.add(p.groupName);
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [projects]);

  const tagsList = useMemo(() => {
    const s = new Set<string>();
    for (const p of projects) for (const t of p.tags) s.add(t);
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = projSearch.trim().toLowerCase();
    return projects.filter((p) => {
      if (projFilter === "tracked" && p.kwCount === 0) return false;
      if (projFilter === "drops" && p.droppedCount === 0) return false;
      if (groupFilter === "__ungrouped__" && p.groupName) return false;
      if (groupFilter !== "__all__" && groupFilter !== "__ungrouped__" && p.groupName !== groupFilter) {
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

  const projectLocationsMap = useMemo(() => {
    const map = new Map<number, RankingLocationRow[]>();
    for (const loc of locations) {
      const list = map.get(loc.projectId) ?? [];
      list.push(loc);
      map.set(loc.projectId, list);
    }
    return map;
  }, [locations]);

  const locationLabelMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const loc of locations) map.set(loc.id, loc.label);
    return map;
  }, [locations]);

  const activeLocations = projectLocationsMap.get(activeAddPid) ?? [];

  const historyLookupMap = useMemo(() => {
    const map = new Map<string, RankingHistoryRow>();
    for (const h of history) {
      map.set(
        `${h.keywordId}:${h.locationId ?? 0}:${h.channel}:${h.engine}:${h.checkDate}`,
        h
      );
    }
    return map;
  }, [history]);

  const slotLookupMap = useMemo(() => {
    const map = new Map<string, RankingSlotRow>();
    for (const r of rankings) {
      map.set(`${r.keywordId}:${r.locationId ?? 0}:${r.channel}:${r.engine}`, r);
    }
    return map;
  }, [rankings]);

  // Active date columns (sorted newest -> oldest left -> right)
  const dateColumns = useMemo(() => {
    const pool: string[] = [];
    for (const d of rankDates) {
      if (!selectedPid || d.projectId === null || d.projectId === selectedPid) {
        pool.push(d.checkDate);
      }
    }
    for (const h of history) {
      if (!selectedPid || h.projectId === selectedPid) {
        pool.push(h.checkDate);
      }
    }
    const sorted = sortCheckDatesDesc(pool);
    return sorted.length > 0 ? sorted : [todayIso];
  }, [rankDates, history, selectedPid, todayIso]);

  const activeEngines = useMemo(() => {
    if (!activeChannelDef) return [];
    if (engineFilter === "all") return activeChannelDef.engines;
    return activeChannelDef.engines.filter((e) => e.id === engineFilter);
  }, [activeChannelDef, engineFilter]);

  // Build logical TimelineRows from keywords × marked channels × locations × engines
  const timelineRows = useMemo(() => {
    const baseKws = selectedPid
      ? keywords.filter((k) => k.projectId === selectedPid)
      : keywords;

    const historySlotsByKw = new Map<number, Set<string>>();
    for (const h of history) {
      const set = historySlotsByKw.get(h.keywordId) ?? new Set<string>();
      set.add(`${h.locationId ?? 0}:${h.channel}:${h.engine}`);
      historySlotsByKw.set(h.keywordId, set);
    }
    for (const s of rankings) {
      const set = historySlotsByKw.get(s.keywordId) ?? new Set<string>();
      set.add(`${s.locationId ?? 0}:${s.channel}:${s.engine}`);
      historySlotsByKw.set(s.keywordId, set);
    }

    const rows: TimelineRow[] = [];
    const seen = new Set<string>();

    const pushRow = (
      kw: RankingKeywordRow,
      ch: RankingChannelId,
      engine: string,
      locationId: number | null
    ) => {
      const key = `${kw.id}:${locationId ?? 0}:${ch}:${engine}`;
      if (seen.has(key)) return;
      seen.add(key);
      rows.push({
        rowKey: key,
        kw,
        channel: ch,
        engine,
        locationId,
        locationLabel:
          locationId === null
            ? `National (${kw.country})`
            : locationLabelMap.get(locationId) ?? `#${locationId}`,
        engineLabel: getEngineLabel(ch, engine),
      });
    };

    for (const kw of baseKws) {
      const kwChs = normalizeRankingChannels(kw.channels);
      const projLocs = projectLocationsMap.get(kw.projectId) ?? [];
      const existingSlots = historySlotsByKw.get(kw.id);

      if (channelTab === "all") {
        // Show 1 primary row per marked channel (+ any extra location/engine slots that already hold data)
        const trackedChannels = new Set<RankingChannelId>(kwChs);
        if (existingSlots) {
          for (const slotKey of existingSlots) {
            const [locRaw, chRaw, eng] = slotKey.split(":");
            const ch = chRaw as RankingChannelId;
            if (CHANNEL_MAP.has(ch)) {
              trackedChannels.add(ch);
              const locId = Number(locRaw) > 0 ? Number(locRaw) : null;
              pushRow(kw, ch, eng, locId);
            }
          }
        }
        for (const ch of trackedChannels) {
          const defEng = getDefaultEngineForChannel(ch);
          const alreadyHasForChannel = Array.from(seen).some((k) =>
            k.startsWith(`${kw.id}:`) && k.includes(`:${ch}:`)
          );
          if (!alreadyHasForChannel) {
            pushRow(kw, ch, defEng, null);
          }
        }
      } else {
        const ch = channelTab;
        const slotMatchesChannel =
          existingSlots &&
          Array.from(existingSlots).some((s) => s.includes(`:${ch}:`));
        if (!kwChs.includes(ch) && !slotMatchesChannel) continue;

        const targetEngines =
          engineFilter !== "all"
            ? [engineFilter]
            : activeChannelDef
            ? [activeChannelDef.engines[0].id]
            : [getDefaultEngineForChannel(ch)];

        const targetLocIds: Array<number | null> =
          locationFilter === "national"
            ? [null]
            : locationFilter !== "all"
            ? [Number(locationFilter)]
            : [null, ...projLocs.map((l) => l.id)];

        for (const locId of targetLocIds) {
          for (const eng of targetEngines) {
            pushRow(kw, ch, eng, locId);
          }
        }

        // Include any extra engine data slots when All Engines is active
        if (engineFilter === "all" && existingSlots) {
          for (const slotKey of existingSlots) {
            const [locRaw, chRaw, eng] = slotKey.split(":");
            if (chRaw !== ch) continue;
            const locId = Number(locRaw) > 0 ? Number(locRaw) : null;
            if (locationFilter === "national" && locId !== null) continue;
            if (
              locationFilter !== "all" &&
              locationFilter !== "national" &&
              locId !== Number(locationFilter)
            ) {
              continue;
            }
            pushRow(kw, ch, eng, locId);
          }
        }
      }
    }

    return rows;
  }, [
    keywords,
    history,
    rankings,
    selectedPid,
    channelTab,
    engineFilter,
    locationFilter,
    activeChannelDef,
    projectLocationsMap,
    locationLabelMap,
  ]);

  function getCell(row: TimelineRow, dateStr: string): RankingHistoryRow | undefined {
    return historyLookupMap.get(`${row.rowKey}:${dateStr}`);
  }

  function getCellCompare(row: TimelineRow, dateIndex: number) {
    const currDate = dateColumns[dateIndex];
    const nextDate = dateIndex + 1 < dateColumns.length ? dateColumns[dateIndex + 1] : null;
    const currCell = getCell(row, currDate);
    const nextCell = nextDate ? getCell(row, nextDate) : undefined;
    const cmp = compareRankAgainstNext(currCell?.pos ?? null, nextCell?.pos ?? null);
    return {
      cell: currCell,
      pos: currCell?.pos ?? null,
      cited: currCell?.cited ?? false,
      status: cmp.status,
      delta: cmp.delta,
    };
  }

  // Filter & Sort TimelineRows across ALL columns
  const filteredSortedRows = useMemo(() => {
    const q = kwSearch.trim().toLowerCase();
    const fSite = colFilterSite.trim().toLowerCase();
    const fKw = colFilterKw.trim().toLowerCase();
    const fUrl = colFilterUrl.trim().toLowerCase();
    const fLocEng = colFilterLocEng.trim().toLowerCase();

    const filtered = timelineRows.filter((row) => {
      const latest = getCellCompare(row, 0);

      if (globalFilter === "high" && row.kw.priority !== "High") return false;
      if (globalFilter === "improved" && latest.status !== "improved") return false;
      if (globalFilter === "declined" && latest.status !== "declined") return false;
      if (globalFilter === "same" && latest.status !== "same") return false;
      if (globalFilter === "na" && latest.pos !== null) return false;
      if (globalFilter === "top10" && (latest.pos === null || latest.pos > 10)) return false;
      if (globalFilter === "cited" && !latest.cited) return false;

      if (q) {
        const hit =
          row.kw.keyword.toLowerCase().includes(q) ||
          row.kw.targetUrl.toLowerCase().includes(q) ||
          row.kw.projectName.toLowerCase().includes(q) ||
          row.locationLabel.toLowerCase().includes(q) ||
          row.engineLabel.toLowerCase().includes(q);
        if (!hit) return false;
      }

      if (fSite && !row.kw.projectName.toLowerCase().includes(fSite)) return false;
      if (fKw && !row.kw.keyword.toLowerCase().includes(fKw)) return false;
      if (fUrl && !row.kw.targetUrl.toLowerCase().includes(fUrl)) return false;
      if (colFilterCh !== "all" && row.channel !== colFilterCh) return false;
      if (colFilterPriority !== "all" && row.kw.priority !== colFilterPriority) return false;
      if (
        fLocEng &&
        !`${row.locationLabel} ${row.engineLabel}`.toLowerCase().includes(fLocEng)
      ) {
        return false;
      }

      // Per-date column filters
      for (let i = 0; i < dateColumns.length; i++) {
        const dStr = dateColumns[i];
        const df = colFilterDates[dStr];
        if (!df || df === "all") continue;
        const c = getCellCompare(row, i);
        if (df === "improved" && c.status !== "improved") return false;
        if (df === "declined" && c.status !== "declined") return false;
        if (df === "same" && c.status !== "same") return false;
        if (df === "na" && c.pos !== null) return false;
        if (df === "top3" && (c.pos === null || c.pos > 3)) return false;
        if (df === "top10" && (c.pos === null || c.pos > 10)) return false;
        if (df === "11_50" && (c.pos === null || c.pos < 11 || c.pos > 50)) return false;
        if (df === "51_plus" && (c.pos === null || c.pos < 51)) return false;
        if (df === "cited" && !c.cited) return false;
      }

      return true;
    });

    if (!sortCol) return filtered;

    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortCol === "site") return a.kw.projectName.localeCompare(b.kw.projectName) * dir;
      if (sortCol === "keyword") return a.kw.keyword.localeCompare(b.kw.keyword) * dir;
      if (sortCol === "url") return a.kw.targetUrl.localeCompare(b.kw.targetUrl) * dir;
      if (sortCol === "channels") {
        return a.kw.channels.join(",").localeCompare(b.kw.channels.join(",")) * dir;
      }
      if (sortCol === "locEng") {
        return `${a.locationLabel} ${a.engineLabel}`.localeCompare(`${b.locationLabel} ${b.engineLabel}`) * dir;
      }
      if (sortCol === "priority") {
        return a.kw.priority.localeCompare(b.kw.priority) * dir;
      }
      if (sortCol.startsWith("date:")) {
        const dStr = sortCol.slice(5);
        const pa = getCell(a, dStr)?.pos;
        const pb = getCell(b, dStr)?.pos;
        const va = pa ?? (sortDir === "asc" ? 9999 : -1);
        const vb = pb ?? (sortDir === "asc" ? 9999 : -1);
        return (va - vb) * dir;
      }
      return 0;
    });
  }, [
    timelineRows,
    dateColumns,
    historyLookupMap,
    globalFilter,
    kwSearch,
    colFilterSite,
    colFilterKw,
    colFilterUrl,
    colFilterCh,
    colFilterLocEng,
    colFilterPriority,
    colFilterDates,
    sortCol,
    sortDir,
  ]);

  const stats = useMemo(() => {
    let mapTop3 = 0;
    let seoTop10 = 0;
    let aiCited = 0;
    let improved = 0;
    let declined = 0;
    const kwSet = new Set<number>();
    for (const r of timelineRows) {
      kwSet.add(r.kw.id);
      const latest = getCellCompare(r, 0);
      if (r.channel === "map" && latest.pos !== null && latest.pos <= 3) mapTop3 += 1;
      if (r.channel === "seo" && latest.pos !== null && latest.pos <= 10) seoTop10 += 1;
      if ((r.channel === "aeo" || r.channel === "geo" || r.channel === "aao") && latest.cited) {
        aiCited += 1;
      }
      if (latest.status === "improved") improved += 1;
      if (latest.status === "declined") declined += 1;
    }
    return { total: kwSet.size, mapTop3, seoTop10, aiCited, improved, declined };
  }, [timelineRows, dateColumns, historyLookupMap]);

  function toggleSort(col: string) {
    if (sortCol !== col) {
      setSortCol(col);
      setSortDir("asc");
    } else if (sortDir === "asc") {
      setSortDir("desc");
    } else {
      setSortCol(null);
    }
  }

  function renderSortIcon(col: string) {
    if (sortCol !== col) {
      return <ArrowUpDown className="h-3 w-3 opacity-35" aria-hidden="true" />;
    }
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-blue-600" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3 w-3 text-blue-600" aria-hidden="true" />
    );
  }

  const hasAnyColumnFilter = Boolean(
    colFilterSite ||
      colFilterKw ||
      colFilterUrl ||
      colFilterCh !== "all" ||
      colFilterLocEng ||
      colFilterPriority !== "all" ||
      Object.values(colFilterDates).some((v) => v && v !== "all")
  );

  function clearAllColumnFilters() {
    setColFilterSite("");
    setColFilterKw("");
    setColFilterUrl("");
    setColFilterCh("all");
    setColFilterLocEng("");
    setColFilterPriority("all");
    setColFilterDates({});
    setSortCol(null);
  }

  function switchChannelTab(next: ChannelTab) {
    setChannelTab(next);
    setEngineFilter("all");
    if (next !== "all") {
      setNewChannels([next]);
      setNewEngine(getDefaultEngineForChannel(next));
    }
  }

  function toggleNewChannel(ch: RankingChannelId) {
    setNewChannels((prev) => {
      const next = prev.includes(ch)
        ? prev.length > 1
          ? prev.filter((c) => c !== ch)
          : prev
        : normalizeRankingChannels([...prev, ch]);
      const allowedEngines = next.flatMap((cid) => CHANNEL_MAP.get(cid)?.engines.map((e) => e.id) ?? []);
      if (!allowedEngines.includes(newEngine) && next[0]) {
        setNewEngine(getDefaultEngineForChannel(next[0]));
      }
      return next;
    });
  }

  const CHANNEL_HINT: Record<ChannelTab, string> = {
    all: "Tracking all search, maps & AI engines",
    map: "Google Maps & Apple Maps local pack",
    seo: "Google, Bing, DuckDuckGo & Yahoo organic",
    aeo: "AI Overview, Featured Snippets, Copilot & Voice",
    geo: "ChatGPT, Perplexity, Gemini, Claude, Grok & Meta AI",
    aao: "ChatGPT Operator, Perplexity/Gemini/Claude Agents & Siri/Alexa",
  };

  // API Mutations
  async function addCheckDateColumn(e: React.FormEvent) {
    e.preventDefault();
    if (!newCheckDate || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/modules/rankings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_check_date",
          projectId: selectedPid > 0 ? selectedPid : null,
          checkDate: newCheckDate,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { rankDate?: RankingDateRow };
        if (data.rankDate) {
          setRankDates((prev) =>
            prev.some(
              (d) =>
                d.checkDate === data.rankDate!.checkDate &&
                d.projectId === data.rankDate!.projectId
            )
              ? prev
              : [data.rankDate!, ...prev]
          );
          setBulkRankDate(data.rankDate.checkDate);
        }
        setDateAddOpen(false);
        showNotice(`Date ${newCheckDate} added`);
      }
    } finally {
      setSaving(false);
    }
  }

  async function deleteCheckDateColumn(checkDate: string) {
    const res = await fetch("/api/modules/rankings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "delete_check_date",
        projectId: selectedPid > 0 ? selectedPid : null,
        checkDate,
      }),
    });
    if (res.ok) {
      setRankDates((prev) =>
        prev.filter((d) =>
          selectedPid > 0
            ? !(d.checkDate === checkDate && (d.projectId === selectedPid || d.projectId === null))
            : d.checkDate !== checkDate
        )
      );
      setHistory((prev) =>
        prev.filter((h) =>
          selectedPid > 0
            ? !(h.checkDate === checkDate && h.projectId === selectedPid)
            : h.checkDate !== checkDate
        )
      );
      showNotice(`Removed ${checkDate}`);
    }
  }

  async function upsertHistoryCell(params: {
    row: TimelineRow;
    checkDate: string;
    pos?: number | null;
    cited?: boolean;
  }) {
    const res = await fetch("/api/modules/rankings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "upsert_history_rank",
        keywordId: params.row.kw.id,
        projectId: params.row.kw.projectId,
        locationId: params.row.locationId,
        channel: params.row.channel,
        engine: params.row.engine,
        checkDate: params.checkDate,
        ...(params.pos !== undefined ? { pos: params.pos } : {}),
        ...(params.cited !== undefined ? { cited: params.cited } : {}),
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        historyRow?: RankingHistoryRow;
        ranking?: RankingSlotRow;
      };
      if (data.historyRow) {
        const savedH = data.historyRow;
        setHistory((prev) => {
          const exists = prev.some((h) => h.id === savedH.id);
          return exists
            ? prev.map((h) => (h.id === savedH.id ? savedH : h))
            : [...prev, savedH];
        });
      }
      if (data.ranking) {
        const savedR = data.ranking;
        setRankings((prev) => {
          const exists = prev.some((r) => r.id === savedR.id);
          return exists
            ? prev.map((r) => (r.id === savedR.id ? savedR : r))
            : [...prev, savedR];
        });
      }
      showNotice("Saved");
    }
  }

  async function toggleKeywordChannel(kw: RankingKeywordRow, ch: RankingChannelId) {
    const cur = normalizeRankingChannels(kw.channels);
    const next = cur.includes(ch)
      ? cur.length > 1
        ? cur.filter((c) => c !== ch)
        : cur
      : normalizeRankingChannels([...cur, ch]);
    if (next.length === cur.length && next.every((v, i) => v === cur[i])) {
      showNotice("Keep at least 1 channel");
      return;
    }

    const res = await fetch("/api/modules/rankings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_keyword",
        id: kw.id,
        projectId: kw.projectId,
        channels: next,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { keyword: RankingKeywordRow };
      setKeywords((prev) => prev.map((k) => (k.id === kw.id ? data.keyword : k)));
    }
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
      const data = (await res.json()) as { location?: RankingLocationRow; error?: string };
      if (res.ok && data.location) {
        setLocations((prev) =>
          prev.some((l) => l.id === data.location!.id) ? prev : [...prev, data.location!]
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
      body: JSON.stringify({ action: "delete_location", id: loc.id, projectId: loc.projectId }),
    });
    if (res.ok) {
      setLocations((prev) => prev.filter((l) => l.id !== loc.id));
      setRankings((prev) => prev.filter((r) => r.locationId !== loc.id));
      setHistory((prev) => prev.filter((h) => h.locationId !== loc.id));
    }
  }

  async function addKeyword(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAddPid || !newKw.trim() || saving) return;
    setSaving(true);
    try {
      const proj = projects.find((p) => p.id === activeAddPid);
      const primaryCh = newChannels[0] ?? "seo";
      const targetEngine =
        CHANNEL_MAP.get(primaryCh)?.engines.some((eng) => eng.id === newEngine)
          ? newEngine
          : getDefaultEngineForChannel(primaryCh);
      const locId = Number(newLocationId) > 0 ? Number(newLocationId) : null;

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
          channels: newChannels,
          channel: primaryCh,
          engine: targetEngine,
          locationId: locId,
          checkDate: newAddDate || todayIso,
          priority: newPriority,
        }),
      });
      const data = (await res.json()) as {
        keyword?: RankingKeywordRow;
        ranking?: RankingSlotRow | null;
        historyRow?: RankingHistoryRow | null;
        checkDate?: string | null;
        error?: string;
      };
      if (res.ok && data.keyword) {
        setKeywords((prev) => [data.keyword!, ...prev]);
        if (data.ranking) setRankings((prev) => [...prev, data.ranking!]);
        if (data.historyRow) setHistory((prev) => [...prev, data.historyRow!]);
        if (data.checkDate) {
          setRankDates((prev) =>
            prev.some((d) => d.checkDate === data.checkDate)
              ? prev
              : [{ id: Date.now(), projectId: activeAddPid, checkDate: data.checkDate! }, ...prev]
          );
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
      if (bulkMode === "grid") {
        const grid = parseBulkRankPasteGrid(bulkText);
        if (grid.length === 0) {
          showNotice("Paste numbers from Excel (tabs/commas per date column)");
          return;
        }
        const targetRows =
          selectedRows.length > 0
            ? selectedRows
            : filteredSortedRows.filter((r) => r.kw.projectId === activeAddPid);
        const rowsPayload = grid
          .map((vals, rIdx) => {
            const target = targetRows[rIdx];
            if (!target) return null;
            const cells = vals
              .map((pos, cIdx) => {
                const dStr = dateColumns[cIdx];
                if (!dStr) return null;
                return { checkDate: dStr, pos };
              })
              .filter((c): c is { checkDate: string; pos: number | null } => c !== null);
            if (cells.length === 0) return null;
            return {
              keywordId: target.kw.id,
              locationId: target.locationId,
              channel: target.channel,
              engine: target.engine,
              cells,
            };
          })
          .filter((r): r is NonNullable<typeof r> => r !== null);
        if (rowsPayload.length === 0) {
          showNotice("No matching rows/dates to update");
          return;
        }
        const res = await fetch("/api/modules/rankings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "bulk_paste_grid",
            projectId: targetRows[0].kw.projectId,
            rows: rowsPayload,
          }),
        });
        const data = (await res.json()) as {
          historyRows?: RankingHistoryRow[];
          rankingRows?: RankingSlotRow[];
          error?: string;
        };
        if (res.ok) {
          if (data.historyRows) {
            const incoming = new Map(data.historyRows.map((h) => [h.id, h]));
            setHistory((prev) => [
              ...prev.filter((h) => !incoming.has(h.id)),
              ...data.historyRows!,
            ]);
          }
          if (data.rankingRows) {
            const incoming = new Map(data.rankingRows.map((r) => [r.id, r]));
            setRankings((prev) => [
              ...prev.filter((r) => !incoming.has(r.id)),
              ...data.rankingRows!,
            ]);
          }
          setBulkText("");
          setBulkOpen(false);
          showNotice(`Updated ${rowsPayload.length} rows`);
        } else if (data.error) {
          showNotice(data.error);
        }
        return;
      }

      const proj = projects.find((p) => p.id === activeAddPid);
      const primaryCh = newChannels[0] ?? "seo";
      const targetEngine =
        CHANNEL_MAP.get(primaryCh)?.engines.some((eng) => eng.id === newEngine)
          ? newEngine
          : getDefaultEngineForChannel(primaryCh);
      const locId = Number(newLocationId) > 0 ? Number(newLocationId) : null;

      const res = await fetch("/api/modules/rankings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_keywords",
          projectId: activeAddPid,
          rawLines: bulkText,
          country: proj?.country || "US",
          channels: newChannels,
          channel: primaryCh,
          engine: targetEngine,
          locationId: locId,
          checkDate: newAddDate || todayIso,
        }),
      });
      const data = (await res.json()) as {
        keywords?: RankingKeywordRow[];
        rankings?: RankingSlotRow[];
        historyRows?: RankingHistoryRow[];
        checkDate?: string;
        error?: string;
      };
      if (res.ok && data.keywords) {
        setKeywords((prev) => [...data.keywords!, ...prev]);
        if (data.rankings?.length) setRankings((prev) => [...prev, ...data.rankings!]);
        if (data.historyRows?.length) setHistory((prev) => [...prev, ...data.historyRows!]);
        if (data.checkDate) {
          setRankDates((prev) =>
            prev.some((d) => d.checkDate === data.checkDate)
              ? prev
              : [{ id: Date.now(), projectId: activeAddPid, checkDate: data.checkDate! }, ...prev]
          );
        }
        setBulkText("");
        setBulkOpen(false);
        showNotice(`Imported ${data.keywords.length}`);
      } else if (data.error) {
        showNotice(data.error);
      }
    } finally {
      setSaving(false);
    }
  }

  async function saveInlineKwEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingKw || !editingKw.keyword.trim() || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/modules/rankings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_keyword",
          id: editingKw.id,
          projectId: editingKw.projectId,
          keyword: editingKw.keyword.trim(),
          targetUrl: editingKw.targetUrl.trim() || "/",
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { keyword: RankingKeywordRow };
        setKeywords((prev) => prev.map((k) => (k.id === editingKw.id ? data.keyword : k)));
        setEditingKw(null);
        showNotice("Updated");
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
      setKeywords((prev) => prev.map((k) => (k.id === kw.id ? data.keyword : k)));
    }
  }

  async function deleteKeyword(kw: RankingKeywordRow) {
    const res = await fetch("/api/modules/rankings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_keyword", id: kw.id, projectId: kw.projectId }),
    });
    if (res.ok) {
      setKeywords((prev) => prev.filter((k) => k.id !== kw.id));
      setRankings((prev) => prev.filter((r) => r.keywordId !== kw.id));
      setHistory((prev) => prev.filter((h) => h.keywordId !== kw.id));
    }
  }

  // Selection & Bulk Actions
  const selectedRowSet = useMemo(() => new Set(selectedRowKeys), [selectedRowKeys]);
  const selectedRows = useMemo(
    () => filteredSortedRows.filter((r) => selectedRowSet.has(r.rowKey)),
    [filteredSortedRows, selectedRowSet]
  );
  const selectedKeywordIds = useMemo(
    () => Array.from(new Set(selectedRows.map((r) => r.kw.id))),
    [selectedRows]
  );

  function toggleSelectAllFiltered() {
    if (selectedRows.length === filteredSortedRows.length && filteredSortedRows.length > 0) {
      setSelectedRowKeys([]);
    } else {
      setSelectedRowKeys(filteredSortedRows.map((r) => r.rowKey));
    }
  }

  async function bulkAddChannel(ch: RankingChannelId) {
    if (selectedKeywordIds.length === 0 || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/modules/rankings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_update_channels",
          keywordIds: selectedKeywordIds,
          channels: [ch],
          mode: "add",
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          updatedKeywords: Array<{ id: number; channels: RankingChannelId[] }>;
        };
        const updMap = new Map(data.updatedKeywords.map((u) => [u.id, u.channels]));
        setKeywords((prev) =>
          prev.map((k) => (updMap.has(k.id) ? { ...k, channels: updMap.get(k.id)! } : k))
        );
        showNotice(`Marked ${ch.toUpperCase()} on ${selectedKeywordIds.length} KW`);
      }
    } finally {
      setSaving(false);
    }
  }

  async function bulkApplyDateRank(e: React.FormEvent) {
    e.preventDefault();
    if (selectedRows.length === 0 || saving) return;
    const raw = bulkRankPos.trim();
    const pos = raw === "" ? null : Number(raw);
    if (pos !== null && (!Number.isInteger(pos) || pos < 1 || pos > 200)) return;
    setSaving(true);
    try {
      const res = await fetch("/api/modules/rankings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_set_date_rank",
          checkDate: bulkRankDate || dateColumns[0] || todayIso,
          pos,
          items: selectedRows.map((r) => ({
            keywordId: r.kw.id,
            projectId: r.kw.projectId,
            locationId: r.locationId,
            channel: r.channel,
            engine: r.engine,
          })),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          historyRows: RankingHistoryRow[];
          rankingRows: RankingSlotRow[];
        };
        setHistory((prev) => {
          const map = new Map(prev.map((h) => [h.id, h]));
          for (const h of data.historyRows) map.set(h.id, h);
          return Array.from(map.values());
        });
        setRankings((prev) => {
          const map = new Map(prev.map((r) => [r.id, r]));
          for (const r of data.rankingRows) map.set(r.id, r);
          return Array.from(map.values());
        });
        setBulkRankPos("");
        showNotice(`Updated ${selectedRows.length} rows`);
      }
    } finally {
      setSaving(false);
    }
  }

  async function bulkDeleteSelected() {
    if (selectedKeywordIds.length === 0 || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/modules/rankings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_delete_keywords",
          keywordIds: selectedKeywordIds,
        }),
      });
      if (res.ok) {
        const dropSet = new Set(selectedKeywordIds);
        setKeywords((prev) => prev.filter((k) => !dropSet.has(k.id)));
        setRankings((prev) => prev.filter((r) => !dropSet.has(r.keywordId)));
        setHistory((prev) => prev.filter((h) => !dropSet.has(h.keywordId)));
        setSelectedRowKeys([]);
        showNotice(`Deleted ${selectedKeywordIds.length} KW`);
      }
    } finally {
      setSaving(false);
    }
  }

  async function exportRows(format: "csv" | "xlsx") {
    if (!canExport || exporting) return;
    const rowsToExport = selectedRows.length > 0 ? selectedRows : filteredSortedRows;
    if (rowsToExport.length === 0) {
      showNotice("Nothing to export");
      return;
    }
    setExporting(true);
    try {
      const payload = {
        format,
        dates: dateColumns,
        rows: rowsToExport.map((r) => {
          const latest = getCellCompare(r, 0);
          return {
            site: r.kw.projectName,
            keyword: r.kw.keyword,
            targetUrl: resolveDisplayUrl(r.kw),
            channels: r.kw.channels.map((c) => c.toUpperCase()).join(", "),
            location: r.locationLabel,
            engine: r.engineLabel,
            priority: r.kw.priority,
            latestStatus:
              latest.status === "improved"
                ? `Improved (+${latest.delta})`
                : latest.status === "declined"
                ? `Declined (-${latest.delta})`
                : latest.status === "same"
                ? "Same"
                : "NA",
            positions: dateColumns.map((dStr) => {
              const c = getCell(r, dStr);
              if (c?.pos !== null && c?.pos !== undefined) {
                return c.cited ? `${c.pos} (Cited)` : String(c.pos);
              }
              return c?.cited ? "Cited" : "NA";
            }),
          };
        }),
      };
      const res = await fetch("/api/modules/rankings/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        showNotice(err.error || "Export failed");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bms-rankings-${todayIso}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showNotice(`Exported ${rowsToExport.length} rows (${format.toUpperCase()})`);
    } finally {
      setExporting(false);
    }
  }

  async function syncFromGsc() {
    if (!activeAddPid || syncingGsc) return;
    setSyncingGsc(true);
    try {
      const res = await fetch("/api/modules/rankings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sync_gsc",
          projectId: activeAddPid,
          rowLimit: 30,
        }),
      });
      const body = (await res.json()) as {
        syncedCount?: number;
        matchedSiteUrl?: string;
        workspace?: {
          projects: RankingProjectRow[];
          locations: RankingLocationRow[];
          rankDates: RankingDateRow[];
          keywords: RankingKeywordRow[];
          rankings: RankingSlotRow[];
          history: RankingHistoryRow[];
        };
        error?: string;
      };
      if (!res.ok) {
        showNotice(body.error || "GSC sync failed");
        return;
      }
      if (body.workspace) {
        setLocations(body.workspace.locations);
        setRankDates(body.workspace.rankDates);
        setKeywords(body.workspace.keywords);
        setRankings(body.workspace.rankings);
        setHistory(body.workspace.history);
      }
      showNotice(`Synced ${body.syncedCount ?? 0} GSC queries (${body.matchedSiteUrl || "live"}) ✓`);
    } finally {
      setSyncingGsc(false);
    }
  }

  // Matrix view fallback helper
  const matrixKeywords = useMemo(() => {
    const base = selectedPid ? keywords.filter((k) => k.projectId === selectedPid) : keywords;
    if (channelTab === "all") return base;
    return base.filter((k) => normalizeRankingChannels(k.channels).includes(channelTab));
  }, [keywords, selectedPid, channelTab]);

  async function upsertMatrixSlot(params: {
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
        ...(params.currentPos !== undefined ? { currentPos: params.currentPos } : {}),
        ...(params.cited !== undefined ? { cited: params.cited } : {}),
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        ranking?: RankingSlotRow;
        historyRow?: RankingHistoryRow;
      };
      if (data.ranking) {
        const saved = data.ranking;
        setRankings((prev) =>
          prev.some((r) => r.id === saved.id)
            ? prev.map((r) => (r.id === saved.id ? saved : r))
            : [...prev, saved]
        );
      }
      if (data.historyRow) {
        const savedH = data.historyRow;
        setHistory((prev) =>
          prev.some((h) => h.id === savedH.id)
            ? prev.map((h) => (h.id === savedH.id ? savedH : h))
            : [...prev, savedH]
        );
      }
      showNotice("Saved");
    }
  }

  function renderStatusCellClass(status: RankDeltaStatus, pos: number | null): string {
    if (pos === null) return "border-slate-200 bg-slate-50/70 text-slate-400";
    if (status === "improved") return "border-emerald-300 bg-emerald-50 text-emerald-800";
    if (status === "declined") return "border-rose-300 bg-rose-50 text-rose-800";
    if (status === "same") return "border-sky-300 bg-sky-50 text-sky-800";
    return "border-slate-200 bg-white text-slate-800";
  }

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Rankings"
        badgeClassName="border-emerald-200 bg-emerald-50 text-emerald-700"
        rightSlot={
          <div className="flex flex-wrap items-center gap-1.5">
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
            {stats.improved > 0 && (
              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold tabular-nums text-emerald-700">
                ▲ {stats.improved}
              </span>
            )}
            {stats.declined > 0 && (
              <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold tabular-nums text-rose-700">
                ▼ {stats.declined}
              </span>
            )}
          </div>
        }
      />

      <main className="mx-auto grid w-full max-w-[1680px] flex-1 grid-cols-1 gap-2.5 p-2.5 lg:grid-cols-12">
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
              onClick={() => {
                setSelectedPid(0);
                setLocationFilter("all");
              }}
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
                    setLocationFilter("all");
                  }}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs ${
                    active ? "bg-emerald-50/80" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-900">{p.name}</div>
                    <div className="truncate text-[11px] text-slate-500">{p.domain}</div>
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

        {/* Right: Multi-Channel Date-Comparison Workspace */}
        <section className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white lg:col-span-9">
          {/* Toolbar */}
          <div className="space-y-2 border-b border-slate-100 p-3">
            {/* Channel Tabs + View + Locations + Export */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => switchChannelTab("all")}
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
                      onClick={() => switchChannelTab(ch.id)}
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
                <span className="hidden text-[11px] text-slate-500 xl:inline">
                  {CHANNEL_HINT[channelTab]}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setViewMode("dates")}
                    className={`rounded px-2 py-0.5 ${
                      viewMode === "dates"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500"
                    }`}
                  >
                    Timeline
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (channelTab === "all") switchChannelTab("seo");
                      setViewMode("matrix");
                    }}
                    title="Compare all locations and engines side by side"
                    className={`rounded px-2 py-0.5 ${
                      viewMode === "matrix" && channelTab !== "all"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500"
                    }`}
                  >
                    Matrix
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setAddOpen((v) => !v)}
                  className={`inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold ${
                    addOpen
                      ? "bg-slate-900 text-white"
                      : "bg-slate-900 text-white hover:bg-slate-800"
                  }`}
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  Add Keyword
                </button>

                <button
                  type="button"
                  onClick={() => setBulkOpen((v) => !v)}
                  className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-semibold ${
                    bulkOpen
                      ? "border-blue-300 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Bulk / Excel
                </button>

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

                <button
                  type="button"
                  disabled={syncingGsc || !activeAddPid}
                  onClick={() => void syncFromGsc()}
                  title="Sync 28d Google Search Console queries & ranks"
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                >
                  {syncingGsc ? (
                    <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <GoogleBrandIcon className="h-3 w-3" />
                  )}
                  {syncingGsc ? "Syncing..." : "GSC Sync"}
                </button>

                {canExport && (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={exporting}
                      onClick={() => void exportRows("csv")}
                      title={
                        selectedRows.length > 0
                          ? `Export ${selectedRows.length} selected as CSV`
                          : "Export filtered rows as CSV"
                      }
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      CSV
                    </button>
                    <button
                      type="button"
                      disabled={exporting}
                      onClick={() => void exportRows("xlsx")}
                      title={
                        selectedRows.length > 0
                          ? `Export ${selectedRows.length} selected as Excel`
                          : "Export filtered rows as Excel"
                      }
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      Excel
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Channel Engine & Location strip when inside specific channel */}
            {activeChannelDef && (
              <div className="flex flex-wrap items-center justify-between gap-1.5">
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

                {activeLocations.length > 0 && (
                  <select
                    aria-label="Filter location"
                    value={locationFilter}
                    onChange={(e) => setLocationFilter(e.target.value)}
                    className="h-6.5 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700"
                  >
                    <option value="all">All Locations</option>
                    <option value="national">National</option>
                    {activeLocations.map((l) => (
                      <option key={l.id} value={String(l.id)}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Inline Project Locations Bar */}
            {locOpen && (
              <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-2.5">
                <form onSubmit={addLocation} className="flex flex-wrap items-center gap-1.5">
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
                        <MapPin className="h-3 w-3 text-emerald-600" aria-hidden="true" />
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

            {/* Guided Add Keyword Panel */}
            {addOpen && (
              <form
                onSubmit={addKeyword}
                className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/80 p-2.5"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  {selectedPid === 0 && projects.length > 0 && (
                    <div className="sm:col-span-3">
                      <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                        Project / Site
                      </label>
                      <select
                        aria-label="Project"
                        value={activeAddPid}
                        onChange={(e) => setAddPid(Number(e.target.value))}
                        className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800"
                      >
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className={selectedPid === 0 ? "sm:col-span-5" : "sm:col-span-7"}>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Keyword or AI Prompt
                    </label>
                    <input
                      required
                      value={newKw}
                      onChange={(e) => setNewKw(e.target.value)}
                      placeholder="e.g. dentist in texas city tx"
                      className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    />
                  </div>

                  <div className={selectedPid === 0 ? "sm:col-span-4" : "sm:col-span-5"}>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Target Page URL (optional)
                    </label>
                    <input
                      value={newUrl}
                      onChange={(e) => setNewUrl(e.target.value)}
                      placeholder="/ or https://site.com/page"
                      className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Track In (Pick 1 or More)
                    </label>
                    <div
                      className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5"
                      title="Mark channels for this keyword"
                    >
                      {RANKING_CHANNELS.map((ch) => {
                        const active = newChannels.includes(ch.id);
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => toggleNewChannel(ch.id)}
                            className={`rounded-md border px-2 py-1 text-[10px] font-bold transition ${
                              active
                                ? ch.badgeClass
                                : "border-transparent text-slate-400 hover:text-slate-700"
                            }`}
                          >
                            {ch.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Engine
                    </label>
                    <select
                      aria-label="Engine"
                      value={newEngine}
                      onChange={(e) => setNewEngine(e.target.value)}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
                    >
                      {newChannels.flatMap((cid) =>
                        (CHANNEL_MAP.get(cid)?.engines ?? []).map((eng) => (
                          <option key={`${cid}:${eng.id}`} value={eng.id}>
                            {CHANNEL_MAP.get(cid)?.label}: {eng.label}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Location
                    </label>
                    <div className="flex items-center gap-1">
                      <select
                        aria-label="Location for initial rank"
                        value={newLocationId}
                        onChange={(e) => setNewLocationId(e.target.value)}
                        className="h-8 max-w-[140px] rounded-lg border border-slate-200 bg-white px-2 text-xs"
                      >
                        <option value="0">National / Default</option>
                        {activeLocations.map((l) => (
                          <option key={l.id} value={String(l.id)}>
                            {l.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setLocOpen(true)}
                        title="Add city or map location"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                      >
                        <MapPin className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Start Rank
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={newPos}
                      onChange={(e) => setNewPos(e.target.value)}
                      placeholder="# or blank"
                      className="h-8 w-20 rounded-lg border border-slate-200 bg-white px-2 text-xs tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Check Date
                    </label>
                    <input
                      type="date"
                      value={newAddDate}
                      onChange={(e) => setNewAddDate(e.target.value)}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Priority
                    </label>
                    <select
                      aria-label="Priority"
                      value={newPriority}
                      onChange={(e) => setNewPriority(e.target.value as "Normal" | "High")}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    >
                      <option value="Normal">Normal</option>
                      <option value="High">High</option>
                    </select>
                  </div>

                  <div className="ml-auto flex items-center gap-1.5">
                    <button
                      type="submit"
                      disabled={saving || !activeAddPid}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Save Keyword
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddOpen(false)}
                      title="Collapse panel"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </form>
            )}

            {bulkOpen && (
              <form
                onSubmit={bulkAddKeywords}
                className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/40 p-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBulkMode("keywords")}
                      className={`rounded px-2 py-0.5 font-semibold ${
                        bulkMode === "keywords"
                          ? "bg-slate-900 text-white"
                          : "border border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      Add Keywords
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkMode("grid")}
                      className={`rounded px-2 py-0.5 font-semibold ${
                        bulkMode === "grid"
                          ? "bg-slate-900 text-white"
                          : "border border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      Paste Excel Grid
                    </button>
                    {bulkMode === "keywords" ? (
                      <span className="ml-1">
                        Channels:{" "}
                        <strong className="text-slate-900">
                          {newChannels.map((c) => CHANNEL_MAP.get(c)?.label).join(", ")}
                        </strong>
                      </span>
                    ) : (
                      <span className="ml-1 text-slate-600">
                        Maps rows top-down to {selectedRows.length > 0 ? `${selectedRows.length} selected` : "visible"} rows across{" "}
                        {dateColumns.slice(0, 4).map(formatShortDate).join(", ")}...
                      </span>
                    )}
                  </div>
                  {bulkMode === "keywords" && (
                    <div className="flex items-center gap-1.5">
                      <span>Date:</span>
                      <input
                        type="date"
                        value={newAddDate}
                        onChange={(e) => setNewAddDate(e.target.value)}
                        className="h-6.5 rounded border border-slate-200 bg-white px-2 text-[11px]"
                      />
                    </div>
                  )}
                </div>
                <textarea
                  rows={4}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={
                    bulkMode === "grid"
                      ? "Copy rank columns directly from Excel / Google Sheets & paste (e.g. 4\\t6\\t12)"
                      : "keyword, /page, position (one per line)"
                  }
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

            {/* Search + Color-coded Delta Status Filter Pills */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative min-w-[180px] flex-1 max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={kwSearch}
                  onChange={(e) => setKwSearch(e.target.value)}
                  placeholder="Search keyword, URL, location..."
                  className="h-7.5 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs outline-none focus:border-slate-400 focus:bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ["all", "All", "bg-slate-400"],
                    ["improved", "Improved", "bg-emerald-500"],
                    ["declined", "Declined", "bg-rose-500"],
                    ["same", "Same", "bg-sky-500"],
                    ["na", "NA", "bg-slate-300"],
                    ["top10", "Top 10", ""],
                    ["cited", "Cited", ""],
                    ["high", "High", ""],
                  ] as const
                ).map(([k, lbl, dot]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setGlobalFilter(k)}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
                      globalFilter === k
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {dot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
                    {lbl}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => setShowColFilters((v) => !v)}
                  title="Toggle per-column Excel filters"
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold ${
                    showColFilters || hasAnyColumnFilter
                      ? "border-blue-300 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                  Column Filters
                </button>
                {hasAnyColumnFilter && (
                  <button
                    type="button"
                    onClick={clearAllColumnFilters}
                    title="Clear all column filters"
                    className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <FilterX className="h-3 w-3" aria-hidden="true" />
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* Bulk Selection Action Bar */}
            {selectedRows.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-900 px-3 py-2 text-xs text-white">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold">{selectedRows.length} selected</span>
                  <span className="text-slate-400">|</span>
                  <span className="text-[11px] text-slate-300">+Mark:</span>
                  {RANKING_CHANNELS.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => void bulkAddChannel(ch.id)}
                      className="rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold hover:bg-slate-700"
                    >
                      +{ch.label}
                    </button>
                  ))}
                </div>

                <form onSubmit={bulkApplyDateRank} className="flex flex-wrap items-center gap-1.5">
                  <select
                    aria-label="Bulk date"
                    value={bulkRankDate}
                    onChange={(e) => setBulkRankDate(e.target.value)}
                    className="h-6.5 rounded bg-slate-800 px-1.5 text-[11px] text-white"
                  >
                    {dateColumns.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={bulkRankPos}
                    onChange={(e) => setBulkRankPos(e.target.value)}
                    placeholder="Pos (blank=NA)"
                    className="h-6.5 w-24 rounded bg-slate-800 px-2 text-[11px] text-white placeholder:text-slate-400"
                  />
                  <button
                    type="submit"
                    className="h-6.5 rounded bg-emerald-600 px-2 text-[11px] font-semibold hover:bg-emerald-500"
                  >
                    Set Rank
                  </button>
                  <button
                  type="button"
                  disabled={syncingGsc || !activeAddPid}
                  onClick={() => void syncFromGsc()}
                  title="Sync 28d Google Search Console queries & ranks"
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                >
                  {syncingGsc ? (
                    <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <GoogleBrandIcon className="h-3 w-3" />
                  )}
                  {syncingGsc ? "Syncing..." : "GSC Sync"}
                </button>

                {canExport && (
                    <>
                      <button
                        type="button"
                        onClick={() => void exportRows("csv")}
                        className="h-6.5 rounded bg-slate-700 px-2 text-[11px] font-semibold hover:bg-slate-600"
                      >
                        CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => void exportRows("xlsx")}
                        className="h-6.5 rounded bg-slate-700 px-2 text-[11px] font-semibold hover:bg-slate-600"
                      >
                        Excel
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => void bulkDeleteSelected()}
                    className="h-6.5 rounded bg-rose-600 px-2 text-[11px] font-semibold hover:bg-rose-500"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedRowKeys([])}
                    className="h-6.5 rounded px-1.5 text-[11px] text-slate-300 hover:text-white"
                  >
                    Clear
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Workspace Body */}
          <div className="flex-1 overflow-x-auto">
            {channelTab !== "all" && viewMode === "matrix" && activeChannelDef ? (
              <div className="space-y-3 p-3">
                {matrixKeywords.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No keywords marked for {activeChannelDef.label}
                  </div>
                ) : (
                  matrixKeywords.map((kw) => {
                    const projLocs = projectLocationsMap.get(kw.projectId) ?? [];
                    const locRows = [
                      { id: null as number | null, label: `National (${kw.country})` },
                      ...projLocs.map((l) => ({ id: l.id as number | null, label: l.label })),
                    ];
                    return (
                      <div
                        key={kw.id}
                        className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 px-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-900">{kw.keyword}</span>
                            <span className="text-[11px] text-blue-700">{kw.targetUrl}</span>
                          </div>
                        </div>
                        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                              <tr>
                                <th className="min-w-[150px] px-3 py-1.5">Location</th>
                                {activeEngines.map((eng) => (
                                  <th key={eng.id} className="min-w-[110px] px-2.5 py-1.5">
                                    {eng.shortLabel}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {locRows.map((loc) => (
                                <tr key={loc.id ?? 0} className="hover:bg-slate-50/70">
                                  <td className="px-3 py-1.5 font-medium text-slate-700">
                                    {loc.label}
                                  </td>
                                  {activeEngines.map((eng) => {
                                    const slot = slotLookupMap.get(
                                      `${kw.id}:${loc.id ?? 0}:${activeChannelDef.id}:${eng.id}`
                                    );
                                    return (
                                      <td key={eng.id} className="px-2.5 py-1.5">
                                        <div className="flex items-center gap-1">
                                          <input
                                            type="number"
                                            min={1}
                                            max={200}
                                            placeholder="NA"
                                            defaultValue={slot?.currentPos ?? ""}
                                            key={`m-${kw.id}-${loc.id ?? 0}-${activeChannelDef.id}-${eng.id}-${slot?.currentPos ?? "x"}`}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") e.currentTarget.blur();
                                            }}
                                            onBlur={(e) => {
                                              const raw = e.target.value.trim();
                                              const np = raw === "" ? null : Number(raw);
                                              if (
                                                np !== null &&
                                                (!Number.isInteger(np) || np < 1 || np > 200)
                                              ) {
                                                return;
                                              }
                                              if (np === (slot?.currentPos ?? null)) return;
                                              void upsertMatrixSlot({
                                                kw,
                                                locationId: loc.id,
                                                channel: activeChannelDef.id,
                                                engine: eng.id,
                                                currentPos: np,
                                              });
                                            }}
                                            className="h-6 w-12 rounded border border-slate-200 px-1 text-center text-xs font-semibold tabular-nums"
                                          />
                                          {eng.supportsCited && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void upsertMatrixSlot({
                                                  kw,
                                                  locationId: loc.id,
                                                  channel: activeChannelDef.id,
                                                  engine: eng.id,
                                                  cited: !(slot?.cited ?? false),
                                                })
                                              }
                                              className={`inline-flex h-6 items-center rounded border px-1.5 text-[10px] font-semibold ${
                                                slot?.cited
                                                  ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                                                  : "border-slate-200 bg-white text-slate-400"
                                              }`}
                                            >
                                              <Check className="h-2.5 w-2.5" aria-hidden="true" />
                                            </button>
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
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold text-slate-600">
                  {/* Row 1: Sortable Headers + [+] Add Date Col */}
                  <tr className="border-b border-slate-200">
                    <th className="w-8 px-2 py-2 text-center">
                      <input
                        type="checkbox"
                        aria-label="Select all filtered"
                        checked={
                          filteredSortedRows.length > 0 &&
                          selectedRows.length === filteredSortedRows.length
                        }
                        onChange={toggleSelectAllFiltered}
                        className="h-3.5 w-3.5 rounded border-slate-300"
                      />
                    </th>

                    {selectedPid === 0 && (
                      <th className="min-w-[90px] px-2 py-2">
                        <button
                          type="button"
                          onClick={() => toggleSort("site")}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          Site {renderSortIcon("site")}
                        </button>
                      </th>
                    )}

                    <th className="min-w-[140px] px-2 py-2">
                      <button
                        type="button"
                        onClick={() => toggleSort("keyword")}
                        className="inline-flex items-center gap-1 hover:text-slate-900"
                      >
                        Keyword / Prompt {renderSortIcon("keyword")}
                      </button>
                    </th>

                    <th className="min-w-[115px] px-2 py-2">
                      <button
                        type="button"
                        onClick={() => toggleSort("url")}
                        className="inline-flex items-center gap-1 hover:text-slate-900"
                      >
                        Page URL {renderSortIcon("url")}
                      </button>
                    </th>

                    <th className="min-w-[145px] px-2 py-2">
                      <button
                        type="button"
                        onClick={() => toggleSort("channels")}
                        className="inline-flex items-center gap-1 hover:text-slate-900"
                      >
                        Channels {renderSortIcon("channels")}
                      </button>
                    </th>

                    <th className="min-w-[110px] px-2 py-2">
                      <button
                        type="button"
                        onClick={() => toggleSort("locEng")}
                        className="inline-flex items-center gap-1 hover:text-slate-900"
                      >
                        Loc / Engine {renderSortIcon("locEng")}
                      </button>
                    </th>

                    {/* Chronological Date Columns: Newest -> Older (with inline + Add Date on latest header) */}
                    {dateColumns.map((dStr, idx) => (
                      <th key={dStr} className="group relative min-w-[100px] px-2 py-2">
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1">
                            {idx === 0 && (
                              <button
                                type="button"
                                onClick={() => setDateAddOpen((v) => !v)}
                                title="Add new check date column"
                                aria-label="Add ranking check date column"
                                className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-900 hover:text-white"
                              >
                                <Plus className="h-3 w-3" aria-hidden="true" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleSort(`date:${dStr}`)}
                              title={`${dStr}${idx === 0 ? " (Latest — compares against right col)" : " (Compares against next older col)"}`}
                              className="inline-flex items-center gap-1 hover:text-slate-900"
                            >
                              <span>{formatShortDate(dStr)}</span>
                              {renderSortIcon(`date:${dStr}`)}
                            </button>
                          </div>
                          {dateColumns.length > 1 && (
                            <button
                              type="button"
                              onClick={() => void deleteCheckDateColumn(dStr)}
                              title={`Remove date ${dStr}`}
                              className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        <div className="text-[9px] font-normal text-slate-400">{dStr}</div>
                        {idx === 0 && dateAddOpen && (
                          <form
                            onSubmit={addCheckDateColumn}
                            className="absolute left-0 top-full z-30 mt-1 flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-2 shadow-xl"
                          >
                            <input
                              type="date"
                              required
                              value={newCheckDate}
                              onChange={(e) => setNewCheckDate(e.target.value)}
                              className="h-7 rounded border border-slate-200 px-2 text-xs text-slate-800"
                            />
                            <button
                              type="submit"
                              className="h-7 rounded bg-slate-900 px-2.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                            >
                              Add
                            </button>
                            <button
                              type="button"
                              onClick={() => setDateAddOpen(false)}
                              className="rounded p-1 text-slate-400 hover:text-slate-700"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </form>
                        )}
                      </th>
                    ))}

                    <th className="w-20 px-2 py-2">
                      <button
                        type="button"
                        onClick={() => toggleSort("priority")}
                        className="inline-flex items-center gap-1 hover:text-slate-900"
                      >
                        Priority {renderSortIcon("priority")}
                      </button>
                    </th>
                    <th className="w-16 px-2 py-2 text-right">Act</th>
                  </tr>

                  {/* Row 2: Per-Column Filter Inputs (shown when toggled or filter active) */}
                  {(showColFilters || hasAnyColumnFilter) && (
                    <tr className="border-b border-slate-200 bg-slate-50/70">
                      <td className="px-2 py-1 text-center">
                        {hasAnyColumnFilter && (
                          <button
                            type="button"
                            onClick={clearAllColumnFilters}
                            title="Clear column filters"
                            className="text-rose-600 hover:text-rose-800"
                          >
                            <FilterX className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </td>

                      {selectedPid === 0 && (
                        <td className="px-2 py-1">
                          <input
                            value={colFilterSite}
                            onChange={(e) => setColFilterSite(e.target.value)}
                            placeholder="Filter..."
                            className="h-6 w-full rounded border border-slate-200 bg-white px-1.5 text-[10px] font-normal"
                          />
                        </td>
                      )}

                      <td className="px-2 py-1">
                        <input
                          value={colFilterKw}
                          onChange={(e) => setColFilterKw(e.target.value)}
                          placeholder="Filter keyword..."
                          className="h-6 w-full rounded border border-slate-200 bg-white px-1.5 text-[10px] font-normal"
                        />
                      </td>

                      <td className="px-2 py-1">
                        <input
                          value={colFilterUrl}
                          onChange={(e) => setColFilterUrl(e.target.value)}
                          placeholder="Filter URL..."
                          className="h-6 w-full rounded border border-slate-200 bg-white px-1.5 text-[10px] font-normal"
                        />
                      </td>

                      <td className="px-2 py-1">
                        <select
                          aria-label="Filter channel"
                          value={colFilterCh}
                          onChange={(e) => setColFilterCh(e.target.value)}
                          className="h-6 w-full rounded border border-slate-200 bg-white px-1 text-[10px] font-normal"
                        >
                          <option value="all">All Channels</option>
                          {RANKING_CHANNELS.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-2 py-1">
                        <input
                          value={colFilterLocEng}
                          onChange={(e) => setColFilterLocEng(e.target.value)}
                          placeholder="Loc / Eng..."
                          className="h-6 w-full rounded border border-slate-200 bg-white px-1.5 text-[10px] font-normal"
                        />
                      </td>

                      {dateColumns.map((dStr) => (
                        <td key={dStr} className="px-2 py-1">
                          <select
                            aria-label={`Filter ${dStr}`}
                            value={colFilterDates[dStr] ?? "all"}
                            onChange={(e) =>
                              setColFilterDates((prev) => ({
                                ...prev,
                                [dStr]: e.target.value as DateColFilter,
                              }))
                            }
                            className="h-6 w-full rounded border border-slate-200 bg-white px-1 text-[10px] font-normal"
                          >
                            <option value="all">All</option>
                            <option value="improved">Improved</option>
                            <option value="declined">Declined</option>
                            <option value="same">Same</option>
                            <option value="na">NA</option>
                            <option value="top3">Top 3</option>
                            <option value="top10">Top 10</option>
                            <option value="11_50">11–50</option>
                            <option value="51_plus">51+</option>
                            <option value="cited">Cited</option>
                          </select>
                        </td>
                      ))}

                      <td className="px-2 py-1">
                        <select
                          aria-label="Filter priority"
                          value={colFilterPriority}
                          onChange={(e) => setColFilterPriority(e.target.value)}
                          className="h-6 w-full rounded border border-slate-200 bg-white px-1 text-[10px] font-normal"
                        >
                          <option value="all">All</option>
                          <option value="High">High</option>
                          <option value="Normal">Normal</option>
                        </select>
                      </td>
                      <td></td>
                    </tr>
                  )}
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filteredSortedRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={dateColumns.length + (selectedPid === 0 ? 8 : 7)}
                        className="px-3 py-10 text-center text-xs text-slate-400"
                      >
                        No keywords yet — use &quot;Add Keyword&quot; above to start tracking Map, SEO, AEO, GEO & AAO
                      </td>
                    </tr>
                  ) : (
                    filteredSortedRows.map((row) => {
                      const kw = row.kw;
                      const fullUrl = resolveDisplayUrl(kw);
                      const checked = selectedRowSet.has(row.rowKey);
                      const supportsCited =
                        row.channel === "aeo" || row.channel === "geo" || row.channel === "aao";

                      return (
                        <tr key={row.rowKey} className="hover:bg-slate-50/70">
                          <td className="px-2 py-2 text-center">
                            <input
                              type="checkbox"
                              aria-label={`Select ${kw.keyword}`}
                              checked={checked}
                              onChange={() =>
                                setSelectedRowKeys((prev) =>
                                  prev.includes(row.rowKey)
                                    ? prev.filter((x) => x !== row.rowKey)
                                    : [...prev, row.rowKey]
                                )
                              }
                              className="h-3.5 w-3.5 rounded border-slate-300"
                            />
                          </td>

                          {selectedPid === 0 && (
                            <td className="px-2 py-2 font-medium text-slate-700">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedPid(kw.projectId);
                                  setAddPid(kw.projectId);
                                }}
                                className="max-w-[100px] truncate text-left hover:text-blue-700 hover:underline"
                              >
                                {kw.projectName}
                              </button>
                            </td>
                          )}

                          {/* Editable Keyword / Prompt */}
                          <td className="px-2.5 py-2 font-semibold text-slate-900">
                            {editingKw?.id === kw.id ? (
                              <form onSubmit={saveInlineKwEdit} className="flex items-center gap-1">
                                <input
                                  autoFocus
                                  value={editingKw.keyword}
                                  onChange={(e) =>
                                    setEditingKw((p) => (p ? { ...p, keyword: e.target.value } : p))
                                  }
                                  className="h-6.5 min-w-[130px] rounded border border-blue-400 px-1.5 text-xs font-medium"
                                />
                                <button
                                  type="submit"
                                  className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingKw(null)}
                                  className="text-slate-400 hover:text-slate-700"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </form>
                            ) : (
                              <div className="group flex items-center gap-1">
                                <span className="truncate">{kw.keyword}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingKw({
                                      id: kw.id,
                                      projectId: kw.projectId,
                                      keyword: kw.keyword,
                                      targetUrl: kw.targetUrl,
                                    })
                                  }
                                  title="Edit keyword & URL"
                                  className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-blue-600"
                                >
                                  <Pencil className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </div>
                            )}
                          </td>

                          {/* Editable / Clickable Target URL */}
                          <td className="max-w-[170px] px-2.5 py-2">
                            {editingKw?.id === kw.id ? (
                              <input
                                value={editingKw.targetUrl}
                                onChange={(e) =>
                                  setEditingKw((p) =>
                                    p ? { ...p, targetUrl: e.target.value } : p
                                  )
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    void saveInlineKwEdit(e as unknown as React.FormEvent);
                                  }
                                }}
                                className="h-6.5 w-full rounded border border-blue-400 px-1.5 text-xs"
                              />
                            ) : (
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
                            )}
                          </td>

                          {/* Interactive Map / SEO / AEO / GEO / AAO Channel Marking */}
                          <td className="px-2 py-2">
                            <div className="flex flex-wrap items-center gap-0.5">
                              {RANKING_CHANNELS.map((ch) => {
                                const marked = normalizeRankingChannels(kw.channels).includes(ch.id);
                                const isCurrentRow = row.channel === ch.id;
                                return (
                                  <button
                                    key={ch.id}
                                    type="button"
                                    onClick={() => void toggleKeywordChannel(kw, ch.id)}
                                    title={`${marked ? "Marked" : "Click to mark"} ${ch.label}`}
                                    className={`rounded border px-1.5 py-0.5 text-[9px] font-bold transition ${
                                      marked
                                        ? `${ch.badgeClass} ${
                                            isCurrentRow ? "ring-1 ring-slate-400" : ""
                                          }`
                                        : "border-slate-200 bg-white text-slate-300 hover:text-slate-600"
                                    }`}
                                  >
                                    {ch.label}
                                  </button>
                                );
                              })}
                            </div>
                          </td>

                          {/* Location + Engine */}
                          <td className="px-2 py-2 text-[11px] text-slate-600">
                            <div className="truncate font-medium text-slate-800">
                              {row.locationLabel}
                            </div>
                            <div className="truncate text-[10px] text-slate-400">
                              {row.engineLabel}
                            </div>
                          </td>

                          {/* Editable Rank Date Cells with Next-Col Color Comparison */}
                          {dateColumns.map((dStr, idx) => {
                            const cell = getCellCompare(row, idx);
                            const colorCls = renderStatusCellClass(cell.status, cell.pos);
                            return (
                              <td key={dStr} className="px-2 py-1.5 tabular-nums">
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={1}
                                    max={200}
                                    placeholder="NA"
                                    defaultValue={cell.pos ?? ""}
                                    key={`${row.rowKey}-${dStr}-${cell.pos ?? "na"}`}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") e.currentTarget.blur();
                                    }}
                                    onBlur={(e) => {
                                      const raw = e.target.value.trim();
                                      const np = raw === "" ? null : Number(raw);
                                      if (
                                        np !== null &&
                                        (!Number.isInteger(np) || np < 1 || np > 200)
                                      ) {
                                        return;
                                      }
                                      if (np === cell.pos) return;
                                      void upsertHistoryCell({
                                        row,
                                        checkDate: dStr,
                                        pos: np,
                                      });
                                    }}
                                    className={`h-6.5 w-11 rounded border px-1 text-center text-xs font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500 ${colorCls}`}
                                  />

                                  {cell.status === "improved" && (
                                    <span className="inline-flex items-center text-[10px] font-bold text-emerald-700">
                                      <ArrowUp className="h-2.5 w-2.5" aria-hidden="true" />
                                      {cell.delta}
                                    </span>
                                  )}
                                  {cell.status === "declined" && (
                                    <span className="inline-flex items-center text-[10px] font-bold text-rose-600">
                                      <ArrowDown className="h-2.5 w-2.5" aria-hidden="true" />
                                      {cell.delta}
                                    </span>
                                  )}
                                  {cell.status === "same" && (
                                    <span className="text-[10px] font-bold text-sky-700">=</span>
                                  )}

                                  {supportsCited && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void upsertHistoryCell({
                                          row,
                                          checkDate: dStr,
                                          cited: !cell.cited,
                                        })
                                      }
                                      title={cell.cited ? "Cited" : "Mark Cited"}
                                      className={`inline-flex h-5 w-5 items-center justify-center rounded border text-[9px] font-bold ${
                                        cell.cited
                                          ? "border-emerald-300 bg-emerald-100 text-emerald-800"
                                          : "border-slate-200 bg-white text-slate-300 hover:text-slate-600"
                                      }`}
                                    >
                                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            );
                          })}

                          <td className="px-2 py-2">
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

                          <td className="px-2 py-2 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {(() => {
                                const latestCell = getCellCompare(row, 0);
                                if (latestCell.status === "declined" && (latestCell.delta ?? 0) >= 5) {
                                  return (
                                    <a
                                      href={`/backlinks?projectId=${kw.projectId}`}
                                      title={`Dropped ${latestCell.delta} spots — build backlinks to recover`}
                                      className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                                    >
                                      Boost
                                    </a>
                                  );
                                }
                                return null;
                              })()}
                              <button
                                type="button"
                                onClick={() => void deleteKeyword(kw)}
                                aria-label={`Delete ${kw.keyword}`}
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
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
              <span className="text-xs font-bold text-slate-900">{fullUrlModal.keyword}</span>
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
