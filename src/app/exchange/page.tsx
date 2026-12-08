import { desc } from "drizzle-orm";
import { db } from "@/db";
import { exchangeListings, exchangeSwaps } from "@/db/schema";
import { requireModuleSession } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { ExchangeWorkspace } from "@/components/ExchangeWorkspace";

export const dynamic = "force-dynamic";

export default async function ExchangePage() {
  const user = await requireModuleSession("canViewExchange");
  await ensureModulesReady();

  const [listings, swaps] = await Promise.all([
    db.select().from(exchangeListings).orderBy(desc(exchangeListings.dr)),
    db.select().from(exchangeSwaps).orderBy(desc(exchangeSwaps.id)),
  ]);

  return (
    <ExchangeWorkspace
      user={user}
      initialListings={listings}
      initialSwaps={swaps}
    />
  );
}
