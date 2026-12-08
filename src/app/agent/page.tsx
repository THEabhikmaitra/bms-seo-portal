import { desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { agentLogs, agentWorkers, backlinks } from "@/db/schema";
import { requireModuleSession } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { AgentWorkspace } from "@/components/AgentWorkspace";

export const dynamic = "force-dynamic";

export default async function AgentPage() {
  const user = await requireModuleSession("canViewAgent");
  await ensureModulesReady();

  const [workers, logs, [qaSummary]] = await Promise.all([
    db.select().from(agentWorkers),
    db.select().from(agentLogs).orderBy(desc(agentLogs.id)).limit(50),
    db
      .select({
        total: sql<number>`COUNT(*)::int`,
        pending: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} = 'pending')::int`,
        verified: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} = 'verified')::int`,
      })
      .from(backlinks),
  ]);

  return (
    <AgentWorkspace
      user={user}
      initialWorkers={workers}
      initialLogs={logs.map((l) => ({
        ...l,
        createdAt: l.createdAt.toISOString(),
      }))}
      initialQaSummary={{
        total: qaSummary?.total ?? 0,
        pending: qaSummary?.pending ?? 0,
        verified: qaSummary?.verified ?? 0,
      }}
    />
  );
}
