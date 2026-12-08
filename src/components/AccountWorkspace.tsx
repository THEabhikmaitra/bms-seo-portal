"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Building2,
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
        rightSlot={
          user.role === "admin" ? (
            <Link
              href="/admin"
              className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-[11px] font-semibold text-white hover:bg-slate-800"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Admin</span>
            </Link>
          ) : null
        }
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-2.5 p-2.5">
        <section className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Seats</span>
              <Users className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
              {telemetry.activeUsers}{" "}
              <span className="text-xs font-medium text-slate-400">
                / {telemetry.totalUsers}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {telemetry.adminUsers} Admin · {telemetry.employeeUsers} Staff
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Projects</span>
              <FolderKanban className="h-4 w-4 text-blue-600" />
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
              {telemetry.projectsCount}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {telemetry.groupsCount} Groups
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Backlinks</span>
              <Link2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
              {telemetry.backlinksCount.toLocaleString()}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>2FA</span>
              <Lock className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
              {telemetry.twoFactorUsers} / {telemetry.totalUsers}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {telemetry.transportMode.toUpperCase()}
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12">
          <section className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 lg:col-span-5">
            <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
              <Building2 className="h-4 w-4 text-slate-700" />
              <h2 className="text-xs font-bold text-slate-800">Profile</h2>
            </div>

            <dl className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-500">User</dt>
                <dd className="font-semibold text-slate-900">{user.displayName}</dd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-500">Role</dt>
                <dd className="font-semibold capitalize text-indigo-700">{user.role}</dd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-500">Group</dt>
                <dd className="font-semibold text-slate-800">
                  {user.groupName || "Default"}
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-500">Origin</dt>
                <dd className="text-slate-700">
                  {telemetry.publicOrigin || telemetry.transportMode.toUpperCase()}
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-500">Mail</dt>
                <dd
                  className={`font-semibold ${
                    telemetry.smtpConfigured ? "text-emerald-700" : "text-slate-500"
                  }`}
                >
                  {telemetry.smtpConfigured ? "Ready" : "Off"}
                </dd>
              </div>
            </dl>
          </section>

          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 lg:col-span-7">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-1.5">
                <CreditCard className="h-4 w-4 text-emerald-600" />
                <h2 className="text-xs font-bold text-slate-800">Plan</h2>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setBillingCycle("annual")}
                  className={`rounded-md px-2.5 py-0.5 ${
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
                  className={`rounded-md px-2.5 py-0.5 ${
                    billingCycle === "monthly"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500"
                  }`}
                >
                  Monthly
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
              <div>
                <span className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                  Active
                </span>
                <h3 className="mt-1.5 text-base font-bold text-slate-900">
                  Self-Hosted Enterprise
                </h3>
                <p className="text-xs text-slate-600">
                  {telemetry.activeUsers} Seats · {telemetry.projectsCount} Projects
                </p>
              </div>
              <div className="text-right">
                <div className="text-2xl font-bold tabular-nums text-emerald-700">
                  $0
                  <span className="text-xs font-medium text-slate-500">
                    /{billingCycle === "annual" ? "yr" : "mo"}
                  </span>
                </div>
              </div>
            </div>

            {user.role === "admin" && (
              <div className="pt-1">
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <KeyRound className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Manage Team</span>
                </Link>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
