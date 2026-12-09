import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { outreachMailboxes } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import { getTodayDateString } from "@/lib/dates";
import {
  EMAIL_PROVIDER_PRESETS,
  inferProviderFromEmail,
  resolveEmailServerConfig,
  type EmailProviderId,
} from "@/lib/email-providers";
import { checkSenderDomainHealth, type DomainMailHealth } from "@/lib/email-dns";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import {
  syncUserMailboxReplies,
  verifyMailboxConnection,
} from "@/lib/outreach-mail";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const providerEnum = z.enum([
  "gmail",
  "outlook",
  "m365",
  "zoho",
  "yahoo",
  "icloud",
  "custom",
]);

const connectSchema = z.object({
  action: z.enum(["test", "connect"]).default("connect"),
  provider: providerEnum.optional(),
  email: z.string().trim().email().max(255),
  fromName: z.string().trim().max(120).optional(),
  label: z.string().trim().max(80).optional(),
  username: z.string().trim().max(255).optional(),
  password: z.string().min(1).max(500),
  smtpHost: z.string().trim().max(255).optional(),
  smtpPort: z.coerce.number().int().min(1).max(65535).optional(),
  smtpSecure: z.boolean().optional(),
  imapHost: z.string().trim().max(255).optional(),
  imapPort: z.coerce.number().int().min(1).max(65535).optional(),
  imapSecure: z.boolean().optional(),
  dailyLimit: z.coerce.number().int().min(1).max(500).default(30),
  isDefault: z.boolean().optional(),
});

const patchSchema = z.object({
  id: z.coerce.number().int().positive(),
  status: z.enum(["connected", "paused"]).optional(),
  dailyLimit: z.coerce.number().int().min(1).max(500).optional(),
  isDefault: z.boolean().optional(),
});

function sanitizeMailbox(row: typeof outreachMailboxes.$inferSelect) {
  const today = getTodayDateString();
  return {
    id: row.id,
    label: row.label,
    provider: row.provider,
    email: row.email,
    fromName: row.fromName,
    smtpHost: row.smtpHost,
    smtpPort: row.smtpPort,
    imapHost: row.imapHost,
    imapPort: row.imapPort,
    dailyLimit: row.dailyLimit,
    sentToday: row.sentDate === today ? row.sentToday : 0,
    status: row.status,
    lastError: row.lastError,
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
    isDefault: row.isDefault,
  };
}

