"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Cpu,
  Database,
  ExternalLink,
  KeyRound,
  Loader2,
  Mail,
  Plug,
  RefreshCw,
  Search,
  Unplug,
  Upload,
} from "lucide-react";
import type { FreeAiProvider } from "@/lib/content-llm";
import {
  AiProviderBadge,
  GoogleBrandIcon,
  GscBrandIcon,
  IndexNowBrandIcon,
  OsmBrandIcon,
  PageSpeedBrandIcon,
} from "./BrandIcons";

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

  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [indexNowKey, setIndexNowKey] = useState("");
  const jsonInputRef = React.useRef<HTMLInputElement | null>(null);

  const [gscSites, setGscSites] = useState<Array<{ siteUrl: string; permissionLevel: string }>>([]);
  const [gscRows, setGscRows] = useState<
    Array<{ query: string; page: string; clicks: number; impressions: number; position: number }>
  >([]);
  const [testInput, setTestInput] = useState("https://zelmu.com");
  const [testQuery, setTestQuery] = useState("Palmer Hwy, Texas City, TX");
  const [diagOutput, setDiagOutput] = useState<string | null>(null);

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
      onNotify(opts?.disconnect ? "Disconnected Google" : "Saved ✓");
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
        onNotify("Invalid Google JSON", true);
        return;
      }
      setClientId(cfg.client_id);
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
        onNotify("Save failed", true);
        return;
      }
      setClientSecret("");
      onNotify("Google JSON Imported ✓");
      await loadOverview();
    } catch {
      onNotify("Invalid JSON", true);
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
          onNotify("Save failed", true);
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
        onNotify(body.error || "Add Client Secret first", true);
        return;
      }
      window.location.href = body.authUrl;
    } finally {
      setBusy(false);
    }
  }

  async function runDiagnostic(
    action:
      | "gsc_sites"
      | "gsc_query"
      | "pagespeed"
      | "crux"
      | "kg_search"
      | "indexnow"
      | "domain_intel"
      | "osm_enrich",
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
        onNotify(String(body.error || "Test failed"), true);
        return;
      }
      if (action === "gsc_sites") {
        const list = (body.sites as typeof gscSites) ?? [];
        setGscSites(list);
        onNotify(`${list.length} GSC Site(s) ✓`);
      } else if (action === "gsc_query") {
        const rows = (body.rows as typeof gscRows) ?? [];
        setGscRows(rows);
        onNotify(`${rows.length} Queries ✓`);
      } else {
        setDiagOutput(JSON.stringify(body, null, 2));
        onNotify("OK ✓");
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
        onNotify("Save failed", true);
        return;
      }
      setGeminiKey("");
      setGroqKey("");
      setOpenrouterKey("");
      setNvidiaKey("");
      onNotify("AI Keys Saved ✓");
      await loadOverview();
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-10 text-xs text-slate-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading...
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Compact Icon Status Tiles */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-50 border border-slate-100">
            <GoogleBrandIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-500">Google</div>
            <div className="truncate text-xs font-bold text-slate-900">
              {data?.google.hasOAuthTokens
                ? data.google.accountEmail || "Connected ✓"
                : data?.google.hasClientSecret
                ? "Ready"
                : "Needs Key"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-50 border border-violet-100">
            <Cpu className="h-4 w-4 text-violet-600" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-500">Free AI</div>
            <div className="truncate text-xs font-bold text-slate-900">
              {data?.ai.snapshot.ollama.online
                ? `Ollama (${data.ai.snapshot.ollama.installedModels.length})`
                : "Cloud Free"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 border border-blue-100">
            <Mail className="h-4 w-4 text-blue-600" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-500">Emails</div>
            <div className="truncate text-xs font-bold text-slate-900">
              {data?.email.outreachMailboxes.length ?? 0} Accounts ·{" "}
              {data?.email.systemSmtp.configured ? "SMTP ✓" : "No SMTP"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-emerald-100">
            <OsmBrandIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-emerald-800">0-Key APIs</div>
            <div className="truncate text-xs font-bold text-emerald-950">
              OSM · RDAP · SERP ✓
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 1: Google OAuth + Search Console + PageSpeed + IndexNow */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div className="flex items-center gap-2">
            <GoogleBrandIcon className="h-4 w-4" />
            <span className="text-xs font-bold text-slate-900">Google &amp; IndexNow</span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
              {data?.google.projectId}
            </span>
            {data?.google.envProvisioned && (
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                .env ✓
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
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
              title="Upload client_secret.json downloaded from Google Cloud Console"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
            >
              <Upload className="h-3 w-3" /> Import JSON
            </button>
            <a
              href="https://console.cloud.google.com/apis/credentials?project=bms-seo-portal-gsc"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              GCP Console <ExternalLink className="h-2.5 w-2.5" />
            </a>
            <button
              type="button"
              onClick={() => void loadOverview()}
              aria-label="Refresh"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">Client ID</label>
            <input
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px]"
            />
          </div>
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600">
              <span>Client Secret</span>
              {data?.google.hasClientSecret && <CheckCircle2 className="h-3 w-3 text-emerald-600" />}
            </label>
            <input
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder={data?.google.hasClientSecret ? "Saved ✓" : "Paste secret..."}
              className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600">
              <span>API Key</span>
              {data?.google.hasApiKey && <CheckCircle2 className="h-3 w-3 text-emerald-600" />}
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={data?.google.hasApiKey ? "Saved ✓" : "Paste key..."}
              className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
            />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                <IndexNowBrandIcon className="h-3 w-3" /> IndexNow
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void saveGoogleCreds({ generateIndexNow: true })}
                className="font-semibold text-violet-700 hover:underline"
              >
                New Key
              </button>
            </div>
            <input
              value={indexNowKey}
              onChange={(e) => setIndexNowKey(e.target.value)}
              placeholder="Generate or paste..."
              className="h-8 w-full rounded-lg border border-slate-200 px-2 font-mono text-[11px]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveGoogleCreds()}
              className="h-8 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Save
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void startGoogleOAuth()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <GoogleBrandIcon className="h-3.5 w-3.5" />
              {data?.google.hasOAuthTokens ? "Reconnect" : "Connect Google"}
            </button>
            {data?.google.hasOAuthTokens && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runDiagnostic("gsc_sites")}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <GscBrandIcon className="h-3.5 w-3.5" />
                  GSC Sites
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void saveGoogleCreds({ disconnect: true })}
                  aria-label="Disconnect Google"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Unplug className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
          {data?.google.accountEmail && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
              <CheckCircle2 className="h-3 w-3" /> {data.google.accountEmail}
            </span>
          )}
        </div>

        {gscSites.length > 0 && (
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {gscSites.map((s) => (
                <button
                  key={s.siteUrl}
                  type="button"
                  onClick={() => void runDiagnostic("gsc_query", { siteUrl: s.siteUrl })}
                  className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-50"
                >
                  <GscBrandIcon className="h-3 w-3" />
                  {s.siteUrl}
                </button>
              ))}
            </div>
            {gscRows.length > 0 && (
              <div className="max-h-36 overflow-y-auto rounded border border-slate-200 bg-white p-2 text-[11px]">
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
                    {gscRows.slice(0, 10).map((r, i) => (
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

        {/* Quick Icon Test Strip */}
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              value={testInput}
              onChange={(e) => setTestInput(e.target.value)}
              placeholder="URL / Domain (e.g. https://zelmu.com)"
              className="h-7.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
            />
            <input
              value={testQuery}
              onChange={(e) => setTestQuery(e.target.value)}
              placeholder="Place / Brand (e.g. Palmer Hwy, Texas City, TX)"
              className="h-7.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDiagnostic("osm_enrich")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-200 bg-white px-2.5 font-semibold text-emerald-800 hover:bg-emerald-50"
            >
              <OsmBrandIcon className="h-3.5 w-3.5" /> OpenStreetMap
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDiagnostic("pagespeed")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-sky-200 bg-white px-2.5 font-semibold text-sky-800 hover:bg-sky-50"
            >
              <PageSpeedBrandIcon className="h-3.5 w-3.5" /> PageSpeed
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDiagnostic("crux")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-white px-2.5 font-semibold text-indigo-800 hover:bg-indigo-50"
            >
              <GscBrandIcon className="h-3.5 w-3.5" /> CrUX
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDiagnostic("kg_search")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Search className="h-3 w-3" /> Knowledge Graph
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDiagnostic("domain_intel")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Database className="h-3 w-3" /> RDAP / DNS
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDiagnostic("indexnow")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-violet-200 bg-white px-2.5 font-semibold text-violet-800 hover:bg-violet-50"
            >
              <IndexNowBrandIcon className="h-3.5 w-3.5" /> IndexNow
            </button>
          </div>
          {diagOutput && (
            <pre className="max-h-40 overflow-auto rounded-lg bg-slate-900 p-2.5 text-[11px] text-emerald-300">
              {diagOutput}
            </pre>
          )}
        </div>
      </section>

      {/* SECTION 2: Free AI Models */}
      <section className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div className="flex items-center gap-2">
            <Plug className="h-4 w-4 text-violet-600" />
            <span className="text-xs font-bold text-slate-900">Free AI Models</span>
            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
              <AiProviderBadge id="ollama" />
              {data?.ai.snapshot.ollama.online
                ? `${data.ai.snapshot.ollama.installedModels.length} local`
                : "Offline"}
            </span>
          </div>
          <Link href="/content" className="text-[11px] font-semibold text-violet-700 hover:underline">
            Content Studio →
          </Link>
        </div>

        <form onSubmit={saveAiKeys} className="space-y-2 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Default Engine</label>
              <select
                value={aiProvider}
                onChange={(e) => setAiProvider(e.target.value as FreeAiProvider)}
                className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
              >
                <option value="auto">Auto</option>
                {data?.ai.catalog.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </div>
            {(
              [
                { id: "gemini", label: "Gemini", has: data?.ai.myConfig.hasGeminiKey, env: data?.ai.snapshot.serverEnvConfigured.gemini, val: geminiKey, set: setGeminiKey },
                { id: "groq", label: "Groq", has: data?.ai.myConfig.hasGroqKey, env: data?.ai.snapshot.serverEnvConfigured.groq, val: groqKey, set: setGroqKey },
                { id: "openrouter", label: "OpenRouter", has: data?.ai.myConfig.hasOpenrouterKey, env: data?.ai.snapshot.serverEnvConfigured.openrouter, val: openrouterKey, set: setOpenrouterKey },
                { id: "nvidia_nim", label: "NVIDIA", has: data?.ai.myConfig.hasNvidiaKey, env: data?.ai.snapshot.serverEnvConfigured.nvidia_nim, val: nvidiaKey, set: setNvidiaKey },
              ] as const
            ).map((k) => (
              <div key={k.id}>
                <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                  <AiProviderBadge id={k.id} />
                  <span>{k.label}</span>
                  {(k.has || k.env) && <CheckCircle2 className="h-3 w-3 text-emerald-600" />}
                </label>
                <input
                  type="password"
                  value={k.val}
                  onChange={(e) => k.set(e.target.value)}
                  placeholder={k.has || k.env ? "Saved ✓" : "Key..."}
                  className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-7.5 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <KeyRound className="h-3 w-3" /> Save AI Keys
            </button>
          </div>
        </form>
      </section>

      {/* SECTION 3: Email Mediums */}
      <section className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-blue-600" />
            <span className="text-xs font-bold text-slate-900">Email Accounts</span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                data?.email.systemSmtp.configured
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {data?.email.systemSmtp.configured ? `SMTP: ${data.email.systemSmtp.host}` : "No SMTP"}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={onOpenSecuritySmtp}
              className="h-7 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              System SMTP
            </button>
            <Link
              href="/outreach"
              className="inline-flex h-7 items-center rounded-lg bg-blue-600 px-3 text-[11px] font-semibold text-white hover:bg-blue-700"
            >
              Outreach Mailboxes →
            </Link>
          </div>
        </div>

        {(data?.email.outreachMailboxes.length ?? 0) === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">
            No mailboxes connected yet
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] text-slate-500">
                <tr>
                  <th className="px-3 py-1.5">Label</th>
                  <th className="px-3 py-1.5">Email</th>
                  <th className="px-3 py-1.5">Provider</th>
                  <th className="px-3 py-1.5">Quota</th>
                  <th className="px-3 py-1.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.email.outreachMailboxes.map((mb) => (
                  <tr key={mb.id}>
                    <td className="px-3 py-1.5 font-semibold text-slate-800">{mb.label}</td>
                    <td className="px-3 py-1.5 text-slate-700">{mb.email}</td>
                    <td className="px-3 py-1.5 uppercase text-slate-500">{mb.provider}</td>
                    <td className="px-3 py-1.5 tabular-nums">
                      {mb.sentToday}/{mb.dailyLimit}
                    </td>
                    <td className="px-3 py-1.5">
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
