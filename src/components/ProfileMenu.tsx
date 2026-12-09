"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Camera,
  Clock,
  Copy,
  Edit3,
  Loader2,
  LogOut,
  Mic,
  MicOff,
  MonitorDown,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Trophy,
  User,
} from "lucide-react";
import type { SessionUser } from "@/lib/types";
import {
  DEFAULT_VOICE_SETTINGS,
  matchVoiceTranscript,
  sanitizeVoiceSettings,
  type VoiceSettings,
} from "@/lib/voice-commands";
import {
  type BrowserSpeechRecognition,
  detectMicrophoneState,
  dispatchVoiceAction,
  extractTranscriptAlternatives,
  getSpeechRecognitionCtor,
  type MicAvailabilityState,
} from "@/lib/voice-browser";
import { ModalDialog } from "./ModalDialog";
import { VoiceSettingsModal } from "./VoiceSettingsModal";
import {
  clearDeferredInstallPrompt,
  getDeferredInstallPrompt,
  subscribeInstallPrompt,
} from "./PwaInstaller";
import { buildWindowsOneLineCommand } from "@/lib/launcher";

interface ProfileData {
  id: number;
  username: string;
  displayName: string;
  email: string | null;
  role: "admin" | "employee";
  avatarData: string | null;
  voiceSettings?: VoiceSettings;
  loginAt?: string;
}

const VOICE_CACHE_PREFIX = "bms_voice_settings_";

interface ProfileMenuProps {
  user: SessionUser;
  onLogout: () => Promise<void>;
}

