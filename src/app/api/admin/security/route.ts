import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { systemSettings, users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { generateCaddyfileContent, upsertEnvFile } from "@/lib/env-writer";
import {
  getLanHttpsShareUrls,
  getLanShareUrls,
  normalizeShareOrigin,
  resolveShareBaseUrl,
} from "@/lib/network";
import { getSystemSettings } from "@/lib/setup-state";
import {
  buildOtpAuthUri,
  generateBackupCodes,
  generateTotpQrSvg,
  generateTotpSecret,
  testSmtpConnection,
  verifyTotpCode,
} from "@/lib/two-factor";

const updateSettingsSchema = z.object({
  transportMode: z.enum(["http", "https"]).optional(),
  publicOrigin: z.string().trim().max(255).nullable().optional(),
  twoFactorPolicy: z
    .enum(["off", "admin_only", "selected", "all_users"])
    .optional(),
  defaultTwoFactorMethod: z.enum(["totp", "email"]).optional(),
  smtpHost: z.string().trim().max(255).nullable().optional(),
  smtpPort: z.coerce.number().int().min(1).max(65535).nullable().optional(),
  smtpSecure: z.boolean().optional(),
  smtpUser: z.string().trim().max(255).nullable().optional(),
  smtpPass: z.string().max(255).nullable().optional(),
  smtpFrom: z.string().trim().max(255).nullable().optional(),
});

const securityActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("begin_totp_enroll") }),
  z.object({
    action: z.literal("confirm_totp_enroll"),
    code: z.string().trim().min(6).max(8),
  }),
  z.object({ action: z.literal("disable_self_2fa") }),
  z.object({ action: z.literal("regenerate_backup_codes") }),
  z.object({
    action: z.literal("change_own_password"),
    currentPassword: z.string().min(1),
    newPassword: z.string().min(6).max(200),
  }),
  z.object({
    action: z.literal("test_smtp"),
    smtpHost: z.string().trim().min(1),
    smtpPort: z.coerce.number().int().min(1).max(65535).default(587),
    smtpSecure: z.boolean().default(false),
    smtpUser: z.string().trim().optional().nullable(),
    smtpPass: z.string().optional().nullable(),
    smtpFrom: z.string().trim().min(1),
  }),
]);

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const [{ settings }, [me], [primaryAdmin]] = await Promise.all([
    getSystemSettings(),
    db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        email: users.email,
        isPrimaryAdmin: users.isPrimaryAdmin,
        twoFactorEnabled: users.twoFactorEnabled,
        twoFactorMethod: users.twoFactorMethod,
        hasTotpSecret: users.totpSecret,
      })
      .from(users)
      .where(eq(users.id, auth.user.id))
      .limit(1),
    db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        twoFactorEnabled: users.twoFactorEnabled,
      })
      .from(users)
      .where(eq(users.isPrimaryAdmin, true))
      .limit(1),
  ]);

  const lanUrls = getLanShareUrls();
  const lanHttpsUrls = getLanHttpsShareUrls();
  const caCertAvailable = fs.existsSync(
    path.join(process.cwd(), ".bms-certs", "bms-root-ca.crt")
  );
  const publicShareOrigin = normalizeShareOrigin(settings?.publicOrigin);
  const recommendedShareOrigin = resolveShareBaseUrl({
    publicOrigin: settings?.publicOrigin,
    lanUrls,
  });

  return NextResponse.json({
    settings: settings
      ? {
          ...settings,
          smtpPass: settings.smtpPass ? "••••••••" : null,
          hasSmtpPass: Boolean(settings.smtpPass),
        }
      : null,
    me: me
      ? {
          id: me.id,
          username: me.username,
          displayName: me.displayName,
          email: me.email,
          isPrimaryAdmin: me.isPrimaryAdmin,
          twoFactorEnabled: me.twoFactorEnabled,
          twoFactorMethod: me.twoFactorMethod,
          hasTotpSecret: Boolean(me.hasTotpSecret),
        }
      : null,
    primaryAdmin: primaryAdmin || null,
    caddyfile: generateCaddyfileContent(settings?.publicOrigin),
    lanUrls,
    lanHttpsUrls,
    caCertAvailable,
    publicShareOrigin,
    recommendedShareOrigin,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid settings", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const updates: Record<string, unknown> = { updatedAt: new Date() };

  if (data.transportMode !== undefined) updates.transportMode = data.transportMode;
  if (data.publicOrigin !== undefined)
    updates.publicOrigin = data.publicOrigin?.trim() || null;
  if (data.twoFactorPolicy !== undefined)
    updates.twoFactorPolicy = data.twoFactorPolicy;
  if (data.defaultTwoFactorMethod !== undefined)
    updates.defaultTwoFactorMethod = data.defaultTwoFactorMethod;
  if (data.smtpHost !== undefined)
    updates.smtpHost = data.smtpHost?.trim() || null;
  if (data.smtpPort !== undefined) updates.smtpPort = data.smtpPort;
  if (data.smtpSecure !== undefined) updates.smtpSecure = data.smtpSecure;
  if (data.smtpUser !== undefined)
    updates.smtpUser = data.smtpUser?.trim() || null;
  if (data.smtpPass !== undefined && data.smtpPass !== "••••••••") {
    updates.smtpPass = data.smtpPass ? encryptSecret(data.smtpPass) : null;
  }
  if (data.smtpFrom !== undefined)
    updates.smtpFrom = data.smtpFrom?.trim() || null;

  await db
    .update(systemSettings)
    .set(updates)
    .where(eq(systemSettings.id, 1));

  if (data.transportMode !== undefined) {
    await upsertEnvFile({ BMS_TRANSPORT_MODE: data.transportMode }).catch(
      () => {}
    );
  }

  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = securityActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid action payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const payload = parsed.data;

  if (payload.action === "begin_totp_enroll") {
    const secret = generateTotpSecret();
    await db
      .update(users)
      .set({ totpSecret: encryptSecret(secret), updatedAt: new Date() })
      .where(eq(users.id, auth.user.id));

    const qrSvg = await generateTotpQrSvg(
      buildOtpAuthUri(auth.user.username, secret)
    );
    return NextResponse.json({ qrSvg, secret });
  }

  if (payload.action === "confirm_totp_enroll") {
    const [me] = await db
      .select({ id: users.id, totpSecret: users.totpSecret })
      .from(users)
      .where(eq(users.id, auth.user.id))
      .limit(1);

    const decryptedTotpSecret = decryptSecret(me?.totpSecret);
    if (!decryptedTotpSecret || !verifyTotpCode(decryptedTotpSecret, payload.code)) {
      return NextResponse.json(
        { error: "Invalid 6-digit TOTP code" },
        { status: 400 }
      );
    }

    const codes = generateBackupCodes(8);
    await db
      .update(users)
      .set({
        twoFactorEnabled: true,
        twoFactorMethod: "totp",
        backupCodes: codes.hashedCodes,
        updatedAt: new Date(),
      })
      .where(eq(users.id, auth.user.id));

    return NextResponse.json({ ok: true, backupCodes: codes.plainCodes });
  }

  if (payload.action === "disable_self_2fa") {
    const { settings } = await getSystemSettings();
    if (
      settings?.twoFactorPolicy === "all_users" ||
      settings?.twoFactorPolicy === "admin_only"
    ) {
      return NextResponse.json(
        {
          error:
            "Cannot disable self 2FA while Org 2FA policy enforces it on Admins. Change policy first.",
        },
        { status: 400 }
      );
    }

    await db
      .update(users)
      .set({
        twoFactorEnabled: false,
        totpSecret: null,
        backupCodes: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, auth.user.id));

    return NextResponse.json({ ok: true });
  }

  if (payload.action === "regenerate_backup_codes") {
    const codes = generateBackupCodes(8);
    await db
      .update(users)
      .set({ backupCodes: codes.hashedCodes, updatedAt: new Date() })
      .where(eq(users.id, auth.user.id));
    return NextResponse.json({ backupCodes: codes.plainCodes });
  }

  if (payload.action === "change_own_password") {
    const [me] = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, auth.user.id))
      .limit(1);

    if (!me) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const matches = await bcrypt.compare(payload.currentPassword, me.passwordHash);
    if (!matches) {
      return NextResponse.json(
        { error: "Current password is incorrect" },
        { status: 400 }
      );
    }

    const nextHash = await bcrypt.hash(payload.newPassword, 10);
    await db
      .update(users)
      .set({ passwordHash: nextHash, updatedAt: new Date() })
      .where(eq(users.id, auth.user.id));

    return NextResponse.json({ ok: true });
  }

  if (payload.action === "test_smtp") {
    const { settings } = await getSystemSettings();
    const passToUse =
      payload.smtpPass && payload.smtpPass !== "••••••••"
        ? payload.smtpPass
        : decryptSecret(settings?.smtpPass) || undefined;

    try {
      await testSmtpConnection({
        host: payload.smtpHost,
        port: payload.smtpPort,
        secure: payload.smtpSecure,
        user: payload.smtpUser,
        pass: passToUse,
        from: payload.smtpFrom,
      });
      return NextResponse.json({ ok: true });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error ? err.message : "SMTP connection failed",
        },
        { status: 400 }
      );
    }
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
