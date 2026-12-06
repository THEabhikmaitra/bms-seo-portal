"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Globe,
  Loader2,
  Medal,
  Trophy,
  User,
} from "lucide-react";
import type { ProjectItem } from "@/lib/types";
import { BmsLogo } from "./BmsLogo";

interface RankingRow {
  rank: number;
  userId: number;
  username: string;
  displayName: string;
  role: "admin" | "employee";
  avatarData: string | null;
  totalLinks: number;
  liveLinks: number;
  deadLinks: number;
  uniqueDomains: number;
  dailyTarget: number;
  periodTarget: number;
  targetPercent: number;
  isMe: boolean;
}

export function RankingView() {
  const [period, setPeriod] = useState<"today" | "week" | "month" | "all">("month");
  const [projectId, setProjectId] = useState<string>("");
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [rankings, setRankings] = useState<RankingRow[]>([]);
  const [workingDays, setWorkingDays] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/meta")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { projects?: ProjectItem[] } | null) => {
        if (d?.projects) setProjects(d.projects);
      })
      .catch(() => {});
  }, []);

  const loadRankings = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ period });
      if (projectId) sp.set("projectId", projectId);
      const res = await fetch(`/api/ranking?${sp.toString()}`);
      if (res.ok) {
        const d = (await res.json()) as {
          rankings: RankingRow[];
          workingDays: number;
        };
        setRankings(d.rankings);
        setWorkingDays(d.workingDays);
      }
    } finally {
      setLoading(false);
    }
  }, [period, projectId]);

  useEffect(() => {
    void loadRankings();
  }, [loadRankings]);

  const myRow = rankings.find((r) => r.isMe);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-11 max-w-5xl items-center justify-between gap-2 px-3">
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Portal
            </Link>
            <BmsLogo size={24} className="rounded-md" />
            <Trophy className="h-4 w-4 text-amber-500" aria-hidden="true" />
            <h1 className="text-sm font-bold text-slate-900">Team Ranking</h1>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-xs">
              {(["today", "week", "month", "all"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`rounded px-2 py-0.5 text-xs font-semibold capitalize ${
                    period === p
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {p === "all" ? "All Time" : p}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter ranking by project"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="h-7 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-3 p-3">
        {myRow && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2.5">
              <Award className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              <div>
                <span className="font-bold text-indigo-950">
                  Your Rank: #{myRow.rank}
                </span>
                <span className="ml-1.5 text-indigo-700">
                  of {rankings.length} ({myRow.totalLinks} links · {myRow.uniqueDomains} domains)
                </span>
              </div>
            </div>
            {myRow.periodTarget > 0 && (
              <span className="tabular-nums rounded-full bg-white px-2.5 py-0.5 font-bold text-indigo-700 border border-indigo-200">
                Target: {myRow.totalLinks}/{myRow.periodTarget} ({myRow.targetPercent}%) · {workingDays}d
              </span>
            )}
          </div>
        )}

        <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2 text-center w-14">Rank</th>
                <th className="px-3 py-2">Member</th>
                <th className="px-3 py-2 text-right">Links</th>
                <th className="px-3 py-2 text-right">Live (2xx)</th>
                <th className="px-3 py-2 text-right">Domains</th>
                <th className="px-3 py-2 w-44">Target Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {loading && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </td>
                </tr>
              )}
              {!loading &&
                rankings.map((r) => {
                  const badge =
                    r.rank === 1 ? (
                      <Medal className="mx-auto h-4 w-4 text-amber-500" />
                    ) : r.rank === 2 ? (
                      <Medal className="mx-auto h-4 w-4 text-slate-400" />
                    ) : r.rank === 3 ? (
                      <Medal className="mx-auto h-4 w-4 text-orange-500" />
                    ) : (
                      <span className="font-bold text-slate-500">#{r.rank}</span>
                    );

                  const clamped = Math.min(100, Math.max(0, r.targetPercent));

                  return (
                    <tr
                      key={r.userId}
                      className={r.isMe ? "bg-indigo-50/40 font-medium" : "hover:bg-slate-50"}
                    >
                      <td className="px-3 py-2 text-center">{badge}</td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100 text-slate-600">
                            {r.avatarData ? (
                              <img
                                src={r.avatarData}
                                alt={r.displayName}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <User className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900">
                              {r.displayName}
                              {r.isMe && (
                                <span className="ml-1.5 rounded bg-indigo-100 px-1 py-0.5 text-[9px] font-bold text-indigo-700">
                                  YOU
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400">
                              @{r.username}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-slate-900">
                        {r.totalLinks}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          {r.liveLinks}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          <Globe className="h-3 w-3 text-slate-400" />
                          {r.uniqueDomains}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        {r.periodTarget > 0 ? (
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px]">
                              <span>
                                {r.totalLinks}/{r.periodTarget}
                              </span>
                              <span className="font-bold">{r.targetPercent}%</span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${
                                  r.targetPercent >= 100
                                    ? "bg-emerald-500"
                                    : "bg-blue-500"
                                }`}
                                style={{ width: `${clamped}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </section>
      </main>
    </div>
  );
}
