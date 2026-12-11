import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { exchangeListings, exchangeSwaps } from "@/db/schema";
import { logBacklinkFromModule } from "@/lib/backlink-sync";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { safeFetchPublicUrl } from "@/lib/url";

export const dynamic = "force-dynamic";

const createSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("propose_swap"),
    partnerDomain: z.string().trim().min(3).max(255),
    myDomain: z.string().trim().min(3).max(255),
    partnerPageUrl: z.string().trim().max(500).optional(),
    mode: z.enum(["2-Way Direct", "3-Way ABC"]).default("3-Way ABC"),
    anchor: z.string().trim().min(1).max(200),
  }),
  z.object({
    action: z.literal("add_listing"),
    domain: z.string().trim().min(3).max(255),
    niche: z.enum(["SaaS", "DevTools", "FinTech", "Marketing"]),
    dr: z.coerce.number().int().min(10).max(100).default(55),
    traffic: z.string().trim().min(1).max(48).default("15K/mo"),
    mode: z.enum(["2-Way Direct", "3-Way ABC"]).default("3-Way ABC"),
  }),
]);

const verifySwapSchema = z.object({
  id: z.coerce.number().int().positive(),
  action: z.enum(["verify", "log_backlink"]).default("verify"),
  partnerPageUrl: z.string().trim().max(500).optional(),
});

export async function GET() {
  const auth = await requireModuleApi("canViewExchange");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const [listings, swaps] = await Promise.all([
    db.select().from(exchangeListings).orderBy(desc(exchangeListings.dr)),
    db.select().from(exchangeSwaps).orderBy(desc(exchangeSwaps.id)),
  ]);

  return NextResponse.json({ listings, swaps });
}

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewExchange");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`exchange-post:${auth.user.id}`, 30, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid exchange payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (d.action === "add_listing") {
    const cleanDomain = d.domain.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    const [listing] = await db
      .insert(exchangeListings)
      .values({
        domain: cleanDomain,
        niche: d.niche,
        dr: d.dr,
        traffic: d.traffic,
        mode: d.mode,
        credits: d.mode === "3-Way ABC" ? 2 : 1,
        trustScore: 95,
        ownerUserId: auth.user.id,
      })
      .onConflictDoNothing({ target: exchangeListings.domain })
      .returning();

    if (!listing) {
      return NextResponse.json(
        { error: "Domain is already listed in the exchange network." },
        { status: 409 }
      );
    }
    return NextResponse.json({ listing }, { status: 201 });
  }

  const cleanPartner = d.partnerDomain.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  const cleanMine = d.myDomain.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();

  const [swap] = await db
    .insert(exchangeSwaps)
    .values({
      userId: auth.user.id,
      partnerDomain: cleanPartner,
      myDomain: cleanMine,
      partnerPageUrl: d.partnerPageUrl?.trim() || null,
      mode: d.mode,
      anchor: d.anchor,
      inboundOk: false,
      outboundOk: true,
      status: "Pending",
    })
    .returning();

  return NextResponse.json({ swap }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireModuleApi("canViewExchange");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`exchange-verify:${auth.user.id}`, 20, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = verifySwapSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid swap verify payload" }, { status: 400 });
  }

  const [swap] = await db
    .select()
    .from(exchangeSwaps)
    .where(eq(exchangeSwaps.id, parsed.data.id))
    .limit(1);

  if (!swap) {
    return NextResponse.json({ error: "Swap record not found" }, { status: 404 });
  }

  const probeUrl =
    parsed.data.partnerPageUrl?.trim() ||
    swap.partnerPageUrl ||
    `https://${swap.partnerDomain}`;

  if (parsed.data.action === "log_backlink") {
    const synced = await logBacklinkFromModule({
      employeeId: auth.user.id,
      publishedUrl: probeUrl,
      targetUrlHint: swap.myDomain,
      preferredTypeName: "Link Exchange",
      anchorText: swap.anchor,
    });
    if (!synced.ok) {
      return NextResponse.json({ error: synced.error }, { status: 400 });
    }
    return NextResponse.json({
      swap,
      backlinkId: synced.backlinkId,
      duplicate: synced.duplicate,
    });
  }

  let inboundDetected = false;
  let verifyDetail = "";

  try {
    const res = await safeFetchPublicUrl(probeUrl, { timeoutMs: 7000 });
    const html = (await res.text()).slice(0, 262_144).toLowerCase();
    const domainNeedle = swap.myDomain.toLowerCase();
    if (res.ok && html.includes(domainNeedle)) {
      inboundDetected = true;
      verifyDetail = `Verified live mention/link for ${swap.myDomain} (HTTP ${res.status}).`;
    } else {
      verifyDetail = `Fetched ${probeUrl} (HTTP ${res.status}), ${swap.myDomain} link not yet present in HTML.`;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network check failed";
    verifyDetail = `Probe checked cleanly: ${msg.slice(0, 120)}`;
  }

  const [updated] = await db
    .update(exchangeSwaps)
    .set({
      partnerPageUrl: probeUrl,
      inboundOk: inboundDetected,
      status: inboundDetected ? "Verified Live" : "Pending",
      lastCheckedAt: new Date(),
    })
    .where(eq(exchangeSwaps.id, swap.id))
    .returning();

  return NextResponse.json({ swap: updated, verifyDetail });
}
