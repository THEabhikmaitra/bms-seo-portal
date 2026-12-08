"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Building2,
  CheckCircle2,
  CreditCard,
  FolderKanban,
  KeyRound,
  Link2,
  Lock,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { ModuleHeader } from "./ModuleHeader";

export interface AccountTelemetry {
  totalUsers: number;
  activeUsers: number;
  adminUsers: number;
  employeeUsers: number;
  twoFactorUsers: number;
  groupsCount: number;
  projectsCount: number;
  backlinksCount: number;
  transportMode: string;
  publicOrigin: string | null;
  twoFactorPolicy: string;
  smtpConfigured: boolean;
}

export function AccountWorkspace({
  user,
  telemetry,
}: {
  user: SessionUser;
  telemetry: AccountTelemetry;
}) {
  const [billingCycle, setBillingCycle] = useState<"annual" | "monthly">("annual");

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Account"
        badgeClassName="border-slate-300 bg-slate-100 text-slate-800"
        subtitle="Workspace seats, live asset quotas, security posture & organization billing"
        rightSlot={
          user.role === "admin" ? (
            <Link
              href="/admin"
              className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-[11px] font-semibold text-white hover:bg-slate-800"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Manage Users & Security</span>
            </Link>
          ) : null
        }
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 p-3">
        {/* Live Workspace Telemetry Cards (Real PostgreSQL Counts) */}
        <section className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Active Workspace Seats</span>
              <Users className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">
              {telemetry.activeUsers}{" "}
              <span className="text-xs font-medium text-slate-400">
                / {telemetry.totalUsers} total
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {telemetry.adminUsers} Admin · {telemetry.employeeUsers} Employee ·{" "}
              {telemetry.groupsCount} Groups
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Tracked Projects</span>
              <FolderKanban className="h-4 w-4 text-blue-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">
              {telemetry.projectsCount}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              PostgreSQL 17 multi-project isolation
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Indexed Backlinks</span>
              <Link2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">
              {telemetry.backlinksCount.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Unlimited self-hosted storage
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>2FA Enrollment</span>
              <Lock className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">
              {telemetry.twoFactorUsers} / {telemetry.totalUsers}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Policy: {telemetry.twoFactorPolicy.toUpperCase()} ·{" "}
              {telemetry.transportMode.toUpperCase()}
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Identity & Group Profile */}
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-5">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <Building2 className="h-4 w-4 text-slate-700" />
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                Organization & Session Identity
              </h2>
            </div>

            <dl className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-500">Signed-in User</dt>
                <dd className="font-bold text-slate-900">
                  {user.displayName} (@{user.username})
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-500">Workspace Role</dt>
                <dd className="font-semibold uppercase text-indigo-700">
                  {user.role}
                  {user.isPrimaryAdmin ? " · Primary" : ""}
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-500">RBAC Policy Group</dt>
                <dd className="font-semibold text-slate-800">
                  {user.groupName || "Default"}
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-500">Transport & Origin</dt>
                <dd className="font-mono text-[11px] text-slate-700">
                  {telemetry.transportMode.toUpperCase()}
                  {telemetry.publicOrigin ? ` (${telemetry.publicOrigin})` : ""}
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-500">SMTP Outbound Relay</dt>
                <dd
                  className={`font-semibold ${
                    telemetry.smtpConfigured ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {telemetry.smtpConfigured ? "Configured (Encrypted)" : "Not Configured"}
                </dd>
              </div>
            </dl>
          </section>

          {/* Plan & Seat Allocation */}
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-emerald-600" />
                <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Workspace Plan & Seat Licensing
                </h2>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setBillingCycle("annual")}
                  className={`rounded-md px-2.5 py-1 ${
                    billingCycle === "annual"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500"
                  }`}
                >
                  Annual
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle("monthly")}
                  className={`rounded-md px-2.5 py-1 ${
                    billingCycle === "monthly"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500"
                  }`}
                >
                  Monthly
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                    Active License
                  </span>
                  <h3 className="mt-1 text-base font-bold text-slate-900">
                    Self-Hosted Enterprise (MIT)
                  </h3>
                  <p className="text-xs text-slate-600">
                    Full on-prem PostgreSQL ownership · Unlimited seats & projects · $0/mo SaaS markup
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xl font-extrabold tabular-nums text-emerald-700">
                    $0
                    <span className="text-xs font-medium text-slate-500">
                      /{billingCycle === "annual" ? "yr" : "mo"}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {telemetry.activeUsers} active seats provisioned
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                {
                  title: "360° RBAC & DLP",
                  detail: `${telemetry.groupsCount} active policy groups controlling Outreach, Agent, Exchange & Market modules`,
                },
                {
                  title: "Encrypted Secrets",
                  detail: "AES-256-GCM at rest for SMTP credentials & 2FA TOTP secrets",
                },
                {
                  title: "Zero-Data-Loss Updates",
                  detail: "Automated pre-update backups & staged .next promotion",
                },
              ].map((feat) => (
                <div
                  key={feat.title}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs"
                >
                  <div className="flex items-center gap-1 font-bold text-slate-800">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>{feat.title}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">{feat.detail}</p>
                </div>
              ))}
            </div>

            {user.role === "admin" && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <KeyRound className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Configure User Seats & RBAC Groups</span>
                </Link>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
