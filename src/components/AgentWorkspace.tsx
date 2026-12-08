"use client";

import React, { useState } from "react";
import {
  Activity,
  Bot,
  Cpu,
  Globe2,
  Loader2,
  Pause,
  Play,
  ShieldCheck,
  Terminal,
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

const PLAYBOOKS = [
  {
    id: "citation",
    title: "Citation & Directory Sync + QA Sweep",
    channel: "API + Headless",
    rate: "28 links/hr",
    zeroHitl: true,
  },
  {
    id: "web20",
    title: "Technical Profile & Bio Links",
    channel: "Browser Worker",
    rate: "14 links/hr",
    zeroHitl: true,
  },
  {
    id: "broken",
    title: "Broken Outbound Reclamation",
    channel: "MCP + Webhook",
    rate: "9 links/hr",
    zeroHitl: false,
  },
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
  const [activePlaybook, setActivePlaybook] = useState("citation");
  const [riskThreshold, setRiskThreshold] = useState(initialWorkers[0]?.riskThreshold ?? 92);
  const [running, setRunning] = useState(false);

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
      const pb = PLAYBOOKS.find((p) => p.id === activePlaybook)?.title ?? "Automation";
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

  async function clearConsole() {
    const res = await fetch("/api/modules/agent", { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as { logs: AgentLogRow[] };
      setLogs(data.logs);
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-slate-950 text-slate-100">
      <div className="bg-white text-slate-900">
        <ModuleHeader
          user={user}
          moduleName="Agent"
          badgeClassName="border-emerald-200 bg-emerald-50 text-emerald-800"
          subtitle="Autonomous 0-HITL backlink execution engine via API, MCP & Playwright"
          rightSlot={
            <button
              type="button"
              onClick={() => void toggleZeroHitl()}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-bold transition-colors ${
                zeroHitl
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-amber-300 bg-amber-50 text-amber-800"
              }`}
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{zeroHitl ? "Autonomous: 0-HITL" : "Guard: HITL Escalation"}</span>
            </button>
          }
        />
      </div>

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 p-3">
        <section className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Active Connectors</span>
              <Webhook className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-white">
              {nodes.filter((n) => n.enabled).length} / {nodes.length}
            </div>
            <div className="text-[11px] text-emerald-400">PostgreSQL persisted state</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Zero-Human Autonomy</span>
              <Bot className="h-3.5 w-3.5 text-cyan-400" />
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-white">
              {zeroHitl ? "100% Auto" : "Hybrid"}
            </div>
            <div className="text-[11px] text-slate-400">
              Confidence gate &ge; {riskThreshold}%
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Browser Nodes</span>
              <Globe2 className="h-3.5 w-3.5 text-indigo-400" />
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-white">
              {nodes.reduce((sum, n) => sum + (n.enabled ? n.concurrency : 0), 0)} Threads
            </div>
            <div className="text-[11px] text-slate-400">
              QA: {initialQaSummary.verified} live / {initialQaSummary.pending} pending
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Safety Guardrails</span>
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-white">SSRF + Lock</div>
            <div className="text-[11px] text-slate-400">pg_try_advisory_lock(884201)</div>
          </div>
        </section>

        <div className="grid flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            <section className="rounded-xl border border-slate-800 bg-slate-900 p-3">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-200">
                  <Cpu className="h-3.5 w-3.5 text-emerald-400" />
                  Transport Connectors
                </h2>
                <span className="text-[11px] text-slate-400">API / MCP / Browser</span>
              </div>
              <div className="space-y-2">
                {nodes.map((n) => (
                  <div
                    key={n.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/80 p-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            n.enabled ? "bg-emerald-400" : "bg-slate-600"
                          }`}
                        />
                        <span className="text-xs font-bold text-white">{n.name}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-cyan-300">
                          {n.transport}
                        </span>
                      </div>
                      <div className="mt-1 truncate font-mono text-[10px] text-slate-400">
                        {n.endpointHint} · {n.successRate} ok
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void toggleNode(n)}
                      className={`inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold ${
                        n.enabled
                          ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                          : "bg-slate-800 text-slate-400 hover:text-white"
                      }`}
                    >
                      {n.enabled ? (
                        <>
                          <Pause className="h-3 w-3" /> Pause
                        </>
                      ) : (
                        <>
                          <Play className="h-3 w-3" /> Enable
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-slate-800 bg-slate-900 p-3">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-200">
                  <Activity className="h-3.5 w-3.5 text-cyan-400" />
                  Execution Playbooks & HITL Threshold
                </h2>
              </div>
              <div className="space-y-1.5">
                {PLAYBOOKS.map((pb) => (
                  <button
                    key={pb.id}
                    type="button"
                    onClick={() => setActivePlaybook(pb.id)}
                    className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs ${
                      activePlaybook === pb.id
                        ? "border-emerald-500/60 bg-emerald-500/10 text-white"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div>
                      <div className="font-semibold">{pb.title}</div>
                      <div className="text-[10px] text-slate-400">{pb.channel}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-[11px] text-emerald-400">{pb.rate}</div>
                      <div className="text-[10px] text-slate-400">
                        {pb.zeroHitl ? "0-HITL" : "HITL Check"}
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                <div className="flex items-center justify-between text-[11px] text-slate-300">
                  <span>Auto-Approve Confidence Threshold</span>
                  <span className="font-mono font-bold text-emerald-400">{riskThreshold}%</span>
                </div>
                <input
                  type="range"
                  min={75}
                  max={99}
                  value={riskThreshold}
                  onChange={(e) => setRiskThreshold(Number(e.target.value))}
                  className="mt-1.5 w-full accent-emerald-400"
                />
              </div>

              <button
                type="button"
                disabled={running}
                onClick={() => void runCycle()}
                className="mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {running ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                {running ? "Running HTTP + QA Sweep..." : "Dispatch Autonomous Cycle"}
              </button>
            </section>
          </div>

          <section className="flex flex-col rounded-xl border border-slate-800 bg-slate-900 p-3 lg:col-span-7">
            <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
              <h2 className="flex items-center gap-1.5 font-mono text-xs font-bold text-emerald-400">
                <Terminal className="h-3.5 w-3.5" />
                live-agent-stream.log (PostgreSQL)
              </h2>
              <button
                type="button"
                onClick={() => void clearConsole()}
                className="rounded border border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:bg-slate-800"
              >
                Clear Console
              </button>
            </div>
            <div className="flex-1 rounded-lg border border-slate-800 bg-black/70 p-3 font-mono text-[11px] leading-6 text-slate-300">
              {logs.map((row) => {
                const ts = new Date(row.createdAt).toTimeString().slice(0, 8);
                return (
                  <div
                    key={row.id}
                    className={
                      row.level === "ok" ? "text-emerald-300" : "text-cyan-200"
                    }
                  >
                    [{ts}] [{row.mode}] {row.message}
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
