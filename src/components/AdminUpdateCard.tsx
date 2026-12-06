"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Loader2,
  Power,
  RefreshCw,
  RotateCw,
  ShieldCheck,
} from "lucide-react";

interface RemoteUpdateInfo {
  currentVersion: string;
  latestVersion: string | null;
  latestTag: string | null;
  releaseUrl: string | null;
  releaseNotes: string | null;
  remoteCommitSha: string | null;
  localCommitSha: string | null;
  updateAvailable: boolean;
  offlineMode: boolean;
  hasGit: boolean;
  checkedAt: string;
}

interface UpdateJobState {
  phase: "idle" | "running" | "ready_to_restart" | "completed" | "failed";
  percent: number;
  stepLabel: string;
  logs: string[];
  backupFile: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  requiresRestart: boolean;
}

export function AdminUpdateCard({
  isPrimaryAdmin,
  showBanner,
  onUpdateAvailableChange,
}: {
  isPrimaryAdmin: boolean;
  showBanner: (type: "ok" | "err", text: string) => void;
  onUpdateAvailableChange?: (available: boolean) => void;
}) {
  const [remote, setRemote] = useState<RemoteUpdateInfo | null>(null);
  const [job, setJob] = useState<UpdateJobState | null>(null);
  const [checking, setChecking] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState("");
  const [activeMaintenance, setActiveMaintenance] = useState<string | null>(null);
  const [restartStatus, setRestartStatus] = useState<
    "idle" | "restarting" | "ready_to_refresh"
  >("idle");

  const fetchStatus = useCallback(
    async (opts?: { refresh?: boolean; statusOnly?: boolean }) => {
      const sp = new URLSearchParams();
      if (opts?.refresh) sp.set("refresh", "1");
      if (opts?.statusOnly) sp.set("status", "1");
      const res = await fetch(`/api/admin/update?${sp.toString()}`);
      if (!res.ok) return;
      const d = (await res.json()) as {
        remote: RemoteUpdateInfo | null;
        job: UpdateJobState;
        maintenanceMessage: string | null;
      };
      if (d.remote) {
        setRemote(d.remote);
        onUpdateAvailableChange?.(d.remote.updateAvailable);
      }
      setJob(d.job);
      setActiveMaintenance(d.maintenanceMessage);
      if (d.maintenanceMessage && !maintenanceMsg) {
        setMaintenanceMsg(d.maintenanceMessage);
      }
    },
    [maintenanceMsg, onUpdateAvailableChange]
  );

  useEffect(() => {
    void fetchStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (job?.phase !== "running") return;
    const id = setInterval(() => {
      void fetchStatus({ statusOnly: true });
    }, 800);
    return () => clearInterval(id);
  }, [job?.phase, fetchStatus]);

  useEffect(() => {
    if (restartStatus !== "restarting") return;
    let alive = true;
    const poll = setInterval(async () => {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (res.ok && alive) {
          setRestartStatus("ready_to_refresh");
          clearInterval(poll);
        }
      } catch {
        // Expected briefly while server swaps .next and restarts
      }
    }, 1000);
    return () => {
      alive = false;
      clearInterval(poll);
    };
  }, [restartStatus]);

  async function handleCheckNow() {
    setChecking(true);
    try {
      await fetchStatus({ refresh: true });
      showBanner("ok", "Checked GitHub for latest BMS version");
    } finally {
      setChecking(false);
    }
  }

  async function handleStartUpdate() {
    const res = await fetch("/api/admin/update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start_update" }),
    });
    const d = (await res.json()) as { job?: UpdateJobState; error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "Unable to start update");
      return;
    }
    if (d.job) setJob(d.job);
  }

  async function handleRestartNow() {
    setRestartStatus("restarting");
    try {
      const res = await fetch("/api/admin/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "apply_restart" }),
      });
      if (!res.ok) {
        setRestartStatus("idle");
        showBanner("err", "Restart trigger failed (Primary Admin required)");
      }
    } catch {
      // Server may terminate immediately after flushing restart
    }
  }

  async function handleResetJob() {
    await fetch("/api/admin/update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset_job" }),
    });
    void fetchStatus({ statusOnly: true });
  }

  async function handleSaveMaintenance(msg: string | null) {
    const res = await fetch("/api/admin/update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set_maintenance", message: msg }),
    });
    if (res.ok) {
      setActiveMaintenance(msg);
      showBanner(
        "ok",
        msg ? "Maintenance notice shown to workspace users" : "Maintenance notice cleared"
      );
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <ArrowUpCircle className="h-4 w-4 text-indigo-600" />
            1-Click Portal Update (Zero Data Loss)
            {remote?.updateAvailable && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                New Update Available
              </span>
            )}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Current:{" "}
            <span className="font-mono font-semibold text-slate-800">
              v{remote?.currentVersion ?? "1.0.0"}
            </span>
            {remote?.localCommitSha && (
              <span className="ml-1 font-mono text-[11px] text-slate-400">
                ({remote.localCommitSha})
              </span>
            )}
            {remote?.latestTag && (
              <span className="ml-2">
                · Latest:{" "}
                <span className="font-mono font-semibold text-emerald-700">
                  {remote.latestTag}
                </span>
                {remote.remoteCommitSha && ` (${remote.remoteCommitSha})`}
              </span>
            )}
            {remote?.offlineMode && (
              <span className="ml-2 text-amber-700">
                · Offline Mode (auto GitHub check paused)
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={checking || job?.phase === "running"}
            onClick={() => void handleCheckNow()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
            Check Update
          </button>

          {job?.phase !== "ready_to_restart" && (
            <button
              type="button"
              disabled={
                !isPrimaryAdmin ||
                !remote?.hasGit ||
                remote?.offlineMode ||
                job?.phase === "running"
              }
              onClick={() => void handleStartUpdate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {job?.phase === "running" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowUpCircle className="h-3.5 w-3.5" />
              )}
              {job?.phase === "running" ? `Updating (${job.percent}%)` : "1-Click Safe Update"}
            </button>
          )}
        </div>
      </div>

      {!isPrimaryAdmin && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
          Only the Primary Admin can run server updates or restarts.
        </p>
      )}

      {/* Real Progress Bar */}
      {job && job.phase !== "idle" && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-slate-800">{job.stepLabel}</span>
            <span className="font-mono tabular-nums text-indigo-700">
              {job.percent}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={job.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
          >
            <div
              className={`h-full transition-all duration-300 ${
                job.phase === "failed"
                  ? "bg-rose-600"
                  : job.phase === "ready_to_restart"
                  ? "bg-emerald-600"
                  : "bg-indigo-600"
              }`}
              style={{ width: `${Math.min(100, Math.max(0, job.percent))}%` }}
            />
          </div>

          {job.backupFile && (
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              Auto-backup created before update:{" "}
              <code className="rounded bg-white px-1 py-0.5 font-mono text-[10px]">
                {job.backupFile}
              </code>
            </div>
          )}

          {job.logs.length > 0 && (
            <div className="max-h-24 overflow-y-auto rounded border border-slate-200 bg-slate-900 p-2 font-mono text-[10px] leading-relaxed text-slate-200">
              {job.logs.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
            </div>
          )}

          {job.phase === "failed" && job.error && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-700">
              <span>{job.error}</span>
              <button
                type="button"
                onClick={() => void handleResetJob()}
                className="shrink-0 rounded border border-rose-300 bg-white px-2 py-0.5 text-[11px] font-semibold"
              >
                Dismiss
              </button>
            </div>
          )}

          {job.phase === "ready_to_restart" && restartStatus === "idle" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Update staged (100%). PostgreSQL data &amp; .env untouched. Restart or Refresh to activate!
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRestartNow()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Power className="h-3.5 w-3.5" />
                  Restart Server Now
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Refresh Only
                </button>
              </div>
            </div>
          )}

          {restartStatus === "restarting" && (
            <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs font-semibold text-indigo-800">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              Swapping staged bundle &amp; restarting Next.js server... waiting for /api/health (sessions &amp; DB stay intact).
            </div>
          )}

          {restartStatus === "ready_to_refresh" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-100 p-3">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                Server updated &amp; online! Refresh page to load the new UI.
              </div>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Refresh Page Now
              </button>
            </div>
          )}
        </div>
      )}

      {/* Pre-Update Team Maintenance Notice */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 text-xs">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
          Team Banner:
        </span>
        <input
          value={maintenanceMsg}
          disabled={!isPrimaryAdmin}
          onChange={(e) => setMaintenanceMsg(e.target.value)}
          placeholder="Portal updating in 5 min — please save current entries"
          className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
        />
        <button
          type="button"
          disabled={!isPrimaryAdmin}
          onClick={() => void handleSaveMaintenance(maintenanceMsg || "Portal updating soon — please save your work.")}
          className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
        >
          Show Notice
        </button>
        {activeMaintenance && (
          <button
            type="button"
            disabled={!isPrimaryAdmin}
            onClick={() => {
              setMaintenanceMsg("");
              void handleSaveMaintenance(null);
            }}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
