import { desc } from "drizzle-orm";
import { db } from "@/db";
import { outreachProspects } from "@/db/schema";
import { requireModuleSession } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { getSystemSettings } from "@/lib/setup-state";
import {
  OutreachWorkspace,
  type OutreachProspectRow,
  type OutreachStage,
} from "@/components/OutreachWorkspace";

export const dynamic = "force-dynamic";

export default async function OutreachPage() {
  const user = await requireModuleSession("canViewOutreach");
  await ensureModulesReady();

  const [rows, { settings }] = await Promise.all([
    db.select().from(outreachProspects).orderBy(desc(outreachProspects.updatedAt)),
    getSystemSettings(),
  ]);

  const initialProspects: OutreachProspectRow[] = rows.map((r) => ({
    id: r.id,
    domain: r.domain,
    contactName: r.contactName,
    contactEmail: r.contactEmail,
    dr: r.dr,
    traffic: r.traffic,
    targetUrl: r.targetUrl,
    anchorText: r.anchorText,
    stage: (r.stage as OutreachStage) || "hitl_review",
    aiConfidence: r.aiConfidence,
    subject: r.subject,
    draftBody: r.draftBody,
    thread: r.thread ?? [],
  }));

  return (
    <OutreachWorkspace
      user={user}
      initialProspects={initialProspects}
      smtpConfigured={Boolean(settings?.smtpHost && settings?.smtpFrom)}
    />
  );
}
