import crypto from "node:crypto";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { emailOtpChallenges, loginLogs, users } from "@/db/schema";
import {
  extractClientIp,
  isCookieSecure,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signPending2faToken,
  signSessionToken,
} from "@/lib/auth";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { isIpAllowedByCidrs } from "@/lib/rbac";
import {
  ensureRbacReady,
  getUserSecurityContext,
  logDataAuditEvent,
} from "@/lib/rbac-server";
import { getSystemSettings } from "@/lib/setup-state";
import {
  buildOtpAuthUri,
  generateTotpQrSvg,
  generateTotpSecret,
  hashToken,
  sendEmailOtp,
} from "@/lib/two-factor";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Username is required").max(64),
  password: z.string().min(1, "Password is required").max(200),
  gps: z
    .object({
      latitude: z.number().finite().min(-90).max(90).nullable(),
      longitude: z.number().finite().min(-180).max(180).nullable(),
      accuracy: z.number().finite().min(0).nullable(),
      gpsSource: z
        .enum(["browser_gps", "http_lan_fallback"])
        .default("browser_gps"),
    })
    .nullable()
    .optional(),
});

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, 2);
  return `${prefix}***@${domain}`;
}

export async function POST(request: Request) {
  const { dbConnected, settings } = await getSystemSettings();
  if (!dbConnected || !settings || !settings.setupCompleted) {
    return NextResponse.json(
      { error: "Initial setup is not completed. Open /setup first." },
      { status: 409 }
    );
  }

  await ensureRbacReady();

  const ipAddress = extractClientIp(request);
  const userAgent = (request.headers.get("user-agent") || "").slice(0, 300);

  const ipRate = consumeRateLimit(`login-ip:${ipAddress}`, 40, 5 * 60_000);
  if (!ipRate.allowed) {
    return rateLimitResponse(
      ipRate,
      "Too many login attempts from this network. Please wait before retrying."
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Username, password, and GPS payload are required." },
      { status: 400 }
    );
  }

  const { username, password, gps } = parsed.data;
  const normalizedUsername = username.toLowerCase();

  const accountRate = consumeRateLimit(
    `login-acct:${ipAddress}:${normalizedUsername}`,
    10,
    5 * 60_000
  );
  if (!accountRate.allowed) {
    return rateLimitResponse(
      accountRate,
      "Too many login attempts for this account. Please wait a few minutes."
    );
  }

  // Check GPS vs transportMode
  const hasBrowserGps =
    gps &&
    gps.gpsSource === "browser_gps" &&
    typeof gps.latitude === "number" &&
    typeof gps.longitude === "number" &&
    typeof gps.accuracy === "number";

  const isValidHttpFallback =
    settings.transportMode === "http" &&
    gps?.gpsSource === "http_lan_fallback";

  if (!hasBrowserGps && !isValidHttpFallback) {
    await db.insert(loginLogs).values({
      userId: null,
      username: normalizedUsername,
      latitude: null,
      longitude: null,
      accuracy: null,
      gpsSource: "missing",
      ipAddress,
      userAgent,
      status: "rejected_no_gps",
    });

    return NextResponse.json(
      {
        error:
          settings.transportMode === "https"
            ? "GPS location is mandatory in HTTPS mode. Enable location permission."
            : "Location capture required. Allow GPS or confirm LAN HTTP mode.",
      },
      { status: 400 }
    );
  }

  const resolvedGps = {
    latitude: hasBrowserGps ? gps!.latitude : null,
    longitude: hasBrowserGps ? gps!.longitude : null,
    accuracy: hasBrowserGps ? gps!.accuracy : null,
    gpsSource: hasBrowserGps
      ? ("browser_gps" as const)
      : ("http_lan_fallback" as const),
  };

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.username, normalizedUsername))
    .limit(1);

  if (!user || !user.isActive) {
    await db.insert(loginLogs).values({
      userId: user?.id ?? null,
      username: normalizedUsername,
      latitude: resolvedGps.latitude,
      longitude: resolvedGps.longitude,
      accuracy: resolvedGps.accuracy,
      gpsSource: resolvedGps.gpsSource,
      ipAddress,
      userAgent,
      status: user ? "rejected_inactive" : "invalid_credentials",
    });
    return NextResponse.json(
      { error: "Invalid username or password." },
      { status: 401 }
    );
  }

  const passwordValid = await bcrypt.compare(password, user.passwordHash);
  if (!passwordValid) {
    await db.insert(loginLogs).values({
      userId: user.id,
      username: user.username,
      latitude: resolvedGps.latitude,
      longitude: resolvedGps.longitude,
      accuracy: resolvedGps.accuracy,
      gpsSource: resolvedGps.gpsSource,
      ipAddress,
      userAgent,
      status: "invalid_credentials",
    });
    return NextResponse.json(
      { error: "Invalid username or password." },
      { status: 401 }
    );
  }

  const secCtx = await getUserSecurityContext(user.id, user.role);
  if (
    user.role === "employee" &&
    secCtx &&
    !isIpAllowedByCidrs(ipAddress, secCtx.permissions.allowedCidrs)
  ) {
    await logDataAuditEvent({
      userId: user.id,
      username: user.username,
      eventType: "ip_blocked",
      detail: `Blocked login from IP ${ipAddress}`,
      ipAddress,
    });
    return NextResponse.json(
      { error: "Login blocked: your IP is outside allowed company network." },
      { status: 403 }
    );
  }

  // Evaluate 2FA requirement
  const policyRequires2fa =
    settings.twoFactorPolicy === "all_users" ||
    (settings.twoFactorPolicy === "admin_only" && user.role === "admin");

  const userRequires2fa =
    user.twoFactorEnabled || (settings.twoFactorPolicy !== "off" && policyRequires2fa);

  if (userRequires2fa) {
    const canUseEmail = Boolean(
      settings.smtpHost && settings.smtpFrom && user.email
    );
    const chosenMethod: "totp" | "email" =
      (user.twoFactorMethod === "email" ||
        settings.defaultTwoFactorMethod === "email") &&
      canUseEmail
        ? "email"
        : "totp";

    if (chosenMethod === "email" && user.email) {
      const code = String(crypto.randomInt(100_000, 1_000_000));
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
      await db.insert(emailOtpChallenges).values({
        userId: user.id,
        codeHash: hashToken(code),
        expiresAt,
      });

      try {
        await sendEmailOtp(
          {
            host: settings.smtpHost!,
            port: settings.smtpPort || 587,
            secure: settings.smtpSecure,
            user: settings.smtpUser,
            pass: decryptSecret(settings.smtpPass),
            from: settings.smtpFrom!,
          },
          user.email,
          user.username,
          code
        );
      } catch {
        return NextResponse.json(
          { error: "Failed to deliver 2FA email OTP. Contact Admin." },
          { status: 500 }
        );
      }

      const pendingToken = await signPending2faToken({
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
        isPrimaryAdmin: user.isPrimaryAdmin,
        mode: "verify",
        method: "email",
        gps: resolvedGps,
        ipAddress,
        userAgent,
      });

      return NextResponse.json({
        requiresTwoFactor: true,
        mode: "verify",
        method: "email",
        maskedEmail: maskEmail(user.email),
        pendingToken,
      });
    }

    // TOTP path
    if (!user.twoFactorEnabled || !user.totpSecret) {
      const existingSecret = decryptSecret(user.totpSecret);
      const secret = existingSecret || generateTotpSecret();
      if (!existingSecret) {
        await db
          .update(users)
          .set({ totpSecret: encryptSecret(secret), updatedAt: new Date() })
          .where(eq(users.id, user.id));
      }
      const qrSvg = await generateTotpQrSvg(
        buildOtpAuthUri(user.username, secret)
      );
      const pendingToken = await signPending2faToken({
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
        isPrimaryAdmin: user.isPrimaryAdmin,
        mode: "enroll",
        method: "totp",
        gps: resolvedGps,
        ipAddress,
        userAgent,
      });

      return NextResponse.json({
        requiresTwoFactor: true,
        mode: "enroll",
        method: "totp",
        qrSvg,
        manualSecret: secret,
        pendingToken,
      });
    }

    const pendingToken = await signPending2faToken({
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      isPrimaryAdmin: user.isPrimaryAdmin,
      mode: "verify",
      method: "totp",
      gps: resolvedGps,
      ipAddress,
      userAgent,
    });

    return NextResponse.json({
      requiresTwoFactor: true,
      mode: "verify",
      method: "totp",
      pendingToken,
    });
  }

  // Direct login (no 2FA)
  await db.insert(loginLogs).values({
    userId: user.id,
    username: user.username,
    latitude: resolvedGps.latitude,
    longitude: resolvedGps.longitude,
    accuracy: resolvedGps.accuracy,
    gpsSource: resolvedGps.gpsSource,
    ipAddress,
    userAgent,
    status: "success",
  });

  const sessionUser = {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    isPrimaryAdmin: user.isPrimaryAdmin,
    sessionVersion: secCtx?.sessionVersion ?? user.sessionVersion ?? 1,
    loginIp: ipAddress,
  } as const;

  const token = await signSessionToken(sessionUser);
  const response = NextResponse.json({ user: sessionUser });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isCookieSecure(settings.transportMode, request),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });

  return response;
}