export async function GET(request: Request) {
  const auth = await requireModuleApi("canViewOutreach");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const rows = await db
    .select()
    .from(outreachMailboxes)
    .where(eq(outreachMailboxes.userId, auth.user.id))
    .orderBy(desc(outreachMailboxes.isDefault), desc(outreachMailboxes.id));

  const includeDns = new URL(request.url).searchParams.get("dns") === "1";
  let domainHealth: Record<string, DomainMailHealth> | undefined;
  if (includeDns && rows.length > 0) {
    domainHealth = {};
    const uniqueEmails = Array.from(new Set(rows.map((r) => r.email)));
    const checks = await Promise.all(
      uniqueEmails.map(async (em) => ({ em, res: await checkSenderDomainHealth(em) }))
    );
    const byEmail = new Map(checks.map((c) => [c.em, c.res]));
    for (const r of rows) {
      const h = byEmail.get(r.email);
      if (h) domainHealth[String(r.id)] = h;
    }
  }

  return NextResponse.json({
    mailboxes: rows.map(sanitizeMailbox),
    ...(domainHealth ? { domainHealth } : {}),
  });
}

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewOutreach");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`outreach-mailbox:${auth.user.id}`, 20, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  if (
    typeof body === "object" &&
    body !== null &&
    (body as { action?: string }).action === "sync"
  ) {
    const result = await syncUserMailboxReplies(auth.user.id);
    const rows = await db
      .select()
      .from(outreachMailboxes)
      .where(eq(outreachMailboxes.userId, auth.user.id))
      .orderBy(desc(outreachMailboxes.isDefault), desc(outreachMailboxes.id));
    return NextResponse.json({
      ...result,
      mailboxes: rows.map(sanitizeMailbox),
    });
  }

  const parsed = connectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Check email, password, and ports." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const provider: EmailProviderId = d.provider ?? inferProviderFromEmail(d.email);
  const srv = resolveEmailServerConfig(provider, d.email, {
    smtpHost: d.smtpHost,
    smtpPort: d.smtpPort,
    smtpSecure: d.smtpSecure,
    imapHost: d.imapHost,
    imapPort: d.imapPort,
    imapSecure: d.imapSecure,
  });

  if (!srv.smtpHost || !srv.imapHost) {
    return NextResponse.json(
      { error: "Enter Send & Inbox server hosts." },
      { status: 400 }
    );
  }

  const loginUser = d.username?.trim() || d.email;
  const check = await verifyMailboxConnection({
    ...srv,
    username: loginUser,
    password: d.password,
  });

  if (d.action === "test") {
    return NextResponse.json({ test: check, server: srv });
  }

  if (!check.smtpOk && !check.imapOk) {
    return NextResponse.json(
      {
        error: check.smtpError || check.imapError || "Could not connect to mailbox.",
        test: check,
      },
      { status: 400 }
    );
  }

  if (!check.smtpOk) {
    return NextResponse.json(
      {
        error: `Outbox login failed: ${check.smtpError || "Check credentials"}`,
        test: check,
      },
      { status: 400 }
    );
  }

  const existing = await db
    .select({ id: outreachMailboxes.id })
    .from(outreachMailboxes)
    .where(eq(outreachMailboxes.userId, auth.user.id));

  const shouldDefault = d.isDefault ?? existing.length === 0;
  if (shouldDefault && existing.length > 0) {
    await db
      .update(outreachMailboxes)
      .set({ isDefault: false })
      .where(eq(outreachMailboxes.userId, auth.user.id));
  }

  const encryptedPassword = encryptSecret(d.password);
  if (!encryptedPassword) {
    return NextResponse.json({ error: "Password required" }, { status: 400 });
  }

  const presetLabel = EMAIL_PROVIDER_PRESETS[provider]?.label ?? "Custom";
  const [created] = await db
    .insert(outreachMailboxes)
    .values({
      userId: auth.user.id,
      label: d.label?.trim() || `${presetLabel} · ${d.email}`,
      provider,
      email: d.email,
      fromName: d.fromName?.trim() || auth.user.displayName,
      smtpHost: srv.smtpHost,
      smtpPort: srv.smtpPort,
      smtpSecure: srv.smtpSecure,
      imapHost: srv.imapHost,
      imapPort: srv.imapPort,
      imapSecure: srv.imapSecure,
      username: loginUser,
      encryptedPassword,
      dailyLimit: d.dailyLimit,
      status: "connected",
      lastError: check.imapOk ? null : check.imapError,
      isDefault: shouldDefault,
    })
    .returning();

  return NextResponse.json(
    { mailbox: sanitizeMailbox(created), test: check },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  const auth = await requireModuleApi("canViewOutreach");
  if (auth.error) return auth.error;

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update" }, { status: 400 });
  }

  const d = parsed.data;
  if (d.isDefault) {
    await db
      .update(outreachMailboxes)
      .set({ isDefault: false })
      .where(eq(outreachMailboxes.userId, auth.user.id));
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (d.status !== undefined) updates.status = d.status;
  if (d.dailyLimit !== undefined) updates.dailyLimit = d.dailyLimit;
  if (d.isDefault !== undefined) updates.isDefault = d.isDefault;

  const [updated] = await db
    .update(outreachMailboxes)
    .set(updates)
    .where(
      and(
        eq(outreachMailboxes.id, d.id),
        eq(outreachMailboxes.userId, auth.user.id)
      )
    )
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Mailbox not found" }, { status: 404 });
  }

  return NextResponse.json({ mailbox: sanitizeMailbox(updated) });
}

export async function DELETE(request: Request) {
  const auth = await requireModuleApi("canViewOutreach");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const { searchParams } = new URL(request.url);
  const id = Number(searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid mailbox ID" }, { status: 400 });
  }

  const [deleted] = await db
    .delete(outreachMailboxes)
    .where(
      and(
        eq(outreachMailboxes.id, id),
        eq(outreachMailboxes.userId, auth.user.id)
      )
    )
    .returning({ id: outreachMailboxes.id });

  if (!deleted) {
    return NextResponse.json({ error: "Mailbox not found" }, { status: 404 });
  }

  return NextResponse.json({ deletedId: deleted.id });
}
