"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Database,
  Download,
  Globe,
  Link2,
  Loader2,
  Lock,
  Shield,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

export function SetupWizard() {
  const router = useRouter();
  const [loadingStatus, setLoadingStatus] = useState(true);

  // DB Config
  const [host, setHost] = useState("localhost");
  const [port, setPort] = useState("5432");
  const [database, setDatabase] = useState("bms_seo");
  const [user, setUser] = useState("bms");
  const [password, setPassword] = useState("bms_password");
  const [testingDb, setTestingDb] = useState(false);
  const [dbReady, setDbReady] = useState(false);
  const [dbStatusMsg, setDbStatusMsg] = useState<string | null>(null);

  // Security / Transport
  const [transportMode, setTransportMode] = useState<"http" | "https">("http");
  const [publicOrigin, setPublicOrigin] = useState("");
  const [timezone, setTimezone] = useState("UTC");

  // Immutable Primary Admin
  const [adminUsername, setAdminUsername] = useState("admin");
  const [adminDisplayName, setAdminDisplayName] = useState("Administrator");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminPasswordConfirm, setAdminPasswordConfirm] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completedData, setCompletedData] = useState<{
    caddyfile: string | null;
    primaryAdminUsername: string;
  } | null>(null);

  useEffect(() => {
    fetch("/api/setup/status")
      .then((r) => r.json())
      .then((d: {
        setupCompleted?: boolean;
        defaultHost?: string;
        defaultPort?: string;
        defaultDatabase?: string;
        defaultUser?: string;
        defaultTimezone?: string;
      }) => {
        if (d.setupCompleted) {
          router.replace("/login");
          return;
        }
        if (d.defaultHost) setHost(d.defaultHost);
        if (d.defaultPort) setPort(d.defaultPort);
        if (d.defaultDatabase) setDatabase(d.defaultDatabase);
        if (d.defaultUser) setUser(d.defaultUser);
        if (d.defaultTimezone) setTimezone(d.defaultTimezone);
      })
      .catch(() => {})
      .finally(() => setLoadingStatus(false));
  }, [router]);

  async function handleTestDb() {
    setErrorMsg(null);
    setDbStatusMsg(null);
    setTestingDb(true);
    try {
      const res = await fetch("/api/setup/test-db", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ host, port, database, user, password }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        existingUsersCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setDbReady(false);
        setErrorMsg(data.error || "Database test failed");
        return;
      }
      setDbReady(true);
      setDbStatusMsg(
        `Connected & schema provisioned! (${
          data.existingUsersCount ?? 0
        } existing users)`
      );
    } catch {
      setDbReady(false);
      setErrorMsg("Network error testing database");
    } finally {
      setTestingDb(false);
    }
  }

  async function handleComplete(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (adminPassword.length < 6) {
      setErrorMsg("Primary Admin password must be at least 6 characters.");
      return;
    }
    if (adminPassword !== adminPasswordConfirm) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/setup/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          db: { host, port, database, user, password },
          security: {
            transportMode,
            publicOrigin: publicOrigin.trim() || null,
            timezone: timezone.trim() || "UTC",
          },
          admin: {
            username: adminUsername,
            displayName: adminDisplayName,
            email: adminEmail.trim(),
            password: adminPassword,
          },
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        caddyfile?: string | null;
        primaryAdminUsername?: string;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || "Setup failed");
        return;
      }

      if (data.caddyfile) {
        setCompletedData({
          caddyfile: data.caddyfile,
          primaryAdminUsername: data.primaryAdminUsername || adminUsername,
        });
      } else {
        router.replace("/login");
      }
    } catch {
      setErrorMsg("Network error during setup");
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingStatus) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
      </main>
    );
  }

  if (completedData) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <section className="w-full max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-emerald-700">
            <CheckCircle2 className="h-6 w-6" />
            <h1 className="text-lg font-bold">
              Setup Complete & Locked!
            </h1>
          </div>
          <p className="text-xs text-slate-600">
            Primary Admin ID{" "}
            <strong className="font-mono">
              @{completedData.primaryAdminUsername}
            </strong>{" "}
            is locked as immutable. HTTPS mode is enabled.
          </p>

          {completedData.caddyfile && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  Generated Caddyfile (TLS Reverse Proxy)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([completedData.caddyfile!], {
                      type: "text/plain",
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "Caddyfile";
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Caddyfile
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-emerald-300">
                {completedData.caddyfile}
              </pre>
            </div>
          )}

          <button
            type="button"
            onClick={() => router.replace("/login")}
            className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Go to Sign In
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4 py-8">
      <section className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3 border-b border-slate-200 pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Link2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              BMS First-Time Initial Setup
            </h1>
            <p className="text-xs text-slate-500">
              Runs once on fresh installation — auto-provisions PostgreSQL, security mode & immutable Primary Admin.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleComplete} className="space-y-6">
          {/* STEP 1: DATABASE */}
          <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4">
            <legend className="flex items-center gap-1.5 px-1 text-xs font-bold uppercase text-slate-700">
              <Database className="h-3.5 w-3.5 text-blue-600" />
              1. PostgreSQL 17 Database Connection
            </legend>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Host
                </label>
                <input
                  required
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Port
                </label>
                <input
                  required
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Database Name
                </label>
                <input
                  required
                  value={database}
                  onChange={(e) => setDatabase(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  DB Username
                </label>
                <input
                  required
                  value={user}
                  onChange={(e) => setUser(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  DB Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={testingDb}
                  onClick={handleTestDb}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                >
                  {testingDb && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Test & Init DB
                </button>
              </div>
            </div>

            {dbReady && dbStatusMsg && (
              <div className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {dbStatusMsg}
              </div>
            )}
          </fieldset>

          {/* STEP 2: SECURITY / HTTPS */}
          <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4">
            <legend className="flex items-center gap-1.5 px-1 text-xs font-bold uppercase text-slate-700">
              <Shield className="h-3.5 w-3.5 text-indigo-600" />
              2. Security Mode (HTTPS vs HTTP)
            </legend>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label
                className={`cursor-pointer rounded-xl border p-3 text-xs transition ${
                  transportMode === "http"
                    ? "border-slate-900 bg-slate-50"
                    : "border-slate-200 hover:bg-slate-50/50"
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <input
                    type="radio"
                    name="transportMode"
                    value="http"
                    checked={transportMode === "http"}
                    onChange={() => setTransportMode("http")}
                  />
                  HTTP (Local / LAN Server)
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Non-Secure session cookies so login works on plain{" "}
                  <code>http://192.168.x.x</code>. Uses browser GPS on{" "}
                  <code>localhost</code> and LAN IP+audit fallback on HTTP LAN.
                </p>
              </label>

              <label
                className={`cursor-pointer rounded-xl border p-3 text-xs transition ${
                  transportMode === "https"
                    ? "border-slate-900 bg-slate-50"
                    : "border-slate-200 hover:bg-slate-50/50"
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <input
                    type="radio"
                    name="transportMode"
                    value="https"
                    checked={transportMode === "https"}
                    onChange={() => setTransportMode("https")}
                  />
                  HTTPS (TLS Reverse Proxy)
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Strict <code>Secure</code> cookies + mandatory browser GPS
                  everywhere. Generates a ready-to-run <code>Caddyfile</code>.
                </p>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600">
                  <Globe className="h-3 w-3" />
                  Server Domain / Origin (optional)
                </label>
                <input
                  value={publicOrigin}
                  onChange={(e) => setPublicOrigin(e.target.value)}
                  placeholder="https://seo.internal or 192.168.1.50"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Company Timezone (Today & Mon–Fri)
                </label>
                <input
                  required
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  placeholder="UTC or Asia/Kolkata"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          </fieldset>

          {/* STEP 3: IMMUTABLE PRIMARY ADMIN */}
          <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4">
            <legend className="flex items-center gap-1.5 px-1 text-xs font-bold uppercase text-slate-700">
              <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
              3. Primary Admin Account (ID Never Changeable)
            </legend>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Admin User ID (Permanent & Immutable) *
                </label>
                <input
                  required
                  minLength={2}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Display Name *
                </label>
                <input
                  required
                  value={adminDisplayName}
                  onChange={(e) => setAdminDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Admin Email (Optional — needed only if using Email OTP 2FA)
                </label>
                <input
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@company.local"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600">
                  <Lock className="h-3 w-3" />
                  Password (Min 6 chars) *
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Confirm Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={adminPasswordConfirm}
                  onChange={(e) => setAdminPasswordConfirm(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          </fieldset>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            {submitting
              ? "Provisioning Database & Locking Setup..."
              : "Complete Setup & Launch Portal"}
          </button>
        </form>
      </section>
    </main>
  );
}
