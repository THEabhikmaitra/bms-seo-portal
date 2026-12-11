"use client";

import React, { useState } from "react";
import {
  Activity,
  Bot,
  CheckCircle2,
  Globe2,
  Loader2,
  Pause,
  Play,
  ShieldCheck,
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
}: {
  user: SessionUser;
  initialWorkers: AgentWorkerRow[];
  initialLogs: AgentLogRow[];
  initialQaSummary: { total: number; pending: number; verified: number };
}) {
  const [nodes, setNodes] = useState<AgentWorkerRow[]>(initialWorkers);
  const [zeroHitl, setZeroHitl] = useState(initialWorkers[0]?.zeroHitl ?? true);
  const [logs, setLogs] = useState<AgentLogRow[]>(initialLogs);
  const [activeTask, setActiveTask] = useState("citation");
  const [riskThreshold, setRiskThreshold] = useState(initialWorkers[0]?.riskThreshold ?? 92);
  const [running, setRunning] = useState(false);
  const [quickUrl, setQuickUrl] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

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

          <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 lg:col-span-7">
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
      </main>
    </div>
  );
}
