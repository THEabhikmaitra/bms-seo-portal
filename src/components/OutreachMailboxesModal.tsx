"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Info,
  Loader2,
  Mail,
  Pause,
  Play,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { OutreachEmailGuideModal } from "./OutreachEmailGuideModal";
import {
  EMAIL_PROVIDER_PRESETS,
  inferProviderFromEmail,
  resolveEmailServerConfig,
  type EmailProviderId,
} from "@/lib/email-providers";

export interface OutreachMailboxRow {
  id: number;
  label: string;
  provider: string;
  email: string;
  fromName: string;
  smtpHost: string;
  smtpPort: number;
  imapHost: string;
  imapPort: number;
  dailyLimit: number;
  sentToday: number;
  status: string;
  lastError: string | null;
  lastSyncedAt: string | null;
  isDefault: boolean;
}

const PROVIDER_LIST: EmailProviderId[] = [
  "gmail",
  "outlook",
  "m365",
  "zoho",
  "yahoo",
  "custom",
];

export function OutreachMailboxesModal({
  open,
  onClose,
  mailboxes,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  mailboxes: OutreachMailboxRow[];
  onChanged: (next: OutreachMailboxRow[]) => void;
}) {
  const [provider, setProvider] = useState<EmailProviderId>("gmail");
  const [email, setEmail] = useState("");
  const [fromName, setFromName] = useState("");
  const [password, setPassword] = useState("");
  const [dailyLimit, setDailyLimit] = useState(30);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [smtpHost, setSmtpHost] = useState("smtp.gmail.com");
  const [smtpPort, setSmtpPort] = useState(465);
  const [smtpSecure, setSmtpSecure] = useState(true);
  const [imapHost, setImapHost] = useState("imap.gmail.com");
  const [imapPort, setImapPort] = useState(993);
  const [imapSecure, setImapSecure] = useState(true);
  const [busy, setBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dnsMap, setDnsMap] = useState<
    Record<string, { mxOk: boolean; spfOk: boolean; dmarcOk: boolean }>
  >({});

  useEffect(() => {
    if (!open || mailboxes.length === 0) return;
    let cancelled = false;
    fetch("/api/modules/outreach/mailboxes?dns=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { domainHealth?: Record<string, { mxOk: boolean; spfOk: boolean; dmarcOk: boolean }> } | null) => {
        if (!cancelled && d?.domainHealth) setDnsMap(d.domainHealth);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, mailboxes.length]);

  if (!open) return null;

  function applyProvider(nextProvider: EmailProviderId, emailValue = email) {
    setProvider(nextProvider);
    const cfg = resolveEmailServerConfig(nextProvider, emailValue);
    setSmtpHost(cfg.smtpHost);
    setSmtpPort(cfg.smtpPort);
    setSmtpSecure(cfg.smtpSecure);
    setImapHost(cfg.imapHost);
    setImapPort(cfg.imapPort);
    setImapSecure(cfg.imapSecure);
    if (nextProvider === "custom") setShowAdvanced(true);
    setErrorMsg(null);
    setStatusMsg(null);
  }

  function handleEmailChange(val: string) {
    setEmail(val);
    if (val.includes("@")) {
      const inferred = inferProviderFromEmail(val);
      if (inferred !== "custom") {
        applyProvider(inferred, val);
      } else if (provider === "custom") {
        const cfg = resolveEmailServerConfig("custom", val);
        if (!smtpHost) setSmtpHost(cfg.smtpHost);
        if (!imapHost) setImapHost(cfg.imapHost);
      }
    }
  }

  async function submitMailbox(action: "test" | "connect") {
    if (!email.trim() || !password || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/modules/outreach/mailboxes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          provider,
          email: email.trim(),
          fromName: fromName.trim() || undefined,
          password,
          dailyLimit,
          smtpHost: smtpHost.trim() || undefined,
          smtpPort,
          smtpSecure,
          imapHost: imapHost.trim() || undefined,
          imapPort,
          imapSecure,
        }),
      });
      const data = (await res.json()) as {
        mailbox?: OutreachMailboxRow;
        test?: { smtpOk: boolean; imapOk: boolean; smtpError: string | null; imapError: string | null };
        error?: string;
      };

      if (!res.ok) {
        setErrorMsg(data.error || "Connection failed");
        return;
      }

      if (action === "test" && data.test) {
        if (data.test.smtpOk && data.test.imapOk) {
          setStatusMsg("Send ✓ · Inbox ✓");
        } else {
          const parts = [
            data.test.smtpOk ? "Send ✓" : `Send ✕ (${data.test.smtpError || "Error"})`,
            data.test.imapOk ? "Inbox ✓" : `Inbox ✕ (${data.test.imapError || "Error"})`,
          ];
          setStatusMsg(parts.join(" · "));
        }
        return;
      }

      if (data.mailbox) {
        onChanged([
          data.mailbox,
          ...mailboxes.map((m) =>
            data.mailbox!.isDefault ? { ...m, isDefault: false } : m
          ),
        ]);
        setEmail("");
        setPassword("");
        setFromName("");
        setStatusMsg("Connected");
      }
    } finally {
      setBusy(false);
    }
  }

  async function patchMailbox(
    id: number,
    patch: { status?: "connected" | "paused"; isDefault?: boolean }
  ) {
    const res = await fetch("/api/modules/outreach/mailboxes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...patch }),
    });
    if (res.ok) {
      const data = (await res.json()) as { mailbox: OutreachMailboxRow };
      onChanged(
        mailboxes.map((m) => {
          if (m.id === data.mailbox.id) return data.mailbox;
          return patch.isDefault ? { ...m, isDefault: false } : m;
        })
      );
    }
  }

  async function removeMailbox(id: number) {
    const res = await fetch(`/api/modules/outreach/mailboxes?id=${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      onChanged(mailboxes.filter((m) => m.id !== id));
    }
  }

  const preset = EMAIL_PROVIDER_PRESETS[provider];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">Email Accounts</h2>
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              aria-label="How to get email details"
              title="Setup Guide"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-500 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700"
            >
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Connected List */}
        {mailboxes.length > 0 && (
          <div className="space-y-1.5">
            {mailboxes.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        m.status === "connected"
                          ? "bg-emerald-500"
                          : m.status === "paused"
                          ? "bg-slate-400"
                          : "bg-rose-500"
                      }`}
                    />
                    <span className="truncate font-semibold text-slate-900">{m.email}</span>
                    {m.isDefault && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                        Default
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                    <span>
                      {EMAIL_PROVIDER_PRESETS[(m.provider as EmailProviderId) || "custom"]?.label ||
                        "Custom"}{" "}
                      · {m.sentToday}/{m.dailyLimit}
                    </span>
                    {dnsMap[String(m.id)] && (
                      <>
                        <span
                          className={`rounded px-1.5 py-0.2 text-[10px] font-semibold ${
                            dnsMap[String(m.id)].spfOk
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          SPF {dnsMap[String(m.id)].spfOk ? "✓" : "!"}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.2 text-[10px] font-semibold ${
                            dnsMap[String(m.id)].dmarcOk
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          DMARC {dnsMap[String(m.id)].dmarcOk ? "✓" : "!"}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {!m.isDefault && (
                    <button
                      type="button"
                      title="Set Default"
                      onClick={() => void patchMailbox(m.id, { isDefault: true })}
                      className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-amber-600"
                    >
                      <Star className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    title={m.status === "paused" ? "Resume" : "Pause"}
                    onClick={() =>
                      void patchMailbox(m.id, {
                        status: m.status === "paused" ? "connected" : "paused",
                      })
                    }
                    className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                  >
                    {m.status === "paused" ? (
                      <Play className="h-3.5 w-3.5" />
                    ) : (
                      <Pause className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    title="Remove"
                    onClick={() => void removeMailbox(m.id)}
                    className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-rose-200 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Connect New Account */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitMailbox("connect");
          }}
          className="space-y-3 rounded-xl border border-slate-200 p-3"
        >
          <div className="flex flex-wrap gap-1">
            {PROVIDER_LIST.map((pid) => (
              <button
                key={pid}
                type="button"
                onClick={() => applyProvider(pid)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                  provider === pid
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {EMAIL_PROVIDER_PRESETS[pid].label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              required
              type="email"
              value={email}
              onChange={(e) => handleEmailChange(e.target.value)}
              placeholder="Email address"
              className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs outline-none focus:border-slate-400"
            />
            <input
              value={fromName}
              onChange={(e) => setFromName(e.target.value)}
              placeholder="Sender name (optional)"
              className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs outline-none focus:border-slate-400"
            />
            <input
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={preset.passwordHint}
              className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs outline-none focus:border-slate-400 sm:col-span-2"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <span>Daily Cap</span>
              <input
                type="number"
                min={1}
                max={500}
                value={dailyLimit}
                onChange={(e) => setDailyLimit(Math.max(1, Number(e.target.value) || 30))}
                className="h-7 w-16 rounded-md border border-slate-200 px-2 text-xs tabular-nums"
              />
            </label>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900"
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>{showAdvanced ? "Hide Server" : "Server"}</span>
            </button>
          </div>

          {showAdvanced && (
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-slate-500">
                  Outgoing Host
                </label>
                <input
                  value={smtpHost}
                  onChange={(e) => setSmtpHost(e.target.value)}
                  placeholder="smtp.domain.com"
                  className="h-7 w-full rounded border border-slate-200 bg-white px-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-slate-500">
                  Outgoing Port
                </label>
                <input
                  type="number"
                  value={smtpPort}
                  onChange={(e) => setSmtpPort(Number(e.target.value) || 465)}
                  className="h-7 w-full rounded border border-slate-200 bg-white px-2 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-slate-500">
                  Inbox Host
                </label>
                <input
                  value={imapHost}
                  onChange={(e) => setImapHost(e.target.value)}
                  placeholder="imap.domain.com"
                  className="h-7 w-full rounded border border-slate-200 bg-white px-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-slate-500">
                  Inbox Port
                </label>
                <input
                  type="number"
                  value={imapPort}
                  onChange={(e) => setImapPort(Number(e.target.value) || 993)}
                  className="h-7 w-full rounded border border-slate-200 bg-white px-2 text-xs tabular-nums"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{statusMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={busy || !email.trim() || !password}
              onClick={() => void submitMailbox("test")}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Test
            </button>
            <button
              type="submit"
              disabled={busy || !email.trim() || !password}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Connect Email
            </button>
          </div>
        </form>
      </div>

      <OutreachEmailGuideModal
        open={guideOpen}
        initialProvider={provider}
        onClose={() => setGuideOpen(false)}
      />
    </div>
  );
}
