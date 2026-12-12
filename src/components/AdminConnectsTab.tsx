"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Cpu,
  ExternalLink,
  Globe,
  KeyRound,
  Loader2,
  Mail,
  MapPin,
  Plug,
  RefreshCw,
  Search,
  Sparkles,
  Unplug,
} from "lucide-react";
import type { FreeAiProvider } from "@/lib/content-llm";

interface ConnectsOverviewPayload {
  google: {
    projectId: string;
    clientId: string;
    hasClientSecret: boolean;
    hasApiKey: boolean;
    hasOAuthTokens: boolean;
    accountEmail: string | null;
    indexNowKey: string;
    envProvisioned?: boolean;
  };
  redirectUris: string[];
  ai: {
    catalog: Array<{
      id: Exclude<FreeAiProvider, "auto">;
      label: string;
      costNote: string;
      defaultModel: string;
      keyUrl?: string;
    }>;
    snapshot: {
      ollama: { online: boolean; installedModels: string[] };
      serverEnvConfigured: Record<string, boolean>;
    };
    teamKeyCounts: {
      gemini: number;
      groq: number;
      openrouter: number;
      nvidia_nim: number;
    };
    myConfig: {
      preferredProvider: FreeAiProvider;
      modelName: string;
      hasGeminiKey: boolean;
      hasGroqKey: boolean;
      hasOpenrouterKey: boolean;
      hasNvidiaKey: boolean;
    };
  };
  email: {
    systemSmtp: {
      configured: boolean;
      host: string;
      port: number;
      user: string;
      from: string;
    };
    outreachMailboxes: Array<{
      id: number;
      label: string;
      provider: string;
      email: string;
      status: string;
      dailyLimit: number;
      sentToday: number;
      ownerName: string | null;
    }>;
  };
}

