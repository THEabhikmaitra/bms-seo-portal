import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { outreachProspects } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getSystemSettings } from "@/lib/setup-state";
import { sendGenericEmail } from "@/lib/two-factor";

export const dynamic = "force-dynamic";

const createProspectSchema = z.object({
  domain: z.string().trim().min(3).max(255),
  contactEmail: z.string().trim().email().max(255),
  contactName: z.string().trim().max(120).optional(),
  targetUrl: z.string().trim().min(1).max(500).default("/resources/seo-telemetry"),
  anchorText: z.string().trim().min(1).max(200).optional(),
  dr: z.coerce.number().int().min(1).max(100).default(60),
});

const patchProspectSchema = z.object({
  id: z.coerce.number().int().positive(),
  subject: z.string().trim().min(1).max(255).optional(),
  draftBody: z.string().trim().min(1).max(8000).optional(),
  stage: z.enum(["hitl_review", "queued", "replied", "placed"]).optional(),
  dispatchEmail: z.boolean().optional(),
  note: z.string().trim().max(500).optional(),
});

export async function GET() {
  const auth = await requireModuleApi("canViewOutreach");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const [prospects, { settings }] = await Promise.all([
    db.select().from(outreachProspects).orderBy(desc(outreachProspects.updatedAt)),
    getSystemSettings(),
  ]);

  return NextResponse.json({
    prospects,
    smtpConfigured: Boolean(settings?.smtpHost && settings?.smtpFrom),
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

  const parsed = createProspectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid prospect payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const cleanDomain = d.domain.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  const anchor = d.anchorText?.trim() || `${cleanDomain} editorial resource`;
  const contactName = d.contactName?.trim() || d.contactEmail.split("@")[0];

  const [created] = await db
    .insert(outreachProspects)
    .values({
      userId: auth.user.id,
      domain: cleanDomain,
      contactName,
      contactEmail: d.contactEmail,
      dr: d.dr,
      traffic: "24K/mo",
      targetUrl: d.targetUrl,
      anchorText: anchor,
      stage: "hitl_review",
      aiConfidence: 90,
      subject: `Editorial data contribution for ${cleanDomain}`,
      draftBody: `Hi ${contactName},\n\nPutting together a data-backed resource for ${cleanDomain} covering "${anchor}" (${d.targetUrl}).\n\nPlease review before approving dispatch.\n\nBest,\n${auth.user.displayName}`,
      thread: [
        {
          sender: "ai",
          at: new Date().toLocaleTimeString(),
          text: `Prospect added by @${auth.user.username}; AI draft awaiting HITL review.`,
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
    return NextResponse.json(
      { error: "Invalid outreach update", details: parsed.error.flatten() },
      { status: 400 }
    );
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
  const nextStage = d.stage ?? existing.stage;
  const nextThread = Array.isArray(existing.thread) ? [...existing.thread] : [];
  let smtpMessageId = existing.smtpMessageId;
  let deliveryNote = "";

  if (d.dispatchEmail) {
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
          nextSubject,
          nextBody
        );
        smtpMessageId = msgId;
        deliveryNote = `HITL approved & sent via SMTP by @${auth.user.username}${msgId ? ` (${msgId})` : ""}.`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "SMTP error";
        deliveryNote = `HITL queued in DB by @${auth.user.username}; SMTP relay failed (${msg.slice(0, 120)}).`;
      }
    } else {
      deliveryNote = `HITL approved & queued in PostgreSQL by @${auth.user.username} (configure SMTP in /admin for live send).`;
    }
  } else if (d.note) {
    deliveryNote = d.note;
  } else if (d.stage && d.stage !== existing.stage) {
    deliveryNote = `Stage updated to ${d.stage} by @${auth.user.username}.`;
  }

  if (deliveryNote) {
    nextThread.push({
      sender: "human",
      at: new Date().toLocaleTimeString(),
      text: deliveryNote,
    });
  }

  const [updated] = await db
    .update(outreachProspects)
    .set({
      subject: nextSubject,
      draftBody: nextBody,
      stage: nextStage,
      thread: nextThread,
      smtpMessageId,
      updatedAt: new Date(),
    })
    .where(eq(outreachProspects.id, d.id))
    .returning();

  return NextResponse.json({ prospect: updated, deliveryNote });
}
