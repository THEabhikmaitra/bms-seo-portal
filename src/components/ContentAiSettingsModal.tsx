"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, KeyRound, Loader2, Sparkles } from "lucide-react";
import type { FreeAiProvider } from "@/lib/content-llm";
import {
  AiProviderBadge,
  GoogleBrandIcon,
  GscBrandIcon,
  IndexNowBrandIcon,
  OsmBrandIcon,
  PageSpeedBrandIcon,
} from "./BrandIcons";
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
  const [testingLive, setTestingLive] = useState(false);
  const [testResults, setTestResults] = useState<
    Array<{ provider: string; ok: boolean; engineUsed: string; latencyMs: number; error?: string }>
  >([]);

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

  async function handleTestLive() {
    if (testingLive) return;
    setTestingLive(true);
    setErr(null);
    setTestResults([]);
    try {
      const res = await fetch("/api/modules/content/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          geminiKey: geminiKey.trim() || undefined,
          groqKey: groqKey.trim() || undefined,
          openrouterKey: openrouterKey.trim() || undefined,
          nvidiaKey: nvidiaKey.trim() || undefined,
        }),
      });
      const out = (await res.json()) as {
        results?: Array<{ provider: string; ok: boolean; engineUsed: string; latencyMs: number; error?: string }>;
        error?: string;
      };
      if (!res.ok) {
        setErr(out.error || "Live test failed");
        return;
      }
      setTestResults(out.results ?? []);
    } finally {
      setTestingLive(false);
    }
  }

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
      title="AI & Free APIs"
      maxWidthClass="max-w-2xl"
    >
      <div className="mb-3 flex gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs">
        <button
          type="button"
          onClick={() => setTab("ai")}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition ${
            tab === "ai" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 text-violet-600" />
          AI Models
        </button>
        <button
          type="button"
          onClick={() => setTab("apis")}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition ${
            tab === "apis" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <GoogleBrandIcon className="h-3.5 w-3.5" />
          Google &amp; APIs
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8 text-xs text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading...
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

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 text-[11px]">
            <div title="Free Location Data" className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <OsmBrandIcon className="h-3.5 w-3.5 shrink-0" /> Maps
              </span>
              <span className="font-bold text-emerald-700">Free</span>
            </div>
            <div title="Google PageSpeed + Core Web Vitals" className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <PageSpeedBrandIcon className="h-3.5 w-3.5 shrink-0" /> Speed
              </span>
              <span className="font-bold text-emerald-700">Free</span>
            </div>
            <div title="Bing / Copilot / DDG Instant Ping" className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <IndexNowBrandIcon className="h-3.5 w-3.5 shrink-0" /> IndexNow
              </span>
              <span className="font-bold text-emerald-700">Free</span>
            </div>
            <div title={googleSnap?.projectId || "bms-seo-portal-gsc"} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <GscBrandIcon className="h-3.5 w-3.5 shrink-0" /> GSC
              </span>
              <span className={googleSnap?.hasOAuthTokens ? "font-bold text-emerald-700" : "font-semibold text-amber-700"}>
                {googleSnap?.hasOAuthTokens ? "Linked" : "Setup"}
              </span>
            </div>
          </div>

          {googleSnap?.accountEmail && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
                <GoogleBrandIcon className="h-3.5 w-3.5 shrink-0" />
                {googleSnap.accountEmail}
              </span>
              <button
                type="button"
                disabled={apiBusy}
                onClick={() => void loadGscSites()}
                className="rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
              >
                Sites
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
                <label className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  <GoogleBrandIcon className="h-3 w-3" /> Client ID
                </label>
                <a
                  href="https://console.cloud.google.com/auth/clients?project=bms-seo-portal-gsc"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 font-semibold text-indigo-700 hover:underline"
                >
                  Console <ExternalLink className="h-2.5 w-2.5" />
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
                  Client Secret {googleSnap?.hasClientSecret && <CheckCircle2 className="inline h-3 w-3 text-emerald-600" />}
                </label>
                <input
                  type="password"
                  value={gClientSecret}
                  onChange={(e) => setGClientSecret(e.target.value)}
                  disabled={!isAdmin}
                  placeholder={googleSnap?.hasClientSecret ? "Saved" : "GOCSPX-..."}
                  className="h-7.5 w-full rounded border border-slate-200 px-2 text-[11px]"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <label className="font-semibold text-slate-700">
                    API Key {googleSnap?.hasApiKey && <CheckCircle2 className="inline h-3 w-3 text-emerald-600" />}
                  </label>
                  <a
                    href="https://console.cloud.google.com/apis/credentials?project=bms-seo-portal-gsc"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-indigo-700 hover:underline"
                  >
                    Console <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                </div>
                <input
                  type="password"
                  value={gApiKey}
                  onChange={(e) => setGApiKey(e.target.value)}
                  disabled={!isAdmin}
                  placeholder={googleSnap?.hasApiKey ? "Saved" : "AIza..."}
                  className="h-7.5 w-full rounded border border-slate-200 px-2 text-[11px]"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <label className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  <IndexNowBrandIcon className="h-3 w-3" /> IndexNow
                </label>
                {isAdmin && (
                  <button
                    type="button"
                    disabled={apiBusy}
                    onClick={() => void saveGoogleApis(true)}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-violet-700 hover:underline"
                  >
                    <Sparkles className="h-2.5 w-2.5" /> Generate
                  </button>
                )}
              </div>
              <input
                value={gIndexNowKey}
                onChange={(e) => setGIndexNowKey(e.target.value)}
                disabled={!isAdmin}
                placeholder="32-char key"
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
                  Save
                </button>
                <button
                  type="button"
                  disabled={apiBusy}
                  onClick={() => void connectGoogleOAuth()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <GoogleBrandIcon className="h-3.5 w-3.5" />
                  {googleSnap?.hasOAuthTokens ? "Reconnect Google" : "Connect Google"}
                </button>
              </div>
            ) : (
              <span className="text-[11px] text-slate-500">Admin only</span>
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

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                AI Engine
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
                Model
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
                  <AiProviderBadge id="ollama" /> Ollama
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
                  ["nvidia_nim", "NVIDIA", data.userConfig.hasNvidiaKey],
                ] as const
              ).map(([k, lbl, userHas]) => {
                const envHas = Boolean(data.snapshot.serverEnvConfigured[k]);
                const ok = userHas || envHas;
                return (
                  <div
                    key={k}
                    className="flex items-center justify-between rounded-md border border-slate-200 px-2 py-1"
                  >
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                      <AiProviderBadge id={k} /> {lbl}
                    </span>
                    <span className={ok ? "font-bold text-emerald-700" : "text-slate-400"}>
                      {userHas ? "Saved" : envHas ? "Server" : "Free"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2 border-t border-slate-100 pt-2">
            <div className="flex items-center gap-1.5 font-semibold text-slate-700">
              <KeyRound className="h-3.5 w-3.5 text-violet-600" />
              API Keys
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(
                [
                  {
                    id: "gemini",
                    label: "Gemini",
                    has: data?.userConfig.hasGeminiKey,
                    val: geminiKey,
                    set: setGeminiKey,
                    url: "https://aistudio.google.com/apikey",
                  },
                  {
                    id: "groq",
                    label: "Groq",
                    has: data?.userConfig.hasGroqKey,
                    val: groqKey,
                    set: setGroqKey,
                    url: "https://console.groq.com/keys",
                  },
                  {
                    id: "openrouter",
                    label: "OpenRouter",
                    has: data?.userConfig.hasOpenrouterKey,
                    val: openrouterKey,
                    set: setOpenrouterKey,
                    url: "https://openrouter.ai/keys",
                  },
                  {
                    id: "nvidia_nim",
                    label: "NVIDIA NIM",
                    has: data?.userConfig.hasNvidiaKey,
                    val: nvidiaKey,
                    set: setNvidiaKey,
                    url: "https://build.nvidia.com/explore/discover",
                  },
                ] as const
              ).map((f) => (
                <div key={f.id}>
                  <div className="mb-0.5 flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                      <AiProviderBadge id={f.id} />
                      {f.label} {f.has && <CheckCircle2 className="inline h-3 w-3 text-emerald-600" />}
                    </span>
                    <a
                      href={f.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-violet-700 hover:underline"
                    >
                      Get <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>
                  <input
                    type="password"
                    value={f.val}
                    onChange={(e) => f.set(e.target.value)}
                    placeholder={f.has ? "Saved" : "Paste key..."}
                    className="h-7.5 w-full rounded-md border border-slate-200 px-2 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          {testResults.length > 0 && (
            <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px]">
              {testResults.map((r) => (
                <div key={r.provider} className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">{r.provider}</span>
                  {r.ok ? (
                    <span className="font-semibold text-emerald-700">
                      Connected ({r.engineUsed}, {r.latencyMs}ms) ✓
                    </span>
                  ) : (
                    <span className="truncate text-rose-700" title={r.error}>
                      Failed ({r.error || "invalid key/quota"})
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-between gap-2 border-t border-slate-100 pt-2">
            <button
              type="button"
              disabled={testingLive}
              onClick={() => void handleTestLive()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 text-xs font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50"
            >
              {testingLive && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {testingLive ? "Testing Keys..." : "Test Live Keys"}
            </button>
            <div className="flex gap-2">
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
              Save
            </button>
            </div>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