export function AdminConnectsTab({
  syncVersion,
  onOpenSecuritySmtp,
  onNotify,
}: {
  syncVersion: number;
  onOpenSecuritySmtp: () => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}) {
  const [data, setData] = useState<ConnectsOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Google form
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [indexNowKey, setIndexNowKey] = useState("");
  const jsonInputRef = React.useRef<HTMLInputElement | null>(null);

  // GSC live test + diagnostic tool
  const [gscSites, setGscSites] = useState<Array<{ siteUrl: string; permissionLevel: string }>>([]);
  const [gscRows, setGscRows] = useState<
    Array<{ query: string; page: string; clicks: number; impressions: number; position: number }>
  >([]);
  const [testInput, setTestInput] = useState("https://zelmu.com");
  const [testQuery, setTestQuery] = useState("Palmer Hwy, Texas City, TX");
  const [diagOutput, setDiagOutput] = useState<string | null>(null);

  // Free AI form
  const [aiProvider, setAiProvider] = useState<FreeAiProvider>("auto");
  const [geminiKey, setGeminiKey] = useState("");
  const [groqKey, setGroqKey] = useState("");
  const [openrouterKey, setOpenrouterKey] = useState("");
  const [nvidiaKey, setNvidiaKey] = useState("");

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/connects");
      if (!res.ok) return;
      const body = (await res.json()) as ConnectsOverviewPayload;
      setData(body);
      setClientId(body.google.clientId || "");
      setIndexNowKey(body.google.indexNowKey || "");
      setAiProvider(body.ai.myConfig.preferredProvider || "auto");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, syncVersion]);

  async function saveGoogleCreds(opts?: { generateIndexNow?: boolean; disconnect?: boolean }) {
    if (busy) return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        clientId: clientId.trim(),
        indexNowKey: indexNowKey.trim(),
        generateIndexNowKey: Boolean(opts?.generateIndexNow),
        disconnectOAuth: Boolean(opts?.disconnect),
      };
      if (clientSecret.trim()) payload.clientSecret = clientSecret.trim();
      if (apiKey.trim()) payload.apiKey = apiKey.trim();

      const res = await fetch("/api/integrations/google", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as { google?: ConnectsOverviewPayload["google"]; error?: string };
      if (!res.ok) {
        onNotify(body.error || "Save failed", true);
        return;
      }
      setClientSecret("");
      setApiKey("");
      if (body.google) setIndexNowKey(body.google.indexNowKey || "");
      onNotify(opts?.disconnect ? "Disconnected Google OAuth tokens" : "Saved Google & IndexNow credentials ✓");
      await loadOverview();
    } finally {
      setBusy(false);
    }
  }

  async function handleImportClientJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt) as {
        web?: { client_id?: string; client_secret?: string };
        installed?: { client_id?: string; client_secret?: string };
      };
      const cfg = parsed.web ?? parsed.installed;
      if (!cfg?.client_id || !cfg?.client_secret) {
        onNotify("Invalid Google OAuth JSON (expected web.client_id & client_secret)", true);
        return;
      }
      setClientId(cfg.client_id);
      setClientSecret(cfg.client_secret);
      setBusy(true);
      const res = await fetch("/api/integrations/google", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: cfg.client_id,
          clientSecret: cfg.client_secret,
        }),
      });
      if (!res.ok) {
        onNotify("Could not save imported OAuth JSON", true);
        return;
      }
      setClientSecret("");
      onNotify("Imported & encrypted GCP OAuth JSON ✓ — click Connect Google Account");
      await loadOverview();
    } catch {
      onNotify("Failed to parse OAuth JSON file", true);
    } finally {
      setBusy(false);
    }
  }

  async function startGoogleOAuth() {
    if (busy) return;
    setBusy(true);
    try {
      if (clientSecret.trim() || apiKey.trim()) {
        const saveRes = await fetch("/api/integrations/google", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId: clientId.trim(),
            indexNowKey: indexNowKey.trim(),
            ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
            ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
          }),
        });
        if (!saveRes.ok) {
          onNotify("Could not save Google credentials", true);
          return;
        }
        setClientSecret("");
        setApiKey("");
      }

      const res = await fetch("/api/integrations/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "start_oauth",
          origin: typeof window !== "undefined" ? window.location.origin : "",
          returnPath: "/admin?tab=connects",
        }),
      });
      const body = (await res.json()) as { authUrl?: string; error?: string };
      if (!res.ok || !body.authUrl) {
        onNotify(body.error || "Save OAuth Client Secret first", true);
        return;
      }
      window.location.href = body.authUrl;
    } finally {
      setBusy(false);
    }
  }

  async function runDiagnostic(
    action: "gsc_sites" | "gsc_query" | "pagespeed" | "crux" | "kg_search" | "indexnow" | "domain_intel" | "osm_enrich",
    extra?: { siteUrl?: string }
  ) {
    if (busy) return;
    setBusy(true);
    setDiagOutput(null);
    try {
      const res = await fetch("/api/integrations/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          targetUrl: testInput.trim(),
          query: testQuery.trim(),
          siteUrl: extra?.siteUrl,
          strategy: "mobile",
        }),
      });
      const body = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        onNotify(String(body.error || "API call failed"), true);
        return;
      }
      if (action === "gsc_sites") {
        const list = (body.sites as typeof gscSites) ?? [];
        setGscSites(list);
        onNotify(`Loaded ${list.length} Google Search Console property(s) ✓`);
      } else if (action === "gsc_query") {
        const rows = (body.rows as typeof gscRows) ?? [];
        setGscRows(rows);
        onNotify(`Loaded ${rows.length} GSC query rows (28d) ✓`);
      } else {
        setDiagOutput(JSON.stringify(body, null, 2));
        onNotify(`Verified ${action} cleanly ✓`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveAiKeys(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { preferredProvider: aiProvider };
      if (geminiKey.trim()) payload.geminiKey = geminiKey.trim();
      if (groqKey.trim()) payload.groqKey = groqKey.trim();
      if (openrouterKey.trim()) payload.openrouterKey = openrouterKey.trim();
      if (nvidiaKey.trim()) payload.nvidiaKey = nvidiaKey.trim();

      const res = await fetch("/api/modules/content/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        onNotify("Failed saving free AI keys", true);
        return;
      }
      setGeminiKey("");
      setGroqKey("");
      setOpenrouterKey("");
      setNvidiaKey("");
      onNotify("Saved Free AI provider keys ✓");
      await loadOverview();
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-12 text-xs text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading connected accounts & mediums...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Single-Location Summary Strip */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-semibold text-slate-500">Google OAuth (GSC + GA4)</div>
          <div className="mt-1 text-sm font-bold text-slate-900">
            {data?.google.hasOAuthTokens
              ? data.google.accountEmail || "Connected ✓"
              : data?.google.hasClientSecret
              ? "Ready to Authorize"
              : "Add Client Secret"}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            Project: {data?.google.projectId} · 11 Free GCP APIs ON
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-semibold text-slate-500">Free AI Models</div>
          <div className="mt-1 text-sm font-bold text-slate-900">
            {data?.ai.snapshot.ollama.online
              ? `Ollama Online (${data.ai.snapshot.ollama.installedModels.length})`
              : "Cloud / Blueprint Pool"}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            Team keys: G:{data?.ai.teamKeyCounts.gemini ?? 0} · Q:{data?.ai.teamKeyCounts.groq ?? 0} · OR:{data?.ai.teamKeyCounts.openrouter ?? 0} · NV:{data?.ai.teamKeyCounts.nvidia_nim ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-semibold text-slate-500">Email Mediums</div>
          <div className="mt-1 text-sm font-bold text-slate-900">
            {data?.email.outreachMailboxes.length ?? 0} Outreach ·{" "}
            {data?.email.systemSmtp.configured ? "SMTP ON" : "No Sys SMTP"}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            Outreach IMAP/SMTP + System 2FA/Alert SMTP
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
          <div className="text-[11px] font-semibold text-emerald-800">Built-In 0-Key APIs</div>
          <div className="mt-1 text-sm font-bold text-emerald-950">5 Engines Active ✓</div>
          <div className="mt-0.5 text-[10px] text-emerald-700">
            OpenStreetMap · OpenAlex · Wikidata · RDAP/DNS · SERP
          </div>
        </div>
      </div>

      {/* SECTION 1: Google Search Console, GA4, PageSpeed, CrUX, Indexing & IndexNow */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div>
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Plug className="h-4 w-4 text-indigo-600" />
              Google Account, Search Console, PageSpeed &amp; IndexNow
            </h2>
            <p className="text-[11px] text-slate-500">
              Connect GCP project <code>{data?.google.projectId}</code> once here — powers `/content`, `/rankings`, `/manage`, and `/overview` across the whole team.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <input
              ref={jsonInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => void handleImportClientJson(e)}
            />
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
            >
              Import GCP client_secret.json
            </button>
            <a
              href="https://console.cloud.google.com/auth/clients?project=bms-seo-portal-gsc"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-slate-100"
            >
              OAuth Clients <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href="https://console.cloud.google.com/apis/credentials?project=bms-seo-portal-gsc"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-slate-100"
            >
              Show API Key <ExternalLink className="h-3 w-3" />
            </a>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3 w-3" /> Refresh
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          <strong>New Admin Onboarding:</strong> OpenStreetMap, OpenAlex, Wikidata, RDAP, DNS, Wayback, Bing SERP, IndexNow &amp; local Ollama need <strong>zero keys</strong>. Google OAuth is stored once per workspace (or pre-filled via server <code>.env</code> <code>GOOGLE_OAUTH_CLIENT_ID</code> / <code>GOOGLE_OAUTH_CLIENT_SECRET</code> / <code>GOOGLE_FREE_API_KEY</code>) — {data?.google.envProvisioned ? "Server .env credentials active ✓" : "use Import GCP client_secret.json once so all team admins share it cleanly."}
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-4 text-xs">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">
              OAuth Web Client ID
            </label>
            <input
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">
              OAuth Client Secret {data?.google.hasClientSecret && <CheckCircle2 className="inline h-3.5 w-3.5 text-emerald-600" />}
            </label>
            <input
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder={data?.google.hasClientSecret ? "Saved (leave blank to keep)" : "Paste GOCSPX-..."}
              className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">
              Google Free API Key {data?.google.hasApiKey && <CheckCircle2 className="inline h-3.5 w-3.5 text-emerald-600" />}
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={data?.google.hasApiKey ? "Saved (leave blank to keep)" : "Paste BMS Free SEO Key"}
              className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
            />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <label className="font-semibold text-slate-700">IndexNow Key</label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void saveGoogleCreds({ generateIndexNow: true })}
                className="font-semibold text-violet-700 hover:underline"
              >
                + Generate
              </button>
            </div>
            <input
              value={indexNowKey}
              onChange={(e) => setIndexNowKey(e.target.value)}
              placeholder="Auto-generate or paste hex key"
              className="h-8 w-full rounded-lg border border-slate-200 px-2.5 font-mono text-[11px]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveGoogleCreds()}
              className="h-8 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Save Google &amp; IndexNow Settings
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void startGoogleOAuth()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Globe className="h-3.5 w-3.5" />
              {data?.google.hasOAuthTokens ? "Reconnect Google Account" : "Connect Google Account (GSC & GA4)"}
            </button>
            {data?.google.hasOAuthTokens && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runDiagnostic("gsc_sites")}
                  className="h-8 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  Load GSC Sites
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void saveGoogleCreds({ disconnect: true })}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Unplug className="h-3.5 w-3.5" /> Disconnect
                </button>
              </>
            )}
          </div>
          {data?.google.accountEmail && (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
              Authorized as {data.google.accountEmail}
            </span>
          )}
        </div>

        {gscSites.length > 0 && (
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
            <div className="font-bold text-slate-800">Verified Search Console Properties ({gscSites.length})</div>
            <div className="flex flex-wrap gap-1.5">
              {gscSites.map((s) => (
                <button
                  key={s.siteUrl}
                  type="button"
                  onClick={() => void runDiagnostic("gsc_query", { siteUrl: s.siteUrl })}
                  className="rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-50"
                >
                  {s.siteUrl} ({s.permissionLevel}) → Query 28d
                </button>
              ))}
            </div>
            {gscRows.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded border border-slate-200 bg-white p-2 text-[11px]">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-500">
                      <th className="py-1">Query</th>
                      <th className="py-1">Clicks</th>
                      <th className="py-1">Impr</th>
                      <th className="py-1">Pos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gscRows.slice(0, 12).map((r, i) => (
                      <tr key={i} className="border-b border-slate-50">
                        <td className="py-1 font-medium text-slate-800">{r.query}</td>
                        <td className="py-1 tabular-nums">{r.clicks}</td>
                        <td className="py-1 tabular-nums">{r.impressions}</td>
                        <td className="py-1 tabular-nums">{r.position}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Quick Live Test Bar for All 0-Cost APIs */}
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
          <div className="text-[11px] font-bold text-slate-800">
            Live Free API &amp; OpenStreetMap Tester
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              value={testInput}
              onChange={(e) => setTestInput(e.target.value)}
              placeholder="Target URL or domain (e.g. https://zelmu.com)"
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
            />
            <input
              value={testQuery}
              onChange={(e) => setTestQuery(e.target.value)}
              placeholder="Location / Entity query (e.g. Palmer Hwy, Texas City, TX)"
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDiagnostic("osm_enrich")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-200 bg-white px-2.5 font-semibold text-emerald-800 hover:bg-emerald-50"
            >
              <MapPin className="h-3 w-3" /> Test OpenStreetMap Local
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDiagnostic("pagespeed")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-white px-2.5 font-semibold text-indigo-800 hover:bg-indigo-50"
            >
              <Sparkles className="h-3 w-3" /> Test PageSpeed
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDiagnostic("crux")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-white px-2.5 font-semibold text-indigo-800 hover:bg-indigo-50"
            >
              Test CrUX 28d
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDiagnostic("kg_search")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Search className="h-3 w-3" /> Test Knowledge Graph
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDiagnostic("domain_intel")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 hover:bg-slate-100"
            >
              Test RDAP + DNS + Wayback
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDiagnostic("indexnow")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-violet-200 bg-white px-2.5 font-semibold text-violet-800 hover:bg-violet-50"
            >
              Ping IndexNow
            </button>
          </div>
          {diagOutput && (
            <pre className="max-h-44 overflow-auto rounded-lg bg-slate-900 p-2.5 text-[11px] text-emerald-300">
              {diagOutput}
            </pre>
          )}
        </div>
      </section>

      {/* SECTION 2: Free AI Models & Workspace Keys */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div>
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Cpu className="h-4 w-4 text-violet-600" />
              Free AI Writing Engines &amp; Per-Admin Keys
            </h2>
            <p className="text-[11px] text-slate-500">
              Zero paid LLM billing. Uses local Ollama + Google Gemini, Groq, OpenRouter (`:free`), and NVIDIA NIM free tiers.
            </p>
          </div>
          <Link
            href="/content"
            className="text-[11px] font-semibold text-violet-700 hover:underline"
          >
            Open Content Studio →
          </Link>
        </div>

        <form onSubmit={saveAiKeys} className="space-y-2.5 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">Preferred Engine</label>
              <select
                value={aiProvider}
                onChange={(e) => setAiProvider(e.target.value as FreeAiProvider)}
                className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
              >
                <option value="auto">Auto (Best Free)</option>
                {data?.ai.catalog.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </div>
            {(
              [
                { label: "Gemini Free", has: data?.ai.myConfig.hasGeminiKey, env: data?.ai.snapshot.serverEnvConfigured.gemini, val: geminiKey, set: setGeminiKey },
                { label: "Groq Free", has: data?.ai.myConfig.hasGroqKey, env: data?.ai.snapshot.serverEnvConfigured.groq, val: groqKey, set: setGroqKey },
                { label: "OpenRouter :free", has: data?.ai.myConfig.hasOpenrouterKey, env: data?.ai.snapshot.serverEnvConfigured.openrouter, val: openrouterKey, set: setOpenrouterKey },
                { label: "NVIDIA NIM Free", has: data?.ai.myConfig.hasNvidiaKey, env: data?.ai.snapshot.serverEnvConfigured.nvidia_nim, val: nvidiaKey, set: setNvidiaKey },
              ] as const
            ).map((k) => (
              <div key={k.label}>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  {k.label} {(k.has || k.env) && <CheckCircle2 className="inline h-3 w-3 text-emerald-600" />}
                </label>
                <input
                  type="password"
                  value={k.val}
                  onChange={(e) => k.set(e.target.value)}
                  placeholder={k.has ? "Saved ✓" : k.env ? "Env Set ✓" : "Paste free key"}
                  className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                />
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {data?.ai.snapshot.ollama.online
                ? `Local Ollama models ready: ${data.ai.snapshot.ollama.installedModels.join(", ")}`
                : "Local Ollama offline — cloud free keys handle 50+ concurrent writers cleanly."}
            </span>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <KeyRound className="h-3.5 w-3.5" /> Save AI Keys
            </button>
          </div>
        </form>
      </section>

      {/* SECTION 3: Email Mediums (Outreach Mailboxes & System SMTP) */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div>
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Mail className="h-4 w-4 text-blue-600" />
              Email Accounts &amp; Notification Mediums
            </h2>
            <p className="text-[11px] text-slate-500">
              Monitor every connected Outreach mailbox (Gmail/Zoho/Outlook/Custom SMTP/IMAP) and System 2FA Alert SMTP from one view.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenSecuritySmtp}
              className="h-7.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              Configure System SMTP →
            </button>
            <Link
              href="/outreach"
              className="inline-flex h-7.5 items-center rounded-lg bg-blue-600 px-3 text-[11px] font-semibold text-white hover:bg-blue-700"
            >
              Manage Outreach Mailboxes →
            </Link>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <strong>System 2FA / Report Dispatch SMTP:</strong>{" "}
          {data?.email.systemSmtp.configured
            ? `Configured (${data.email.systemSmtp.host}:${data.email.systemSmtp.port} as ${data.email.systemSmtp.user})`
            : "Not configured yet — click Configure System SMTP to add host/user/app-password."}
        </div>

        {(data?.email.outreachMailboxes.length ?? 0) === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
            No Outreach email accounts connected yet. Open Outreach to add Gmail, Zoho, Workspace, or Custom SMTP/IMAP accounts.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] text-slate-500">
                <tr>
                  <th className="px-3 py-2">Label</th>
                  <th className="px-3 py-2">Email Account</th>
                  <th className="px-3 py-2">Provider</th>
                  <th className="px-3 py-2">Owner</th>
                  <th className="px-3 py-2">Sent Today</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.email.outreachMailboxes.map((mb) => (
                  <tr key={mb.id}>
                    <td className="px-3 py-2 font-semibold text-slate-800">{mb.label}</td>
                    <td className="px-3 py-2 text-slate-700">{mb.email}</td>
                    <td className="px-3 py-2 uppercase text-slate-500">{mb.provider}</td>
                    <td className="px-3 py-2 text-slate-600">{mb.ownerName || "-"}</td>
                    <td className="px-3 py-2 tabular-nums">
                      {mb.sentToday} / {mb.dailyLimit}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          mb.status === "connected"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {mb.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
