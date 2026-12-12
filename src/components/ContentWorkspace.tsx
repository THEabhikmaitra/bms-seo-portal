"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  Eye,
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
  detectKeywordCannibalization,
  parseMarkdownH2Sections,
  type ClusterRole,
} from "@/lib/content-cluster";
import {
  auditContentAgainstChecklist,
  buildExportHtml,
  countWordsClean,
  DEFAULT_CONTENT_REQUIREMENTS,
  type ContentFixKey,
  type ContentGeoTarget,
  type ContentRequirements,
  type ContentSeoBundle,
  type ContentTone,
  type ContentType,
} from "@/lib/content-engine";
import { ContentAiSettingsModal } from "./ContentAiSettingsModal";
import { ContentChecklistPanel } from "./ContentChecklistPanel";
import { IndexNowBrandIcon, OsmBrandIcon, PageSpeedBrandIcon } from "./BrandIcons";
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
  qa: { label: "Ready QA", badge: "border-violet-200 bg-violet-50 text-violet-700", icon: ClipboardCheck },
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
  const itemsRef = useRef<ContentItemRow[]>(initialItems);
  itemsRef.current = items;
  const [userNameMap, setUserNameMap] = useState<Record<number, string>>(initialUserNameMap);
  const [stageFilter, setStageFilter] = useState<"all" | ContentStage>("all");
  const [projectFilter, setProjectFilter] = useState<number>(0);
  const [ownerScope, setOwnerScope] = useState<"all" | "mine">("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number>(initialItems[0]?.id ?? 0);
  const [activeTab, setActiveTab] = useState<EditorTab>("brief");
  const [writerView, setWriterView] = useState<"edit" | "preview">("edit");
  const [showSchemaRaw, setShowSchemaRaw] = useState(false);

  // Track unsaved local edits so background polling never overwrites user typing
  const dirtyIdsRef = useRef<Set<number>>(new Set());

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
  const [analyzingSerp, setAnalyzingSerp] = useState(false);
  const [enrichingOsm, setEnrichingOsm] = useState(false);
  const [runningFreeQa, setRunningFreeQa] = useState(false);
  const [auditingOld, setAuditingOld] = useState(false);
  const [rewritingSectionIdx, setRewritingSectionIdx] = useState<number | null>(null);
  const [selectedSectionIdx, setSelectedSectionIdx] = useState(0);
  const [sectionCustomNote, setSectionCustomNote] = useState("");
  const [clusterSeed, setClusterSeed] = useState("");
  const [buildingCluster, setBuildingCluster] = useState(false);
  const [copiedMode, setCopiedMode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const activeGeneratingCount = useMemo(
    () => items.filter((i) => i.generationStatus === "generating").length,
    [items]
  );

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

  // Auto-clear header notice banner after 3.5s so stale messages never linger
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  async function syncSingleItemFromServer(id: number) {
    dirtyIdsRef.current.delete(id);
    const itemRes = await fetch(`/api/modules/content?id=${id}`);
    if (itemRes.ok) {
      const itemData = (await itemRes.json()) as { item?: Record<string, unknown> };
      if (itemData.item) {
        const norm = normalizeServerRow(itemData.item);
        setItems((prev) => prev.map((it) => (it.id === norm.id ? norm : it)));
        return norm;
      }
    }
    return null;
  }

  // Lightweight delta polling: compute finished transitions synchronously via itemsRef before setItems
  useEffect(() => {
    if (activeGeneratingCount === 0) return;
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const pollOnce = async () => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        timeoutId = setTimeout(pollOnce, 2500);
        return;
      }
      try {
        const res = await fetch("/api/modules/content?mode=status");
        if (!res.ok) return;
        const data = (await res.json()) as {
          statusItems?: Array<{
            id: number;
            stage: ContentStage;
            wordCount: number;
            generationStatus: string;
            generationProgress: number;
            generationStep: string | null;
            generationError: string | null;
          }>;
        };
        if (!data.statusItems || cancelled) return;
        const statusMap = new Map(data.statusItems.map((s) => [s.id, s]));

        // Compute finished transitions SYNCHRONOUSLY from itemsRef (React setState updaters are async!)
        const newlyFinishedIds: number[] = [];
        for (const localRow of itemsRef.current) {
          const st = statusMap.get(localRow.id);
          if (
            st &&
            localRow.generationStatus === "generating" &&
            st.generationStatus !== "generating"
          ) {
            newlyFinishedIds.push(localRow.id);
          }
        }

        setItems((prev) =>
          prev.map((localRow) => {
            const st = statusMap.get(localRow.id);
            if (!st) return localRow;
            return {
              ...localRow,
              generationStatus: st.generationStatus,
              generationProgress: st.generationProgress,
              generationStep: st.generationStep,
              generationError: st.generationError,
            };
          })
        );

        let completedCount = 0;
        for (const finId of newlyFinishedIds) {
          const updated = await syncSingleItemFromServer(finId);
          if (updated && updated.generationStatus === "done") completedCount += 1;
        }
        if (completedCount > 0) {
          setNotice("Article Written ✓");
        }
      } catch {
        // Retry next cycle
      } finally {
        if (!cancelled) {
          const jitter = Math.floor(Math.random() * 450);
          timeoutId = setTimeout(pollOnce, 1400 + jitter);
        }
      }
    };

    // Fast initial check at 450ms so instant blueprint / fast Groq drafts appear immediately
    timeoutId = setTimeout(pollOnce, 450);
    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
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
    const proj = projectMap.get(active.projectId);
    const siblingCorpus = items
      .filter((x) => x.projectId === active.projectId && x.id !== active.id)
      .slice(0, 30)
      .map((x) => ({ id: x.id, title: x.title, bodyText: x.bodyText }));
    // Always compute live against latest body/reqs/bundle so edits reflect immediately
    return auditContentAgainstChecklist({
      title: active.title,
      targetKeyword: active.targetKeyword,
      bodyText: active.bodyText,
      liveUrl: active.liveUrl,
      seoCheck: active.seoCheck,
      requirements: activeReqs,
      bundle: activeBundle,
      customChecklist: active.customChecklist,
      projectName: proj?.name,
      projectDomain: proj?.domain,
      siblingCorpus,
    });
  }, [active, activeReqs, activeBundle, projectMap, items]);

  const cannibalWarnings = useMemo(() => {
    if (!active) return [];
    return detectKeywordCannibalization(
      {
        id: active.id,
        projectId: active.projectId,
        title: active.title,
        targetKeyword: active.targetKeyword,
        clusterRole: (activeReqs.clusterRole ?? "standalone") as ClusterRole,
      },
      items.map((x) => ({
        id: x.id,
        projectId: x.projectId,
        title: x.title,
        targetKeyword: x.targetKeyword,
        clusterRole: ((x.requirements?.clusterRole ?? "standalone") as ClusterRole),
      }))
    );
  }, [active, activeReqs.clusterRole, items]);

  const parsedSections = useMemo(
    () => parseMarkdownH2Sections(active?.bodyText ?? "").sections,
    [active?.bodyText]
  );

  const hubOptionsForActive = useMemo(() => {
    if (!active) return [];
    return items.filter(
      (x) =>
        x.projectId === active.projectId &&
        x.id !== active.id &&
        (x.requirements?.clusterRole === "pillar_hub" ||
          x.requirements?.clusterRole === "sub_pillar")
    );
  }, [active, items]);

  function updateLocal(patch: Partial<ContentItemRow>) {
    if (!active) return;
    dirtyIdsRef.current.add(active.id);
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
    autoFixKey?: ContentFixKey | "all";
    customChecklistPatch?: Record<string, boolean>;
    silent?: boolean;
  }): Promise<boolean> {
    if (!active || busy) return false;
    setBusy(true);
    if (!opts?.silent) setNotice(null);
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
          autoFixKey: opts?.autoFixKey,
        }),
      });
      const data = (await res.json()) as {
        item?: Record<string, unknown>;
        error?: string;
      };
      if (res.ok && data.item) {
        const mapped = normalizeServerRow(data.item);
        dirtyIdsRef.current.delete(mapped.id);
        setItems((prev) => prev.map((it) => (it.id === mapped.id ? mapped : it)));
        if (!opts?.silent) {
          setNotice(
            opts?.autoFixKey
              ? opts.autoFixKey === "all"
                ? "All Issues Fixed ✓"
                : "Issue Fixed ✓"
              : opts?.humanize
              ? "Polished to Sound Human ✓"
              : opts?.signOffReview
              ? "Approved as Reviewer ✓"
              : opts?.checkLive
              ? "Live Page Tags Verified ✓"
              : opts?.stage
              ? `Moved to ${STAGE_META[opts.stage].label}`
              : "Saved ✓"
          );
        }
        return true;
      } else if (data.error) {
        setNotice(data.error);
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function startAiGeneration(targetId?: number) {
    const id = targetId ?? active?.id;
    if (!id) return;
    setNotice(null);
    // Persist latest brief & requirements first before launching worker
    if (active && id === active.id) {
      await saveActive({ silent: true });
    }
    const res = await fetch("/api/modules/content/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentItemId: id }),
    });
    const data = (await res.json()) as { started?: boolean; error?: string };
    if (res.ok && data.started) {
      dirtyIdsRef.current.delete(id);
      setItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? {
                ...it,
                generationStatus: "generating",
                generationProgress: 12,
                generationStep: "Writing draft from brief...",
              }
            : it
        )
      );
      setNotice("Writing Article Automatically...");
      setActiveTab("writer");
    } else if (data.error) {
      setNotice(data.error);
    }
  }

  async function analyzeCompetitorsSerp() {
    if (!active || analyzingSerp) return;
    setAnalyzingSerp(true);
    setNotice(null);
    try {
      await saveActive({ silent: true });
      const res = await fetch("/api/modules/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "analyze_serp",
          contentItemId: active.id,
          competitorUrls: activeReqs.competitorUrls ?? "",
          forceRefresh: true,
        }),
      });
      const data = (await res.json()) as {
        item?: Record<string, unknown>;
        serpReport?: { competitorCount?: number; medianWordCount?: number; recommendedWordTarget?: number };
        error?: string;
      };
      if (res.ok && data.item) {
        const mapped = normalizeServerRow(data.item);
        dirtyIdsRef.current.delete(mapped.id);
        setItems((prev) => prev.map((it) => (it.id === mapped.id ? mapped : it)));
        const cCount = data.serpReport?.competitorCount ?? 0;
        setNotice(
          cCount > 0
            ? `Analyzed ${cCount} SERP competitors (Median ${data.serpReport?.medianWordCount}w)`
            : "Gap benchmarks ready (paste 1-3 competitor URLs to inspect live HTML)"
        );
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setAnalyzingSerp(false);
    }
  }

  async function enrichLocationViaOsm() {
    if (!active || enrichingOsm) return;
    setEnrichingOsm(true);
    setNotice(null);
    try {
      await saveActive({ silent: true });
      const res = await fetch("/api/modules/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "enrich_osm",
          contentItemId: active.id,
          forceRefresh: true,
        }),
      });
      const data = (await res.json()) as {
        item?: Record<string, unknown>;
        osmData?: { city?: string; locality?: string; zipCode?: string; nearbyNeighborhoods?: string[]; errorNote?: string };
        error?: string;
      };
      if (res.ok && data.item) {
        const mapped = normalizeServerRow(data.item);
        dirtyIdsRef.current.delete(mapped.id);
        setItems((prev) => prev.map((it) => (it.id === mapped.id ? mapped : it)));
        setNotice(
          data.osmData?.errorNote
            ? `OpenStreetMap note: ${data.osmData.errorNote}`
            : `OSM Enriched (${[data.osmData?.locality, data.osmData?.city, data.osmData?.zipCode].filter(Boolean).join(", ") || "ready"}) ✓`
        );
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setEnrichingOsm(false);
    }
  }

  async function runFreeLiveQa(pingIndexNow = false) {
    if (!active || runningFreeQa) return;
    setRunningFreeQa(true);
    setNotice(null);
    try {
      await saveActive({ silent: true });
      const res = await fetch("/api/modules/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "run_free_qa",
          contentItemId: active.id,
          pingIndexNow,
        }),
      });
      const data = (await res.json()) as {
        item?: Record<string, unknown>;
        pageSpeedReport?: { seoScore?: number; performanceScore?: number; error?: string };
        indexNowResult?: { detail?: string };
        error?: string;
      };
      if (res.ok && data.item) {
        const mapped = normalizeServerRow(data.item);
        dirtyIdsRef.current.delete(mapped.id);
        setItems((prev) => prev.map((it) => (it.id === mapped.id ? mapped : it)));
        const ps = data.pageSpeedReport;
        setNotice(
          data.indexNowResult?.detail ||
            (ps?.error
              ? `PageSpeed: ${ps.error}`
              : `PageSpeed SEO ${ps?.seoScore ?? 0}% · Perf ${ps?.performanceScore ?? 0}% ✓`)
        );
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setRunningFreeQa(false);
    }
  }

  async function createHubSpokeCluster(e: React.FormEvent) {
    e.preventDefault();
    const pid = projectFilter || newProjectId || projects[0]?.id;
    if (!pid || !clusterSeed.trim() || buildingCluster) return;
    setBuildingCluster(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_cluster",
          projectId: pid,
          seedKeyword: clusterSeed.trim(),
          requirements: {
            ...DEFAULT_CONTENT_REQUIREMENTS,
            geoTarget: discoverGeo,
          },
        }),
      });
      const data = (await res.json()) as { items?: Array<Record<string, unknown>>; error?: string };
      if (res.ok && data.items) {
        const mapped = data.items.map(normalizeServerRow);
        setItems((prev) => [...mapped, ...prev]);
        if (mapped[0]) setSelectedId(mapped[0].id);
        setClusterSeed("");
        setShowDiscover(false);
        setNotice(`Cluster created: 1 Pillar Hub + 3 Sub-Pillars + 6 Spokes (${mapped.length} pages)`);
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setBuildingCluster(false);
    }
  }

  async function auditOldContentAndDecay(importBody = false) {
    if (!active || auditingOld) return;
    setAuditingOld(true);
    setNotice(null);
    try {
      await saveActive({ silent: true });
      const res = await fetch("/api/modules/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "audit_old_content",
          contentItemId: active.id,
          liveUrl: active.liveUrl || undefined,
          importBody,
        }),
      });
      const data = (await res.json()) as {
        item?: Record<string, unknown>;
        oldContentAudit?: { verdict?: string; staleYearsFound?: string[]; decaySignals?: string[] };
        error?: string;
      };
      if (res.ok && data.item) {
        const mapped = normalizeServerRow(data.item);
        dirtyIdsRef.current.delete(mapped.id);
        setItems((prev) => prev.map((it) => (it.id === mapped.id ? mapped : it)));
        setNotice(`Old Content Audit: ${data.oldContentAudit?.verdict || "Ready ✓"}`);
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setAuditingOld(false);
    }
  }

  async function rewriteSingleSection(
    sectionIndex: number,
    mode: "rewrite" | "make_unique" | "add_seasonality" | "expand" | "to_table"
  ) {
    if (!active || rewritingSectionIdx !== null) return;
    setRewritingSectionIdx(sectionIndex);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "rewrite_section",
          contentItemId: active.id,
          sectionIndex,
          mode,
          customNote: sectionCustomNote.trim() || undefined,
          bodyText: active.bodyText ?? "",
        }),
      });
      const data = (await res.json()) as {
        item?: Record<string, unknown>;
        sectionHeading?: string;
        engineUsed?: string;
        error?: string;
      };
      if (res.ok && data.item) {
        const mapped = normalizeServerRow(data.item);
        dirtyIdsRef.current.delete(mapped.id);
        setItems((prev) => prev.map((it) => (it.id === mapped.id ? mapped : it)));
        setSectionCustomNote("");
        setNotice(`Updated only "## ${data.sectionHeading}" (${data.engineUsed}) ✓`);
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setRewritingSectionIdx(null);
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
          requirements: {
            ...DEFAULT_CONTENT_REQUIREMENTS,
            contentType: newContentType,
            geoTarget: discoverGeo,
          },
        }),
      });
      const data = (await res.json()) as { items?: Array<Record<string, unknown>>; error?: string };
      if (res.ok && data.items) {
        const mapped = data.items.map(normalizeServerRow);
        setItems((prev) => [...mapped, ...prev]);
        setBulkLines("");
        setShowDiscover(false);
        setNotice(`Added ${mapped.length} topics`);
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
      dirtyIdsRef.current.delete(id);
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

  const activeWordCount = countWordsClean(active?.bodyText || "");

  const hostedPreviewHtml = useMemo(() => {
    if (!active) return "";
    return buildExportHtml({
      title: active.title,
      metaTitle: activeBundle.metaTitle,
      metaDesc: activeBundle.metaDesc,
      tldrAnswer: activeBundle.tldrAnswer,
      bodyText: active.bodyText,
      faqs: activeBundle.faqs,
      jsonLd: activeBundle.jsonLd,
      authorName: activeBundle.authorName,
      reviewerName: activeBundle.reviewerName,
      projectName: projectMap.get(active.projectId)?.name,
    });
  }, [active, activeBundle, projectMap]);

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
                <span>{activeGeneratingCount} Writing</span>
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
              <span>AI Setup</span>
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
              <span>Find Topics / Paste List</span>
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
              <span>New Topic</span>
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
              placeholder="Topic / Article Title"
              className="h-8 min-w-[220px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
            <input
              required
              value={newKeyword}
              onChange={(e) => setNewKeyword(e.target.value)}
              placeholder="Main Keyword"
              className="h-8 w-52 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
            <select
              value={newContentType}
              onChange={(e) => setNewContentType(e.target.value as ContentType)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
            >
              <option value="guide">How-To / Guide</option>
              <option value="comparison">Comparison / Review</option>
              <option value="service">Service Page</option>
              <option value="listicle">Top List / Listicle</option>
              <option value="local">Local City Page</option>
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
              Add Topic
            </button>
          </form>
        )}

        {showDiscover && (
          <div className="space-y-2 rounded-xl border border-violet-200 bg-white p-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
              <span className="text-xs font-bold text-slate-800">Find Topics or Paste Keyword List</span>
              <button
                type="button"
                onClick={() => setShowDiscover(false)}
                className="rounded px-2 py-0.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                Close ✕
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-800">
                1. Find Free Topic Ideas from Google
              </div>
              <form onSubmit={runTopicDiscovery} className="flex flex-wrap gap-1.5">
                <input
                  value={seedQuery}
                  onChange={(e) => setSeedQuery(e.target.value)}
                  placeholder="Type a topic (e.g. payroll software, dental implants)..."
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
                  <option value="IN">India</option>
                  <option value="AU">Australia</option>
                  <option value="EU">Europe</option>
                </select>
                <button
                  type="submit"
                  disabled={discovering || !seedQuery.trim()}
                  className="h-8 rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                >
                  {discovering ? "Searching..." : "Find Ideas"}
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
                        + Add ({t.suggestedType})
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={importBulkBriefs} className="space-y-2">
              <div className="text-xs font-bold text-slate-800">
                2. Paste Keyword List (One Topic Per Line)
              </div>
              <textarea
                rows={4}
                value={bulkLines}
                onChange={(e) => setBulkLines(e.target.value)}
                placeholder="crm software comparison, Best CRM Software for Teams&#10;how to lower fleet fuel cost"
                className="w-full rounded-lg border border-slate-200 p-2 text-xs"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy || !bulkLines.trim()}
                  className="h-7.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  Import Topics
                </button>
              </div>
            </form>
            </div>
            <form onSubmit={createHubSpokeCluster} className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
              <span className="text-xs font-bold text-slate-800">
                3. 1-Click Hub &amp; Spoke Cluster (1 Hub + 3 Sub-Pillars + 6 Spokes):
              </span>
              <input
                value={clusterSeed}
                onChange={(e) => setClusterSeed(e.target.value)}
                placeholder="Pillar keyword (e.g. dentist in texas city tx)..."
                className="h-8 min-w-[220px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
              />
              <button
                type="submit"
                disabled={buildingCluster || !clusterSeed.trim()}
                className="h-8 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {buildingCluster ? "Planning Cluster..." : "Build 10-Page Cluster"}
              </button>
            </form>
          </div>
        )}

        {/* Stage Filter Pills */}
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
            <span className="text-xs font-semibold">All Topics</span>
            <span className="tabular-nums text-sm font-bold">{items.length}</span>
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12">
          {/* Left Queue */}
          <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4">
            <div className="space-y-1.5 border-b border-slate-100 p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Find article or keyword..."
                  className="h-7.5 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs outline-none focus:border-slate-400 focus:bg-white"
                />
              </div>
              <div className="flex gap-1.5">
                <select
                  aria-label="Filter by client site"
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(Number(e.target.value))}
                  className="h-7 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
                >
                  <option value={0}>All Client Sites</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setOwnerScope((s) => (s === "all" ? "mine" : "all"))}
                  className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold ${
                    ownerScope === "mine"
                      ? "border-violet-300 bg-violet-50 text-violet-800"
                      : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  <Users className="h-3 w-3" />
                  {ownerScope === "mine" ? "My Work" : "All Team"}
                </button>
              </div>
            </div>

            <div className="max-h-[calc(100vh-270px)] divide-y divide-slate-100 overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No articles here yet. Click &quot;New Topic&quot; above to start.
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
                  const writtenWords = countWordsClean(it.bodyText || "");
                  const targetFloor = it.requirements?.wordFloor ?? 1500;
                  const grade = writtenWords > 0 ? it.seoBundle?.auditReport?.grade : undefined;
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
                            title={`Readiness ${tl.score}%`}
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
                          {proj?.name || "Client"}
                          {authorLabel ? ` · ${authorLabel}` : ""}
                        </span>
                        <span className="tabular-nums">
                          {writtenWords > 0 ? `${writtenWords}/${targetFloor}w` : `Goal ${targetFloor}w`}
                        </span>
                      </div>
                      {generating && (
                        <div className="mt-0.5 space-y-0.5">
                          <div className="flex justify-between text-[10px] font-semibold text-blue-700">
                            <span className="truncate">{it.generationStep || "Writing..."}</span>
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

          {/* Right Layman 4-Step Workspace */}
          <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5 lg:col-span-8">
            {!active ? (
              <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
                Pick a topic on the left or click &quot;New Topic&quot;
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-3">
                {/* Item Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {projectMap.get(active.projectId)?.name || "Client"}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STAGE_META[active.stage].badge}`}
                    >
                      {STAGE_META[active.stage].label}
                    </span>
                    {liveAudit && activeWordCount > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            liveAudit.readyToPublish
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-amber-200 bg-amber-50 text-amber-800"
                          }`}
                        >
                          Score {liveAudit.pct}% ({liveAudit.grade})
                        </span>
                        {liveAudit.engineScores && (
                          <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600 sm:inline-block">
                            SEO {liveAudit.engineScores.seo}% · AEO {liveAudit.engineScores.aeo}% · GEO {liveAudit.engineScores.geo}% · AAO {liveAudit.engineScores.aao}%
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                        Not drafted yet
                      </span>
                    )}
                    <a
                      href={`/api/modules/content/preview?id=${active.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open formatted external preview page in a new tab"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                    >
                      <Eye className="h-3 w-3" />
                      Preview Article
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={active.generationStatus === "generating"}
                      onClick={() => void startAiGeneration(active.id)}
                      className="inline-flex h-7.5 items-center gap-1 rounded-lg bg-violet-600 px-3 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                    >
                      {active.generationStatus === "generating" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {active.generationStatus === "generating"
                          ? `Writing ${active.generationProgress ?? 15}%`
                          : "Write Automatically"}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveActive()}
                      className="h-7.5 rounded-lg border border-slate-300 bg-white px-3 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeItem(active.id)}
                      aria-label="Delete topic"
                      className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {active.generationError && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
                    {active.generationError}
                  </div>
                )}

                {/* Clear Step-by-Step Navigation */}
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {(
                    [
                      ["brief", "Step 1: Set Brief", "Topic & rules"],
                      ["writer", "Step 2: Write & Edit", `${activeWordCount} words`],
                      [
                        "checklist",
                        "Step 3: Check & Fix",
                        `${liveAudit?.checks.filter((c) => c.status === "PASS").length ?? 0}/${liveAudit?.checks.length ?? 0} passed`,
                      ],
                      ["export", "Step 4: Preview & Publish", active.liveUrl ? "Live URL set" : "Preview ready"],
                    ] as const
                  ).map(([tId, title, sub]) => (
                    <button
                      key={tId}
                      type="button"
                      onClick={() => setActiveTab(tId)}
                      className={`rounded-xl border px-3 py-2 text-left transition ${
                        activeTab === tId
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <div className="text-xs font-bold">{title}</div>
                      <div
                        className={`text-[10px] ${
                          activeTab === tId ? "text-slate-300" : "text-slate-500"
                        }`}
                      >
                        {sub}
                      </div>
                    </button>
                  ))}
                </div>

                {/* Step 1: Set Brief & Requirements */}
                {activeTab === "brief" && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Topic / Headline
                        </label>
                        <input
                          value={active.title}
                          onChange={(e) => updateLocal({ title: e.target.value })}
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Main Search Keyword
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
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Article Type
                        </label>
                        <select
                          value={activeReqs.contentType}
                          onChange={(e) =>
                            updateLocalReqs({ contentType: e.target.value as ContentType })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                        >
                          <option value="guide">How-To / Authority Guide</option>
                          <option value="comparison">Product Comparison / VS</option>
                          <option value="service">Service / Business Page</option>
                          <option value="listicle">Top List / Best Tools</option>
                          <option value="local">City / Local Service Page</option>
                          <option value="custom">Custom Layout</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Target Country
                        </label>
                        <select
                          value={activeReqs.geoTarget}
                          onChange={(e) =>
                            updateLocalReqs({ geoTarget: e.target.value as ContentGeoTarget })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                        >
                          <option value="GLOBAL">Global (English)</option>
                          <option value="US">United States</option>
                          <option value="UK">United Kingdom</option>
                          <option value="IN">India</option>
                          <option value="AU">Australia</option>
                          <option value="EU">Europe</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Writing Style
                        </label>
                        <select
                          value={activeReqs.tone}
                          onChange={(e) =>
                            updateLocalReqs({ tone: e.target.value as ContentTone })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                        >
                          <option value="authoritative">Clear & Expert</option>
                          <option value="conversational">Friendly & Simple</option>
                          <option value="technical">Detailed & Technical</option>
                          <option value="executive">Short & Executive</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Words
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

                    <div className="grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          State
                        </label>
                        <input
                          value={activeReqs.geoState ?? ""}
                          onChange={(e) => updateLocalReqs({ geoState: e.target.value })}
                          placeholder="e.g. Texas, West Bengal"
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          City
                        </label>
                        <input
                          value={activeReqs.geoCity ?? ""}
                          onChange={(e) => updateLocalReqs({ geoCity: e.target.value })}
                          placeholder="e.g. Texas City, Kolkata"
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Locality / ZIP
                        </label>
                        <input
                          value={activeReqs.geoLocality ?? ""}
                          onChange={(e) => updateLocalReqs({ geoLocality: e.target.value })}
                          placeholder="e.g. Palmer Hwy, 77590"
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2">
                        <span className="inline-flex items-center gap-1.5 text-[10px] text-slate-500">
                          <OsmBrandIcon className="h-3.5 w-3.5 shrink-0" />
                          {activeBundle.osmData?.lat
                            ? `${activeBundle.osmData.lat}, ${activeBundle.osmData.lon}${
                                activeBundle.osmData.nearbyNeighborhoods.length
                                  ? ` · ${activeBundle.osmData.nearbyNeighborhoods.slice(0, 3).join(", ")}`
                                  : ""
                              }`
                            : "OpenStreetMap"}
                        </span>
                        <button
                          type="button"
                          disabled={enrichingOsm}
                          onClick={() => void enrichLocationViaOsm()}
                          title="Auto-fill City, State, ZIP & landmarks from OpenStreetMap"
                          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                        >
                          {enrichingOsm ? <Loader2 className="h-3 w-3 animate-spin" /> : <OsmBrandIcon className="h-3 w-3" />}
                          {enrichingOsm ? "Fetching..." : "Auto-Fill Map"}
                        </button>
                      </div>
                    </div>

                    {/* Hub-Spoke Cluster + Local Seasonality + Cannibalization Check */}
                    <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Cluster Role
                        </label>
                        <select
                          value={activeReqs.clusterRole ?? "standalone"}
                          onChange={(e) =>
                            updateLocalReqs({ clusterRole: e.target.value as ClusterRole })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                        >
                          <option value="standalone">Standalone Page</option>
                          <option value="pillar_hub">Pillar Hub (Main)</option>
                          <option value="sub_pillar">Sub-Pillar</option>
                          <option value="spoke">Supporting Spoke</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Parent Hub
                        </label>
                        <select
                          value={activeReqs.hubItemId ?? ""}
                          onChange={(e) =>
                            updateLocalReqs({
                              hubItemId: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                        >
                          <option value="">No Parent Hub</option>
                          {hubOptionsForActive.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.title}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Local Seasonality
                        </label>
                        <select
                          value={activeReqs.seasonMode ?? "auto_current"}
                          onChange={(e) =>
                            updateLocalReqs({
                              seasonMode: e.target.value as "off" | "auto_current" | "custom",
                            })
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                        >
                          <option value="auto_current">Auto Current Season</option>
                          <option value="custom">Custom Season Note</option>
                          <option value="off">Evergreen Only (Off)</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Pillar / Season Focus
                        </label>
                        <input
                          value={
                            activeReqs.seasonMode === "custom"
                              ? activeReqs.seasonFocus ?? ""
                              : activeReqs.pillarTag ?? ""
                          }
                          onChange={(e) =>
                            updateLocalReqs(
                              activeReqs.seasonMode === "custom"
                                ? { seasonFocus: e.target.value }
                                : { pillarTag: e.target.value }
                            )
                          }
                          placeholder={
                            activeReqs.seasonMode === "custom"
                              ? "e.g. Dec PPO Reset / Monsoon"
                              : "Cluster tag (e.g. Dental)"
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        />
                      </div>
                    </div>

                    {cannibalWarnings.length > 0 && (
                      <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                        <strong>Keyword Cannibalization Warning:</strong>{" "}
                        {cannibalWarnings[0].recommendation}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Target URL
                        </label>
                        <input
                          value={activeReqs.targetUrl}
                          onChange={(e) => updateLocalReqs({ targetUrl: e.target.value })}
                          placeholder="https://client.com/service-page"
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Google Doc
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
                          ["includeTables", "Add Comparison Tables"],
                          ["includeFaqs", "Add FAQ Section"],
                          ["includeSchema", "Add Google Schema (Auto)"],
                          ["requireReviewerSignoff", "Require Editor Approval"],
                        ] as const
                      ).map(([k, lbl]) => (
                        <label
                          key={k}
                          className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700"
                        >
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
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                        Notes
                      </label>
                      <textarea
                        rows={2}
                        value={activeReqs.customInstructions}
                        onChange={(e) =>
                          updateLocalReqs({ customInstructions: e.target.value })
                        }
                        placeholder="Lead name, license #, experience, offers..."
                        className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"
                      />
                    </div>

                    {/* Business Info */}
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                      <div className="text-[11px] font-bold text-slate-800">
                        Business Info
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          value={activeReqs.businessAddress ?? ""}
                          onChange={(e) => updateLocalReqs({ businessAddress: e.target.value })}
                          placeholder="Address"
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        />
                        <input
                          value={activeReqs.businessPhone ?? ""}
                          onChange={(e) => updateLocalReqs({ businessPhone: e.target.value })}
                          placeholder="Phone"
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        />
                        <input
                          value={activeReqs.businessHours ?? ""}
                          onChange={(e) => updateLocalReqs({ businessHours: e.target.value })}
                          placeholder="Hours"
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          value={activeReqs.priceRangeNote ?? ""}
                          onChange={(e) => updateLocalReqs({ priceRangeNote: e.target.value })}
                          placeholder="Price Range"
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        />
                        <input
                          value={activeReqs.acceptedPayments ?? ""}
                          onChange={(e) => updateLocalReqs({ acceptedPayments: e.target.value })}
                          placeholder="Payments / Insurance"
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        />
                      </div>
                    </div>

                    {/* Competitor Spy */}
                    <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] font-bold text-indigo-950">
                          Competitor Spy
                        </div>
                        <button
                          type="button"
                          disabled={analyzingSerp}
                          onClick={() => void analyzeCompetitorsSerp()}
                          title="Scan Google top competitors & find content gaps"
                          className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          {analyzingSerp ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Search className="h-3.5 w-3.5" />
                          )}
                          {analyzingSerp ? "Scanning..." : "Scan"}
                        </button>
                      </div>
                      <input
                        value={activeReqs.competitorUrls ?? ""}
                        onChange={(e) => updateLocalReqs({ competitorUrls: e.target.value })}
                        placeholder="Competitor URLs (optional, comma-separated)"
                        className="h-8 w-full rounded-lg border border-indigo-200 bg-white px-2.5 text-xs"
                      />
                      {activeBundle.serpReport && (
                        <div className="space-y-1.5 rounded-lg border border-indigo-100 bg-white p-2 text-[11px]">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700">
                            <span>
                              <strong>Query:</strong> {activeBundle.serpReport.queryUsed}
                            </span>
                            <span>
                              <strong>Competitors:</strong> {activeBundle.serpReport.competitorCount}
                            </span>
                            <span>
                              <strong>Median:</strong> {activeBundle.serpReport.medianWordCount}w (Target {activeBundle.serpReport.recommendedWordTarget}w)
                            </span>
                            <span>
                              <strong>Tone:</strong> {activeBundle.serpReport.dominantTone} (Grade {activeBundle.serpReport.targetReadingGrade})
                            </span>
                          </div>
                          {activeBundle.serpReport.competitors.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {activeBundle.serpReport.competitors.map((c) => (
                                <a
                                  key={c.url}
                                  href={c.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100"
                                >
                                  <span>{c.domain}</span>
                                  <span className="text-slate-400">({c.wordCount}w)</span>
                                </a>
                              ))}
                            </div>
                          )}
                          {activeBundle.serpReport.uncontestedGaps.length > 0 && (
                            <div className="rounded bg-amber-50/70 px-2 py-1 text-[10px] text-amber-900">
                              <strong>Gaps to Beat SERP #1:</strong>{" "}
                              {activeBundle.serpReport.uncontestedGaps.slice(0, 3).join(" · ")}
                            </div>
                          )}
                          {activeBundle.serpReport.blockedOrEmptyReason && (
                            <p className="text-[10px] text-slate-500">
                              {activeBundle.serpReport.blockedOrEmptyReason}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50/60 p-3">
                      <span className="text-xs font-medium text-violet-900">
                        Save your settings and click Write Automatically to generate the full article matching these exact rules.
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void saveActive()}
                          className="h-8 rounded-lg border border-violet-200 bg-white px-3 text-xs font-semibold text-violet-800 hover:bg-violet-50"
                        >
                          Save Brief Only
                        </button>
                        <button
                          type="button"
                          disabled={active.generationStatus === "generating"}
                          onClick={() => void startAiGeneration(active.id)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Save Brief & Write Article
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 2: Write & Edit (Pinned Brief Strip + Live Preview Toggle) */}
                {activeTab === "writer" && (
                  <div className="space-y-3">
                    {/* Pinned Brief Alignment Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700">
                        <span>
                          <strong>Keyword:</strong> {active.targetKeyword}
                        </span>
                        <span>
                          <strong>Type:</strong> {activeReqs.contentType} (
                          {[
                            activeReqs.geoLocality,
                            activeReqs.geoCity,
                            activeReqs.geoState,
                            activeReqs.geoTarget,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                          )
                        </span>
                        <span>
                          <strong>Target:</strong> {activeWordCount} / {activeReqs.wordFloor}w
                        </span>
                        <span>
                          <strong>Link:</strong> {activeReqs.targetUrl}
                        </span>
                        {activeReqs.customInstructions && (
                          <span className="max-w-xs truncate text-violet-800" title={activeReqs.customInstructions}>
                            <strong>Notes:</strong> {activeReqs.customInstructions}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab("brief")}
                        className="font-semibold text-violet-700 hover:underline"
                      >
                        Change Brief
                      </button>
                    </div>

                    {activeBundle.engineUsed && activeBundle.engineUsed !== "bms-blueprint-v1" && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-[11px] text-emerald-900">
                        <span>
                          Written by live AI: <strong>{activeBundle.engineUsed}</strong> ✓
                        </span>
                      </div>
                    )}
                    {activeBundle.engineUsed === "bms-blueprint-v1" && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-[11px] text-amber-900">
                        <span className="truncate" title={activeBundle.engineError || ""}>
                          {activeBundle.engineError
                            ? `AI fallback (${activeBundle.engineError}) — used offline structured writer.`
                            : "Generated using offline structured template because no working free AI key responded."}
                        </span>
                        <button
                          type="button"
                          onClick={() => setAiSettingsOpen(true)}
                          className="shrink-0 rounded bg-amber-900 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-amber-800"
                        >
                          AI Setup &amp; Test Keys
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-600">
                          <span>Google Title (Shown in search results)</span>
                          <span
                            className={
                              (activeBundle.metaTitle ?? "").length >= 35 &&
                              (activeBundle.metaTitle ?? "").length <= 65
                                ? "text-emerald-700"
                                : "text-amber-700"
                            }
                          >
                            {(activeBundle.metaTitle ?? "").length}/65 chars
                          </span>
                        </div>
                        <input
                          value={activeBundle.metaTitle ?? ""}
                          onChange={(e) => updateLocalBundle({ metaTitle: e.target.value })}
                          placeholder="Catchy title with your main keyword (35-65 chars)"
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-600">
                          <span>Google Description (1-2 sentences)</span>
                          <span
                            className={
                              (activeBundle.metaDesc ?? "").length >= 110 &&
                              (activeBundle.metaDesc ?? "").length <= 165
                                ? "text-emerald-700"
                                : "text-amber-700"
                            }
                          >
                            {(activeBundle.metaDesc ?? "").length}/165 chars
                          </span>
                        </div>
                        <input
                          value={activeBundle.metaDesc ?? ""}
                          onChange={(e) => updateLocalBundle({ metaDesc: e.target.value })}
                          placeholder="Short summary encouraging clicks (110-165 chars)"
                          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-600">
                        <span>Quick Summary Box (At top of article for readers & Google)</span>
                        <span>{countWordsClean(activeBundle.tldrAnswer ?? "")} words (ideal 35-85)</span>
                      </div>
                      <textarea
                        rows={2}
                        value={activeBundle.tldrAnswer ?? ""}
                        onChange={(e) => updateLocalBundle({ tldrAnswer: e.target.value })}
                        placeholder="Quick direct answer summarizing the page..."
                        className="w-full rounded-lg border border-slate-200 p-2 text-xs"
                      />
                    </div>

                    <div>
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Article Content ({activeWordCount} words / {activeReqs.wordFloor} goal)
                        </span>
                        <div className="flex items-center gap-1.5">
                          <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
                            <button
                              type="button"
                              onClick={() => setWriterView("edit")}
                              className={`rounded px-2 py-0.5 ${
                                writerView === "edit" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
                              }`}
                            >
                              Edit Text
                            </button>
                            <button
                              type="button"
                              onClick={() => setWriterView("preview")}
                              className={`rounded px-2 py-0.5 ${
                                writerView === "preview" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
                              }`}
                            >
                              Formatted View
                            </button>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void saveActive({ humanize: true })}
                            className="inline-flex h-6.5 items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2.5 text-[11px] font-semibold text-violet-700 hover:bg-violet-100"
                          >
                            <Wand2 className="h-3 w-3" />
                            Make Sound Human
                          </button>
                        </div>
                      </div>

                      {parsedSections.length > 0 && (
                        <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50/50 p-2">
                          <span className="text-[10px] font-bold text-violet-900">
                            Single Section Mode:
                          </span>
                          <select
                            value={Math.min(selectedSectionIdx, parsedSections.length - 1)}
                            onChange={(e) => setSelectedSectionIdx(Number(e.target.value))}
                            className="h-7 max-w-[230px] rounded border border-violet-200 bg-white px-2 text-[11px] font-medium"
                          >
                            {parsedSections.map((s) => (
                              <option key={s.index} value={s.index}>
                                {s.index + 1}. {s.heading} ({s.words}w)
                              </option>
                            ))}
                          </select>
                          <input
                            value={sectionCustomNote}
                            onChange={(e) => setSectionCustomNote(e.target.value)}
                            placeholder="Optional tweak note..."
                            className="h-7 min-w-[130px] flex-1 rounded border border-violet-200 bg-white px-2 text-[11px]"
                          />
                          {(
                            [
                              ["rewrite", "Rewrite H2"],
                              ["make_unique", "Make Unique"],
                              ["add_seasonality", "Seasonality"],
                              ["expand", "Expand"],
                              ["to_table", "To Table"],
                            ] as const
                          ).map(([modeKey, lbl]) => (
                            <button
                              key={modeKey}
                              type="button"
                              disabled={rewritingSectionIdx !== null}
                              onClick={() =>
                                void rewriteSingleSection(
                                  Math.min(selectedSectionIdx, parsedSections.length - 1),
                                  modeKey
                                )
                              }
                              className="h-7 rounded border border-violet-300 bg-white px-2 text-[10px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50"
                            >
                              {rewritingSectionIdx !== null ? "..." : lbl}
                            </button>
                          ))}
                        </div>
                      )}

                      {writerView === "edit" ? (
                        <textarea
                          rows={12}
                          value={active.bodyText ?? ""}
                          onChange={(e) => updateLocal({ bodyText: e.target.value })}
                          placeholder="Click 'Write Automatically' or write/paste your article here..."
                          className="w-full rounded-lg border border-slate-200 p-2.5 font-mono text-xs leading-relaxed"
                        />
                      ) : (
                        <iframe
                          title="Formatted article preview"
                          srcDoc={hostedPreviewHtml}
                          sandbox=""
                          className="h-[340px] w-full rounded-lg border border-slate-200 bg-white"
                        />
                      )}
                    </div>

                    {/* Structured FAQs */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                        <span className="inline-flex items-center gap-1">
                          <ListChecks className="h-3.5 w-3.5 text-violet-600" />
                          Questions & Answers ({(activeBundle.faqs ?? []).length})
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
                          placeholder="Add question..."
                          className="h-7 flex-1 rounded border border-slate-200 bg-white px-2 text-xs"
                        />
                        <input
                          value={newFaqA}
                          onChange={(e) => setNewFaqA(e.target.value)}
                          placeholder="Short answer..."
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
                          + Add Q&A
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 3: Check & Fix All Issues */}
                {activeTab === "checklist" && liveAudit && (
                  <ContentChecklistPanel
                    audit={liveAudit}
                    customChecklist={active.customChecklist ?? {}}
                    onToggleManual={(key) => {
                      const nextVal = !(active.customChecklist?.[key] ?? false);
                      void saveActive({ customChecklistPatch: { [key]: nextVal } });
                    }}
                    onAutoFix={(fixKey) => void saveActive({ autoFixKey: fixKey })}
                    reviewerName={activeBundle.reviewerName}
                    reviewedAt={activeBundle.reviewedAt}
                    onSignOff={() => void saveActive({ signOffReview: true })}
                    liveUrl={active.liveUrl ?? ""}
                    seoCheck={active.seoCheck}
                    onChangeLiveUrl={(v) => updateLocal({ liveUrl: v })}
                    onCheckLive={() => void saveActive({ checkLive: true })}
                    onJumpToWriter={() => setActiveTab("writer")}
                    busy={busy}
                  />
                )}
                {activeTab === "checklist" && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          Old Content Refresh &amp; Ranking Decay Audit
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Inspects live URL or current draft for thin H2s, stale years, missing pricing/tables &amp; /rankings drops.
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={auditingOld}
                          onClick={() => void auditOldContentAndDecay(false)}
                          className="inline-flex h-7.5 items-center gap-1 rounded-lg bg-slate-900 px-3 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          {auditingOld ? <Loader2 className="h-3 w-3 animate-spin" /> : <Search className="h-3 w-3" />}
                          {auditingOld ? "Auditing..." : "Audit Old Content"}
                        </button>
                        {active.liveUrl && (
                          <button
                            type="button"
                            disabled={auditingOld}
                            onClick={() => void auditOldContentAndDecay(true)}
                            className="inline-flex h-7.5 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                          >
                            Import Live Text &amp; Audit
                          </button>
                        )}
                      </div>
                    </div>
                    {activeBundle.oldContentAudit && (
                      <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                            Verdict: {activeBundle.oldContentAudit.verdict}
                          </span>
                          <span className="text-slate-600">
                            {activeBundle.oldContentAudit.wordCount}w analyzed
                          </span>
                          {activeBundle.oldContentAudit.staleYearsFound.length > 0 && (
                            <span className="text-rose-700 font-semibold">
                              Stale years: {activeBundle.oldContentAudit.staleYearsFound.join(", ")}
                            </span>
                          )}
                        </div>
                        {activeBundle.oldContentAudit.decaySignals.length > 0 && (
                          <ul className="list-disc pl-4 text-slate-700">
                            {activeBundle.oldContentAudit.decaySignals.map((sig, i) => (
                              <li key={i}>{sig}</li>
                            ))}
                          </ul>
                        )}
                        {activeBundle.oldContentAudit.sectionPlan.length > 0 && (
                          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                            {activeBundle.oldContentAudit.sectionPlan.map((sp, i) => (
                              <div
                                key={i}
                                className="flex items-center justify-between gap-2 rounded border border-slate-100 px-2 py-1"
                              >
                                <span className="truncate font-medium text-slate-800">{sp.heading}</span>
                                <span
                                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    sp.status === "KEEP"
                                      ? "bg-emerald-50 text-emerald-700"
                                      : sp.status === "PATCH"
                                      ? "bg-amber-50 text-amber-800"
                                      : "bg-indigo-50 text-indigo-700"
                                  }`}
                                >
                                  {sp.status}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Step 4: Preview, Publish & Backlinks */}
                {activeTab === "export" && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {/* Card A: Shareable External Draft Preview & Download */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                        <div className="text-xs font-bold text-slate-800">
                          1. Preview &amp; Export
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <a
                            href={`/api/modules/content/preview?id=${active.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white hover:bg-violet-700"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Preview
                            <ExternalLink className="h-3 w-3" />
                          </a>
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
                            Copy
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              triggerDownload(
                                `${active.targetKeyword.replace(/\s+/g, "-")}.html`,
                                hostedPreviewHtml,
                                "text/html"
                              )
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Download className="h-3.5 w-3.5" />
                            HTML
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
                            .MD
                          </button>
                        </div>
                      </div>

                      {/* Card B: Live Website URL + Verify + Publish */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                        <div className="text-xs font-bold text-slate-800">
                          2. Live Link &amp; Checks
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            value={active.liveUrl ?? ""}
                            onChange={(e) => updateLocal({ liveUrl: e.target.value })}
                            placeholder="https://client.com/article"
                            className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                          />
                          {active.liveUrl?.trim() && (
                            <a
                              href={
                                /^https?:\/\//i.test(active.liveUrl.trim())
                                  ? active.liveUrl.trim()
                                  : `https://${active.liveUrl.trim()}`
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                            >
                              Visit <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={busy || !(active.liveUrl?.trim())}
                            onClick={() => void saveActive({ checkLive: true })}
                            className="h-7 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                          >
                            Verify Tags
                          </button>
                          <button
                            type="button"
                            disabled={runningFreeQa || !(active.liveUrl?.trim())}
                            onClick={() => void runFreeLiveQa(false)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-40"
                          >
                            <PageSpeedBrandIcon className="h-3 w-3 shrink-0" />
                            {runningFreeQa ? "Testing..." : "Speed"}
                          </button>
                          <button
                            type="button"
                            disabled={runningFreeQa || !(active.liveUrl?.trim())}
                            onClick={() => void runFreeLiveQa(true)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2.5 text-[11px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-40"
                          >
                            <IndexNowBrandIcon className="h-3 w-3 shrink-0" />
                            IndexNow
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
                            onClick={() => void saveActive({ stage: "published" })}
                            className="h-7 rounded-md bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            Go Live
                          </button>
                        </div>
                        {activeBundle.pageSpeedReport && !activeBundle.pageSpeedReport.error && (
                          <div className="rounded border border-indigo-100 bg-white px-2 py-1 text-[10px] text-slate-700">
                            <strong>Mobile CWV:</strong> SEO {activeBundle.pageSpeedReport.seoScore}% · Perf {activeBundle.pageSpeedReport.performanceScore}%
                            {activeBundle.pageSpeedReport.lcpMs ? ` · LCP ${(activeBundle.pageSpeedReport.lcpMs / 1000).toFixed(1)}s` : ""}
                            {activeBundle.pageSpeedReport.cls !== undefined ? ` · CLS ${activeBundle.pageSpeedReport.cls}` : ""}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Optional Collapsible Technical Schema */}
                    {activeBundle.jsonLd && (
                      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <button
                            type="button"
                            onClick={() => setShowSchemaRaw((v) => !v)}
                            className="font-semibold text-slate-600 hover:text-slate-900"
                          >
                            {showSchemaRaw ? "Hide" : "Show"} Technical Google Schema Code (Optional)
                          </button>
                          <button
                            type="button"
                            onClick={() => void copyTextToClipboard(activeBundle.jsonLd!)}
                            className="font-semibold text-violet-700 hover:underline"
                          >
                            Copy Schema
                          </button>
                        </div>
                        {showSchemaRaw && (
                          <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-slate-900 p-2.5 text-[11px] text-emerald-300">
                            {activeBundle.jsonLd}
                          </pre>
                        )}
                      </div>
                    )}

                    {/* E2E Handoff to Backlinks & Outreach */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                      <input
                        value={active.reviewNote ?? ""}
                        onChange={(e) => updateLocal({ reviewNote: e.target.value })}
                        placeholder="Manager / client note..."
                        className="h-8 min-w-[200px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <a
                          href={`/backlinks?projectId=${active.projectId}`}
                          className="inline-flex h-8 items-center rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          3. Build Backlinks →
                        </a>
                        <a
                          href={`/outreach?projectId=${active.projectId}`}
                          className="inline-flex h-8 items-center rounded-lg border border-violet-200 bg-violet-50 px-3 text-xs font-semibold text-violet-700 hover:bg-violet-100"
                        >
                          4. Start Email Outreach →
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
