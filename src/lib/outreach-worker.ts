import { and, desc, eq, lt, lte } from "drizzle-orm";
import { db, pool } from "@/db";
import { outreachMailboxes, outreachProspects } from "@/db/schema";
import { ensureModulesReady } from "./modules-db";
import { sendViaMailbox, syncUserMailboxReplies } from "./outreach-mail";

const OUTREACH_WORKER_ADVISORY_LOCK_KEY = 884202;

function buildFollowUpText(
  contactName: string,
  domain: string,
  anchor: string,
  followUpNumber: number
): string {
  const first = contactName.split(" ")[0] || "there";
  if (followUpNumber === 1) {
    return `Hi ${first},\n\nJust checking in on my note for ${domain} regarding "${anchor}". Happy to send the short summary if helpful.\n\nBest regards`;
  }
  return `Hi ${first},\n\nQuick final follow-up on "${anchor}" for ${domain} in case this got buried. Let me know if it fits.\n\nThanks`;
}

export async function runOutreachAutomationCycle(): Promise<{
  syncedUsers: number;
  followUpsSent: number;
}> {
  await ensureModulesReady();
  const lockClient = await pool.connect();
  let acquired = false;

  try {
    const lockRes = await lockClient.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_lock($1) AS acquired",
      [OUTREACH_WORKER_ADVISORY_LOCK_KEY]
    );
    acquired = Boolean(lockRes.rows[0]?.acquired);
    if (!acquired) return { syncedUsers: 0, followUpsSent: 0 };

    // 1. Background IMAP reply + bounce sync for all active users
    const activeBoxes = await db
      .select({
        userId: outreachMailboxes.userId,
        lastSyncedAt: outreachMailboxes.lastSyncedAt,
      })
      .from(outreachMailboxes)
      .where(eq(outreachMailboxes.status, "connected"));

    const staleCutoff = Date.now() - 4 * 60_000;
    const dueUserIds = new Set<number>();
    for (const b of activeBoxes) {
      if (!b.lastSyncedAt || b.lastSyncedAt.getTime() < staleCutoff) {
        dueUserIds.add(b.userId);
      }
    }

    for (const uid of dueUserIds) {
      await syncUserMailboxReplies(uid).catch(() => {});
    }

    // 2. Dispatch scheduled follow-ups (+3d / +7d) only when autoFollowUp = true and no reply
    const now = new Date();
    const dueProspects = await db
      .select()
      .from(outreachProspects)
      .where(
        and(
          eq(outreachProspects.stage, "queued"),
          eq(outreachProspects.autoFollowUp, true),
          lt(outreachProspects.followUpCount, 2),
          lte(outreachProspects.nextFollowUpAt, now)
        )
      )
      .limit(10);

    let followUpsSent = 0;
    for (const p of dueProspects) {
      if (!p.userId) continue;
      const boxes = await db
        .select()
        .from(outreachMailboxes)
        .where(eq(outreachMailboxes.userId, p.userId))
        .orderBy(desc(outreachMailboxes.isDefault), desc(outreachMailboxes.id));

      const chosen =
        (p.mailboxId ? boxes.find((b) => b.id === p.mailboxId) : undefined) ??
        boxes.find((b) => b.status === "connected");
      if (!chosen) continue;

      const nextNum = (p.followUpCount ?? 0) + 1;
      const replySubject = /^re:/i.test(p.subject) ? p.subject : `Re: ${p.subject}`;
      const body = buildFollowUpText(p.contactName, p.domain, p.anchorText, nextNum);

      try {
        const res = await sendViaMailbox(chosen.id, p.userId, {
          to: p.contactEmail,
          subject: replySubject,
          text: body,
          inReplyTo: p.smtpMessageId,
        });

        const nextFollowUpAt =
          nextNum < 2 ? new Date(Date.now() + 4 * 86_400_000) : null;
        const thread = Array.isArray(p.thread) ? [...p.thread] : [];
        thread.push({
          sender: "human",
          at: new Date().toLocaleString(),
          text: `Follow-up #${nextNum} sent (${res.sentToday}/${res.dailyLimit})`,
        });

        await db
          .update(outreachProspects)
          .set({
            followUpCount: nextNum,
            lastSentAt: new Date(),
            nextFollowUpAt,
            smtpMessageId: res.messageId || p.smtpMessageId,
            thread,
            updatedAt: new Date(),
          })
          .where(eq(outreachProspects.id, p.id));

        followUpsSent += 1;
      } catch {
        // Respect daily cap or transient SMTP failure without crashing worker
      }
    }

    return { syncedUsers: dueUserIds.size, followUpsSent };
  } finally {
    if (acquired) {
      try {
        await lockClient.query("SELECT pg_advisory_unlock($1)", [
          OUTREACH_WORKER_ADVISORY_LOCK_KEY,
        ]);
      } catch {
        // ignore unlock failure
      }
    }
    lockClient.release();
  }
}

const globalOutreachWorker = globalThis as unknown as {
  bmsOutreachWorkerStarted?: boolean;
  bmsOutreachWorkerBusy?: boolean;
};

export function ensureOutreachWorkerStarted(): void {
  if (process.env.OUTREACH_WORKER_ENABLED === "false") return;
  if (globalOutreachWorker.bmsOutreachWorkerStarted) return;

  globalOutreachWorker.bmsOutreachWorkerStarted = true;
  const intervalMs = Math.max(
    60_000,
    Number(process.env.OUTREACH_WORKER_INTERVAL_MS) || 5 * 60_000
  );

  const tick = async () => {
    if (globalOutreachWorker.bmsOutreachWorkerBusy) return;
    globalOutreachWorker.bmsOutreachWorkerBusy = true;
    try {
      await runOutreachAutomationCycle();
    } catch {
      // Non-blocking worker
    } finally {
      globalOutreachWorker.bmsOutreachWorkerBusy = false;
    }
  };

  setTimeout(() => void tick(), 20_000).unref?.();
  setInterval(() => void tick(), intervalMs).unref?.();
}
