import { asc, desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { agentLogs, agentWorkers, backlinks, projects } from "@/db/schema";
import {
  checkBrowserSidecarHealth,
  getBrowserSidecarLogs,
  listAgentRagPlaybooks,
  listAgentSiteAccounts,
} from "@/lib/agent-runtime";
import { requireModuleSession } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { AgentWorkspace } from "@/components/AgentWorkspace";

export const dynamic = "force-dynamic";

export default async function AgentPage() {
  const user = await requireModuleSession("canViewAgent");
  await ensureModulesReady();

  const [workers, logs, [qaSummary], ragPlaybooks, sidecar, sidecarLogs, siteAccounts, projectRows] =
    await Promise.all([
      db.select().from(agentWorkers),
      db.select().from(agentLogs).orderBy(desc(agentLogs.id)).limit(50),
      db
        .select({
          total: sql<number>`COUNT(*)::int`,
          pending: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} = 'pending')::int`,
          verified: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} = 'verified')::int`,
        })
        .from(backlinks),
      listAgentRagPlaybooks(30),
      checkBrowserSidecarHealth(),
      getBrowserSidecarLogs(40),
      listAgentSiteAccounts(user.id),
      db
        .select({ id: projects.id, name: projects.name, domain: projects.domain })
        .from(projects)
        .orderBy(asc(projects.name)),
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
      initialRagPlaybooks={ragPlaybooks.map((p) => ({
        ...p,
        lastUsedAt: p.lastUsedAt ? p.lastUsedAt.toISOString() : null,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      }))}
      initialSidecar={sidecar}
      initialSidecarLogs={sidecarLogs}
      initialSiteAccounts={siteAccounts}
      initialProjects={projectRows}
    />
  );
}
