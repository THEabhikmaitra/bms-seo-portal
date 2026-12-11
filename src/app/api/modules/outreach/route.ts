import { NextResponse } from "next/server";
import { and, desc, eq, gte } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { outreachMailboxes, outreachProspects } from "@/db/schema";
import {
  discoverOutreachContactAndForms,
  submitOutreachFormViaAgent,
} from "@/lib/agent-runtime";
import { logBacklinkFromModule } from "@/lib/backlink-sync";
import { decryptSecret } from "@/lib/crypto";
import { getTodayDateString } from "@/lib/dates";
import { verifyRecipientEmailDomain } from "@/lib/email-dns";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { sendViaMailbox } from "@/lib/outreach-mail";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getSystemSettings } from "@/lib/setup-state";
import { sendGenericEmail } from "@/lib/two-factor";

const batchApproveSchema = z.object({
  action: z.literal("batch_approve"),
  minConfidence: z.coerce.number().int().min(50).max(100).default(90),
});

const logBacklinkSchema = z.object({
  action: z.literal("log_backlink"),
  prospectId: z.coerce.number().int().positive(),
  publishedUrl: z.string().trim().min(5).max(1000),
});

const discoverContactSchema = z.object({
  action: z.literal("discover_contact"),
  domain: z.string().trim().min(3).max(255),
});

const submitFormAgentSchema = z.object({
  action: z.literal("submit_form_agent"),
  prospectId: z.coerce.number().int().positive(),
  subject: z.string().trim().min(1).max(255),
  draftBody: z.string().trim().min(1).max(8000),
});

const createProspectSchema = z.object({
  domain: z.string().trim().min(3).max(255),
  contactEmail: z.string().trim().email().max(255),
  contactName: z.string().trim().max(120).optional(),
  targetUrl: z.string().trim().min(1).max(500).default("/resources/seo-telemetry"),
  anchorText: z.string().trim().min(1).max(200).optional(),
  dr: z.coerce.number().int().min(1).max(100).default(60),
  mailboxId: z.coerce.number().int().positive().nullable().optional(),
  autoFollowUp: z.boolean().default(false),
});

const patchProspectSchema = z.object({
  id: z.coerce.number().int().positive(),
  subject: z.string().trim().min(1).max(255).optional(),
  draftBody: z.string().trim().min(1).max(8000).optional(),
  replyText: z.string().trim().min(1).max(8000).optional(),
  stage: z.enum(["hitl_review", "queued", "replied", "placed", "bounced"]).optional(),
  mailboxId: z.coerce.number().int().positive().nullable().optional(),
  autoFollowUp: z.boolean().optional(),
  dispatchEmail: z.boolean().optional(),
  note: z.string().trim().max(500).optional(),
});

