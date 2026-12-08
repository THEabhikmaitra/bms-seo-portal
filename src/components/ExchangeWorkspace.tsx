"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  BadgeCheck,
  CheckCircle2,
  Filter,
  Globe,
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
  const [proposalAnchor, setProposalAnchor] = useState("technical SEO workflow");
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
        anchor: proposalAnchor.trim() || "contextual resource",
      }),
    });
    const data = (await res.json()) as { swap?: ExchangeSwapRow; error?: string };
    if (res.ok && data.swap) {
      setSwaps((prev) => [data.swap!, ...prev]);
      setNotice(`Proposed swap with ${partner.domain} saved in PostgreSQL.`);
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
        verifyDetail?: string;
        error?: string;
      };
      if (res.ok && data.swap) {
        setSwaps((prev) => prev.map((s) => (s.id === data.swap!.id ? data.swap! : s)));
      }
      if (data.verifyDetail || data.error) {
        setNotice(data.verifyDetail || data.error || null);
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
      setNotice(`Published ${data.listing.domain} to Exchange directory.`);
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
        subtitle="Verified B2B & 3-Way ABC reciprocal backlink swap network"
        rightSlot={
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-bold text-indigo-800">
              <Shield className="h-3.5 w-3.5" />
              <span>Live Swaps: {liveCount}</span>
            </span>
            <button
              type="button"
              onClick={() => setShowPublish((v) => !v)}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-indigo-600 px-2.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>List Your Site</span>
            </button>
          </div>
        }
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 p-3">
        {notice && (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-900">
            {notice}
          </div>
        )}

        {showPublish && (
          <form
            onSubmit={addSiteListing}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-white p-2.5 shadow-2xs"
          >
            <input
              required
              value={newSiteDomain}
              onChange={(e) => setNewSiteDomain(e.target.value)}
              placeholder="Partner site domain (e.g. myblog.example)"
              className="h-8 min-w-[220px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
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
              Add to Network
            </button>
          </form>
        )}

        <section className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Filter className="h-3.5 w-3.5 text-indigo-600" />
            <span>Niche:</span>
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
              <span>Min DR {minDr}</span>
              <input
                type="range"
                min={10}
                max={85}
                value={minDr}
                onChange={(e) => setMinDr(Number(e.target.value))}
                className="w-24 accent-indigo-600"
              />
            </label>
            <input
              value={myDomain}
              onChange={(e) => setMyDomain(e.target.value)}
              aria-label="Your outbound domain"
              placeholder="Your domain"
              className="h-7 w-32 rounded-md border border-slate-200 px-2 text-xs"
            />
            <input
              value={proposalAnchor}
              onChange={(e) => setProposalAnchor(e.target.value)}
              aria-label="Proposed anchor text"
              placeholder="Target anchor"
              className="h-7 w-44 rounded-md border border-slate-200 px-2 text-xs"
            />
          </div>
        </section>

        <div className="grid flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
          <section className="space-y-2.5 lg:col-span-7">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Verified Partner Inventory ({filteredPartners.length})
            </h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {filteredPartners.map((partner) => (
                <div
                  key={partner.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <Globe className="h-3.5 w-3.5 text-indigo-600" />
                          <span className="text-sm font-bold text-slate-900">
                            {partner.domain}
                          </span>
                        </div>
                        <span className="mt-1 inline-block rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {partner.niche} · {partner.mode}
                        </span>
                      </div>
                      <span className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-bold tabular-nums text-indigo-700">
                        DR {partner.dr}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-lg bg-slate-50 p-2 text-center text-[11px]">
                      <div>
                        <div className="text-slate-400">Traffic</div>
                        <div className="font-bold text-slate-800">{partner.traffic}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Trust</div>
                        <div className="font-bold text-emerald-700">{partner.trustScore}%</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Cost</div>
                        <div className="font-bold text-slate-800">{partner.credits} cr</div>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void proposeSwap(partner)}
                    className="mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    Propose {partner.mode} Swap
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs lg:col-span-5">
            <h2 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
              <BadgeCheck className="h-4 w-4 text-emerald-600" />
              Active Reciprocal Swap Ledger (Live HTTP Check)
            </h2>
            <div className="space-y-2.5">
              {swaps.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <span>{s.myDomain}</span>
                      <ArrowLeftRight className="h-3.5 w-3.5 text-indigo-600" />
                      <span>{s.partnerDomain}</span>
                    </div>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        s.status === "Verified Live"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-amber-200 bg-amber-50 text-amber-800"
                      }`}
                    >
                      {s.status}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-600">
                    {s.mode} · Anchor:{" "}
                    <span className="font-semibold text-slate-800">{s.anchor}</span>
                  </div>

                  {s.status !== "Verified Live" && (
                    <input
                      value={verifyUrlMap[s.id] ?? s.partnerPageUrl ?? ""}
                      onChange={(e) =>
                        setVerifyUrlMap((prev) => ({ ...prev, [s.id]: e.target.value }))
                      }
                      placeholder={`https://${s.partnerDomain}/article-url`}
                      className="mt-2 h-7 w-full rounded border border-slate-200 bg-white px-2 text-[11px]"
                    />
                  )}

                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-2">
                      <span className={s.outboundOk ? "text-emerald-700" : "text-slate-400"}>
                        Outbound {s.outboundOk ? "✓" : "…"}
                      </span>
                      <span className={s.inboundOk ? "text-emerald-700" : "text-amber-700"}>
                        Inbound {s.inboundOk ? "✓" : "Pending"}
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
                        Verify Live HTML
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" /> Locked
                      </span>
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