async function compressAvatarFile(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");

  const minSide = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - minSide) / 2;
  const sy = (bitmap.height - minSide) / 2;
  ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, size, size);
  bitmap.close();

  const webp = canvas.toDataURL("image/webp", 0.82);
  if (webp.startsWith("data:image/webp")) return webp;
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function ProfileMenu({ user, onLogout }: ProfileMenuProps) {
  const [profile, setProfile] = useState<ProfileData>({
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    email: null,
    role: user.role,
    avatarData: null,
    loginAt: user.loginAt,
  });

  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [pwaPromptReady, setPwaPromptReady] = useState(false);
  const [pwaStandalone, setPwaStandalone] = useState(false);
  const [pwaHint, setPwaHint] = useState<string | null>(null);

  useEffect(() => {
    setPwaPromptReady(Boolean(getDeferredInstallPrompt()));
    setPwaStandalone(
      window.matchMedia?.("(display-mode: standalone)").matches ?? false
    );
    return subscribeInstallPrompt(() => {
      setPwaPromptReady(Boolean(getDeferredInstallPrompt()));
    });
  }, []);

  async function handleInstallPwa() {
    const prompt = getDeferredInstallPrompt();
    if (prompt) {
      await prompt.prompt();
      const res = await prompt.userChoice;
      if (res.outcome === "accepted") {
        setPwaStandalone(true);
      }
      clearDeferredInstallPrompt();
      return;
    }

    const ua = navigator.userAgent.toLowerCase();
    const os = ua.includes("mac os")
      ? "mac"
      : ua.includes("linux") && !ua.includes("android")
      ? "linux"
      : "windows";

    const url = `/api/app-launcher?os=${os}&origin=${encodeURIComponent(
      window.location.origin
    )}`;
    const a = document.createElement("a");
    a.href = url;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();

    handleInstallHint(os);
  }

  function handleInstallHint(os: string) {
    setPwaHint(
      os === "windows"
        ? "Downloaded BMS-Desktop-App.cmd (Host PC: auto-sets Boot + Tray + Firewall; Team PC: installs App shortcut). Got HTTP warning? Click Win+R → Ctrl+V → Enter (0 warnings)."
        : os === "mac"
        ? "Downloaded BMS-Desktop-App.command — open to create Desktop launcher & open App window."
        : "Downloaded bms-seo-portal.desktop — open or place in ~/.local/share/applications/."
    );
  }

  async function handleCopyZeroWarningCommand() {
    try {
      const cmd = buildWindowsOneLineCommand(window.location.origin, "auto");
      await navigator.clipboard.writeText(cmd);
      setPwaHint(
        "Copied! Press Win + R → Ctrl + V → Enter (0 Chrome/SmartScreen warnings; auto-configures Host or Client)."
      );
    } catch {
      setPwaHint("Clipboard blocked — run C:\\BMS\\BMS-Setup.cmd directly on the Host PC.");
    }
  }

  const [editName, setEditName] = useState(user.displayName);
  const [editEmail, setEditEmail] = useState("");
  const [editAvatar, setEditAvatar] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const [micState, setMicState] = useState<MicAvailabilityState>("unsupported");
  const hasMic = micState === "ready";
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() => {
    if (typeof window !== "undefined") {
      try {
        const cached = localStorage.getItem(`${VOICE_CACHE_PREFIX}${user.id}`);
        if (cached) return sanitizeVoiceSettings(JSON.parse(cached));
      } catch {
        // Ignore malformed local cache
      }
    }
    return sanitizeVoiceSettings(DEFAULT_VOICE_SETTINGS);
  });
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceArmed, setVoiceArmed] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const voiceSettingsRef = useRef(voiceSettings);
  voiceSettingsRef.current = voiceSettings;
  const voiceTouchedRef = useRef(false);
  const armedUntilRef = useRef(0);
  const armedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastActionRef = useRef<{ action: string; ts: number }>({
    action: "",
    ts: 0,
  });

  const persistVoiceLocal = useCallback(
    (next: VoiceSettings) => {
      try {
        localStorage.setItem(
          `${VOICE_CACHE_PREFIX}${user.id}`,
          JSON.stringify(next)
        );
      } catch {
        // Ignore storage errors
      }
    },
    [user.id]
  );

  const saveVoiceSettings = useCallback(
    async (next: VoiceSettings) => {
      const sanitized = sanitizeVoiceSettings(next);
      voiceTouchedRef.current = true;
      setVoiceSettings(sanitized);
      setVoiceError(null);
      persistVoiceLocal(sanitized);
      try {
        await fetch("/api/auth/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ voiceSettings: sanitized }),
        });
      } catch {
        // Local cache preserves toggle if offline momentarily
      }
    },
    [persistVoiceLocal]
  );

  useEffect(() => {
    let active = true;
    const refreshMic = () => {
      void detectMicrophoneState().then((st) => {
        if (active) setMicState(st);
      });
    };
    refreshMic();
    navigator.mediaDevices?.addEventListener?.("devicechange", refreshMic);
    return () => {
      active = false;
      navigator.mediaDevices?.removeEventListener?.("devicechange", refreshMic);
    };
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { user?: ProfileData } | null) => {
        if (d?.user) {
          setProfile(d.user);
          if (d.user.voiceSettings && !voiceTouchedRef.current) {
            const clean = sanitizeVoiceSettings(d.user.voiceSettings);
            setVoiceSettings(clean);
            persistVoiceLocal(clean);
          }
        }
      })
      .catch(() => {});
  }, [persistVoiceLocal]);

  useEffect(() => {
    if (!hasMic || !voiceSettings.enabled || voiceModalOpen) {
      setVoiceArmed(false);
      armedUntilRef.current = 0;
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    let stopped = false;
    let rec: BrowserSpeechRecognition | null = null;
    let restartTimer: ReturnType<typeof setTimeout> | null = null;
    let errorBackoffMs = 300;
    const seenResultKeys = new Set<string>();

    const clearArmed = () => {
      armedUntilRef.current = 0;
      setVoiceArmed(false);
      if (armedTimerRef.current) {
        clearTimeout(armedTimerRef.current);
        armedTimerRef.current = null;
      }
    };

    const startListener = () => {
      if (stopped) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      try {
        rec = new Ctor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 3;
        rec.lang = voiceSettings.language;

        rec.onstart = () => {
          errorBackoffMs = 300;
          setVoiceError(null);
        };

        rec.onresult = (ev) => {
          for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
            const res = ev.results[i];
            if (!res || !res.isFinal) continue;
            const alts = extractTranscriptAlternatives(res);
            if (alts.length === 0) continue;

            const dedupKey = `${i}:${alts[0]}`;
            if (seenResultKeys.has(dedupKey)) continue;
            seenResultKeys.add(dedupKey);
            if (seenResultKeys.size > 60) {
              const first = seenResultKeys.values().next().value;
              if (first) seenResultKeys.delete(first);
            }

            const now = Date.now();
            const isArmed = now < armedUntilRef.current;
            const match = matchVoiceTranscript(alts, voiceSettingsRef.current, {
              armed: isArmed,
            });

            if (match.kind === "armed") {
              armedUntilRef.current = now + 4500;
              setVoiceArmed(true);
              if (armedTimerRef.current) clearTimeout(armedTimerRef.current);
              armedTimerRef.current = setTimeout(() => {
                armedUntilRef.current = 0;
                setVoiceArmed(false);
              }, 4500);
            } else if (match.kind === "action") {
              clearArmed();
              const prev = lastActionRef.current;
              if (now - prev.ts < 550) continue;
              if (prev.action === match.action && now - prev.ts < 1200) continue;
              lastActionRef.current = { action: match.action, ts: now };
              dispatchVoiceAction(match.action);
            }
          }
        };

        rec.onerror = (ev) => {
          if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
            stopped = true;
            setVoiceError("Allow mic access");
            void saveVoiceSettings({
              ...voiceSettingsRef.current,
              enabled: false,
            });
            return;
          }
          if (ev.error !== "no-speech" && ev.error !== "aborted") {
            errorBackoffMs = Math.min(errorBackoffMs * 2, 4000);
          }
        };

        rec.onend = () => {
          rec = null;
          if (
            !stopped &&
            voiceSettingsRef.current.enabled &&
            document.visibilityState === "visible"
          ) {
            restartTimer = setTimeout(startListener, errorBackoffMs);
          }
        };

        rec.start();
      } catch {
        restartTimer = setTimeout(startListener, 1000);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        if (!rec && !stopped) startListener();
      } else {
        try {
          rec?.stop();
        } catch {
          // Ignore stop errors
        }
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    startListener();

    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (restartTimer) clearTimeout(restartTimer);
      clearArmed();
      try {
        rec?.abort();
      } catch {
        // Ignore abort errors
      }
    };
  }, [
    hasMic,
    voiceSettings.enabled,
    voiceSettings.language,
    voiceModalOpen,
    saveVoiceSettings,
  ]);

  async function handleToggleVoice() {
    const nextEnabled = !voiceSettings.enabled;
    if (nextEnabled) {
      // Request clipboard permission cleanly alongside user click so voice paste works seamlessly
      void navigator.clipboard?.readText?.().catch(() => {});
    }
    await saveVoiceSettings({
      ...voiceSettings,
      enabled: nextEnabled,
    });
  }

  function openEditModal() {
    setEditName(profile.displayName);
    setEditEmail(profile.email || "");
    setEditAvatar(profile.avatarData);
    setErrMsg(null);
    setMenuOpen(false);
    setEditOpen(true);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrMsg(null);
    try {
      const compressed = await compressAvatarFile(file);
      setEditAvatar(compressed);
    } catch {
      setErrMsg("Could not read image file.");
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setErrMsg(null);
    setSaving(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: editName,
          email: editEmail.trim(),
          avatarData: editAvatar,
        }),
      });
      const data = (await res.json()) as {
        user?: ProfileData;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setErrMsg(data.error || "Failed to update profile");
        return;
      }
      setProfile(data.user);
      setEditOpen(false);
    } catch {
      setErrMsg("Network error saving profile");
    } finally {
      setSaving(false);
    }
  }

  const formattedLoginTime = profile.loginAt
    ? new Date(profile.loginAt).toLocaleString()
    : "Active session";

  function openHttpsForMic() {
    if (typeof window === "undefined") return;
    const target = `https://${window.location.hostname}:3443${window.location.pathname}${window.location.search}`;
    window.location.href = target;
  }

  return (
    <>
      <div className="flex items-center gap-1">
        {micState === "ready" && (
          <button
            type="button"
            onClick={() => void handleToggleVoice()}
            title={
              voiceSettings.enabled
                ? voiceArmed
                  ? "Listening for command..."
                  : voiceSettings.wakeWordEnabled
                  ? `Voice ON (say "${voiceSettings.wakeWords[0] || "bms"} ...") — click to pause`
                  : "Voice ON — click to pause"
                : "Enable Voice Command (hover Profile to customize)"
            }
            aria-label={
              voiceSettings.enabled
                ? "Voice listening active — click to pause"
                : "Enable Voice Command"
            }
            className={`inline-flex h-7 items-center justify-center gap-1 rounded-full border transition ${
              voiceSettings.enabled
                ? voiceArmed
                  ? "border-amber-300 bg-amber-50 px-2 text-[10px] font-semibold text-amber-800"
                  : "border-emerald-200 bg-emerald-50 px-2 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
                : "w-7 border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            {voiceSettings.enabled ? (
              <>
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    voiceArmed
                      ? "animate-ping bg-amber-500"
                      : "bg-emerald-500"
                  }`}
                />
                <Mic className="h-3 w-3" aria-hidden="true" />
              </>
            ) : (
              <MicOff className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            )}
          </button>
        )}
        {micState === "needs_https" && (
          <button
            type="button"
            onClick={openHttpsForMic}
            title="Voice requires HTTPS — switch to https://...:3443"
            aria-label="Open HTTPS for Voice Command"
            className="inline-flex h-7 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 text-[10px] font-semibold text-amber-800 hover:bg-amber-100"
          >
            <MicOff className="h-3 w-3" aria-hidden="true" />
            <span>HTTPS</span>
          </button>
        )}

        <div
          className="group relative"
          onMouseLeave={() => setMenuOpen(false)}
        >
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label="User profile & logout"
            title={`${profile.displayName} (@${profile.username})`}
            className="inline-flex h-7 w-7 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
          >
            {profile.avatarData ? (
              <img
                src={profile.avatarData}
                alt={profile.displayName}
                className="h-full w-full object-cover"
              />
            ) : (
              <User className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

        {/* Hover / Click Profile Card */}
        <div
          className={`absolute right-0 top-full z-40 w-64 pt-1.5 ${
            menuOpen
              ? "block"
              : "hidden group-hover:block group-focus-within:block"
          }`}
        >
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100 text-slate-600">
                {profile.avatarData ? (
                  <img
                    src={profile.avatarData}
                    alt={profile.displayName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <User className="h-5 w-5" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-slate-900">
                  {profile.displayName}
                </div>
                <div className="flex items-center gap-1 text-[11px]">
                  <span className="font-mono text-slate-500">
                    @{profile.username}
                  </span>
                  <span
                    className={`rounded px-1 py-0.5 text-[9px] font-bold uppercase ${
                      profile.role === "admin"
                        ? "bg-indigo-50 text-indigo-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {profile.role}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
              <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="truncate tabular-nums" title={formattedLoginTime}>
                {formattedLoginTime}
              </span>
            </div>

            <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-2">
              {profile.role === "admin" && (
                <Link
                  href="/admin"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Admin Panel
                </Link>
              )}
              {user.permissions?.rankingScope !== "off" && (
                <Link
                  href="/ranking"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                >
                  <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                  Ranking
                </Link>
              )}
              {!pwaStandalone && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleInstallPwa()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                  >
                    <MonitorDown className="h-3.5 w-3.5" aria-hidden="true" />
                    {pwaPromptReady ? "Install App (PWA)" : "Install Desktop App"}
                  </button>
                  <button
                    type="button"
                    title="Copy zero-warning Win+R setup (Host + Client auto-detect)"
                    onClick={() => void handleCopyZeroWarningCommand()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-200 bg-white px-2 py-1.5 text-[10px] font-semibold text-sky-700 hover:bg-sky-50"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Win+R
                  </button>
                </div>
              )}
              {pwaHint && (
                <p className="rounded-lg bg-slate-50 px-2 py-1.5 text-[10px] leading-snug text-slate-600">
                  {pwaHint}
                </p>
              )}
              {micState === "needs_https" && (
                <button
                  type="button"
                  onClick={openHttpsForMic}
                  className="inline-flex w-full items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                    Voice needs HTTPS
                  </span>
                  <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold">
                    :3443
                  </span>
                </button>
              )}
              {hasMic && (
                <div className="space-y-1">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleToggleVoice()}
                      className={`inline-flex flex-1 items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        voiceSettings.enabled
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {voiceSettings.enabled ? (
                          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <MicOff className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        )}
                        Voice Command
                      </span>
                      <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold">
                        {voiceSettings.enabled ? "ON" : "OFF"}
                      </span>
                    </button>
                    <button
                      type="button"
                      title="Custom voice commands"
                      aria-label="Custom voice commands"
                      onClick={() => {
                        setMenuOpen(false);
                        setVoiceModalOpen(true);
                      }}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  {voiceError && (
                    <p className="rounded bg-rose-50 px-2 py-1 text-[10px] font-medium text-rose-700">
                      {voiceError}
                    </p>
                  )}
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={openEditModal}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void onLogout();
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Logout
                </button>
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* Custom Voice Commands Modal */}
      <VoiceSettingsModal
        open={voiceModalOpen}
        initialSettings={voiceSettings}
        onClose={() => setVoiceModalOpen(false)}
        onSave={saveVoiceSettings}
      />

      {/* Edit Profile Modal */}
      <ModalDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Profile"
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleSaveProfile} className="space-y-3">
          {errMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {errMsg}
            </div>
          )}

          {/* Avatar Upload */}
          <div className="flex items-center gap-3">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100 text-slate-500">
              {editAvatar ? (
                <img
                  src={editAvatar}
                  alt="Avatar preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <User className="h-6 w-6" aria-hidden="true" />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                Upload Photo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {editAvatar && (
                <button
                  type="button"
                  onClick={() => setEditAvatar(null)}
                  title="Remove photo"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              User ID (Immutable)
            </label>
            <input
              type="text"
              disabled
              value={`@${profile.username}`}
              className="w-full rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 font-mono text-xs text-slate-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              Full Name
            </label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              Email (Optional)
            </label>
            <input
              type="email"
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save
            </button>
          </div>
        </form>
      </ModalDialog>
    </>
  );
}
