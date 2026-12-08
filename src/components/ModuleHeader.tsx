"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { BmsLogo } from "./BmsLogo";
import type { SessionUser } from "@/lib/auth";

export function ModuleHeader({
  user,
  moduleName,
  badgeClassName,
  subtitle,
  rightSlot,
}: {
  user: SessionUser;
  moduleName: string;
  badgeClassName: string;
  subtitle: string;
  rightSlot?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-20 shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-1.5 text-slate-900 hover:opacity-85"
          >
            <BmsLogo size={24} className="rounded-md" />
            <span className="text-xs font-bold tracking-tight">BMS</span>
          </Link>
          <span className="text-slate-300">/</span>
          <span
            className={`inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[11px] font-bold tracking-tight ${badgeClassName}`}
          >
            {moduleName}
          </span>
          <span className="hidden truncate text-[11px] text-slate-500 sm:inline">
            {subtitle}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {rightSlot}
          <Link
            href="/"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3 w-3" aria-hidden="true" />
            <span>Backlinks</span>
          </Link>
          {user.role === "admin" && (
            <Link
              href="/admin"
              title="Admin E2E Panel"
              aria-label="Admin E2E Panel"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          <span className="hidden rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 md:inline">
            @{user.username}
          </span>
        </div>
      </div>
    </header>
  );
}
