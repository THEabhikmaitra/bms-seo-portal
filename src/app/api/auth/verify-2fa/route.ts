import { NextResponse } from "next/server";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { emailOtpChallenges, loginLogs, users } from "@/db/schema";
import {
  extractClientIp,
  isCookieSecure,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifyPending2faToken,
} from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { isIpAllowedByCidrs } from "@/lib/rbac";
import { getUserSecurityContext, logDataAuditEvent } from "@/lib/rbac-server";
import { getSystemSettings } from "@/lib/setup-state";
import {
  consumeBackupCode,
  generateBackupCodes,
  hashToken,
  verifyTotpCode,
} from "@/lib/two-factor";

const verifySchema = z.object({
  pendingToken: z.string().min(10),
  code: z.string().trim().min(4).max(24),
});

export async function POST(request: Request) {
  const ipAddress = extractClientIp(request);
  const ipLimit = consumeRateLimit(`verify-2fa:${ipAddress}`, 12, 5 * 60_000);
  if (!ipLimit.allowed) {
    return rateLimitResponse(
      ipLimit,
      "Too many verification attempts. Please try again later."
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Verification code is required" },
      { status: 400 }
    );
  }

  const pending = await verifyPending2faToken(parsed.data.pendingToken);
  if (!pending) {
    return NextResponse.json(
      { error: "2FA session expired. Please sign in again." },
      { status: 401 }
    );
  }

  const { settings } = await getSystemSettings();
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, pending.userId))
    .limit(1);

  if (!user || !user.isActive) {
    return NextResponse.json({ error: "Account unavailable" }, { status: 401 });
  }

  const inputCode = parsed.data.code.trim();
  let verified = false;
  let newBackupCodes: string[] | undefined;

  if (pending.method === "email") {
    const [challenge] = await db
      .select()
      .from(emailOtpChallenges)
      .where(
        and(
          eq(emailOtpChallenges.userId, user.id),
          isNull(emailOtpChallenges.consumedAt),
          gt(emailOtpChallenges.expiresAt, new Date())
        )
      )
      .orderBy(desc(emailOtpChallenges.createdAt))
      .limit(1);

    if (challenge && challenge.codeHash === hashToken(inputCode)) {
      verified = true;
      await db
        .update(emailOtpChallenges)
        .set({ consumedAt: new Date() })
        .where(eq(emailOtpChallenges.id, challenge.id));
    }
  } else {
    const decryptedTotpSecret = decryptSecret(user.totpSecret);
    if (decryptedTotpSecret && verifyTotpCode(decryptedTotpSecret, inputCode)) {
      verified = true;
      if (pending.mode === "enroll") {
        const codes = generateBackupCodes(8);
        newBackupCodes = codes.plainCodes;
        await db
          .update(users)
          .set({
            twoFactorEnabled: true,
            twoFactorMethod: "totp",
            backupCodes: codes.hashedCodes,
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id));
      }
    } else if (pending.mode === "verify") {
      const backupRes = consumeBackupCode(user.backupCodes, inputCode);
      if (backupRes.valid) {
        verified = true;
        await db
          .update(users)
          .set({
            backupCodes: backupRes.remainingHashes,
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id));
      }
    }
  }

  if (!verified) {
    await db.insert(loginLogs).values({
      userId: user.id,
      username: user.username,
      latitude: pending.gps.latitude,
      longitude: pending.gps.longitude,
      accuracy: pending.gps.accuracy,
      gpsSource: pending.gps.gpsSource,
      ipAddress: pending.ipAddress,
      userAgent: pending.userAgent,
      status: "invalid_2fa",
    });
    return NextResponse.json(
      { error: "Invalid verification code." },
      { status: 401 }
    );
  }

  await db.insert(loginLogs).values({
    userId: user.id,
    username: user.username,
    latitude: pending.gps.latitude,
    longitude: pending.gps.longitude,
    accuracy: pending.gps.accuracy,
    gpsSource: pending.gps.gpsSource,
    ipAddress: pending.ipAddress,
    userAgent: pending.userAgent,
    status: "success",
  });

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
      detail: `Blocked 2FA login from IP ${ipAddress}`,
      ipAddress,
    });
    return NextResponse.json(
      { error: "Login blocked: your IP is outside allowed company network." },
      { status: 403 }
    );
  }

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
  const response = NextResponse.json({
    user: sessionUser,
    ...(newBackupCodes ? { newBackupCodes } : {}),
  });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isCookieSecure(settings?.transportMode ?? "http", request),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });

  return response;
}
