"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { shouldAutoFocusInput } from "@/lib/clipboard";
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  User,
} from "lucide-react";

interface GpsPayload {
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  gpsSource: "browser_gps" | "http_lan_fallback";
}

interface LoginViewProps {
  transportMode?: "http" | "https";
}

interface TwoFactorChallengeState {
  pendingToken: string;
  mode: "verify" | "enroll";
  method: "totp" | "email";
  qrSvg?: string;
  manualSecret?: string;
  maskedEmail?: string;
}

export function LoginView({ transportMode = "http" }: LoginViewProps) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [gps, setGps] = useState<GpsPayload | null>(null);
  const [gpsState, setGpsState] = useState<"capturing" | "locked" | "lan_http" | "error">(
    "capturing"
  );
  const [gpsMessage, setGpsMessage] = useState("Detecting GPS coordinates...");

  const [challenge, setChallenge] = useState<TwoFactorChallengeState | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const otpInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (challenge && shouldAutoFocusInput()) {
      otpInputRef.current?.focus();
    }
  }, [challenge]);

  const captureGps = useCallback(() => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      if (transportMode === "http") {
        setGps({
          latitude: null,
          longitude: null,
          accuracy: null,
          gpsSource: "http_lan_fallback",
        });
        setGpsState("lan_http");
        setGpsMessage("HTTP LAN Mode: IP + device audit active.");
      } else {
        setGps(null);
        setGpsState("error");
        setGpsMessage("Browser Geolocation API is unavailable.");
      }
      return;
    }

    const isLocalhost =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";

    if (!window.isSecureContext && !isLocalhost) {
      if (transportMode === "http") {
        setGps({
          latitude: null,
          longitude: null,
          accuracy: null,
          gpsSource: "http_lan_fallback",
        });
        setGpsState("lan_http");
        setGpsMessage("LAN HTTP Mode: Browser blocks GPS on HTTP; IP audit active.");
      } else {
        setGps(null);
        setGpsState("error");
        setGpsMessage(
          "HTTPS required for GPS. Access via configured HTTPS domain."
        );
      }
      return;
    }

    setGpsState("capturing");
    setGpsMessage("Requesting GPS permission...");

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: GpsPayload = {
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
          gpsSource: "browser_gps",
        };
        setGps(coords);
        setGpsState("locked");
        setGpsMessage(
          `Locked: ${coords.latitude}, ${coords.longitude} (±${coords.accuracy}m)`
        );
      },
      (err) => {
        setGps(null);
        setGpsState("error");
        if (err.code === err.PERMISSION_DENIED) {
          setGpsMessage("Location permission denied. Allow GPS to sign in.");
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsMessage("Location unavailable. Check device GPS/network.");
        } else {
          setGpsMessage("GPS timeout. Click retry to capture location.");
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12_000,
        maximumAge: 0,
      }
    );
  }, [transportMode]);

  useEffect(() => {
    captureGps();
  }, [captureGps]);

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!gps) {
      setErrorMsg("GPS location is required before signing in.");
      captureGps();
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, gps }),
      });

      const data = (await res.json()) as {
        error?: string;
        requiresTwoFactor?: boolean;
        mode?: "verify" | "enroll";
        method?: "totp" | "email";
        qrSvg?: string;
        manualSecret?: string;
        maskedEmail?: string;
        pendingToken?: string;
      };

      if (!res.ok) {
        setErrorMsg(data.error || "Sign in failed.");
        return;
      }

      if (data.requiresTwoFactor && data.pendingToken) {
        setChallenge({
          pendingToken: data.pendingToken,
          mode: data.mode || "verify",
          method: data.method || "totp",
          qrSvg: data.qrSvg,
          manualSecret: data.manualSecret,
          maskedEmail: data.maskedEmail,
        });
        setOtpCode("");
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setErrorMsg("Network error. Check connection to local server.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerify2fa(e: React.FormEvent) {
    e.preventDefault();
    if (!challenge) return;
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/verify-2fa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pendingToken: challenge.pendingToken,
          code: otpCode,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        newBackupCodes?: string[];
      };

      if (!res.ok) {
        setErrorMsg(data.error || "Verification failed");
        return;
      }

      if (data.newBackupCodes && data.newBackupCodes.length > 0) {
        setBackupCodes(data.newBackupCodes);
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setErrorMsg("Network error verifying 2FA code.");
    } finally {
      setSubmitting(false);
    }
  }

  if (backupCodes) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <section className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" />
            <h1 className="text-base font-bold">2FA Enabled — Save Backup Codes</h1>
          </div>
          <p className="text-xs text-slate-600">
            Store these single-use recovery codes safely. Each code works once if you lose access to your authenticator.
          </p>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs font-semibold text-slate-800">
            {backupCodes.map((c) => (
              <div key={c} className="rounded bg-white px-2 py-1 text-center border border-slate-200">
                {c}
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void navigator.clipboard.writeText(backupCodes.join("\n"))}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Codes
            </button>
            <button
              type="button"
              onClick={() => {
                router.replace("/");
                router.refresh();
              }}
              className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Continue to Portal
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Link2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                BMS Backlink Portal
              </h1>
              <p className="text-xs text-slate-500">
                Internal Off-Page SEO Workspace
              </p>
            </div>
          </div>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
              transportMode === "https"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-slate-200 bg-slate-100 text-slate-600"
            }`}
          >
            {transportMode}
          </span>
        </div>

        {/* GPS Status Pill */}
        <div
          className={`mb-5 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
            gpsState === "locked"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : gpsState === "lan_http"
              ? "border-blue-200 bg-blue-50 text-blue-800"
              : gpsState === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {gpsState === "capturing" ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : gpsState === "error" ? (
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate font-medium" title={gpsMessage}>
              {gpsMessage}
            </span>
          </div>
          <button
            type="button"
            onClick={captureGps}
            title="Refresh GPS Coordinates"
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-current/20 bg-white/80 px-2 py-1 text-[11px] font-medium hover:bg-white"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            GPS
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
          >
            {errorMsg}
          </div>
        )}

        {!challenge ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700"
              >
                <User className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                User ID
              </label>
              <input
                id="login-username"
                name="username"
                type="text"
                required
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your user ID"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700"
              >
                <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !gps}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <MapPin className="h-4 w-4" aria-hidden="true" />
              )}
              {submitting ? "Signing in..." : "Sign In"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerify2fa} className="space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-900">
              <div className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-4 w-4 text-indigo-600" />
                {challenge.mode === "enroll"
                  ? "2FA Setup Required"
                  : challenge.method === "email"
                  ? `Email OTP Sent to ${challenge.maskedEmail}`
                  : "Enter 2FA Authenticator Code"}
              </div>

              {challenge.mode === "enroll" && challenge.qrSvg && (
                <div className="mt-3 space-y-2 text-center">
                  <p className="text-[11px] text-indigo-800">
                    Scan with Google Authenticator / Authy / Microsoft Authenticator:
                  </p>
                  <img
                    src={`data:image/svg+xml;utf8,${encodeURIComponent(challenge.qrSvg)}`}
                    alt="2FA Authenticator QR Code"
                    width={180}
                    height={180}
                    className="mx-auto rounded-lg border border-indigo-200 bg-white p-2"
                  />
                  {challenge.manualSecret && (
                    <div className="rounded bg-white px-2 py-1 font-mono text-[11px] text-slate-700 select-all">
                      Secret: {challenge.manualSecret}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="otp-code"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700"
              >
                <KeyRound className="h-3.5 w-3.5 text-slate-400" />
                6-Digit Code {challenge.mode === "verify" && challenge.method === "totp" ? "or Backup Code" : ""}
              </label>
              <input
                ref={otpInputRef}
                id="otp-code"
                type="text"
                required
                autoComplete="one-time-code"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="123456"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-center font-mono text-base tracking-widest focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setChallenge(null);
                  setErrorMsg(null);
                }}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Verify & Sign In
              </button>
            </div>
          </form>
        )}

        <p className="mt-4 text-center text-[11px] text-slate-400">
          GPS & IP logged on every login. Contact Admin for account or password reset.
        </p>
      </section>
    </main>
  );
}
