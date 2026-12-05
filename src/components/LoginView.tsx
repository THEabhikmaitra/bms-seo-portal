"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  ShieldAlert,
  User,
} from "lucide-react";

interface GpsCoords {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export function LoginView() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [gps, setGps] = useState<GpsCoords | null>(null);
  const [gpsState, setGpsState] = useState<"capturing" | "locked" | "error">(
    "capturing"
  );
  const [gpsMessage, setGpsMessage] = useState("Detecting GPS coordinates...");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const captureGps = useCallback(() => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      setGps(null);
      setGpsState("error");
      setGpsMessage("Browser Geolocation API is unavailable.");
      return;
    }

    const isLocalhost =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!window.isSecureContext && !isLocalhost) {
      setGps(null);
      setGpsState("error");
      setGpsMessage(
        "HTTPS required on LAN IPs for browser GPS. Access via HTTPS or localhost."
      );
      return;
    }

    setGpsState("capturing");
    setGpsMessage("Requesting GPS permission...");

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: GpsCoords = {
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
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
          setGpsMessage(
            "Location permission denied. GPS is mandatory to sign in."
          );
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
  }, []);

  useEffect(() => {
    captureGps();
  }, [captureGps]);

  async function handleSubmit(e: React.FormEvent) {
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

      const data = (await res.json()) as { error?: string; user?: { role: string } };
      if (!res.ok) {
        setErrorMsg(data.error || "Sign in failed.");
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

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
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

        {/* Mandatory GPS Status Pill */}
        <div
          className={`mb-5 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
            gpsState === "locked"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : gpsState === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {gpsState === "capturing" ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : gpsState === "locked" ? (
              <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-username"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700"
            >
              <User className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Username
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
              placeholder="e.g. admin"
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
            {submitting ? "Signing in..." : "Sign In (GPS Verified)"}
          </button>
        </form>

        <p className="mt-4 text-center text-[11px] text-slate-400">
          GPS & IP logged on every login. Contact Admin for account or password reset.
        </p>
      </section>
    </main>
  );
}