export async function GET() {
  const auth = await requireModuleApi("canViewOutreach");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const today = getTodayDateString();
  const [prospects, boxes, { settings }] = await Promise.all([
    db.select().from(outreachProspects).orderBy(desc(outreachProspects.updatedAt)),
    db
      .select()
      .from(outreachMailboxes)
      .where(eq(outreachMailboxes.userId, auth.user.id))
      .orderBy(desc(outreachMailboxes.isDefault), desc(outreachMailboxes.id)),
    getSystemSettings(),
  ]);

  return NextResponse.json({
    prospects,
    mailboxes: boxes.map((b) => ({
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
    })),
    smtpConfigured: Boolean(settings?.smtpHost && settings?.smtpFrom) || boxes.length > 0,
  });
}

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewOutreach");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`outreach-post:${auth.user.id}`, 30, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const rawObj = body as { action?: string } | null;
  if (rawObj?.action === "discover_contact") {
    const dc = discoverContactSchema.safeParse(body);
    if (!dc.success) {
      return NextResponse.json({ error: "Enter valid domain" }, { status: 400 });
    }
    const discovery = await discoverOutreachContactAndForms(dc.data.domain);
    return NextResponse.json({ discovery });
  }

  if (rawObj?.action === "submit_form_agent") {
    const sf = submitFormAgentSchema.safeParse(body);
    if (!sf.success) {
      return NextResponse.json({ error: "Missing form pitch details" }, { status: 400 });
    }
    const result = await submitOutreachFormViaAgent({
      userId: auth.user.id,
      ...sf.data,
    });
    return NextResponse.json(result, { status: result.ok ? 200 : result.hitlPaused || result.sidecarOffline ? 202 : 400 });
  }

  if (rawObj?.action === "batch_approve") {
    const ba = batchApproveSchema.safeParse(body);
    if (!ba.success) {
      return NextResponse.json({ error: "Invalid batch approve payload" }, { status: 400 });
    }
    const candidates = await db
      .select()
      .from(outreachProspects)
      .where(
        and(
          eq(outreachProspects.stage, "hitl_review"),
          gte(outreachProspects.aiConfidence, ba.data.minConfidence)
        )
      );
    const updatedIds: number[] = [];
    for (const p of candidates) {
      const nextThread = Array.isArray(p.thread) ? [...p.thread] : [];
      nextThread.push({
        sender: "human",
        at: new Date().toLocaleTimeString(),
        text: `Batch-approved (>=${ba.data.minConfidence}% confidence)`,
      });
      await db
        .update(outreachProspects)
        .set({ stage: "queued", thread: nextThread, updatedAt: new Date() })
        .where(eq(outreachProspects.id, p.id));
      updatedIds.push(p.id);
    }
    return NextResponse.json({ approvedCount: updatedIds.length, updatedIds });
  }

  if (rawObj?.action === "log_backlink") {
    const lb = logBacklinkSchema.safeParse(body);
    if (!lb.success) {
      return NextResponse.json({ error: "Enter valid live URL" }, { status: 400 });
    }
    const [prospect] = await db
      .select()
      .from(outreachProspects)
      .where(eq(outreachProspects.id, lb.data.prospectId))
      .limit(1);
    if (!prospect) {
      return NextResponse.json({ error: "Prospect not found" }, { status: 404 });
    }
    const synced = await logBacklinkFromModule({
      employeeId: auth.user.id,
      publishedUrl: lb.data.publishedUrl,
      targetUrlHint: prospect.targetUrl,
      preferredTypeName: "Guest Post",
      anchorText: prospect.anchorText,
    });
    if (!synced.ok) {
      return NextResponse.json({ error: synced.error }, { status: 400 });
    }
    const nextThread = Array.isArray(prospect.thread) ? [...prospect.thread] : [];
    nextThread.push({
      sender: "human",
      at: new Date().toLocaleTimeString(),
      text: synced.duplicate
        ? `Already in Backlinks (#${synced.backlinkId}): ${lb.data.publishedUrl}`
        : `Logged to Backlinks (#${synced.backlinkId}): ${lb.data.publishedUrl}`,
    });
    const [updated] = await db
      .update(outreachProspects)
      .set({ stage: "placed", thread: nextThread, updatedAt: new Date() })
      .where(eq(outreachProspects.id, prospect.id))
      .returning();
    return NextResponse.json({
      prospect: updated,
      backlinkId: synced.backlinkId,
      duplicate: synced.duplicate,
    });
  }

  const parsed = createProspectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Check domain and email.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const mxCheck = await verifyRecipientEmailDomain(d.contactEmail);
  if (!mxCheck.valid) {
    return NextResponse.json(
      { error: mxCheck.reason || "Recipient domain cannot receive emails." },
      { status: 400 }
    );
  }

  const cleanDomain = d.domain.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  const anchor = d.anchorText?.trim() || `${cleanDomain} editorial resource`;
  const contactName = d.contactName?.trim() || d.contactEmail.split("@")[0];

  const [created] = await db
    .insert(outreachProspects)
    .values({
      userId: auth.user.id,
      mailboxId: d.mailboxId ?? null,
      autoFollowUp: d.autoFollowUp,
      domain: cleanDomain,
      contactName,
      contactEmail: d.contactEmail,
      dr: d.dr,
      traffic: "24K/mo",
      targetUrl: d.targetUrl,
      anchorText: anchor,
      stage: "hitl_review",
      aiConfidence: 90,
      subject: `Editorial contribution for ${cleanDomain}`,
      draftBody: `Hi ${contactName},\n\nPutting together a data resource for ${cleanDomain} covering "${anchor}" (${d.targetUrl}).\n\nBest,\n${auth.user.displayName}`,
      thread: [
        {
          sender: "ai",
          at: new Date().toLocaleTimeString(),
          text: `Added by ${auth.user.displayName}`,
        },
      ],
    })
    .returning();

  return NextResponse.json({ prospect: created }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireModuleApi("canViewOutreach");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`outreach-patch:${auth.user.id}`, 40, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = patchProspectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid outreach update" }, { status: 400 });
  }

  const d = parsed.data;
  const [existing] = await db
    .select()
    .from(outreachProspects)
    .where(eq(outreachProspects.id, d.id))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Prospect not found" }, { status: 404 });
  }

  const nextSubject = d.subject ?? existing.subject;
  const nextBody = d.draftBody ?? existing.draftBody;
  let nextStage = d.stage ?? existing.stage;
  const nextMailboxId = d.mailboxId !== undefined ? d.mailboxId : existing.mailboxId;
  const nextAutoFollowUp =
    d.autoFollowUp !== undefined ? d.autoFollowUp : existing.autoFollowUp;
  let nextFollowUpAt = existing.nextFollowUpAt;
  const nextThread = Array.isArray(existing.thread) ? [...existing.thread] : [];
  let smtpMessageId = existing.smtpMessageId;
  let lastSentAt = existing.lastSentAt;
  let deliveryNote = "";

  const isInlineReply = Boolean(d.replyText);
  const shouldDispatch = Boolean(d.dispatchEmail || d.replyText);
  const outgoingBody = d.replyText ?? nextBody;

  if (shouldDispatch) {
    const sendSubject =
      (isInlineReply || existing.smtpMessageId) && !/^re:/i.test(nextSubject)
        ? `Re: ${nextSubject}`
        : nextSubject;

    const userBoxes = await db
      .select()
      .from(outreachMailboxes)
      .where(eq(outreachMailboxes.userId, auth.user.id))
      .orderBy(desc(outreachMailboxes.isDefault), desc(outreachMailboxes.id));

    const chosenBox =
      (nextMailboxId ? userBoxes.find((b) => b.id === nextMailboxId) : undefined) ??
      userBoxes.find((b) => b.status === "connected");

    if (chosenBox) {
      try {
        const res = await sendViaMailbox(chosenBox.id, auth.user.id, {
          to: existing.contactEmail,
          subject: sendSubject,
          text: outgoingBody,
          inReplyTo: existing.smtpMessageId,
        });
        smtpMessageId = res.messageId || smtpMessageId;
        lastSentAt = new Date();
        nextFollowUpAt =
          !isInlineReply && nextAutoFollowUp
            ? new Date(Date.now() + 3 * 86_400_000)
            : null;
        deliveryNote = isInlineReply
          ? d.replyText!
          : `Sent from ${chosenBox.email} (${res.sentToday}/${res.dailyLimit})`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Send failed";
        return NextResponse.json({ error: msg }, { status: 400 });
      }
    } else {
      const { settings } = await getSystemSettings();
      if (settings?.smtpHost && settings?.smtpFrom) {
        try {
          const msgId = await sendGenericEmail(
            {
              host: settings.smtpHost,
              port: settings.smtpPort ?? 587,
              secure: Boolean(settings.smtpSecure),
              user: settings.smtpUser,
              pass: settings.smtpPass ? decryptSecret(settings.smtpPass) : null,
              from: settings.smtpFrom,
            },
            existing.contactEmail,
            sendSubject,
            outgoingBody
          );
          smtpMessageId = msgId || smtpMessageId;
          lastSentAt = new Date();
          nextFollowUpAt = null;
          deliveryNote = isInlineReply
            ? d.replyText!
            : `Sent via ${settings.smtpFrom}`;
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Mail server error";
          return NextResponse.json({ error: msg }, { status: 400 });
        }
      } else {
        if (isInlineReply) {
          return NextResponse.json(
            { error: "Connect an email account to send replies." },
            { status: 400 }
          );
        }
        deliveryNote = "Approved & queued (connect an email to send)";
      }
    }
  } else if (d.note) {
    deliveryNote = d.note;
  } else if (d.stage && d.stage !== existing.stage) {
    deliveryNote = `Moved to ${d.stage}`;
  }

  if (nextStage !== "queued") {
    nextFollowUpAt = null;
  }

  if (deliveryNote) {
    nextThread.push({
      sender: "human",
      at: new Date().toLocaleTimeString(),
      text: deliveryNote,
    });
  }

  if (d.dispatchEmail && !d.stage && !isInlineReply) {
    nextStage = "queued";
  }

  const [updated] = await db
    .update(outreachProspects)
    .set({
      subject: nextSubject,
      draftBody: nextBody,
      stage: nextStage,
      mailboxId: nextMailboxId ?? null,
      autoFollowUp: nextAutoFollowUp,
      nextFollowUpAt,
      thread: nextThread,
      smtpMessageId,
      lastSentAt,
      updatedAt: new Date(),
    })
    .where(eq(outreachProspects.id, d.id))
    .returning();

  return NextResponse.json({ prospect: updated, deliveryNote });
}
