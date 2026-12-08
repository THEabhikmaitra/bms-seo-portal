import { NextResponse } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { marketListings, marketOrders } from "@/db/schema";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("checkout"),
    listingIds: z.array(z.coerce.number().int().positive()).min(1).max(20),
    targetUrl: z.string().trim().min(4).max(500),
    anchor: z.string().trim().min(1).max(200),
  }),
  z.object({
    action: z.literal("add_listing"),
    domain: z.string().trim().min(3).max(255),
    category: z.string().trim().min(2).max(80),
    placement: z.enum(["Guest Post", "Niche Edit", "Digital PR"]),
    dr: z.coerce.number().int().min(10).max(100).default(65),
    traffic: z.string().trim().min(1).max(48).default("40K/mo"),
    tatDays: z.coerce.number().int().min(1).max(30).default(4),
    priceUsd: z.coerce.number().int().min(20).max(10000).default(180),
  }),
]);

const patchOrderSchema = z.object({
  id: z.coerce.number().int().positive(),
  status: z.enum(["Escrow Held", "In Editorial Review", "Published"]),
});

export async function GET() {
  const auth = await requireModuleApi("canViewMarket");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const [listings, orders] = await Promise.all([
    db
      .select()
      .from(marketListings)
      .where(eq(marketListings.isActive, true))
      .orderBy(desc(marketListings.dr)),
    db.select().from(marketOrders).orderBy(desc(marketOrders.id)),
  ]);

  return NextResponse.json({ listings, orders });
}

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewMarket");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`market-post:${auth.user.id}`, 30, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid market request", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (d.action === "add_listing") {
    if (auth.user.role !== "admin") {
      return NextResponse.json(
        { error: "Only Admins can publish marketplace inventory." },
        { status: 403 }
      );
    }
    const cleanDomain = d.domain.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    const [listing] = await db
      .insert(marketListings)
      .values({
        domain: cleanDomain,
        category: d.category,
        placement: d.placement,
        dr: d.dr,
        traffic: d.traffic,
        tatDays: d.tatDays,
        priceUsd: d.priceUsd,
        dofollow: true,
        isActive: true,
      })
      .onConflictDoNothing({ target: marketListings.domain })
      .returning();
    if (!listing) {
      return NextResponse.json({ error: "Publisher already listed" }, { status: 409 });
    }
    return NextResponse.json({ listing }, { status: 201 });
  }

  const selectedListings = await db
    .select()
    .from(marketListings)
    .where(inArray(marketListings.id, d.listingIds));

  if (selectedListings.length === 0) {
    return NextResponse.json({ error: "No matching listings found" }, { status: 404 });
  }

  const inserted = await db
    .insert(marketOrders)
    .values(
      selectedListings.map((item) => ({
        userId: auth.user.id,
        listingId: item.id,
        domain: item.domain,
        priceUsd: item.priceUsd,
        targetUrl: d.targetUrl,
        anchor: d.anchor,
        status: "Escrow Held",
      }))
    )
    .returning();

  return NextResponse.json({ orders: inserted }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireModuleApi("canViewMarket");
  if (auth.error) return auth.error;

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = patchOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid order status update" }, { status: 400 });
  }

  const [updated] = await db
    .update(marketOrders)
    .set({ status: parsed.data.status, updatedAt: new Date() })
    .where(eq(marketOrders.id, parsed.data.id))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  return NextResponse.json({ order: updated });
}
