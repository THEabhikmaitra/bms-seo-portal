import { and, eq } from "drizzle-orm";
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import PostalMime from "postal-mime";
import { db } from "@/db";
import { outreachMailboxes, outreachProspects } from "@/db/schema";
import { decryptSecret } from "./crypto";
import { getTodayDateString } from "./dates";

export interface MailboxAuthInput {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  username: string;
  password: string;
}

export interface MailboxVerifyResult {
  smtpOk: boolean;
  imapOk: boolean;
  smtpError: string | null;
  imapError: string | null;
}

function buildSmtpTransport(cfg: MailboxAuthInput) {
  return nodemailer.createTransport({
    host: cfg.smtpHost,
    port: cfg.smtpPort,
    secure: cfg.smtpSecure,
    auth: {
      user: cfg.username,
      pass: cfg.password,
    },
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 10_000,
  });
}

function buildImapClient(cfg: MailboxAuthInput) {
  return new ImapFlow({
    host: cfg.imapHost,
    port: cfg.imapPort,
    secure: cfg.imapSecure,
    auth: {
      user: cfg.username,
      pass: cfg.password,
    },
    logger: false,
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 10_000,
  });
}

export async function verifyMailboxConnection(
  cfg: MailboxAuthInput
): Promise<MailboxVerifyResult> {
  let smtpOk = false;
  let imapOk = false;
  let smtpError: string | null = null;
  let imapError: string | null = null;

  try {
    const transporter = buildSmtpTransport(cfg);
    await transporter.verify();
    smtpOk = true;
  } catch (err) {
    smtpError = err instanceof Error ? err.message.slice(0, 180) : "SMTP verify failed";
  }

  const client = buildImapClient(cfg);
  try {
    await client.connect();
    imapOk = true;
    await client.logout();
  } catch (err) {
    imapError = err instanceof Error ? err.message.slice(0, 180) : "IMAP login failed";
    try {
      client.close();
    } catch {
      // ignore close errors
    }
  }

  return { smtpOk, imapOk, smtpError, imapError };
}

export async function sendViaMailbox(
  mailboxId: number,
  userId: number,
  msg: {
    to: string;
    subject: string;
    text: string;
    inReplyTo?: string | null;
  }
): Promise<{ messageId: string | null; sentToday: number; dailyLimit: number }> {
  const [box] = await db
    .select()
    .from(outreachMailboxes)
    .where(and(eq(outreachMailboxes.id, mailboxId), eq(outreachMailboxes.userId, userId)))
    .limit(1);

  if (!box) {
    throw new Error("Selected mailbox not found.");
  }
  if (box.status === "paused") {
    throw new Error("Mailbox is paused.");
  }

  const today = getTodayDateString();
  const currentSent = box.sentDate === today ? box.sentToday : 0;
  if (currentSent >= box.dailyLimit) {
    throw new Error(`Daily send limit (${box.dailyLimit}) reached for ${box.email}.`);
  }

  const password = decryptSecret(box.encryptedPassword) ?? "";
  const transporter = buildSmtpTransport({
    smtpHost: box.smtpHost,
    smtpPort: box.smtpPort,
    smtpSecure: box.smtpSecure,
    imapHost: box.imapHost,
    imapPort: box.imapPort,
    imapSecure: box.imapSecure,
    username: box.username,
    password,
  });

  const info = await transporter.sendMail({
    from: box.fromName ? `"${box.fromName.replace(/"/g, "")}" <${box.email}>` : box.email,
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    inReplyTo: msg.inReplyTo || undefined,
    references: msg.inReplyTo || undefined,
  });

  const nextCount = currentSent + 1;
  await db
    .update(outreachMailboxes)
    .set({
      sentToday: nextCount,
      sentDate: today,
      status: "connected",
      lastError: null,
      updatedAt: new Date(),
    })
    .where(eq(outreachMailboxes.id, box.id));

  return {
    messageId: typeof info?.messageId === "string" ? info.messageId : null,
    sentToday: nextCount,
    dailyLimit: box.dailyLimit,
  };
}

