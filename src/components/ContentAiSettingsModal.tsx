"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Cpu, ExternalLink, Globe, KeyRound, Loader2, Sparkles } from "lucide-react";
import type { FreeAiProvider } from "@/lib/content-llm";
import { ModalDialog } from "./ModalDialog";

interface ProviderCatalogItem {
  id: Exclude<FreeAiProvider, "auto">;
  label: string;
  costNote: string;
  defaultModel: string;
  models: string[];
  keyUrl?: string;
}

interface SettingsResponse {
  catalog: ProviderCatalogItem[];
  snapshot: {
    ollama: { online: boolean; installedModels: string[] };
    serverEnvConfigured: Record<string, boolean>;
    inFlightByProvider: Record<string, { active: number; waiting: number }>;
  };
  userConfig: {
    preferredProvider: FreeAiProvider;
    modelName: string;
    hasGeminiKey: boolean;
    hasGroqKey: boolean;
    hasOpenrouterKey: boolean;
    hasNvidiaKey: boolean;
  };
}

interface GoogleSnapshot {
  projectId: string;
  clientId: string;
  hasClientSecret: boolean;
  hasApiKey: boolean;
  hasOAuthTokens: boolean;
  accountEmail: string | null;
  indexNowKey: string;
}

export function ContentAiSettingsModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved?: (summary: string) => void;
}) {
  const [tab, setTab] = useState<"ai" | "apis">("ai");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [provider, setProvider] = useState<FreeAiProvider>("auto");
  const [modelName, setModelName] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const [groqKey, setGroqKey] = useState("");
  const [openrouterKey, setOpenrouterKey] = useState("");
  const [nvidiaKey, setNvidiaKey] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const [googleSnap, setGoogleSnap] = useState<GoogleSnapshot | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [gClientId, setGClientId] = useState("");
  const [gClientSecret, setGClientSecret] = useState("");
  const [gApiKey, setGApiKey] = useState("");
  const [gIndexNowKey, setGIndexNowKey] = useState("");
  const [gscSites, setGscSites] = useState<Array<{ siteUrl: string; permissionLevel: string }>>([]);
  const [apiBusy, setApiBusy] = useState(false);
  const [apiMsg, setApiMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setErr(null);
    setApiMsg(null);
    Promise.all([
      fetch("/api/modules/content/settings").then((r) => r.json() as Promise<SettingsResponse>),
      fetch("/api/integrations/google")
        .then((r) => r.json() as Promise<{ google?: GoogleSnapshot; isAdmin?: boolean }>)
        .catch(() => ({ google: undefined, isAdmin: false })),
    ])
      .then(([d, g]) => {
        setData(d);
        setProvider(d.userConfig.preferredProvider || "auto");
        setModelName(d.userConfig.modelName || "");
        if (g.google) {
          setGoogleSnap(g.google);
          setGClientId(g.google.clientId || "");
          setGIndexNowKey(g.google.indexNowKey || "");
          setIsAdmin(Boolean(g.isAdmin));
        }
      })
      .catch(() => setErr("Failed to load AI provider settings"))
      .finally(() => setLoading(false));
  }, [open]);

  async function saveGoogleApis(generateIndexNow = false) {
    if (apiBusy) return;
    setApiBusy(true);
    setErr(null);
    setApiMsg(null);
    try {
      const payload: Record<string, unknown> = {
        clientId: gClientId.trim(),
        indexNowKey: gIndexNowKey.trim(),
        generateIndexNowKey: generateIndexNow,
      };
      if (gClientSecret.trim()) payload.clientSecret = gClientSecret.trim();
      if (gApiKey.trim()) payload.apiKey = gApiKey.trim();

      const res = await fetch("/api/integrations/google", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as { google?: GoogleSnapshot; error?: string };
      if (!res.ok) {
        setErr(body.error || "Save failed");
        return;
      }
      if (body.google) {
        setGoogleSnap(body.google);
        setGIndexNowKey(body.google.indexNowKey || "");
      }
      setGClientSecret("");
      setGApiKey("");
      setApiMsg("Saved free Google & IndexNow settings ✓");
      onSaved?.("Updated Free Google & SEO APIs ✓");
    } finally {
      setApiBusy(false);
    }
  }

  async function connectGoogleOAuth() {
    if (apiBusy) return;
    setApiBusy(true);
    setErr(null);
    try {
      if (gClientSecret.trim() || gApiKey.trim()) {
        await saveGoogleApis(false);
      }
      const res = await fetch("/api/integrations/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "start_oauth",
          origin: typeof window !== "undefined" ? window.location.origin : "",
        }),
      });
      const body = (await res.json()) as { authUrl?: string; error?: string };
      if (!res.ok || !body.authUrl) {
        setErr(body.error || "Could not start Google OAuth");
        return;
      }
      window.location.href = body.authUrl;
    } finally {
      setApiBusy(false);
    }
  }

  async function loadGscSites() {
    setApiBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/integrations/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "gsc_sites" }),
      });
      const body = (await res.json()) as {
        sites?: Array<{ siteUrl: string; permissionLevel: string }>;
        error?: string;
      };
      if (!res.ok) {
        setErr(body.error || "GSC lookup failed");
        return;
      }
      setGscSites(body.sites ?? []);
      setApiMsg(`Loaded ${body.sites?.length ?? 0} verified GSC properties ✓`);
    } finally {
      setApiBusy(false);
    }
  }

  const activeCatalog = data?.catalog.find((c) => c.id === provider);
  const modelChoices =
    provider === "ollama" && data?.snapshot.ollama.installedModels.length
      ? data.snapshot.ollama.installedModels
      : activeCatalog?.models ?? [];

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setErr(null);
    try {
      const payload: Record<string, unknown> = {
        preferredProvider: provider,
        modelName: modelName.trim() || null,
      };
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
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(body.error || "Save failed");
        return;
      }
      setGeminiKey("");
      setGroqKey("");
      setOpenrouterKey("");
      setNvidiaKey("");
      onSaved?.(`AI Model: ${provider}${modelName.trim() ? ` (${modelName.trim()})` : ""}`);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Free AI Models & Zero-Cost SEO APIs"
      maxWidthClass="max-w-2xl"
    >
      <div className="mb-3 flex gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs">
        <button
          type="button"
          onClick={() => setTab("ai")}
          className={`flex-1 rounded-md px-3 py-1.5 font-semibold transition ${
            tab === "ai" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          1. Free AI Writing Models
        </button>
        <button
          type="button"
          onClick={() => setTab("apis")}
          className={`flex-1 rounded-md px-3 py-1.5 font-semibold transition ${
            tab === "apis" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          2. Google Search Console, PageSpeed & Free APIs
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8 text-xs text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Checking free providers...
        </div>
      ) : tab === "apis" ? (
        <div className="space-y-3 text-xs">
          {err && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {err}
            </div>
          )}
          {apiMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800">
              {apiMsg}
            </div>
          )}

          <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-2.5 text-[11px] text-indigo-950">
            <div className="font-bold">Google Cloud Project: {googleSnap?.projectId || "bms-seo-portal-gsc"} (0-Cost Free APIs Enabled)</div>
            <div className="mt-1 text-indigo-800">
              Search Console, PageSpeed Insights, CrUX, GA4, Indexing, Knowledge Graph, Docs, Sheets, Drive, Gmail + built-in 0-key APIs (OpenStreetMap Nominatim/Overpass, OpenAlex, Wikidata, RDAP, DNS, Wayback, IndexNow).
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 text-[10px]">
            {[
              ["OpenStreetMap", "Built-In ✓"],
              ["OpenAlex + Wikidata", "Built-In ✓"],
              ["RDAP + DNS + Wayback", "Built-In ✓"],
              ["GSC OAuth", googleSnap?.hasOAuthTokens ? `Connected ✓` : "Pending Secret"],
            ].map(([name, st]) => (
              <div key={name} className="flex items-center justify-between rounded border border-slate-200 bg-white px-2 py-1">
                <span className="font-semibold text-slate-700">{name}</span>
                <span className={st.includes("✓") ? "font-bold text-emerald-700" : "text-amber-700"}>{st}</span>
              </div>
            ))}
          </div>

          {googleSnap?.accountEmail && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px]">
              <span className="font-semibold text-emerald-900">
                <Globe className="mr-1 inline h-3.5 w-3.5" />
                Google Connected: {googleSnap.accountEmail}
              </span>
              <button
                type="button"
                disabled={apiBusy}
                onClick={() => void loadGscSites()}
                className="rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
              >
                List GSC Sites
              </button>
            </div>
          )}

          {gscSites.length > 0 && (
            <div className="max-h-24 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px]">
              {gscSites.map((s) => (
                <div key={s.siteUrl} className="flex justify-between">
                  <span className="font-medium text-slate-800">{s.siteUrl}</span>
                  <span className="text-slate-500">{s.permissionLevel}</span>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2 rounded-lg border border-slate-200 p-2.5">
            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <label className="font-semibold text-slate-700">Google OAuth Client ID (`BMS SEO Portal Web`)</label>
                <a
                  href="https://console.cloud.google.com/auth/clients?project=bms-seo-portal-gsc"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 font-semibold text-indigo-700 hover:underline"
                >
                  Open Console <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
              <input
                value={gClientId}
                onChange={(e) => setGClientId(e.target.value)}
                disabled={!isAdmin}
                className="h-7.5 w-full rounded border border-slate-200 bg-slate-50 px-2 text-[11px]"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  OAuth Client Secret {googleSnap?.hasClientSecret && <CheckCircle2 className="inline h-3 w-3 text-emerald-600" />}
                </label>
                <input
                  type="password"
                  value={gClientSecret}
                  onChange={(e) => setGClientSecret(e.target.value)}
                  disabled={!isAdmin}
                  placeholder={googleSnap?.hasClientSecret ? "Saved (leave blank to keep)" : "Paste GOCSPX-... from Console"}
                  className="h-7.5 w-full rounded border border-slate-200 px-2 text-[11px]"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <label className="font-semibold text-slate-700">
                    Google API Key {googleSnap?.hasApiKey && <CheckCircle2 className="inline h-3 w-3 text-emerald-600" />}
                  </label>
                  <a
                    href="https://console.cloud.google.com/apis/credentials?project=bms-seo-portal-gsc"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-indigo-700 hover:underline"
                  >
                    Show Key <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                </div>
                <input
                  type="password"
                  value={gApiKey}
                  onChange={(e) => setGApiKey(e.target.value)}
                  disabled={!isAdmin}
                  placeholder={googleSnap?.hasApiKey ? "Saved (leave blank to keep)" : "Paste BMS Free SEO Key..."}
                  className="h-7.5 w-full rounded border border-slate-200 px-2 text-[11px]"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <label className="font-semibold text-slate-700">IndexNow Instant Ping Key (Bing/Copilot/DDG)</label>
                {isAdmin && (
                  <button
                    type="button"
                    disabled={apiBusy}
                    onClick={() => void saveGoogleApis(true)}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-violet-700 hover:underline"
                  >
                    <Sparkles className="h-2.5 w-2.5" /> Generate Key
                  </button>
                )}
              </div>
              <input
                value={gIndexNowKey}
                onChange={(e) => setGIndexNowKey(e.target.value)}
                disabled={!isAdmin}
                placeholder="Click Generate Key or paste 32-char IndexNow key"
                className="h-7.5 w-full rounded border border-slate-200 px-2 text-[11px] font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
            {isAdmin ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={apiBusy}
                  onClick={() => void saveGoogleApis(false)}
                  className="h-8 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  Save API Settings
                </button>
                <button
                  type="button"
                  disabled={apiBusy}
                  onClick={() => void connectGoogleOAuth()}
                  className="h-8 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {googleSnap?.hasOAuthTokens ? "Reconnect Google OAuth" : "Connect Google Account (GSC & GA4)"}
                </button>
              </div>
            ) : (
              <span className="text-[11px] text-slate-500">Only Admins can update workspace OAuth secrets.</span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
            >
              Close
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-3 text-xs">
          {err && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {err}
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600">
            Free-only pool: only local Ollama, Google Gemini free tier, Groq free tier, OpenRouter{" "}
            <code>:free</code> models, NVIDIA NIM free developer tier, and built-in structured
            blueprint are allowed. Keys are encrypted per user.
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Preferred Free Engine
              </label>
              <select
                value={provider}
                onChange={(e) => {
                  const next = e.target.value as FreeAiProvider;
                  setProvider(next);
                  const cat = data?.catalog.find((c) => c.id === next);
                  setModelName(cat?.defaultModel ?? "");
                }}
                className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium"
              >
                <option value="auto">Auto (Best Available Free + Fallback)</option>
                {data?.catalog.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} — {c.costNote}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Free Model Name
              </label>
              {modelChoices.length > 0 ? (
                <select
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"
                >
                  {modelChoices.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  placeholder="Auto-selected free model"
                  className="h-8 w-full rounded-lg border border-slate-300 px-2 text-xs"
                />
              )}
            </div>
          </div>

          {data && (
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 text-[11px]">
              <div className="flex items-center justify-between rounded-md border border-slate-200 px-2 py-1">
                <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                  <Cpu className="h-3 w-3" /> Ollama
                </span>
                <span
                  className={
                    data.snapshot.ollama.online
                      ? "font-bold text-emerald-700"
                      : "text-slate-400"
                  }
                >
                  {data.snapshot.ollama.online
                    ? `Online (${data.snapshot.ollama.installedModels.length})`
                    : "Offline"}
                </span>
              </div>
              {(
                [
                  ["gemini", "Gemini", data.userConfig.hasGeminiKey],
                  ["groq", "Groq", data.userConfig.hasGroqKey],
                  ["openrouter", "OpenRouter", data.userConfig.hasOpenrouterKey],
                  ["nvidia_nim", "NVIDIA NIM", data.userConfig.hasNvidiaKey],
                ] as const
              ).map(([k, lbl, userHas]) => {
                const envHas = Boolean(data.snapshot.serverEnvConfigured[k]);
                const ok = userHas || envHas;
                return (
                  <div
                    key={k}
                    className="flex items-center justify-between rounded-md border border-slate-200 px-2 py-1"
                  >
                    <span className="font-medium text-slate-700">{lbl}</span>
                    <span className={ok ? "font-bold text-emerald-700" : "text-slate-400"}>
                      {userHas ? "My Key ✓" : envHas ? "Server ✓" : "Optional"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2 border-t border-slate-100 pt-2">
            <div className="flex items-center gap-1.5 font-semibold text-slate-700">
              <KeyRound className="h-3.5 w-3.5 text-violet-600" />
              Your Personal Free API Keys (Encrypted, Optional)
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(
                [
                  {
                    id: "gemini",
                    label: "Google AI Studio Key",
                    has: data?.userConfig.hasGeminiKey,
                    val: geminiKey,
                    set: setGeminiKey,
                    url: "https://aistudio.google.com/apikey",
                  },
                  {
                    id: "groq",
                    label: "Groq Free Key",
                    has: data?.userConfig.hasGroqKey,
                    val: groqKey,
                    set: setGroqKey,
                    url: "https://console.groq.com/keys",
                  },
                  {
                    id: "openrouter",
                    label: "OpenRouter Free Key",
                    has: data?.userConfig.hasOpenrouterKey,
                    val: openrouterKey,
                    set: setOpenrouterKey,
                    url: "https://openrouter.ai/keys",
                  },
                  {
                    id: "nvidia",
                    label: "NVIDIA NIM Free Key",
                    has: data?.userConfig.hasNvidiaKey,
                    val: nvidiaKey,
                    set: setNvidiaKey,
                    url: "https://build.nvidia.com/explore/discover",
                  },
                ] as const
              ).map((f) => (
                <div key={f.id}>
                  <div className="mb-0.5 flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-600">
                      {f.label} {f.has && <CheckCircle2 className="inline h-3 w-3 text-emerald-600" />}
                    </span>
                    <a
                      href={f.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-violet-700 hover:underline"
                    >
                      Get Free <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>
                  <input
                    type="password"
                    value={f.val}
                    onChange={(e) => f.set(e.target.value)}
                    placeholder={f.has ? "Saved (leave blank to keep)" : "Paste free key..."}
                    className="h-7.5 w-full rounded-md border border-slate-200 px-2 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Free AI Settings
            </button>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
