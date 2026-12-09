import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { outreachMailboxes, outreachProspects } from "@/db/schema";
import { getTodayDateString } from "@/lib/dates";
import { requireModuleSession } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { getSystemSettings } from "@/lib/setup-state";
import type { OutreachMailboxRow } from "@/components/OutreachMailboxesModal";
import {
  OutreachWorkspace,
  type OutreachProspectRow,
  type OutreachStage,
} from "@/components/OutreachWorkspace";

export const dynamic = "force-dynamic";

export default async function OutreachPage() {
  const user = await requireModuleSession("canViewOutreach");
  await ensureModulesReady();
  const today = getTodayDateString();

  const [rows, boxRows, { settings }] = await Promise.all([
    db.select().from(outreachProspects).orderBy(desc(outreachProspects.updatedAt)),
    db
      .select()
      .from(outreachMailboxes)
      .where(eq(outreachMailboxes.userId, user.id))
      .orderBy(desc(outreachMailboxes.isDefault), desc(outreachMailboxes.id)),
    getSystemSettings(),
  ]);

  const initialProspects: OutreachProspectRow[] = rows.map((r) => ({
    id: r.id,
    mailboxId: r.mailboxId ?? null,
    autoFollowUp: Boolean(r.autoFollowUp),
    followUpCount: r.followUpCount ?? 0,
    bounceReason: r.bounceReason ?? null,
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

  const initialMailboxes: OutreachMailboxRow[] = boxRows.map((b) => ({
    id: b.id,
    label: b.label,
    provider: b.provider,
    email: b.email,
    fromName: b.fromName,
    smtpHost: b.smtpHost,
    smtpPort: b.smtpPort,
    imapHost: b.imapHost,
    imapPort: b.imapPort,
    dailyLimit: b.dailyLimit,
    sentToday: b.sentDate === today ? b.sentToday : 0,
    status: b.status,
    lastError: b.lastError,
    lastSyncedAt: b.lastSyncedAt ? b.lastSyncedAt.toISOString() : null,
    isDefault: b.isDefault,
  }));

  return (
    <OutreachWorkspace
      user={user}
      initialProspects={initialProspects}
      initialMailboxes={initialMailboxes}
      smtpConfigured={Boolean(settings?.smtpHost && settings?.smtpFrom)}
    />
  );
}
