"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  FolderKanban,
  Search,
  ShieldCheck,
  Target,
  TrendingUp,
  User,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { computeTeamStandupStatus } from "@/lib/agency-workflows";
import { ModuleHeader } from "./ModuleHeader";

export interface TeamMemberRow {
  id: number;
  username: string;
  displayName: string;
  role: "admin" | "employee";
  groupName: string;
  avatarData: string | null;
  leadingSitesCount: number;
  assignedSitesCount: number;
  dailyTarget: number;
  linksToday: number;
  linksWeek: number;
  linksMonth: number;
  liveLinks: number;
  deadLinks: number;
  uniqueDomains: number;
  contentOpen: number;
  contentPublished: number;
  projects: Array<{ id: number; name: string; domain: string; isLead: boolean }>;
}

type TeamFilter = "all" | "leads" | "behind" | "active";
type TeamPeriod = "today" | "week" | "month";

export function TeamsWorkspace({
  user,
  members,
  workingDays,
  isAdmin,
}: {
  user: SessionUser;
  members: TeamMemberRow[];
  workingDays: { today: number; week: number; month: number };
  isAdmin: boolean;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<TeamFilter>("all");
  const [period, setPeriod] = useState<TeamPeriod>("today");
  const [membersState, setMembersState] = useState<TeamMemberRow[]>(members);
  const [selectedId, setSelectedId] = useState<number>(members[0]?.id ?? 0);
  const [targetEdit, setTargetEdit] = useState<string>(String(members[0]?.dailyTarget ?? 20));
  const [reassignToId, setReassignToId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const periodDays = workingDays[period];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return membersState.filter((m) => {
      const actual =
        period === "today"
          ? m.linksToday
          : period === "week"
          ? m.linksWeek
          : m.linksMonth;
      const target = m.dailyTarget * periodDays;

      if (filter === "leads" && m.leadingSitesCount === 0 && m.role !== "admin") {
        return false;
      }
      if (filter === "behind" && !(target > 0 && actual < target)) {
        return false;
      }
      if (filter === "active" && actual === 0) return false;
      if (!q) return true;
      return (
        m.displayName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.groupName.toLowerCase().includes(q) ||
        m.projects.some(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.domain.toLowerCase().includes(q)
        )
      );
    });
  }, [membersState, search, filter, period, periodDays]);

  const selected = useMemo(
    () =>
      filtered.find((m) => m.id === selectedId) ??
      membersState.find((m) => m.id === selectedId) ??
      filtered[0] ??
      null,
    [filtered, membersState, selectedId]
  );

  const summary = useMemo(() => {
    let totalActual = 0;
    let totalTarget = 0;
    let leads = 0;
    let green = 0;
    let amber = 0;
    let red = 0;
    for (const m of membersState) {
      const actual =
        period === "today"
          ? m.linksToday
          : period === "week"
          ? m.linksWeek
          : m.linksMonth;
      const target = m.dailyTarget * periodDays;
      totalActual += actual;
      totalTarget += target;
      const tone = computeTeamStandupStatus(actual, target);
      if (tone === "green") green += 1;
      else if (tone === "amber") amber += 1;
      else red += 1;
      if (m.leadingSitesCount > 0 || m.role === "admin") leads += 1;
    }
    const pct = totalTarget > 0 ? Math.round((totalActual / totalTarget) * 100) : 0;
    return { count: membersState.length, leads, totalActual, totalTarget, pct, green, amber, red };
  }, [membersState, period, periodDays]);

  async function saveDailyTarget(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !isAdmin || busy) return;
    const val = Number(targetEdit);
    if (!Number.isInteger(val) || val < 1 || val > 500) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_daily_target", userId: selected.id, dailyTarget: val }),
      });
      if (res.ok) {
        setMembersState((prev) =>
          prev.map((m) => (m.id === selected.id ? { ...m, dailyTarget: val } : m))
        );
        setNotice("Quota updated");
      }
    } finally {
      setBusy(false);
    }
  }

  async function reassignAllProjects(projectId?: number) {
    if (!selected || !isAdmin || !reassignToId || busy) return;
    const toId = Number(reassignToId);
    if (!Number.isInteger(toId) || toId === selected.id) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reassign_project",
          fromUserId: selected.id,
          toUserId: toId,
          ...(projectId ? { projectId } : {}),
        }),
      });
      if (res.ok) {
        const dest = membersState.find((m) => m.id === toId);
        const moved = projectId
          ? selected.projects.filter((p) => p.id === projectId)
          : selected.projects;
        setMembersState((prev) =>
          prev.map((m) => {
            if (m.id === selected.id) {
              const rem = projectId ? m.projects.filter((p) => p.id !== projectId) : [];
              return {
                ...m,
                projects: rem,
                assignedSitesCount: rem.length,
                leadingSitesCount: rem.filter((p) => p.isLead).length,
              };
            }
            if (m.id === toId) {
              const existingIds = new Set(m.projects.map((p) => p.id));
              const merged = [...m.projects, ...moved.filter((p) => !existingIds.has(p.id))];
              return {
                ...m,
                projects: merged,
                assignedSitesCount: merged.length,
                leadingSitesCount: merged.filter((p) => p.isLead).length,
              };
            }
            return m;
          })
        );
        setNotice(`Transferred to ${dest?.displayName || "teammate"}`);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Teams"
        badgeClassName="border-sky-200 bg-sky-50 text-sky-700"
        rightSlot={
          <div className="flex flex-wrap items-center gap-1.5">
            {notice && (
              <span className="rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                {notice}
              </span>
            )}
            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold tabular-nums text-emerald-700">
              ● {summary.green}
            </span>
            <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold tabular-nums text-amber-800">
              ● {summary.amber}
            </span>
            <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold tabular-nums text-rose-700">
              ● {summary.red}
            </span>
            <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-700">
              {summary.count} People · {summary.leads} Leads
            </span>
            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-emerald-700">
              {summary.totalActual} / {summary.totalTarget} ({summary.pct}%)
            </span>
          </div>
        }
      />

      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-2.5 p-2.5 lg:grid-cols-12">
        {/* Left: Team List */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px]">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search member or site..."
                  className="h-7.5 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs outline-none focus:border-slate-400 focus:bg-white"
                />
              </div>

              <div className="flex gap-1">
                {(
                  [
                    ["all", "All"],
                    ["leads", "Leads"],
                    ["behind", "Behind"],
                    ["active", "Active"],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFilter(k)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                      filter === k
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
              {(
                [
                  ["today", "Today"],
                  ["week", "Week"],
                  ["month", "Month"],
                ] as const
              ).map(([p, lbl]) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold ${
                    period === p
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <tr>
                  <th className="px-3 py-2">Member</th>
                  <th className="px-3 py-2">Group</th>
                  <th className="px-3 py-2">Sites</th>
                  <th className="px-3 py-2">Target Progress</th>
                  <th className="px-3 py-2">Live %</th>
                  <th className="px-3 py-2">Content</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-10 text-center text-slate-400">
                      No members found
                    </td>
                  </tr>
                ) : (
                  filtered.map((m) => {
                    const actual =
                      period === "today"
                        ? m.linksToday
                        : period === "week"
                        ? m.linksWeek
                        : m.linksMonth;
                    const target = m.dailyTarget * periodDays;
                    const pct =
                      target > 0
                        ? Math.min(999, Math.round((actual / target) * 100))
                        : actual > 0
                        ? 100
                        : 0;
                    const checked = m.liveLinks + m.deadLinks;
                    const liveRate =
                      checked > 0 ? Math.round((m.liveLinks / checked) * 100) : null;
                    const active = selected?.id === m.id;

                    return (
                      <tr
                        key={m.id}
                        onClick={() => setSelectedId(m.id)}
                        className={`cursor-pointer ${
                          active ? "bg-sky-50/70" : "hover:bg-slate-50/80"
                        }`}
                      >
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100 text-slate-600">
                              {m.avatarData ? (
                                <img
                                  src={m.avatarData}
                                  alt={m.displayName}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <User className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-slate-900">
                                {m.displayName}
                              </div>
                              <div className="truncate text-[11px] text-slate-500">
                                @{m.username}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              m.role === "admin"
                                ? "bg-indigo-50 text-indigo-700"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {m.role === "admin" ? "Admin" : m.groupName}
                          </span>
                        </td>
                        <td className="px-3 py-2 tabular-nums text-slate-700">
                          <span className="font-semibold text-slate-900">
                            {m.assignedSitesCount}
                          </span>
                          {m.leadingSitesCount > 0 && (
                            <span className="ml-1 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                              {m.leadingSitesCount} lead
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          <div className="flex items-center gap-2">
                            <span className="w-16 font-semibold text-slate-900">
                              {actual}
                              <span className="font-normal text-slate-400">
                                /{target}
                              </span>
                            </span>
                            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${
                                  pct >= 100
                                    ? "bg-emerald-500"
                                    : pct >= 60
                                    ? "bg-blue-500"
                                    : "bg-amber-500"
                                }`}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-bold text-slate-600">
                              {target > 0 ? `${pct}%` : "—"}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {liveRate === null ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <span
                              className={`font-semibold ${
                                liveRate >= 85 ? "text-emerald-700" : "text-amber-700"
                              }`}
                            >
                              {liveRate}%
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-slate-600">
                          {m.contentPublished} pub · {m.contentOpen} open
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right: Member Workload & Site Ownership */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4">
          {!selected ? (
            <div className="flex flex-1 items-center justify-center p-8 text-xs text-slate-400">
              Select a team member
            </div>
          ) : (
            <div className="flex flex-1 flex-col space-y-3 p-3.5">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-bold text-slate-900">
                    {selected.displayName}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    @{selected.username} · {selected.role === "admin" ? "Admin" : selected.groupName}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Link
                    href="/ranking"
                    title="Team Leaderboard"
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                    Scoreboard
                  </Link>
                  {isAdmin && (
                    <Link
                      href="/admin"
                      title="Manage Users & Access"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                  <div className="text-[10px] font-semibold text-slate-500">
                    Daily Quota
                  </div>
                  {isAdmin ? (
                    <form onSubmit={saveDailyTarget} className="mt-1 flex items-center gap-1">
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={targetEdit}
                        onChange={(e) => setTargetEdit(e.target.value)}
                        className="h-6 w-14 rounded border border-slate-200 bg-white px-1.5 text-xs font-bold tabular-nums"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="h-6 rounded bg-slate-900 px-2 text-[10px] font-semibold text-white"
                      >
                        Set
                      </button>
                    </form>
                  ) : (
                    <div className="mt-0.5 flex items-center gap-1 text-sm font-bold tabular-nums text-slate-900">
                      <Target className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {selected.dailyTarget}/d
                    </div>
                  )}
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                  <div className="text-[10px] font-semibold text-slate-500">
                    Domains
                  </div>
                  <div className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">
                    {selected.uniqueDomains}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                  <div className="text-[10px] font-semibold text-slate-500">
                    Dead Links
                  </div>
                  <div className="mt-0.5 text-sm font-bold tabular-nums text-rose-600">
                    {selected.deadLinks}
                  </div>
                </div>
              </div>

              <div className="flex-1 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                  <span>Assigned / Leading Sites</span>
                  <span className="tabular-nums">{selected.projects.length}</span>
                </div>
                {isAdmin && selected.projects.length > 0 && membersState.length > 1 && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1.5">
                    <select
                      aria-label="Reassign work to"
                      value={reassignToId}
                      onChange={(e) => setReassignToId(e.target.value)}
                      className="h-6.5 flex-1 rounded border border-slate-200 bg-white px-1.5 text-[11px]"
                    >
                      <option value="">Transfer to teammate...</option>
                      {membersState
                        .filter((m) => m.id !== selected.id)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.displayName} ({m.assignedSitesCount} sites)
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={busy || !reassignToId}
                      onClick={() => void reassignAllProjects()}
                      className="h-6.5 rounded bg-indigo-600 px-2 text-[10px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      Move All
                    </button>
                  </div>
                )}

                {selected.projects.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                    All unlocked sites (no dedicated assignments)
                  </div>
                ) : (
                  <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                    {selected.projects.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-semibold text-slate-900">
                              {p.name}
                            </span>
                            {p.isLead && (
                              <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[9px] font-bold text-sky-700">
                                LEAD
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[10px] text-slate-500">
                            {p.domain}
                          </div>
                        </div>
                        <Link
                          href={`/projects?projectId=${p.id}`}
                          className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <FolderKanban className="h-3 w-3" aria-hidden="true" />
                          Open
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
