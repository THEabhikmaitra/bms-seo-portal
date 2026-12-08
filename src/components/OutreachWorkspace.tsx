"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Inbox,
  Loader2,
  MailCheck,
  PauseCircle,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { ModuleHeader } from "./ModuleHeader";

export type OutreachStage = "hitl_review" | "queued" | "replied" | "placed";

export interface OutreachProspectRow {
  id: number;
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
    label: "HITL Approval",
    badge: "border-amber-200 bg-amber-50 text-amber-800",
  },
  queued: {
    label: "Queued Send",
    badge: "border-blue-200 bg-blue-50 text-blue-700",
  },
  replied: {
    label: "Prospect Replied",
    badge: "border-violet-200 bg-violet-50 text-violet-700",
  },
  placed: {
    label: "Link Placed",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
};

export function OutreachWorkspace({
  user,
  initialProspects,
  smtpConfigured,
}: {
  user: SessionUser;
  initialProspects: OutreachProspectRow[];
  smtpConfigured: boolean;
}) {
  const [prospects, setProspects] = useState<OutreachProspectRow[]>(initialProspects);
  const [stageFilter, setStageFilter] = useState<"all" | OutreachStage>("hitl_review");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number>(initialProspects[0]?.id ?? 0);
  const [autoFollowUp, setAutoFollowUp] = useState(false);
  const [newDomain, setNewDomain] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map: Record<OutreachStage, number> = {
      hitl_review: 0,
      queued: 0,
      replied: 0,
      placed: 0,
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

  async function patchActive(targetStage?: OutreachStage, dispatchEmail = false) {
    if (!active || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/outreach", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: active.id,
          subject: active.subject,
          draftBody: active.draftBody,
          stage: targetStage,
          dispatchEmail,
        }),
      });
      const data = (await res.json()) as {
        prospect?: OutreachProspectRow;
        deliveryNote?: string;
        error?: string;
      };
      if (!res.ok || !data.prospect) {
        setNotice(data.error || "Update failed");
        return;
      }
      setProspects((prev) =>
        prev.map((p) => (p.id === data.prospect!.id ? data.prospect! : p))
      );
      if (data.deliveryNote) setNotice(data.deliveryNote);
    } finally {
      setBusy(false);
    }
  }

  function regenerateDraft() {
    if (!active) return;
    updateLocalDraft({
      draftBody: `Hi ${active.contactName.split(" ")[0]},\n\nLoved the editorial depth on ${active.domain}. We updated our benchmark research around "${active.anchorText}" (${active.targetUrl}) with verified 2026 metrics.\n\nIf you would like the concise summary table for your readers, I can send it right over.\n\nCheers,\n${user.displayName}`,
    });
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
        }),
      });
      const data = (await res.json()) as {
        prospect?: OutreachProspectRow;
        error?: string;
      };
      if (!res.ok || !data.prospect) {
        setNotice(data.error || "Failed to add prospect");
        return;
      }
      setProspects((prev) => [data.prospect!, ...prev]);
      setSelectedId(data.prospect.id);
      setStageFilter("hitl_review");
      setNewDomain("");
      setNewEmail("");
      setShowAdd(false);
      setNotice(`Added ${data.prospect.domain} to HITL queue.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Outreach"
        badgeClassName="border-amber-200 bg-amber-50 text-amber-800"
        subtitle={`AI-assisted email link acquisition + HITL gate · SMTP: ${
          smtpConfigured ? "Connected" : "DB Queue Only"
        }`}
        rightSlot={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAutoFollowUp((v) => !v)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-semibold transition-colors ${
                autoFollowUp
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{autoFollowUp ? "Follow-ups: Auto" : "Gate: Full HITL"}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-[11px] font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Prospect</span>
            </button>
          </div>
        }
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-2.5 p-2.5">
        {notice && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-900">
            {notice}
          </div>
        )}

        {showAdd && (
          <form
            onSubmit={handleAddProspect}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-white p-2.5 shadow-2xs"
          >
            <input
              required
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              placeholder="Target publisher domain (e.g. techradar.example)"
              className="h-8 min-w-[220px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs outline-none focus:border-slate-400"
            />
            <input
              required
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Editor email (e.g. editor@domain.com)"
              className="h-8 min-w-[220px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs outline-none focus:border-slate-400"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save AI Draft
            </button>
          </form>
        )}

        {/* Stage Summary Strip */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {(
            [
              ["hitl_review", "HITL Approval", Clock],
              ["queued", "Queued Send", Send],
              ["replied", "Replied Inbox", Inbox],
              ["placed", "Live Placements", CheckCircle2],
            ] as const
          ).map(([key, label, Icon]) => {
            const selected = stageFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setStageFilter(key)}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors ${
                  selected
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-semibold">{label}</span>
                </div>
                <span className="tabular-nums text-sm font-bold">{counts[key]}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setStageFilter("all")}
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors ${
              stageFilter === "all"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <span className="text-xs font-semibold">All Campaigns</span>
            <span className="tabular-nums text-sm font-bold">{prospects.length}</span>
          </button>
        </div>

        {/* 3-Pane Split Email CRM */}
        <div className="grid flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12">
          <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4">
            <div className="border-b border-slate-100 p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter domains, editors, anchors..."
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
                  <div className="truncate text-[11px] text-slate-600">{p.subject}</div>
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
                      <p className="text-[11px] text-slate-500">
                        {active.contactName} &lt;{active.contactEmail}&gt;
                      </p>
                    </div>
                    <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold tabular-nums text-slate-700">
                      DR {active.dr}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-lg border border-slate-100 bg-slate-50 p-2 text-[11px]">
                    <div>
                      <span className="text-slate-400">Target:</span>{" "}
                      <span className="font-mono text-slate-700">{active.targetUrl}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Anchor:</span>{" "}
                      <span className="font-semibold text-slate-800">{active.anchorText}</span>
                    </div>
                  </div>
                </div>

                <div className="flex-1 space-y-2.5 p-3">
                  {active.thread.map((msg, i) => (
                    <div
                      key={i}
                      className={`rounded-lg border p-2.5 text-xs ${
                        msg.sender === "prospect"
                          ? "border-violet-200 bg-violet-50/70"
                          : msg.sender === "human"
                          ? "border-emerald-200 bg-emerald-50/70"
                          : "border-slate-200 bg-slate-50"
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase text-slate-500">
                        <span>
                          {msg.sender === "prospect"
                            ? active.contactName
                            : msg.sender === "human"
                            ? "HITL Operator"
                            : "AI Outreach Agent"}
                        </span>
                        <span>{msg.at}</span>
                      </div>
                      <p className="text-slate-700">{msg.text}</p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4">
            {active && (
              <>
                <div className="flex items-center justify-between border-b border-slate-100 p-3">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-amber-600" aria-hidden="true" />
                    <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                      AI Draft & HITL Gate
                    </h2>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    {active.aiConfidence}% match
                  </span>
                </div>

                <div className="flex flex-1 flex-col gap-2.5 p-3">
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                      Email Subject
                    </label>
                    <input
                      value={active.subject}
                      onChange={(e) => updateLocalDraft({ subject: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-slate-400"
                    />
                  </div>
                  <div className="flex flex-1 flex-col">
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                      Pitch Body (Persisted in PostgreSQL)
                    </label>
                    <textarea
                      rows={8}
                      value={active.draftBody}
                      onChange={(e) => updateLocalDraft({ draftBody: e.target.value })}
                      className="w-full flex-1 resize-none rounded-lg border border-slate-200 p-2.5 text-xs leading-relaxed text-slate-700 outline-none focus:border-slate-400"
                    />
                  </div>

                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2 text-[11px] text-amber-900">
                    <ShieldAlert className="mr-1 inline h-3.5 w-3.5 text-amber-600" />
                    {smtpConfigured
                      ? "Approving sends immediately via configured SMTP relay."
                      : "Approving queues in DB; configure SMTP in /admin for live dispatch."}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void patchActive("queued", true)}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{smtpConfigured ? "Approve & Send" : "Approve & Queue"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={regenerateDraft}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                      <span>Regenerate</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void patchActive("placed", false)}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Mark Placed</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void patchActive("hitl_review", false)}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Save Draft</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
