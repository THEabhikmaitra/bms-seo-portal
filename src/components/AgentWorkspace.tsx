"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bot,
  CheckCircle2,
  Globe2,
  Loader2,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Webhook,
  Zap,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { ModuleHeader } from "./ModuleHeader";

export interface AgentWorkerRow {
  id: string;
  name: string;
  transport: string;
  enabled: boolean;
  concurrency: number;
  successRate: string;
  endpointHint: string;
  riskThreshold: number;
  zeroHitl: boolean;
}

export interface AgentLogRow {
  id: number;
  username: string;
  playbook: string;
  mode: string;
  level: string;
  message: string;
  createdAt: string;
}

export interface AgentRagPlaybookRow {
  id: number;
  domainPattern: string;
  cmsSignature: string;
  moduleScope: string;
  backlinkType: string;
  errorSignature: string;
  title: string;
  fixPatch: string;
  successCount: number;
  failCount: number;
  verifiedLive200: boolean;
}

export interface AgentExecutionOutcome {
  status: string;
  cmsSignature: string;
  formsFound: number;
  publishedUrl: string | null;
  backlinkId: number | null;
  advice: string;
  blocker?: { kind: string; requiresHitl: boolean; reason: string };
}

const TASKS = [
  { id: "citation", title: "Citations & Directories", rate: "28/hr", auto: true },
  { id: "web20", title: "Profile Links", rate: "14/hr", auto: true },
  { id: "broken", title: "Broken Link Check", rate: "9/hr", auto: false },
];

