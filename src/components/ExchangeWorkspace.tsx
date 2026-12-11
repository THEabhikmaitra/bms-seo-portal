"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  BadgeCheck,
  CheckCircle2,
  Filter,
  Globe,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Shield,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { ModuleHeader } from "./ModuleHeader";

export interface ExchangeListingRow {
  id: number;
  domain: string;
  niche: string;
  dr: number;
  traffic: string;
  mode: string;
  credits: number;
  trustScore: number;
}

export interface ExchangeSwapRow {
  id: number;
  partnerDomain: string;
  myDomain: string;
  partnerPageUrl: string | null;
  mode: string;
  anchor: string;
  inboundOk: boolean;
  outboundOk: boolean;
  status: string;
}

export function ExchangeWorkspace({
  user,
  initialListings,
  initialSwaps,
}: {
  user: SessionUser;
  initialListings: ExchangeListingRow[];
  initialSwaps: ExchangeSwapRow[];
}) {
  const [listings, setListings] = useState<ExchangeListingRow[]>(initialListings);
  const [swaps, setSwaps] = useState<ExchangeSwapRow[]>(initialSwaps);
  const [nicheFilter, setNicheFilter] = useState<string>("All");
  const [minDr, setMinDr] = useState(30);
  const [myDomain, setMyDomain] = useState("zelmu.com");
  const [proposalAnchor, setProposalAnchor] = useState("SEO guide");
  const [verifyUrlMap, setVerifyUrlMap] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [showPublish, setShowPublish] = useState(false);
  const [newSiteDomain, setNewSiteDomain] = useState("");
  const [newSiteNiche, setNewSiteNiche] = useState<"SaaS" | "DevTools" | "FinTech" | "Marketing">("SaaS");
  const [notice, setNotice] = useState<string | null>(null);

  const filteredPartners = useMemo(
    () =>
      listings.filter(
        (p) => (nicheFilter === "All" || p.niche === nicheFilter) && p.dr >= minDr
      ),
    [listings, nicheFilter, minDr]
  );

  const liveCount = swaps.filter((s) => s.status === "Verified Live").length;

  async function proposeSwap(partner: ExchangeListingRow) {
    setNotice(null);
    const res = await fetch("/api/modules/exchange", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "propose_swap",
        partnerDomain: partner.domain,
        myDomain: myDomain.trim() || "zelmu.com",
        mode: partner.mode === "2-Way Direct" ? "2-Way Direct" : "3-Way ABC",
        anchor: proposalAnchor.trim() || "resource",
      }),
    });
    const data = (await res.json()) as { swap?: ExchangeSwapRow; error?: string };
    if (res.ok && data.swap) {
      setSwaps((prev) => [data.swap!, ...prev]);
      setNotice("Requested");
    } else if (data.error) {
      setNotice(data.error);
    }
  }

  async function verifySwap(id: number) {
    setBusyId(id);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/exchange", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          partnerPageUrl: verifyUrlMap[id]?.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        swap?: ExchangeSwapRow;
        error?: string;
      };
      if (res.ok && data.swap) {
        setSwaps((prev) => prev.map((s) => (s.id === data.swap!.id ? data.swap! : s)));
        setNotice(data.swap.status === "Verified Live" ? "Live ✓" : "Not Found");
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function syncSwapToBacklinks(s: ExchangeSwapRow) {
    setBusyId(s.id);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/exchange", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: s.id,
          action: "log_backlink",
          partnerPageUrl: verifyUrlMap[s.id]?.trim() || s.partnerPageUrl || undefined,
        }),
      });
      const data = (await res.json()) as { duplicate?: boolean; error?: string };
      if (res.ok) {
        setNotice(data.duplicate ? "Already in Backlinks" : "Synced to Backlinks");
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function addSiteListing(e: React.FormEvent) {
    e.preventDefault();
    if (!newSiteDomain.trim()) return;
    const res = await fetch("/api/modules/exchange", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_listing",
        domain: newSiteDomain.trim(),
        niche: newSiteNiche,
        dr: 60,
        traffic: "25K/mo",
        mode: "3-Way ABC",
      }),
    });
    const data = (await res.json()) as { listing?: ExchangeListingRow; error?: string };
    if (res.ok && data.listing) {
      setListings((prev) => [data.listing!, ...prev]);
      setNewSiteDomain("");
      setShowPublish(false);
    } else if (data.error) {
      setNotice(data.error);
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Exchange"
        badgeClassName="border-indigo-200 bg-indigo-50 text-indigo-700"
        rightSlot={
          <div className="flex items-center gap-1.5">
            {notice && (
              <span className="rounded-md bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700">
                {notice}
              </span>
            )}
            <span className="inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-semibold text-indigo-800">
              <Shield className="h-3.5 w-3.5" />
              <span>Live: {liveCount}</span>
            </span>
            <button
              type="button"
              onClick={() => setShowPublish((v) => !v)}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-indigo-600 px-2.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Site</span>
            </button>
          </div>
        }
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-2.5 p-2.5">
        {showPublish && (
          <form
            onSubmit={addSiteListing}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-white p-2 shadow-2xs"
          >
            <input
              required
              value={newSiteDomain}
              onChange={(e) => setNewSiteDomain(e.target.value)}
              placeholder="Domain"
              className="h-8 min-w-[200px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
            <select
              value={newSiteNiche}
              onChange={(e) =>
                setNewSiteNiche(
                  e.target.value as "SaaS" | "DevTools" | "FinTech" | "Marketing"
                )
              }
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold"
            >
              <option value="SaaS">SaaS</option>
              <option value="DevTools">DevTools</option>
              <option value="FinTech">FinTech</option>
              <option value="Marketing">Marketing</option>
            </select>
            <button
              type="submit"
              className="h-8 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Add
            </button>
          </form>
        )}

        <section className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-2xs">
          <div className="flex items-center gap-1">
            <Filter className="h-3.5 w-3.5 text-indigo-600" />
            {(["All", "SaaS", "DevTools", "FinTech", "Marketing"] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setNicheFilter(n)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  nicheFilter === n
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {n}
              </button>
            ))}
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
              <span>DR {minDr}+</span>
              <input
                type="range"
                min={10}
                max={85}
                value={minDr}
                onChange={(e) => setMinDr(Number(e.target.value))}
                className="w-20 accent-indigo-600"
              />
            </label>
            <input
              value={myDomain}
              onChange={(e) => setMyDomain(e.target.value)}
              aria-label="Your domain"
              placeholder="My Domain"
              className="h-7 w-28 rounded-md border border-slate-200 px-2 text-xs"
            />
            <input
              value={proposalAnchor}
              onChange={(e) => setProposalAnchor(e.target.value)}
              aria-label="Anchor"
              placeholder="Anchor"
              className="h-7 w-36 rounded-md border border-slate-200 px-2 text-xs"
            />
          </div>
        </section>

        <div className="grid flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12">
          <section className="grid grid-cols-1 content-start gap-2.5 sm:grid-cols-2 lg:col-span-7">
            {filteredPartners.map((partner) => (
              <div
                key={partner.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5 text-indigo-600" />
                      <span className="text-sm font-bold text-slate-900">
                        {partner.domain}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <span>{partner.niche}</span>
                      <span>·</span>
                      <span>{partner.mode}</span>
                      {partner.mode === "2-Way Direct" ? (
                        <span
                          title="Direct A<->B link exchange carries footprint risk — prefer 3-Way ABC"
                          className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-800"
                        >
                          <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                          Risk
                        </span>
                      ) : (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
                          Safe ABC
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold tabular-nums text-indigo-700">
                    DR {partner.dr}
                  </span>
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs text-slate-600">
                  <span className="tabular-nums font-medium">{partner.traffic}</span>
                  <span className="tabular-nums text-emerald-700 font-semibold">
                    {partner.trustScore}% Trust
                  </span>
                  <span className="tabular-nums font-semibold">{partner.credits} Cr</span>
                </div>

                <button
                  type="button"
                  onClick={() => void proposeSwap(partner)}
                  className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Swap
                </button>
              </div>
            ))}
          </section>

          <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 shadow-2xs lg:col-span-5">
            <h2 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <BadgeCheck className="h-4 w-4 text-emerald-600" />
              Swaps ({swaps.length})
            </h2>
            <div className="space-y-2">
              {swaps.map((s) => (
                <div
                  key={s.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <span>{s.myDomain}</span>
                      <ArrowLeftRight className="h-3 w-3 text-indigo-600" />
                      <span>{s.partnerDomain}</span>
                    </div>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        s.status === "Verified Live"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-amber-200 bg-amber-50 text-amber-800"
                      }`}
                    >
                      {s.status === "Verified Live" ? "Live" : "Pending"}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-600">
                    {s.mode} · {s.anchor}
                  </div>

                  {s.status !== "Verified Live" && (
                    <input
                      value={verifyUrlMap[s.id] ?? s.partnerPageUrl ?? ""}
                      onChange={(e) =>
                        setVerifyUrlMap((prev) => ({ ...prev, [s.id]: e.target.value }))
                      }
                      placeholder={`https://${s.partnerDomain}/...`}
                      className="mt-2 h-7 w-full rounded border border-slate-200 bg-white px-2 text-[11px]"
                    />
                  )}

                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-2">
                      <span className={s.outboundOk ? "text-emerald-700" : "text-slate-400"}>
                        Out {s.outboundOk ? "✓" : "…"}
                      </span>
                      <span className={s.inboundOk ? "text-emerald-700" : "text-amber-700"}>
                        In {s.inboundOk ? "✓" : "…"}
                      </span>
                    </div>
                    {s.status !== "Verified Live" ? (
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() => void verifySwap(s.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                      >
                        {busyId === s.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        Verify
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" /> Verified
                        </span>
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => void syncSwapToBacklinks(s)}
                          title="Sync partner backlink URL to Backlinks portal"
                          className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                        >
                          <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                          Sync Backlink
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
