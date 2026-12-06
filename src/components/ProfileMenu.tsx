"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Camera,
  Clock,
  Copy,
  Edit3,
  Loader2,
  LogOut,
  MonitorDown,
  Save,
  ShieldCheck,
  Trash2,
  Trophy,
  User,
} from "lucide-react";
import type { SessionUser } from "@/lib/types";
import { ModalDialog } from "./ModalDialog";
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
  loginAt?: string;
}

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

    setPwaHint(
      os === "windows"
        ? "Downloaded BMS-Desktop-App.cmd — open once to auto-create Desktop & Start Menu App icon."
        : os === "mac"
        ? "Downloaded BMS-Desktop-App.command — open to create Desktop launcher & open App window."
        : "Downloaded bms-seo-portal.desktop — open or place in ~/.local/share/applications/."
    );
  }

  function handleDownloadHostAutostart() {
    const url = `/api/app-launcher?os=windows&mode=host&origin=${encodeURIComponent(
      window.location.origin
    )}`;
    const a = document.createElement("a");
    a.href = url;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setPwaHint(
      "Downloaded BMS-Host-Autostart-Setup.cmd — run once on the Windows host PC (if Chrome warns, click Keep; or use Copy Win+R Setup below for zero warnings)."
    );
  }

  async function handleCopyZeroWarningCommand(mode: "client" | "host") {
    try {
      const cmd = buildWindowsOneLineCommand(window.location.origin, mode);
      await navigator.clipboard.writeText(cmd);
      setPwaHint(
        mode === "host"
          ? "Copied! Press Win + R → Ctrl + V → Enter on Host PC (Zero browser/SmartScreen warning)."
          : "Copied! Press Win + R → Ctrl + V → Enter to install Desktop App (Zero browser/SmartScreen warning)."
      );
    } catch {
      setPwaHint("Clipboard blocked — use Download button instead.");
    }
  }

  const [editName, setEditName] = useState(user.displayName);
  const [editEmail, setEditEmail] = useState("");
  const [editAvatar, setEditAvatar] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { user?: ProfileData } | null) => {
        if (d?.user) {
          setProfile(d.user);
        }
      })
      .catch(() => {});
  }, []);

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

  return (
    <>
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
                    title="Copy 1-line Win+R installer (zero Chrome/SmartScreen warning)"
                    onClick={() => void handleCopyZeroWarningCommand("client")}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-200 bg-white px-2 py-1.5 text-[10px] font-semibold text-sky-700 hover:bg-sky-50"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Win+R
                  </button>
                </div>
              )}
              {profile.role === "admin" && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleDownloadHostAutostart}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Host Auto-Start + Tray
                  </button>
                  <button
                    type="button"
                    title="Copy zero-warning Host setup command (Win+R)"
                    onClick={() => void handleCopyZeroWarningCommand("host")}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2 py-1.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-50"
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