export function AgentWorkspace({
  user,
  initialWorkers,
  initialLogs,
  initialQaSummary,
  initialRagPlaybooks = [],
  initialSidecar = { online: false, url: "http://127.0.0.1:8091", engine: "ts-http-rag" },
}: {
  user: SessionUser;
  initialWorkers: AgentWorkerRow[];
  initialLogs: AgentLogRow[];
  initialQaSummary: { total: number; pending: number; verified: number };
  initialRagPlaybooks?: AgentRagPlaybookRow[];
  initialSidecar?: { online: boolean; url: string; engine: string };
}) {
  const [nodes, setNodes] = useState<AgentWorkerRow[]>(initialWorkers);
  const [zeroHitl, setZeroHitl] = useState(initialWorkers[0]?.zeroHitl ?? true);
  const [logs, setLogs] = useState<AgentLogRow[]>(initialLogs);
  const [ragPlaybooks, setRagPlaybooks] = useState<AgentRagPlaybookRow[]>(initialRagPlaybooks);
  const [activeTask, setActiveTask] = useState("citation");
  const [riskThreshold, setRiskThreshold] = useState(initialWorkers[0]?.riskThreshold ?? 92);
  const [running, setRunning] = useState(false);
  const [quickUrl, setQuickUrl] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  // Autonomous Browser + RAG Execution State
  const [targetSiteUrl, setTargetSiteUrl] = useState("");
  const [clientTargetUrl, setClientTargetUrl] = useState("");
  const [backlinkType, setBacklinkType] = useState("citation");
  const [anchorText, setAnchorText] = useState("");
  const [lastOutcome, setLastOutcome] = useState<AgentExecutionOutcome | null>(null);

  // Quick Teach Fix Patch to RAG State
  const [showTeach, setShowTeach] = useState(false);
  const [teachDomain, setTeachDomain] = useState("default");
  const [teachCms, setTeachCms] = useState("wordpress");
  const [teachTitle, setTeachTitle] = useState("");
  const [teachPatch, setTeachPatch] = useState("");

  async function toggleNode(node: AgentWorkerRow) {
    const res = await fetch("/api/modules/agent", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: node.id, enabled: !node.enabled }),
    });
    if (res.ok) {
      const data = (await res.json()) as { workers: AgentWorkerRow[] };
      setNodes(data.workers);
    }
  }

  async function toggleZeroHitl() {
    const next = !zeroHitl;
    setZeroHitl(next);
    const res = await fetch("/api/modules/agent", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ zeroHitl: next, riskThreshold }),
    });
    if (res.ok) {
      const data = (await res.json()) as { workers: AgentWorkerRow[] };
      setNodes(data.workers);
    }
  }

  async function runCycle() {
    if (running) return;
    setRunning(true);
    try {
      const pb = TASKS.find((p) => p.id === activeTask)?.title ?? "Sweep";
      const res = await fetch("/api/modules/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playbook: pb, zeroHitl, riskThreshold }),
      });
      if (res.ok) {
        const data = (await res.json()) as { logs: AgentLogRow[] };
        setLogs(data.logs);
      }
    } finally {
      setRunning(false);
    }
  }

  async function clearActivity() {
    const res = await fetch("/api/modules/agent", { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as { logs: AgentLogRow[] };
      setLogs(data.logs);
    }
  }

  async function pauseOrResumeAll(enable: boolean) {
    const res = await fetch("/api/modules/agent", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: enable }),
    });
    if (res.ok) {
      const data = (await res.json()) as { workers: AgentWorkerRow[] };
      setNodes(data.workers);
      setNotice(enable ? "Resumed all" : "Paused all");
    }
  }

  async function logCreatedBacklink(e: React.FormEvent) {
    e.preventDefault();
    if (!quickUrl.trim() || running) return;
    setRunning(true);
    setNotice(null);
    try {
      const pb = TASKS.find((p) => p.id === activeTask)?.title ?? "Agent Sync";
      const res = await fetch("/api/modules/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "log_backlink",
          publishedUrl: quickUrl.trim(),
          playbook: pb,
        }),
      });
      const data = (await res.json()) as {
        logs?: AgentLogRow[];
        duplicate?: boolean;
        error?: string;
      };
      if (res.ok && data.logs) {
        setLogs(data.logs);
        setQuickUrl("");
        setNotice(data.duplicate ? "Already in Backlinks" : "Synced to Backlinks");
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setRunning(false);
    }
  }

  async function executeBrowserRagTask(e: React.FormEvent) {
    e.preventDefault();
    if (!targetSiteUrl.trim() || !clientTargetUrl.trim() || running) return;
    setRunning(true);
    setNotice(null);
    setLastOutcome(null);
    try {
      const res = await fetch("/api/modules/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "execute_target",
          targetSiteUrl: targetSiteUrl.trim(),
          clientTargetUrl: clientTargetUrl.trim(),
          backlinkType,
          anchorText: anchorText.trim() || undefined,
          zeroHitl,
        }),
      });
      const data = (await res.json()) as {
        outcome?: AgentExecutionOutcome;
        logs?: AgentLogRow[];
        ragPlaybooks?: AgentRagPlaybookRow[];
        error?: string;
      };
      if (data.logs) setLogs(data.logs);
      if (data.ragPlaybooks) setRagPlaybooks(data.ragPlaybooks);
      if (res.ok && data.outcome) {
        setLastOutcome(data.outcome);
        setNotice(
          data.outcome.status === "verified_live"
            ? "Backlink verified & learned into RAG"
            : data.outcome.status === "hitl_paused"
            ? "Paused for HITL (CAPTCHA/WAF)"
            : `Inspected (${data.outcome.cmsSignature})`
        );
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setRunning(false);
    }
  }

  async function submitTeachPatch(e: React.FormEvent) {
    e.preventDefault();
    if (!teachTitle.trim() || !teachPatch.trim() || running) return;
    setRunning(true);
    try {
      const res = await fetch("/api/modules/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "learn_patch",
          domainPattern: teachDomain.trim() || "default",
          cmsSignature: teachCms,
          moduleScope: "agent",
          backlinkType,
          errorSignature: "manual_patch",
          title: teachTitle.trim(),
          fixPatch: teachPatch.trim(),
          verifiedLive200: true,
        }),
      });
      const data = (await res.json()) as {
        ragPlaybooks?: AgentRagPlaybookRow[];
        error?: string;
      };
      if (res.ok && data.ragPlaybooks) {
        setRagPlaybooks(data.ragPlaybooks);
        setTeachTitle("");
        setTeachPatch("");
        setShowTeach(false);
        setNotice("Saved Fix Patch to RAG Memory");
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setRunning(false);
    }
  }

  async function removeRagLesson(id: number) {
    const res = await fetch(`/api/modules/agent?playbookId=${id}`, { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as { ragPlaybooks?: AgentRagPlaybookRow[] };
      if (data.ragPlaybooks) setRagPlaybooks(data.ragPlaybooks);
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Agent"
        badgeClassName="border-emerald-200 bg-emerald-50 text-emerald-800"
        rightSlot={
          <div className="flex items-center gap-1.5">
            {notice && (
              <span className="rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                {notice}
              </span>
            )}
            <span
              title={initialSidecar.url}
              className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold ${
                initialSidecar.online
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-slate-100 text-slate-600"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  initialSidecar.online ? "bg-emerald-500" : "bg-slate-400"
                }`}
              />
              {initialSidecar.online ? `Browser-Use Online` : "Built-In TS+RAG Mode"}
            </span>
            <button
              type="button"
              onClick={() => void pauseOrResumeAll(!nodes.some((n) => n.enabled))}
              className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-semibold ${
                nodes.some((n) => n.enabled)
                  ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              }`}
            >
              {nodes.some((n) => n.enabled) ? (
                <>
                  <Pause className="h-3 w-3" aria-hidden="true" />
                  <span>Pause All</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" aria-hidden="true" />
                  <span>Resume All</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void toggleZeroHitl()}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-semibold transition-colors ${
                zeroHitl
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{zeroHitl ? "Auto Mode" : "Review Mode"}</span>
            </button>
          </div>
        }
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-2.5 p-2.5">
        <section className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Channels</span>
              <Webhook className="h-3.5 w-3.5 text-emerald-600" />
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
              {nodes.filter((n) => n.enabled).length} / {nodes.length}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Autonomy</span>
              <Bot className="h-3.5 w-3.5 text-blue-600" />
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
              {zeroHitl ? "100%" : `${riskThreshold}%`}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Workers</span>
              <Globe2 className="h-3.5 w-3.5 text-indigo-600" />
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
              {nodes.reduce((sum, n) => sum + (n.enabled ? n.concurrency : 0), 0)}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Verified Links</span>
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
              {initialQaSummary.verified} / {initialQaSummary.total}
            </div>
          </div>
        </section>

        <div className="grid flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-5">
            <section className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                  Run Browser + RAG Agent
                </h2>
                <span className="text-[10px] font-semibold text-slate-500">
                  {ragPlaybooks.length} RAG lessons
                </span>
              </div>
              <form onSubmit={executeBrowserRagTask} className="space-y-2">
                <input
                  required
                  value={targetSiteUrl}
                  onChange={(e) => setTargetSiteUrl(e.target.value)}
                  placeholder="Target site URL (directory / profile / Web 2.0 / blog)..."
                  className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    required
                    value={clientTargetUrl}
                    onChange={(e) => setClientTargetUrl(e.target.value)}
                    placeholder="Client URL (https://...)"
                    className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs"
                  />
                  <select
                    value={backlinkType}
                    onChange={(e) => setBacklinkType(e.target.value)}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                  >
                    <option value="citation">Citation / Dir</option>
                    <option value="profile">Profile Bio</option>
                    <option value="web20">Web 2.0</option>
                    <option value="forum">Forum</option>
                    <option value="comment">Comment</option>
                    <option value="article">Article / Guest</option>
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    value={anchorText}
                    onChange={(e) => setAnchorText(e.target.value)}
                    placeholder="Anchor / Business name (optional)"
                    className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={running || !targetSiteUrl.trim() || !clientTargetUrl.trim()}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                  >
                    {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bot className="h-3.5 w-3.5" />}
                    Execute
                  </button>
                </div>
              </form>

              {lastOutcome && (
                <div
                  className={`mt-2.5 rounded-lg border p-2.5 text-[11px] ${
                    lastOutcome.status === "hitl_paused"
                      ? "border-amber-300 bg-amber-50 text-amber-900"
                      : lastOutcome.status === "verified_live"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-slate-200 bg-slate-50 text-slate-800"
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span className="flex items-center gap-1">
                      {lastOutcome.status === "hitl_paused" && (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                      )}
                      CMS: {lastOutcome.cmsSignature} · Forms: {lastOutcome.formsFound}
                    </span>
                    <span className="uppercase">{lastOutcome.status.replace("_", " ")}</span>
                  </div>
                  <p className="mt-1 opacity-90">{lastOutcome.advice}</p>
                  {lastOutcome.publishedUrl && (
                    <a
                      href={lastOutcome.publishedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-block font-semibold text-indigo-700 underline"
                    >
                      {lastOutcome.publishedUrl}
                    </a>
                  )}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-3">
              <h2 className="mb-2 text-xs font-bold text-slate-800">Connectors</h2>
              <div className="space-y-1.5">
                {nodes.map((n) => (
                  <div
                    key={n.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          n.enabled ? "bg-emerald-500" : "bg-slate-300"
                        }`}
                      />
                      <span className="text-xs font-semibold text-slate-900">{n.name}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {n.transport}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void toggleNode(n)}
                      className={`inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold ${
                        n.enabled
                          ? "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {n.enabled ? (
                        <>
                          <Pause className="h-3 w-3" /> Active
                        </>
                      ) : (
                        <>
                          <Play className="h-3 w-3" /> Paused
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Activity className="h-3.5 w-3.5 text-emerald-600" />
                  Run Queue
                </h2>
                <span className="text-[11px] font-semibold tabular-nums text-slate-500">
                  Min {riskThreshold}%
                </span>
              </div>
              <div className="space-y-1.5">
                {TASKS.map((pb) => (
                  <button
                    key={pb.id}
                    type="button"
                    onClick={() => setActiveTask(pb.id)}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs ${
                      activeTask === pb.id
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span className="font-semibold">{pb.title}</span>
                    <span className="text-[11px] opacity-80">{pb.rate}</span>
                  </button>
                ))}
              </div>

              <input
                type="range"
                aria-label="Confidence threshold"
                min={75}
                max={99}
                value={riskThreshold}
                onChange={(e) => setRiskThreshold(Number(e.target.value))}
                className="mt-3 w-full accent-slate-900"
              />

              <button
                type="button"
                disabled={running}
                onClick={() => void runCycle()}
                className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {running ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                {running ? "Running..." : "Run Now"}
              </button>

              <form onSubmit={logCreatedBacklink} className="mt-2.5 flex items-center gap-1.5 border-t border-slate-100 pt-2.5">
                <input
                  value={quickUrl}
                  onChange={(e) => setQuickUrl(e.target.value)}
                  placeholder="Sync created backlink URL..."
                  className="h-7.5 min-w-0 flex-1 rounded-md border border-slate-200 px-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={running || !quickUrl.trim()}
                  className="h-7.5 shrink-0 rounded-md bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  Sync Link
                </button>
              </form>
            </section>
          </div>

          <div className="flex flex-col gap-2.5 lg:col-span-7">
            <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <BookOpen className="h-3.5 w-3.5 text-indigo-600" />
                  RAG Self-Learning Playbook Memory
                </h2>
                <button
                  type="button"
                  onClick={() => setShowTeach((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <Plus className="h-3 w-3" />
                  Teach Fix Patch
                </button>
              </div>

              {showTeach && (
                <form
                  onSubmit={submitTeachPatch}
                  className="mb-2.5 space-y-1.5 rounded-lg border border-indigo-200 bg-indigo-50/50 p-2.5"
                >
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      value={teachDomain}
                      onChange={(e) => setTeachDomain(e.target.value)}
                      placeholder="Domain (or default)"
                      className="h-7 rounded border border-slate-200 bg-white px-2 text-xs"
                    />
                    <input
                      value={teachCms}
                      onChange={(e) => setTeachCms(e.target.value)}
                      placeholder="CMS (wordpress, discourse...)"
                      className="h-7 rounded border border-slate-200 bg-white px-2 text-xs"
                    />
                    <input
                      required
                      value={teachTitle}
                      onChange={(e) => setTeachTitle(e.target.value)}
                      placeholder="Short lesson title..."
                      className="h-7 rounded border border-slate-200 bg-white px-2 text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      required
                      value={teachPatch}
                      onChange={(e) => setTeachPatch(e.target.value)}
                      placeholder="How to fix/submit when this issue happens..."
                      className="h-7 min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={running}
                      className="h-7 rounded bg-indigo-600 px-2.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
                    >
                      Save RAG
                    </button>
                  </div>
                </form>
              )}

              <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto">
                {ragPlaybooks.map((pb) => (
                  <div key={pb.id} className="flex items-start justify-between gap-2 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900">{pb.title}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          {pb.cmsSignature}
                        </span>
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                          {pb.moduleScope}:{pb.backlinkType}
                        </span>
                        {pb.verifiedLive200 && (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                            200 QA
                          </span>
                        )}
                      </div>
                      {pb.fixPatch && (
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">
                          {pb.fixPatch}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-[10px] tabular-nums text-slate-500">
                      <span>+{pb.successCount}/-{pb.failCount}</span>
                      <button
                        type="button"
                        onClick={() => void removeRagLesson(pb.id)}
                        title="Remove lesson"
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3">
            <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 className="text-xs font-bold text-slate-800">Recent Activity</h2>
              <button
                type="button"
                onClick={() => void clearActivity()}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              >
                <Trash2 className="h-3 w-3" />
                Clear
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {logs.map((row) => {
                const ts = new Date(row.createdAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                });
                return (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2
                        className={`h-3.5 w-3.5 shrink-0 ${
                          row.level === "ok" ? "text-emerald-600" : "text-slate-400"
                        }`}
                      />
                      <span className="truncate font-medium text-slate-800">
                        {row.playbook}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                        {row.level === "ok" ? "Done" : "Queued"}
                      </span>
                      <span>{ts}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
