"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Store,
  Trash2,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { ModuleHeader } from "./ModuleHeader";

export interface MarketListingRow {
  id: number;
  domain: string;
  category: string;
  placement: string;
  dr: number;
  traffic: string;
  tatDays: number;
  priceUsd: number;
  dofollow: boolean;
}

export interface MarketOrderRow {
  id: number;
  domain: string;
  priceUsd: number;
  targetUrl: string;
  anchor: string;
  status: string;
}

export function MarketWorkspace({
  user,
  initialListings,
  initialOrders,
}: {
  user: SessionUser;
  initialListings: MarketListingRow[];
  initialOrders: MarketOrderRow[];
}) {
  const [listingsState, setListingsState] = useState<MarketListingRow[]>(initialListings);
  const [orders, setOrders] = useState<MarketOrderRow[]>(initialOrders);
  const [query, setQuery] = useState("");
  const [placement, setPlacement] = useState<"All" | "Guest Post" | "Niche Edit" | "Digital PR">("All");
  const [maxPrice, setMaxPrice] = useState(600);
  const [minDr, setMinDr] = useState(40);
  const [cart, setCart] = useState<MarketListingRow[]>([]);
  const [targetUrl, setTargetUrl] = useState("https://zelmu.com/platform");
  const [anchor, setAnchor] = useState("cloud telemetry platform");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newDomain, setNewDomain] = useState("");
  const [newCategory, setNewCategory] = useState("SaaS & Cloud");
  const [newPrice, setNewPrice] = useState("220");

  const listings = useMemo(() => {
    const q = query.trim().toLowerCase();
    return listingsState.filter((item) => {
      if (placement !== "All" && item.placement !== placement) return false;
      if (item.priceUsd > maxPrice || item.dr < minDr) return false;
      if (!q) return true;
      return (
        item.domain.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [listingsState, query, placement, maxPrice, minDr]);

  const cartTotal = cart.reduce((sum, i) => sum + i.priceUsd, 0);

  function addToCart(item: MarketListingRow) {
    setCart((prev) => (prev.some((x) => x.id === item.id) ? prev : [...prev, item]));
  }

  async function placeEscrowOrder() {
    if (cart.length === 0 || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/modules/market", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "checkout",
          listingIds: cart.map((c) => c.id),
          targetUrl: targetUrl.trim() || "https://zelmu.com",
          anchor: anchor.trim() || "brand resource",
        }),
      });
      const data = (await res.json()) as {
        orders?: MarketOrderRow[];
        error?: string;
      };
      if (res.ok && data.orders) {
        setOrders((prev) => [...data.orders!, ...prev]);
        setCart([]);
        setNotice(`Created ${data.orders.length} escrow order(s) in PostgreSQL.`);
      } else if (data.error) {
        setNotice(data.error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function advanceOrderStatus(ord: MarketOrderRow) {
    const nextStatus =
      ord.status === "Escrow Held"
        ? "In Editorial Review"
        : ord.status === "In Editorial Review"
        ? "Published"
        : null;
    if (!nextStatus) return;

    const res = await fetch("/api/modules/market", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ord.id, status: nextStatus }),
    });
    if (res.ok) {
      const data = (await res.json()) as { order: MarketOrderRow };
      setOrders((prev) =>
        prev.map((o) => (o.id === data.order.id ? data.order : o))
      );
    }
  }

  async function handlePublishListing(e: React.FormEvent) {
    e.preventDefault();
    if (!newDomain.trim()) return;
    const res = await fetch("/api/modules/market", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_listing",
        domain: newDomain.trim(),
        category: newCategory.trim() || "General",
        placement: "Guest Post",
        dr: 66,
        traffic: "45K/mo",
        tatDays: 4,
        priceUsd: Number(newPrice) || 200,
      }),
    });
    const data = (await res.json()) as { listing?: MarketListingRow; error?: string };
    if (res.ok && data.listing) {
      setListingsState((prev) => [data.listing!, ...prev]);
      setNewDomain("");
      setShowAdd(false);
      setNotice(`Published ${data.listing.domain} ($${data.listing.priceUsd}).`);
    } else if (data.error) {
      setNotice(data.error);
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <ModuleHeader
        user={user}
        moduleName="Market"
        badgeClassName="border-emerald-200 bg-emerald-50 text-emerald-700"
        subtitle="Vetted publisher backlink marketplace with server-priced escrow checkout"
        rightSlot={
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-800">
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>
                Brief: {cart.length} (${cartTotal})
              </span>
            </span>
            {user.role === "admin" && (
              <button
                type="button"
                onClick={() => setShowAdd((v) => !v)}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Slot</span>
              </button>
            )}
          </div>
        }
      />

      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-12">
        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900 lg:col-span-12">
            {notice}
          </div>
        )}

        {showAdd && user.role === "admin" && (
          <form
            onSubmit={handlePublishListing}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-white p-2.5 shadow-2xs lg:col-span-12"
          >
            <input
              required
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              placeholder="Publisher domain (e.g. cloudnews.example)"
              className="h-8 min-w-[200px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
            <input
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="Category"
              className="h-8 w-44 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
            <input
              type="number"
              min={20}
              max={10000}
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              placeholder="USD"
              className="h-8 w-24 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
            <button
              type="submit"
              className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Publish Listing
            </button>
          </form>
        )}

        <aside className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs lg:col-span-3">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
            <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-600" />
            <span>Marketplace Filters</span>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search publisher or niche..."
              className="h-8 w-full rounded-lg border border-slate-200 pl-8 pr-2.5 text-xs outline-none focus:border-slate-400"
            />
          </div>

          <div>
            <div className="mb-1.5 text-[11px] font-semibold text-slate-600">
              Placement Type
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(["All", "Guest Post", "Niche Edit", "Digital PR"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setPlacement(t)}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${
                    placement === t
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-600">
              <span>Max Price</span>
              <span className="tabular-nums text-emerald-700">${maxPrice}</span>
            </div>
            <input
              type="range"
              min={100}
              max={600}
              step={20}
              value={maxPrice}
              onChange={(e) => setMaxPrice(Number(e.target.value))}
              className="w-full accent-emerald-600"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-600">
              <span>Min Domain Rating</span>
              <span className="tabular-nums text-slate-800">DR {minDr}+</span>
            </div>
            <input
              type="range"
              min={20}
              max={85}
              value={minDr}
              onChange={(e) => setMinDr(Number(e.target.value))}
              className="w-full accent-emerald-600"
            />
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <CreditCard className="h-3.5 w-3.5" />
              <span>Brief & Escrow Checkout</span>
            </div>
            <div className="space-y-1.5">
              <input
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                aria-label="Target destination URL"
                placeholder="Destination URL"
                className="h-7 w-full rounded border border-emerald-200 bg-white px-2 text-[11px]"
              />
              <input
                value={anchor}
                onChange={(e) => setAnchor(e.target.value)}
                aria-label="Anchor text"
                placeholder="Preferred anchor text"
                className="h-7 w-full rounded border border-emerald-200 bg-white px-2 text-[11px]"
              />
            </div>

            {cart.length > 0 && (
              <ul className="mt-2 space-y-1">
                {cart.map((c) => (
                  <li
                    key={c.id}
                    className="flex items-center justify-between rounded bg-white px-2 py-1 text-[11px]"
                  >
                    <span className="truncate font-medium text-slate-800">{c.domain}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-emerald-700">${c.priceUsd}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${c.domain}`}
                        onClick={() =>
                          setCart((prev) => prev.filter((x) => x.id !== c.id))
                        }
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              disabled={cart.length === 0 || busy}
              onClick={() => void placeEscrowOrder()}
              className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Hold in Escrow (${cartTotal})
            </button>
          </div>
        </aside>

        <section className="space-y-3 lg:col-span-9">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {listings.map((item) => {
              const inCart = cart.some((x) => x.id === item.id);
              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs transition-shadow hover:shadow-sm"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          <Store className="h-3 w-3 text-emerald-600" />
                          {item.placement}
                        </span>
                        <h3 className="mt-1.5 text-sm font-bold text-slate-900">
                          {item.domain}
                        </h3>
                        <p className="text-[11px] text-slate-500">{item.category}</p>
                      </div>
                      <span className="rounded-lg bg-emerald-50 px-2 py-1 text-sm font-extrabold tabular-nums text-emerald-700">
                        ${item.priceUsd}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-lg bg-slate-50 p-2 text-center text-[11px]">
                      <div>
                        <div className="text-slate-400">DR</div>
                        <div className="font-bold text-slate-800">{item.dr}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Traffic</div>
                        <div className="font-bold text-slate-800">{item.traffic}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">TAT</div>
                        <div className="font-bold text-slate-800">{item.tatDays}d</div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                      {item.dofollow ? "DoFollow · 90d Warranty" : "Editorial"}
                    </span>
                    <button
                      type="button"
                      onClick={() => addToCart(item)}
                      className={`h-7 rounded-lg px-3 text-[11px] font-semibold ${
                        inCart
                          ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "bg-slate-900 text-white hover:bg-slate-800"
                      }`}
                    >
                      {inCart ? "In Brief ✓" : "Select Slot"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <h2 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Active Marketplace Escrow Orders ({orders.length})
            </h2>
            <div className="divide-y divide-slate-100">
              {orders.map((ord) => (
                <div
                  key={ord.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900">{ord.domain}</span>
                    <span className="mx-2 text-slate-300">·</span>
                    <span className="font-mono text-[11px] text-slate-600">
                      {ord.targetUrl}
                    </span>
                    <span className="ml-2 text-[11px] text-slate-500">
                      (&quot;{ord.anchor}&quot;)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold tabular-nums text-slate-800">
                      ${ord.priceUsd}
                    </span>
                    <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                      {ord.status}
                    </span>
                    {ord.status !== "Published" && (
                      <button
                        type="button"
                        onClick={() => void advanceOrderStatus(ord)}
                        className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Advance
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </section>
      </main>
    </div>
  );
}
