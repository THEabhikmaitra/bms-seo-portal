"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Cpu, ExternalLink, KeyRound, Loader2 } from "lucide-react";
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

export function ContentAiSettingsModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved?: (summary: string) => void;
}) {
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

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setErr(null);
    fetch("/api/modules/content/settings")
      .then((r) => r.json())
      .then((d: SettingsResponse) => {
        setData(d);
        setProvider(d.userConfig.preferredProvider || "auto");
        setModelName(d.userConfig.modelName || "");
      })
      .catch(() => setErr("Failed to load AI provider settings"))
      .finally(() => setLoading(false));
  }, [open]);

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
      title="Free AI Model & Per-User Keys"
      maxWidthClass="max-w-xl"
    >
      {loading ? (
        <div className="flex items-center justify-center py-8 text-xs text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Checking free providers...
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
