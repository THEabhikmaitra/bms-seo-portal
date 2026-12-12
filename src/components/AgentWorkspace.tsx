"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Folder,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Tag,
  Terminal,
  Trash2,
  User,
  Users,
  Zap,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { pickBestSiteAccount } from "@/lib/agent-rag";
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

export interface SafeSiteAccountOption {
  id: number;
  projectId: number | null;
  domain: string;
  loginUrl: string | null;
  label: string;
  username: string;
  sessionKey: string;
  status: string;
  lastLoginAt: string | null;
}

export interface AgentProjectOption {
  id: number;
  name: string;
  domain: string;
}

const LINK_TYPES = [
  { id: "telegraph", label: "Telegraph", Icon: Zap },
  { id: "citation", label: "Directory", Icon: Building2 },
  { id: "profile", label: "Profile", Icon: User },
  { id: "article", label: "Article", Icon: FileText },
  { id: "comment", label: "Comment", Icon: MessageCircle },
  { id: "forum", label: "Forum", Icon: Users },
] as const;

export function AgentWorkspace({
  user,
  initialWorkers,
  initialLogs,
  initialQaSummary,
  initialRagPlaybooks = [],
  initialSidecar = { online: false, url: "http://127.0.0.1:8091", engine: "ts-http-rag" },
  initialSidecarLogs = [],
  initialSiteAccounts = [],
  initialProjects = [],
}: {
  user: SessionUser;
  initialWorkers: AgentWorkerRow[];
  initialLogs: AgentLogRow[];
  initialQaSummary: { total: number; pending: number; verified: number };
  initialRagPlaybooks?: AgentRagPlaybookRow[];
  initialSidecar?: { online: boolean; url: string; engine: string };
  initialSidecarLogs?: Array<{ ts: string; level: string; msg: string }>;
  initialSiteAccounts?: SafeSiteAccountOption[];
  initialProjects?: AgentProjectOption[];
}) {
  const [nodes, setNodes] = useState<AgentWorkerRow[]>(initialWorkers);
  const [zeroHitl, setZeroHitl] = useState(initialWorkers[0]?.zeroHitl ?? true);
  const [logs, setLogs] = useState<AgentLogRow[]>(initialLogs);
  const [ragPlaybooks, setRagPlaybooks] = useState<AgentRagPlaybookRow[]>(initialRagPlaybooks);
  const [sidecar, setSidecar] = useState(initialSidecar);
  const [sidecarLogs, setSidecarLogs] = useState(initialSidecarLogs);
  const [qaSummary, setQaSummary] = useState(initialQaSummary);
  const [siteAccounts, setSiteAccounts] = useState<SafeSiteAccountOption[]>(initialSiteAccounts);
  const [projects, setProjects] = useState<AgentProjectOption[]>(initialProjects);

  // Create Backlink state + strict per-project session selection
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(
    initialProjects[0]?.id ?? null
  );
  const [selectedSiteAccountId, setSelectedSiteAccountId] = useState<number | null>(null);
  const [targetSiteUrl, setTargetSiteUrl] = useState("");
  const [clientTargetUrl, setClientTargetUrl] = useState(
    initialProjects[0]?.domain ? `https://${initialProjects[0].domain}/` : ""
  );
  const [backlinkType, setBacklinkType] = useState("citation");
  const [anchorText, setAnchorText] = useState("");
  const [showOptional, setShowOptional] = useState(false);

  // Clean right-pane tab state + collapsible advanced tools
  const [rightTab, setRightTab] = useState<"activity" | "fixes" | "logins" | "console">("activity");
  const [showTools, setShowTools] = useState(false);
  const [showTeach, setShowTeach] = useState(false);
  const [showAddLogin, setShowAddLogin] = useState(false);
  const [acctProjectId, setAcctProjectId] = useState<string>(
    initialProjects[0]?.id ? String(initialProjects[0].id) : ""
  );
  const [acctDomain, setAcctDomain] = useState("");
  const [acctUsername, setAcctUsername] = useState("");
  const [acctPassword, setAcctPassword] = useState("");
  const [acctLoginUrl, setAcctLoginUrl] = useState("");

  // Quick tools state
  const [quickUrl, setQuickUrl] = useState("");
  const [teachDomain, setTeachDomain] = useState("default");
  const [teachTitle, setTeachTitle] = useState("");
  const [teachPatch, setTeachPatch] = useState("");

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const hasActiveJob = logs.some((l) => l.level === "running");
  const latestRun = logs[0] ?? null;

  const parsedDomain = (() => {
    const raw = targetSiteUrl.trim();
    if (!raw) return "";
    try {
      const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      return u.hostname.replace(/^www\./i, "").toLowerCase();
    } catch {
      return raw.replace(/^https?:\/\//i, "").split("/")[0].replace(/^www\./i, "").toLowerCase();
    }
  })();

  const resolvedAccount = pickBestSiteAccount(siteAccounts, {
    domain: parsedDomain,
    projectId: selectedProjectId,
    accountId: selectedSiteAccountId,
  });

  const matchingAccounts = siteAccounts.filter((a) => {
    const ad = a.domain.trim().toLowerCase().replace(/^www\./, "");
    const domainOk =
      !parsedDomain ||
      (Boolean(ad) &&
        (parsedDomain === ad ||
          parsedDomain.endsWith(`.${ad}`) ||
          ad.endsWith(`.${parsedDomain}`)));
    const projOk =
      a.projectId === null || selectedProjectId === null || a.projectId === selectedProjectId;
    return domainOk && projOk;
  });

  function applyAgentPollPayload(data: {
    logs?: AgentLogRow[];
    ragPlaybooks?: AgentRagPlaybookRow[];
    sidecar?: typeof initialSidecar;
    sidecarLogs?: Array<{ ts: string; level: string; msg: string }>;
    qaSummary?: typeof initialQaSummary;
    siteAccounts?: SafeSiteAccountOption[];
    projects?: AgentProjectOption[];
  }) {
    if (data.logs) setLogs(data.logs);
    if (data.ragPlaybooks) setRagPlaybooks(data.ragPlaybooks);
    if (data.sidecar) setSidecar(data.sidecar);
    if (data.sidecarLogs) setSidecarLogs(data.sidecarLogs);
    if (data.qaSummary) setQaSummary(data.qaSummary);
    if (data.siteAccounts) setSiteAccounts(data.siteAccounts);
    if (data.projects) setProjects(data.projects);
  }

  // Live poll while bot is running so Chrome progress updates without page reload
  useEffect(() => {
    if (!hasActiveJob) return;
    const t = setInterval(async () => {
      try {
        const res = await fetch("/api/modules/agent");
        if (!res.ok) return;
        const data = (await res.json()) as Parameters<typeof applyAgentPollPayload>[0];
        applyAgentPollPayload(data);
      } catch {
        // Ignore transient poll error
      }
    }, 2500);
    return () => clearInterval(t);
  }, [hasActiveJob]);

  async function refreshAgentState() {
    try {
      const res = await fetch("/api/modules/agent");
      if (!res.ok) return;
      const data = (await res.json()) as Parameters<typeof applyAgentPollPayload>[0];
      applyAgentPollPayload(data);
    } catch {
      // Ignore network hiccup
    }
  }

  async function toggleZeroHitl() {
    const next = !zeroHitl;
    setZeroHitl(next);
    const res = await fetch("/api/modules/agent", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ zeroHitl: next }),
    });
    if (res.ok) {
      const data = (await res.json()) as { workers: AgentWorkerRow[] };
      setNodes(data.workers);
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
      setNotice(enable ? "Active" : "Paused");
    }
  }

  async function openLoginChrome(opts?: {
    url?: string;
    projectId?: number | null;
    siteAccountId?: number | null;
  }) {
    const rawUrl = (opts?.url ?? targetSiteUrl).trim();
    if (!rawUrl || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "open_login",
          url: rawUrl,
          projectId: opts?.projectId !== undefined ? opts.projectId : selectedProjectId,
          siteAccountId:
            opts?.siteAccountId !== undefined
              ? opts.siteAccountId
              : selectedSiteAccountId || resolvedAccount.account?.id || null,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      setNotice(data.message || data.error || "Check Chrome window");
      setRightTab("console");
      await refreshAgentState();
    } finally {
      setBusy(false);
    }
  }

  async function startBot(e: React.FormEvent) {
    e.preventDefault();
    if (!targetSiteUrl.trim() || !clientTargetUrl.trim() || busy) return;
    setBusy(true);
    setNotice(null);
    setRightTab("activity");
    try {
      const res = await fetch("/api/modules/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "execute_target",
          projectId: selectedProjectId,
          siteAccountId: selectedSiteAccountId || resolvedAccount.account?.id || null,
          targetSiteUrl: targetSiteUrl.trim(),
          clientTargetUrl: clientTargetUrl.trim(),
          backlinkType,
          anchorText: anchorText.trim() || undefined,
          zeroHitl,
        }),
      });
      const data = (await res.json()) as {
        started?: boolean;
        logs?: AgentLogRow[];
        error?: string;
      };
      if (data.logs) setLogs(data.logs);
      if (res.ok && data.started) {
        setNotice("Chrome Bot running...");
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function runQaCheck() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/modules/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playbook: "QA Check", zeroHitl }),
      });
      if (res.ok) {
        const data = (await res.json()) as { logs: AgentLogRow[] };
        setLogs(data.logs);
        setNotice("QA Check done");
      }
    } finally {
      setBusy(false);
    }
  }

  async function syncManualLink(e: React.FormEvent) {
    e.preventDefault();
    if (!quickUrl.trim() || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/modules/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "log_backlink",
          publishedUrl: quickUrl.trim(),
          targetUrlHint: clientTargetUrl.trim() || undefined,
          playbook: "Manual Save",
        }),
      });
      const data = (await res.json()) as { logs?: AgentLogRow[]; error?: string };
      if (res.ok && data.logs) {
        setLogs(data.logs);
        setQuickUrl("");
        setNotice("Link Saved");
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitTeachPatch(e: React.FormEvent) {
    e.preventDefault();
    if (!teachTitle.trim() || !teachPatch.trim() || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/modules/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "learn_patch",
          domainPattern: teachDomain.trim() || "default",
          cmsSignature: "generic",
          moduleScope: "agent",
          backlinkType,
          errorSignature: "manual_patch",
          title: teachTitle.trim(),
          fixPatch: teachPatch.trim(),
          verifiedLive200: true,
        }),
      });
      const data = (await res.json()) as { ragPlaybooks?: AgentRagPlaybookRow[]; error?: string };
      if (res.ok && data.ragPlaybooks) {
        setRagPlaybooks(data.ragPlaybooks);
        setTeachTitle("");
        setTeachPatch("");
        setShowTeach(false);
        setNotice("Fix Saved");
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function removeRagLesson(id: number) {
    const res = await fetch(`/api/modules/agent?playbookId=${id}`, { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as { ragPlaybooks?: AgentRagPlaybookRow[] };
      if (data.ragPlaybooks) setRagPlaybooks(data.ragPlaybooks);
    }
  }

  async function saveSiteAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!acctDomain.trim() || !acctUsername.trim() || !acctPassword.trim() || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_site_account",
          projectId: acctProjectId ? Number(acctProjectId) : null,
          domain: acctDomain.trim(),
          loginUrl: acctLoginUrl.trim() || null,
          username: acctUsername.trim(),
          password: acctPassword,
        }),
      });
      const data = (await res.json()) as {
        siteAccounts?: SafeSiteAccountOption[];
        account?: SafeSiteAccountOption;
        error?: string;
      };
      if (res.ok && data.siteAccounts) {
        setSiteAccounts(data.siteAccounts);
        if (data.account) {
          setSelectedSiteAccountId(data.account.id);
        }
        setAcctUsername("");
        setAcctPassword("");
        setAcctLoginUrl("");
        setShowAddLogin(false);
        setNotice("Login saved (AES-256 encrypted)");
      } else {
        setNotice(data.error || "Could not save login");
      }
    } finally {
      setBusy(false);
    }
  }

  async function removeSiteAccount(accountId: number) {
    const res = await fetch(`/api/modules/agent?accountId=${accountId}`, { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as { siteAccounts?: SafeSiteAccountOption[] };
      if (data.siteAccounts) setSiteAccounts(data.siteAccounts);
      if (selectedSiteAccountId === accountId) setSelectedSiteAccountId(null);
    }
  }

  async function clearActivity() {
    const res = await fetch("/api/modules/agent", { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as { logs: AgentLogRow[] };
      setLogs(data.logs);
    }
  }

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

  const anyWorkerOn = nodes.some((n) => n.enabled);

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Agent"
        badgeClassName="border-emerald-200 bg-emerald-50 text-emerald-800"
        rightSlot={
          <div className="flex items-center gap-1.5">
            {notice && (
              <span className="rounded-md bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700">
                {notice}
              </span>
            )}
            <span
              className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[11px] font-semibold ${
                sidecar.online
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-slate-100 text-slate-600"
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              <span>{sidecar.online ? "Chrome Ready" : "Bot Offline"}</span>
            </span>
            <button
              type="button"
              onClick={() => void toggleZeroHitl()}
              title={zeroHitl ? "Runs fully automatic" : "Asks you when stuck"}
              className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold ${
                zeroHitl
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              <span>{zeroHitl ? "Auto" : "Ask Me"}</span>
            </button>
            <button
              type="button"
              onClick={() => void pauseOrResumeAll(!anyWorkerOn)}
              title={anyWorkerOn ? "Pause Bot" : "Start Bot"}
              className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold ${
                anyWorkerOn
                  ? "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
              }`}
            >
              {anyWorkerOn ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
          </div>
        }
      />

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-3 p-3">
        {/* 4 Minimal Icon Stat Cards */}
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">Live Links</div>
              <div className="text-lg font-bold tabular-nums text-slate-900">
                {qaSummary.verified} / {qaSummary.total}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                sidecar.online ? "bg-indigo-50 text-indigo-600" : "bg-slate-100 text-slate-500"
              }`}
            >
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">Chrome Bot</div>
              <div className="text-lg font-bold text-slate-900">
                {sidecar.online ? "Ready" : "Offline"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">Saved Fixes</div>
              <div className="text-lg font-bold tabular-nums text-slate-900">
                {ragPlaybooks.length}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">Safety</div>
              <div className="text-lg font-bold text-slate-900">
                {zeroHitl ? "Auto" : "Manual"}
              </div>
            </div>
          </div>
        </section>

        {/* Main 2-Column Clean Workspace */}
        <div className="grid flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Left: Clean Create Backlink Flow */}
          <div className="space-y-3 lg:col-span-5">
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Bot className="h-4 w-4 text-indigo-600" />
                  Create Backlink
                </h2>
                <button
                  type="button"
                  onClick={() => setShowOptional((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                >
                  <Tag className="h-3 w-3" />
                  Anchor
                </button>
              </div>

              <form onSubmit={startBot} className="space-y-2.5">
                {/* Project & Isolated Account Bar */}
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="relative">
                    <Folder className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
                    <select
                      value={selectedProjectId ?? ""}
                      onChange={(e) => {
                        const nextId = e.target.value ? Number(e.target.value) : null;
                        setSelectedProjectId(nextId);
                        setSelectedSiteAccountId(null);
                        const proj = projects.find((p) => p.id === nextId);
                        if (proj?.domain) {
                          setClientTargetUrl(`https://${proj.domain.replace(/^https?:\/\//i, "")}/`);
                        }
                      }}
                      title="Select project (isolates browser profile & logins per project)"
                      className="h-8.5 w-full rounded-lg border border-slate-200 bg-slate-50/70 pr-2 pl-8 text-[11px] font-semibold text-slate-700 outline-none focus:border-indigo-400 focus:bg-white"
                    >
                      <option value="">All Projects</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-amber-600" />
                    <select
                      value={selectedSiteAccountId ?? resolvedAccount.account?.id ?? ""}
                      onChange={(e) =>
                        setSelectedSiteAccountId(e.target.value ? Number(e.target.value) : null)
                      }
                      title={`Chrome session: ${resolvedAccount.sessionKey}`}
                      className="h-8.5 w-full rounded-lg border border-slate-200 bg-slate-50/70 pr-2 pl-8 text-[11px] font-semibold text-slate-700 outline-none focus:border-indigo-400 focus:bg-white"
                    >
                      <option value="">
                        {resolvedAccount.account
                          ? `${resolvedAccount.account.username} (Auto)`
                          : `Session: ${resolvedAccount.sessionKey}`}
                      </option>
                      {matchingAccounts.map((a) => {
                        const pName = projects.find((p) => p.id === a.projectId)?.name ?? "Shared";
                        return (
                          <option key={a.id} value={a.id}>
                            {a.domain} · {a.username} ({pName})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="relative min-w-0 flex-1">
                    <Globe className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                    <input
                      required
                      value={targetSiteUrl}
                      onChange={(e) => setTargetSiteUrl(e.target.value)}
                      placeholder="Site URL (telegra.ph, plurk.com, blog...)"
                      className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 pr-3 pl-9 text-xs outline-none focus:border-indigo-400 focus:bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy || !targetSiteUrl.trim()}
                    onClick={() => void openLoginChrome()}
                    title={`Open isolated Chrome (${resolvedAccount.sessionKey})`}
                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                    <span>Log In</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRightTab("logins");
                      setShowAddLogin(true);
                      if (parsedDomain) setAcctDomain(parsedDomain);
                      setAcctProjectId(selectedProjectId ? String(selectedProjectId) : "");
                    }}
                    title="Save username/password for auto-login"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  >
                    <Lock className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="relative">
                  <Link2 className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <input
                    required
                    value={clientTargetUrl}
                    onChange={(e) => setClientTargetUrl(e.target.value)}
                    placeholder="Your link (https://...)"
                    className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 pr-3 pl-9 text-xs outline-none focus:border-indigo-400 focus:bg-white"
                  />
                </div>

                {showOptional && (
                  <div className="relative">
                    <Tag className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                    <input
                      value={anchorText}
                      onChange={(e) => setAnchorText(e.target.value)}
                      placeholder="Business name / anchor text (optional)"
                      className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 pr-3 pl-9 text-xs outline-none focus:border-indigo-400 focus:bg-white"
                    />
                  </div>
                )}

                {/* Visual Icon Selector */}
                <div className="grid grid-cols-3 gap-1.5 pt-0.5 sm:grid-cols-6">
                  {LINK_TYPES.map(({ id, label, Icon }) => {
                    const active = backlinkType === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setBacklinkType(id);
                          if (id === "telegraph" && !targetSiteUrl.trim()) {
                            setTargetSiteUrl("https://telegra.ph");
                          }
                        }}
                        className={`flex flex-col items-center justify-center gap-1 rounded-lg border py-2 text-[10px] font-semibold transition-colors ${
                          active
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="submit"
                  disabled={busy || hasActiveJob || !targetSiteUrl.trim() || !clientTargetUrl.trim()}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {busy || hasActiveJob ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Working in Chrome...</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" />
                      <span>Start Bot</span>
                    </>
                  )}
                </button>
              </form>

              {/* Live Result Banner */}
              {latestRun && (
                <div
                  className={`mt-3 flex items-start gap-2.5 rounded-lg border p-3 text-xs ${
                    latestRun.level === "running"
                      ? "border-indigo-200 bg-indigo-50 text-indigo-900"
                      : latestRun.level === "ok"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-amber-200 bg-amber-50 text-amber-900"
                  }`}
                >
                  {latestRun.level === "running" ? (
                    <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-indigo-600" />
                  ) : latestRun.level === "ok" ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-bold">{latestRun.playbook}</div>
                    <p className="mt-0.5 break-words text-[11px] opacity-90">
                      {latestRun.message}
                    </p>
                  </div>
                </div>
              )}
            </section>

            {/* Collapsible Tools (QA Sweep, Manual URL Save, Connectors) */}
            <section className="rounded-xl border border-slate-200 bg-white">
              <button
                type="button"
                onClick={() => setShowTools((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                <span>More Tools</span>
                {showTools ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {showTools && (
                <div className="space-y-3 border-t border-slate-100 p-3.5">
                  <form onSubmit={syncManualLink} className="flex items-center gap-1.5">
                    <input
                      value={quickUrl}
                      onChange={(e) => setQuickUrl(e.target.value)}
                      placeholder="Paste finished URL manually..."
                      className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={busy || !quickUrl.trim()}
                      className="h-8 shrink-0 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                    >
                      Save
                    </button>
                  </form>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runQaCheck()}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Check All Live Links</span>
                  </button>

                  <div className="space-y-1.5 pt-1">
                    {nodes.map((n) => (
                      <div
                        key={n.id}
                        className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/50 px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-medium text-slate-700">{n.name}</span>
                        <button
                          type="button"
                          onClick={() => void toggleNode(n)}
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                            n.enabled
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {n.enabled ? "On" : "Off"}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Right: Clean 2-Tab View (Activity | Learned Fixes) */}
          <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-7">
            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setRightTab("activity")}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-semibold ${
                    rightTab === "activity"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Activity</span>
                  <span className="opacity-70">{logs.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab("fixes")}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-semibold ${
                    rightTab === "fixes"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Learned Fixes</span>
                  <span className="opacity-70">{ragPlaybooks.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab("logins")}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-semibold ${
                    rightTab === "logins"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>Logins</span>
                  <span className="opacity-70">{siteAccounts.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRightTab("console");
                    void refreshAgentState();
                  }}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-semibold ${
                    rightTab === "console"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <Terminal className="h-3.5 w-3.5" />
                  <span>Bot Log</span>
                  <span className="opacity-70">{sidecarLogs.length}</span>
                </button>
              </div>

              {rightTab === "activity" ? (
                <button
                  type="button"
                  onClick={() => void clearActivity()}
                  title="Clear history"
                  className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-slate-500 hover:bg-slate-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : rightTab === "console" ? (
                <button
                  type="button"
                  onClick={() => void refreshAgentState()}
                  title="Refresh bot logs"
                  className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              ) : rightTab === "logins" ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowAddLogin((v) => !v);
                    if (parsedDomain && !acctDomain) setAcctDomain(parsedDomain);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-md bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Login</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowTeach((v) => !v)}
                  className="inline-flex h-7 items-center gap-1 rounded-md bg-indigo-50 px-2.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Fix</span>
                </button>
              )}
            </div>

            {rightTab === "console" ? (
              <div className="max-h-[540px] space-y-1 overflow-y-auto bg-slate-950 p-3 font-mono text-[11px] text-slate-200">
                {sidecarLogs.length === 0 ? (
                  <div className="py-6 text-center text-slate-400">
                    No Chrome bot events recorded yet. Run a task on the left to see live browser steps.
                  </div>
                ) : (
                  sidecarLogs.map((ln, idx) => (
                    <div key={`${ln.ts}-${idx}`} className="flex items-start gap-2 border-b border-slate-800/70 py-1">
                      <span className="shrink-0 text-slate-500">[{ln.ts}]</span>
                      <span
                        className={`shrink-0 uppercase ${
                          ln.level === "error"
                            ? "text-rose-400"
                            : ln.level === "warning" || ln.level === "warn"
                            ? "text-amber-400"
                            : "text-emerald-400"
                        }`}
                      >
                        {ln.level.slice(0, 4)}
                      </span>
                      <span className="break-all text-slate-200">{ln.msg}</span>
                    </div>
                  ))
                )}
              </div>
            ) : rightTab === "activity" ? (
              <div className="max-h-[540px] divide-y divide-slate-100 overflow-y-auto px-3">
                {logs.map((row) => {
                  const ts = new Date(row.createdAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  });
                  return (
                    <div key={row.id} className="flex items-start gap-2.5 py-2.5 text-xs">
                      {row.level === "running" ? (
                        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-indigo-600" />
                      ) : row.level === "ok" ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-slate-900">
                            {row.playbook}
                          </span>
                          <span className="shrink-0 text-[10px] tabular-nums text-slate-400">
                            {ts}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">
                          {row.message}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : rightTab === "logins" ? (
              <div className="max-h-[540px] space-y-2 overflow-y-auto p-3">
                {showAddLogin && (
                  <form
                    onSubmit={saveSiteAccount}
                    className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/50 p-2.5"
                  >
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={acctProjectId}
                        onChange={(e) => setAcctProjectId(e.target.value)}
                        className="h-7.5 rounded border border-slate-200 bg-white px-2 text-xs"
                      >
                        <option value="">All Projects (Shared)</option>
                        {projects.map((p) => (
                          <option key={p.id} value={String(p.id)}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <input
                        required
                        value={acctDomain}
                        onChange={(e) => setAcctDomain(e.target.value)}
                        placeholder="Site domain (plurk.com)"
                        className="h-7.5 rounded border border-slate-200 bg-white px-2 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        required
                        value={acctUsername}
                        onChange={(e) => setAcctUsername(e.target.value)}
                        placeholder="Username or email"
                        className="h-7.5 rounded border border-slate-200 bg-white px-2 text-xs"
                      />
                      <input
                        required
                        type="password"
                        value={acctPassword}
                        onChange={(e) => setAcctPassword(e.target.value)}
                        placeholder="Password (AES encrypted)"
                        className="h-7.5 rounded border border-slate-200 bg-white px-2 text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        value={acctLoginUrl}
                        onChange={(e) => setAcctLoginUrl(e.target.value)}
                        placeholder="Login page URL (optional, e.g. https://plurk.com/login)"
                        className="h-7.5 min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="h-7.5 rounded bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                )}

                {siteAccounts.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    No saved site logins yet. Click + Add Login to save per-project credentials & isolate Chrome cookies.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {siteAccounts.map((acct) => {
                      const projName = acct.projectId
                        ? projects.find((p) => p.id === acct.projectId)?.name ?? `Project #${acct.projectId}`
                        : "Shared";
                      return (
                        <div key={acct.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              <span className="truncate font-semibold text-slate-900">
                                {acct.domain}
                              </span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                {projName}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate pl-5 text-[11px] text-slate-500">
                              {acct.username} · {acct.sessionKey}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                void openLoginChrome({
                                  url: acct.loginUrl || `https://${acct.domain}`,
                                  projectId: acct.projectId,
                                  siteAccountId: acct.id,
                                })
                              }
                              title={`Open Chrome (${acct.sessionKey})`}
                              className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <KeyRound className="h-3 w-3 text-amber-600" />
                              <span>Chrome</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void removeSiteAccount(acct.id)}
                              title="Delete"
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="max-h-[540px] space-y-2 overflow-y-auto p-3">
                {showTeach && (
                  <form
                    onSubmit={submitTeachPatch}
                    className="space-y-1.5 rounded-lg border border-indigo-200 bg-indigo-50/50 p-2.5"
                  >
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        value={teachDomain}
                        onChange={(e) => setTeachDomain(e.target.value)}
                        placeholder="Site (or default)"
                        className="h-7.5 rounded border border-slate-200 bg-white px-2 text-xs"
                      />
                      <input
                        required
                        value={teachTitle}
                        onChange={(e) => setTeachTitle(e.target.value)}
                        placeholder="Short name"
                        className="h-7.5 rounded border border-slate-200 bg-white px-2 text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        required
                        value={teachPatch}
                        onChange={(e) => setTeachPatch(e.target.value)}
                        placeholder="What worked..."
                        className="h-7.5 min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="h-7.5 rounded bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                )}

                <div className="divide-y divide-slate-100">
                  {ragPlaybooks.map((pb) => (
                    <div key={pb.id} className="flex items-start justify-between gap-2 py-2 text-xs">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2
                            className={`h-3.5 w-3.5 shrink-0 ${
                              pb.verifiedLive200 ? "text-emerald-600" : "text-slate-400"
                            }`}
                          />
                          <span className="truncate font-semibold text-slate-900">{pb.title}</span>
                        </div>
                        {pb.fixPatch && (
                          <p className="mt-0.5 line-clamp-1 pl-5 text-[11px] text-slate-500">
                            {pb.fixPatch}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-600">
                          {pb.successCount}✓
                        </span>
                        <button
                          type="button"
                          onClick={() => void removeRagLesson(pb.id)}
                          title="Delete"
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
