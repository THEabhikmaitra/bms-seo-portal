"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Inbox,
  Link2,
  Loader2,
  Mail,
  MailCheck,
  PauseCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  UserCheck,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { fillOutreachTemplate, OUTREACH_TEMPLATES } from "@/lib/agency-workflows";
import { ModuleHeader } from "./ModuleHeader";
import {
  OutreachMailboxesModal,
  type OutreachMailboxRow,
} from "./OutreachMailboxesModal";

export type OutreachStage = "hitl_review" | "queued" | "replied" | "placed" | "bounced";

export interface OutreachProspectRow {
  id: number;
  mailboxId?: number | null;
  autoFollowUp?: boolean;
  followUpCount?: number;
  bounceReason?: string | null;
  domain: string;
  contactName: string;
  contactEmail: string;
  dr: number;
  traffic: string;
  targetUrl: string;
  anchorText: string;
  stage: OutreachStage;
  aiConfidence: number;
  subject: string;
  draftBody: string;
  thread: Array<{ sender: "ai" | "prospect" | "human"; at: string; text: string }>;
}

const STAGE_META: Record<OutreachStage, { label: string; badge: string }> = {
  hitl_review: {
    label: "Review",
    badge: "border-amber-200 bg-amber-50 text-amber-800",
  },
  queued: {
    label: "Queued",
    badge: "border-blue-200 bg-blue-50 text-blue-700",
  },
  replied: {
    label: "Replied",
    badge: "border-violet-200 bg-violet-50 text-violet-700",
  },
  placed: {
    label: "Placed",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  bounced: {
    label: "Bounced",
    badge: "border-rose-200 bg-rose-50 text-rose-700",
  },
};

export function OutreachWorkspace({
  user,
  initialProspects,
  initialMailboxes,
  smtpConfigured,
}: {
  user: SessionUser;
  initialProspects: OutreachProspectRow[];
  initialMailboxes: OutreachMailboxRow[];
  smtpConfigured: boolean;
}) {
  const [prospects, setProspects] = useState<OutreachProspectRow[]>(initialProspects);
  const [mailboxes, setMailboxes] = useState<OutreachMailboxRow[]>(initialMailboxes);
  const [mailboxesOpen, setMailboxesOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [stageFilter, setStageFilter] = useState<"all" | OutreachStage>("hitl_review");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number>(initialProspects[0]?.id ?? 0);
  const [selectedMailboxId, setSelectedMailboxId] = useState<number | "">(
    initialMailboxes.find((m) => m.isDefault)?.id ?? initialMailboxes[0]?.id ?? ""
  );
  const [replyText, setReplyText] = useState("");
  const [newDomain, setNewDomain] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [livePostUrl, setLivePostUrl] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const dom = sp.get("domain");
    if (dom) {
      setSearch(dom);
      setNewDomain(dom);
      setStageFilter("all");
    }
  }, []);

  const canSendLive = mailboxes.some((m) => m.status === "connected") || smtpConfigured;

  const counts = useMemo(() => {
    const map: Record<OutreachStage, number> = {
      hitl_review: 0,
      queued: 0,
      replied: 0,
      placed: 0,
      bounced: 0,
    };
    for (const p of prospects) map[p.stage] += 1;
    return map;
  }, [prospects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prospects.filter((p) => {
      if (stageFilter !== "all" && p.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        p.domain.toLowerCase().includes(q) ||
        p.contactName.toLowerCase().includes(q) ||
        p.anchorText.toLowerCase().includes(q)
      );
    });
  }, [prospects, stageFilter, search]);

  const active = useMemo(
    () => prospects.find((p) => p.id === selectedId) ?? filtered[0] ?? prospects[0],
    [prospects, selectedId, filtered]
  );

  function updateLocalDraft(patch: Partial<Pick<OutreachProspectRow, "subject" | "draftBody">>) {
    if (!active) return;
    setProspects((prev) =>
      prev.map((p) => (p.id === active.id ? { ...p, ...patch } : p))
    );
  }

  async function refreshMailboxes() {
    const refreshed = await fetch("/api/modules/outreach/mailboxes");
    if (refreshed.ok) {
      const mb = (await refreshed.json()) as { mailboxes: OutreachMailboxRow[] };
      setMailboxes(mb.mailboxes);
    }
  }

  async function patchActive(options: {
    targetStage?: OutreachStage;
    dispatchEmail?: boolean;
    autoFollowUp?: boolean;
    inlineReply?: string;
  }) {
    if (!active || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const boxId =
        typeof selectedMailboxId === "number"
          ? selectedMailboxId
          : active.mailboxId ?? undefined;
      const res = await fetch("/api/modules/outreach", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: active.id,
          subject: active.subject,
          draftBody: active.draftBody,
          replyText: options.inlineReply,
          stage: options.targetStage,
          mailboxId: boxId,
          autoFollowUp: options.autoFollowUp,
          dispatchEmail: options.dispatchEmail,
        }),
      });
      const data = (await res.json()) as {
        prospect?: OutreachProspectRow;
        error?: string;
      };
      if (!res.ok || !data.prospect) {
        setNotice(data.error || "Failed");
        return;
      }
      setProspects((prev) =>
        prev.map((p) => (p.id === data.prospect!.id ? data.prospect! : p))
      );
      if (options.inlineReply) setReplyText("");
      if (options.dispatchEmail || options.inlineReply) {
        await refreshMailboxes();
      }
      setNotice(
        options.inlineReply
          ? "Replied"
          : options.dispatchEmail
          ? canSendLive
            ? "Sent"
            : "Queued"
          : "Saved"
      );
    } finally {
      setBusy(false);
    }
  }

  async function syncReplies() {
    if (syncing) return;
    setSyncing(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/outreach/mailboxes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      const data = (await res.json()) as {
        matchedReplies?: number;
        bouncedCount?: number;
        mailboxes?: OutreachMailboxRow[];
        errors?: string[];
      };
      if (data.mailboxes) setMailboxes(data.mailboxes);
      const listRes = await fetch("/api/modules/outreach");
      if (listRes.ok) {
        const listData = (await listRes.json()) as { prospects: OutreachProspectRow[] };
        setProspects(listData.prospects);
      }
      if (data.errors?.length) {
        setNotice(data.errors[0]);
      } else {
        const replies = data.matchedReplies ?? 0;
        const bounces = data.bouncedCount ?? 0;
        setNotice(
          bounces > 0 ? `${replies} reply · ${bounces} bounce` : `${replies} new`
        );
      }
    } finally {
      setSyncing(false);
    }
  }

  function regenerateDraft() {
    if (!active) return;
    updateLocalDraft({
      draftBody: `Hi ${active.contactName.split(" ")[0]},\n\nReached out regarding "${active.anchorText}" (${active.targetUrl}) for ${active.domain}.\n\nBest,\n${user.displayName}`,
    });
  }

  async function batchApproveHighConfidence() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "batch_approve", minConfidence: 90 }),
      });
      const data = (await res.json()) as {
        approvedCount?: number;
        updatedIds?: number[];
        error?: string;
      };
      if (res.ok && data.updatedIds) {
        const idSet = new Set(data.updatedIds);
        setProspects((prev) =>
          prev.map((p) => (idSet.has(p.id) ? { ...p, stage: "queued" } : p))
        );
        setNotice(`Approved ${data.approvedCount ?? 0}`);
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function logLiveBacklink(e: React.FormEvent) {
    e.preventDefault();
    if (!active || !livePostUrl.trim() || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "log_backlink",
          prospectId: active.id,
          publishedUrl: livePostUrl.trim(),
        }),
      });
      const data = (await res.json()) as {
        prospect?: OutreachProspectRow;
        duplicate?: boolean;
        error?: string;
      };
      if (res.ok && data.prospect) {
        setProspects((prev) =>
          prev.map((p) => (p.id === data.prospect!.id ? data.prospect! : p))
        );
        setLivePostUrl("");
        setNotice(data.duplicate ? "Already in Backlinks" : "Logged to Backlinks");
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function discoverProspectContact() {
    if (!newDomain.trim() || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "discover_contact", domain: newDomain.trim() }),
      });
      const data = (await res.json()) as {
        discovery?: {
          emails?: string[];
          contactPages?: string[];
          forms?: Array<{ actionUrl: string; fields: unknown[] }>;
          cmsSignature?: string;
        };
        error?: string;
      };
      if (res.ok && data.discovery) {
        const foundEmail = data.discovery.emails?.[0];
        if (foundEmail) setNewEmail(foundEmail);
        const fc = data.discovery.forms?.length ?? 0;
        const cp = data.discovery.contactPages?.[0] ?? "";
        setNotice(
          foundEmail
            ? `Found ${foundEmail} (${data.discovery.cmsSignature}, ${fc} form)`
            : fc > 0
            ? `0 emails; found ${fc} web form(s) on ${cp || newDomain}`
            : `Scanned (${data.discovery.cmsSignature}): 0 static emails/forms`
        );
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitViaWebFormAgent() {
    if (!active || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit_form_agent",
          prospectId: active.id,
          subject: active.subject,
          draftBody: active.draftBody,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        prospect?: OutreachProspectRow;
        error?: string;
        message?: string;
      };
      if (data.prospect) {
        setProspects((prev) =>
          prev.map((p) => (p.id === data.prospect!.id ? data.prospect! : p))
        );
      }
      setNotice(data.ok ? data.message || "Web form submitted ✓" : data.error || "Check form requirements");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddProspect(e: React.FormEvent) {
    e.preventDefault();
    if (!newDomain.trim() || !newEmail.trim() || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domain: newDomain.trim(),
          contactEmail: newEmail.trim(),
          mailboxId: typeof selectedMailboxId === "number" ? selectedMailboxId : null,
        }),
      });
      const data = (await res.json()) as {
        prospect?: OutreachProspectRow;
        error?: string;
      };
      if (!res.ok || !data.prospect) {
        setNotice(data.error || "Failed");
        return;
      }
      setProspects((prev) => [data.prospect!, ...prev]);
      setSelectedId(data.prospect.id);
      setStageFilter("hitl_review");
      setNewDomain("");
      setNewEmail("");
      setShowAdd(false);
    } finally {
      setBusy(false);
    }
  }

  const activeAuto = Boolean(active?.autoFollowUp);

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Outreach"
        badgeClassName="border-amber-200 bg-amber-50 text-amber-800"
        rightSlot={
          <div className="flex items-center gap-1.5">
            {notice && (
              <span className="rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                {notice}
              </span>
            )}
            <button
              type="button"
              onClick={() => setMailboxesOpen(true)}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Mail className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              <span>Emails ({mailboxes.length})</span>
            </button>
            {mailboxes.length > 0 && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => void syncReplies()}
                title="Sync Replies"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>Sync</span>
              </button>
            )}
            {active && (
              <button
                type="button"
                onClick={() => void patchActive({ autoFollowUp: !activeAuto })}
                title="Toggle 3d/7d Auto Follow-ups"
                className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-semibold ${
                  activeAuto
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{activeAuto ? "Auto +3d" : "HITL"}</span>
              </button>
            )}
            {prospects.some((p) => p.stage === "hitl_review" && p.aiConfidence >= 90) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void batchApproveHighConfidence()}
                title="Approve all drafts with >=90% confidence"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Approve &gt;=90%</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-[11px] font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add</span>
            </button>
          </div>
        }
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-2 p-2.5">
        {showAdd && (
          <form
            onSubmit={handleAddProspect}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-white p-2 shadow-2xs"
          >
            <input
              required
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              placeholder="Domain (e.g. techblog.io)"
              className="h-8 min-w-[180px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs outline-none focus:border-slate-400"
            />
            <button
              type="button"
              disabled={busy || !newDomain.trim()}
              onClick={() => void discoverProspectContact()}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Find Contact / Form
            </button>
            <input
              required
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Email"
              className="h-8 min-w-[200px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs outline-none focus:border-slate-400"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
          {(
            [
              ["hitl_review", "Review", Clock],
              ["queued", "Queued", Send],
              ["replied", "Replied", Inbox],
              ["placed", "Placed", CheckCircle2],
              ["bounced", "Bounced", AlertTriangle],
            ] as const
          ).map(([key, label, Icon]) => {
            const selected = stageFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setStageFilter(key)}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${
                  selected
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-semibold">
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {label}
                </span>
                <span className="tabular-nums text-sm font-bold">{counts[key]}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setStageFilter("all")}
            className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${
              stageFilter === "all"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <span className="text-xs font-semibold">All</span>
            <span className="tabular-nums text-sm font-bold">{prospects.length}</span>
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-2 lg:grid-cols-12">
          <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4">
            <div className="border-b border-slate-100 p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search..."
                  className="h-7.5 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs outline-none focus:border-slate-400 focus:bg-white"
                />
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className={`flex w-full flex-col gap-1 p-3 text-left transition-colors ${
                    active?.id === p.id ? "bg-amber-50/70" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-slate-900">
                      {p.domain}
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STAGE_META[p.stage].badge}`}
                    >
                      {STAGE_META[p.stage].label}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{p.contactName}</span>
                    <span className="tabular-nums font-medium text-slate-700">
                      DR {p.dr} · {p.traffic}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4">
            {active && (
              <>
                <div className="border-b border-slate-100 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">{active.domain}</h2>
                      <p className="text-[11px] text-slate-500">{active.contactEmail}</p>
                    </div>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700">
                      DR {active.dr}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                      {active.targetUrl}
                    </span>
                    <span className="rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                      {active.anchorText}
                    </span>
                  </div>
                </div>

                <div className="flex-1 space-y-2 p-3">
                  {active.thread.map((msg, i) => (
                    <div
                      key={i}
                      className={`rounded-lg border p-2.5 text-xs ${
                        msg.sender === "prospect"
                          ? "border-violet-200 bg-violet-50/70"
                          : msg.sender === "human"
                          ? "border-emerald-200 bg-emerald-50/70"
                          : msg.text.startsWith("Bounced:")
                          ? "border-rose-200 bg-rose-50/70"
                          : "border-slate-200 bg-slate-50"
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-slate-500">
                        <span>
                          {msg.sender === "prospect"
                            ? active.contactName
                            : msg.sender === "human"
                            ? "You"
                            : msg.text.startsWith("Bounced:")
                            ? "Bounce"
                            : "Draft"}
                        </span>
                        <span>{msg.at}</span>
                      </div>
                      <p className="text-slate-700">{msg.text}</p>
                    </div>
                  ))}
                </div>

                {active.stage !== "hitl_review" && active.stage !== "bounced" && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (replyText.trim()) {
                        void patchActive({ inlineReply: replyText.trim() });
                      }
                    }}
                    className="flex items-center gap-1.5 border-t border-slate-100 p-2.5"
                  >
                    <input
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a reply..."
                      className="h-8 flex-1 rounded-lg border border-slate-200 px-2.5 text-xs outline-none focus:border-slate-400"
                    />
                    <button
                      type="submit"
                      disabled={busy || !replyText.trim()}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                    >
                      <Send className="h-3 w-3" />
                      <span>Reply</span>
                    </button>
                  </form>
                )}
              </>
            )}
          </section>

          <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4">
            {active && (
              <>
                <div className="flex items-center justify-between border-b border-slate-100 p-3">
                  <span className="text-xs font-bold text-slate-800">Draft</span>
                  {mailboxes.length > 0 ? (
                    <select
                      aria-label="Send from email"
                      value={selectedMailboxId}
                      onChange={(e) =>
                        setSelectedMailboxId(
                          e.target.value ? Number(e.target.value) : ""
                        )
                      }
                      className="h-6 max-w-[200px] rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-700"
                    >
                      {mailboxes.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.email} ({m.sentToday}/{m.dailyLimit})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setMailboxesOpen(true)}
                      className="text-[11px] font-semibold text-amber-700 hover:underline"
                    >
                      + Connect Email
                    </button>
                  )}
                </div>

                <div className="flex flex-1 flex-col gap-2.5 p-3">
                  <div className="flex flex-wrap items-center gap-1">
                    {OUTREACH_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          const filled = fillOutreachTemplate(tpl.id, {
                            domain: active.domain,
                            contactName: active.contactName,
                            targetUrl: active.targetUrl,
                            anchorText: active.anchorText,
                          });
                          updateLocalDraft({
                            subject: filled.subject,
                            draftBody: filled.body,
                          });
                        }}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-amber-300 hover:bg-amber-50"
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                  <input
                    aria-label="Subject"
                    value={active.subject}
                    onChange={(e) => updateLocalDraft({ subject: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-slate-400"
                  />
                  <textarea
                    aria-label="Message body"
                    rows={9}
                    value={active.draftBody}
                    onChange={(e) => updateLocalDraft({ draftBody: e.target.value })}
                    className="w-full flex-1 resize-none rounded-lg border border-slate-200 p-2.5 text-xs leading-relaxed text-slate-700 outline-none focus:border-slate-400"
                  />

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void patchActive({ targetStage: "queued", dispatchEmail: true })
                      }
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{canSendLive ? "Send" : "Approve"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={regenerateDraft}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                      <span>Rewrite</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void patchActive({ targetStage: "placed" })}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Placed</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void patchActive({ targetStage: "hitl_review" })}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy || active.stage === "hitl_review"}
                      onClick={() => void submitViaWebFormAgent()}
                      title={
                        active.stage === "hitl_review"
                          ? "Approve draft first before running Web Form Agent"
                          : "Discover & submit contact/write-for-us web form via Agent + RAG"
                      }
                      className="col-span-2 inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-45"
                    >
                      <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Submit Web Form (Agent + RAG)</span>
                    </button>
                  </div>

                  <form
                    onSubmit={logLiveBacklink}
                    className="mt-1 flex items-center gap-1.5 border-t border-slate-100 pt-2"
                  >
                    <Link2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                    <input
                      value={livePostUrl}
                      onChange={(e) => setLivePostUrl(e.target.value)}
                      placeholder={`https://${active.domain}/post-url`}
                      className="h-7 min-w-0 flex-1 rounded-md border border-slate-200 px-2 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={busy || !livePostUrl.trim()}
                      className="h-7 shrink-0 rounded-md bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                    >
                      Log Backlink
                    </button>
                  </form>
                </div>
              </>
            )}
          </section>
        </div>
      </main>

      <OutreachMailboxesModal
        open={mailboxesOpen}
        onClose={() => setMailboxesOpen(false)}
        mailboxes={mailboxes}
        onChanged={(next) => {
          setMailboxes(next);
          if (next.length > 0 && !next.some((m) => m.id === selectedMailboxId)) {
            setSelectedMailboxId(next.find((m) => m.isDefault)?.id ?? next[0].id);
          } else if (next.length === 0) {
            setSelectedMailboxId("");
          }
        }}
      />
    </div>
  );
}
