import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { marketListings, marketOrders } from "@/db/schema";
import { requireModuleSession } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { MarketWorkspace } from "@/components/MarketWorkspace";

export const dynamic = "force-dynamic";

export default async function MarketPage() {
  const user = await requireModuleSession("canViewMarket");
  await ensureModulesReady();

  const [listings, orders] = await Promise.all([
    db
      .select()
      .from(marketListings)
      .where(eq(marketListings.isActive, true))
      .orderBy(desc(marketListings.dr)),
    db.select().from(marketOrders).orderBy(desc(marketOrders.id)),
  ]);

  return (
    <MarketWorkspace
      user={user}
      initialListings={listings}
      initialOrders={orders}
    />
  );
}