async function extractReadableSnippet(rawSource: Buffer): Promise<string> {
  try {
    const parsed = await PostalMime.parse(rawSource);
    const raw =
      parsed.text?.trim() ||
      (parsed.html ? parsed.html.replace(/<[^>]+>/g, " ") : "");
    // Trim common quoted reply lines cleanly so thread stays concise
    const lines = raw.split(/\r?\n/);
    const kept: string[] = [];
    for (const line of lines) {
      if (/^On .+ wrote:\s*$/i.test(line.trim())) break;
      if (line.trim().startsWith(">")) continue;
      kept.push(line);
    }
    const cleaned = kept.join(" ").replace(/\s+/g, " ").trim();
    return cleaned.slice(0, 420) || "Reply received.";
  } catch {
    return "Reply received.";
  }
}

export async function syncUserMailboxReplies(userId: number): Promise<{
  checkedMailboxes: number;
  matchedReplies: number;
  errors: string[];
}> {
  const boxes = await db
    .select()
    .from(outreachMailboxes)
    .where(eq(outreachMailboxes.userId, userId));

  if (boxes.length === 0) {
    return { checkedMailboxes: 0, matchedReplies: 0, errors: [] };
  }

  const prospects = await db.select().from(outreachProspects);
  const emailMap = new Map<string, (typeof prospects)[number]>();
  const msgIdMap = new Map<string, (typeof prospects)[number]>();

  for (const p of prospects) {
    emailMap.set(p.contactEmail.trim().toLowerCase(), p);
    if (p.smtpMessageId) {
      msgIdMap.set(p.smtpMessageId.trim().toLowerCase(), p);
    }
  }

  let matchedReplies = 0;
  const errors: string[] = [];

  for (const box of boxes) {
    if (box.status === "paused") continue;
    const password = decryptSecret(box.encryptedPassword) ?? "";
    const client = buildImapClient({
      smtpHost: box.smtpHost,
      smtpPort: box.smtpPort,
      smtpSecure: box.smtpSecure,
      imapHost: box.imapHost,
      imapPort: box.imapPort,
      imapSecure: box.imapSecure,
      username: box.username,
      password,
    });

    try {
      await client.connect();
      const lock = await client.getMailboxLock("INBOX");
      try {
        const since = new Date(Date.now() - 14 * 86_400_000);
        const uids = await client.search({ since }, { uid: true });
        const recentUids = Array.isArray(uids) ? uids.slice(-30) : [];

        if (recentUids.length > 0) {
          for await (const msg of client.fetch(
            recentUids,
            { envelope: true, source: true },
            { uid: true }
          )) {
            const fromAddr = msg.envelope?.from?.[0]?.address?.trim().toLowerCase() || "";
            const inReplyTo = msg.envelope?.inReplyTo?.trim().toLowerCase() || "";

            const prospect =
              (inReplyTo ? msgIdMap.get(inReplyTo) : undefined) ||
              (fromAddr ? emailMap.get(fromAddr) : undefined);

            if (!prospect) continue;

            const snippet = msg.source
              ? await extractReadableSnippet(msg.source)
              : msg.envelope?.subject || "Reply received";
            const msgDate = msg.envelope?.date
              ? new Date(msg.envelope.date).toLocaleString()
              : "Synced";
            const existingThread = Array.isArray(prospect.thread) ? prospect.thread : [];
            const alreadyRecorded = existingThread.some(
              (entry) => entry.sender === "prospect" && entry.text === snippet
            );
            if (alreadyRecorded) continue;

            const updatedThread = [
              ...existingThread,
              {
                sender: "prospect" as const,
                at: msgDate,
                text: snippet,
              },
            ];

            await db
              .update(outreachProspects)
              .set({
                stage: prospect.stage === "placed" ? "placed" : "replied",
                thread: updatedThread,
                updatedAt: new Date(),
              })
              .where(eq(outreachProspects.id, prospect.id));

            matchedReplies += 1;
          }
        }
      } finally {
        lock.release();
      }
      await client.logout();
      await db
        .update(outreachMailboxes)
        .set({
          status: "connected",
          lastError: null,
          lastSyncedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(outreachMailboxes.id, box.id));
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 180) : "Sync failed";
      errors.push(`${box.email}: ${msg}`);
      await db
        .update(outreachMailboxes)
        .set({
          status: "error",
          lastError: msg,
          updatedAt: new Date(),
        })
        .where(eq(outreachMailboxes.id, box.id));
      try {
        client.close();
      } catch {
        // ignore close errors
      }
    }
  }

  return { checkedMailboxes: boxes.length, matchedReplies, errors };
}
