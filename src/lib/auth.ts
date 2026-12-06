import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { EmployeePermissions, isIpAllowedByCidrs } from "./rbac";
import { getUserSecurityContext, logDataAuditEvent } from "./rbac-server";
import { TransportMode } from "./setup-state";

export const SESSION_COOKIE_NAME = "bms_session";
export const SESSION_TTL_SECONDS = 8 * 60 * 60;
export const PENDING_2FA_TTL_SECONDS = 5 * 60;

export interface SessionUser {
  id: number;
  username: string;
  displayName: string;
  role: "admin" | "employee";
  isPrimaryAdmin?: boolean;
  sessionVersion?: number;
  loginIp?: string;
  loginAt?: string;
  groupName?: string | null;
  permissions?: EmployeePermissions;
}

export interface Pending2faPayload {
  userId: number;
  username: string;
  displayName: string;
  role: "admin" | "employee";
  isPrimaryAdmin: boolean;
  mode: "verify" | "enroll";
  method: "totp" | "email";
  gps: {
    latitude: number | null;
    longitude: number | null;
    accuracy: number | null;
    gpsSource: "browser_gps" | "http_lan_fallback";
  };
  ipAddress: string;
  userAgent: string;
}

const DEV_FALLBACK_SECRET =
  "bms-local-dev-secret-change-in-production-min-32-chars";

function getSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret && secret !== DEV_FALLBACK_SECRET && secret.length >= 32) {
    return new TextEncoder().encode(secret);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "JWT_SECRET must be set to a unique >= 32 character secret in production."
    );
  }
  return new TextEncoder().encode(secret || DEV_FALLBACK_SECRET);
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({
    purpose: "session",
    sub: String(user.id),
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    isPrimaryAdmin: Boolean(user.isPrimaryAdmin),
    sv: user.sessionVersion ?? 1,
    ip: user.loginIp || "",
    loginAt: user.loginAt || new Date().toISOString(),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (payload.purpose && payload.purpose !== "session") return null;
    const id = Number(payload.sub);
    if (!Number.isInteger(id) || id <= 0) return null;
    const role =
      payload.role === "admin"
        ? "admin"
        : payload.role === "employee"
        ? "employee"
        : null;
    if (!role || typeof payload.username !== "string") return null;

    return {
      id,
      username: payload.username,
      displayName:
        typeof payload.displayName === "string"
          ? payload.displayName
          : payload.username,
      role,
      isPrimaryAdmin: Boolean(payload.isPrimaryAdmin),
      sessionVersion:
        typeof payload.sv === "number" && Number.isInteger(payload.sv)
          ? payload.sv
          : 1,
      loginIp: typeof payload.ip === "string" ? payload.ip : undefined,
      loginAt:
        typeof payload.loginAt === "string"
          ? payload.loginAt
          : typeof payload.iat === "number"
          ? new Date(payload.iat * 1000).toISOString()
          : undefined,
    };
  } catch {
    return null;
  }
}

export async function signPending2faToken(
  data: Pending2faPayload
): Promise<string> {
  return new SignJWT({
    purpose: "2fa_pending",
    data,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${PENDING_2FA_TTL_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifyPending2faToken(
  token: string
): Promise<Pending2faPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (payload.purpose !== "2fa_pending" || !payload.data) return null;
    return payload.data as Pending2faPayload;
  } catch {
    return null;
  }
}

export async function extractClientIpFromServerHeaders(): Promise<string> {
  const hdrs = await headers();
  const xff = hdrs.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = hdrs.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export async function getServerSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const parsed = await verifySessionToken(token);
  if (!parsed) return null;

  try {
    const ctx = await getUserSecurityContext(parsed.id, parsed.role);
    if (!ctx || !ctx.isActive) return null;
    if ((parsed.sessionVersion ?? 1) !== ctx.sessionVersion) return null;
    const clientIp = await extractClientIpFromServerHeaders();
    if (
      parsed.role === "employee" &&
      ctx.permissions.bindSessionToIp &&
      parsed.loginIp &&
      parsed.loginIp !== clientIp
    ) {
      return null;
    }
    if (
      parsed.role === "employee" &&
      !isIpAllowedByCidrs(clientIp, ctx.permissions.allowedCidrs)
    ) {
      return null;
    }
    return {
      ...parsed,
      groupName: ctx.groupName,
      permissions: ctx.permissions,
    };
  } catch {
    return parsed;
  }
}

export async function requireAuth(): Promise<
  { user: SessionUser; error: null } | { user: null; error: NextResponse }
> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return {
      user: null,
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const parsed = await verifySessionToken(token);
  if (!parsed) {
    return {
      user: null,
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const clientIp = await extractClientIpFromServerHeaders();
  const ctx = await getUserSecurityContext(parsed.id, parsed.role);
  if (!ctx || !ctx.isActive || (parsed.sessionVersion ?? 1) !== ctx.sessionVersion) {
    return {
      user: null,
      error: NextResponse.json(
        { error: "Session revoked or inactive. Please sign in again." },
        { status: 401 }
      ),
    };
  }

  if (
    parsed.role === "employee" &&
    !isIpAllowedByCidrs(clientIp, ctx.permissions.allowedCidrs)
  ) {
    await logDataAuditEvent({
      userId: parsed.id,
      username: parsed.username,
      eventType: "ip_blocked",
      detail: `Denied API IP ${clientIp}`,
      ipAddress: clientIp,
    });
    return {
      user: null,
      error: NextResponse.json(
        { error: "Access denied: IP outside allowed company network." },
        { status: 403 }
      ),
    };
  }

  if (
    parsed.role === "employee" &&
    ctx.permissions.bindSessionToIp &&
    parsed.loginIp &&
    parsed.loginIp !== clientIp
  ) {
    await logDataAuditEvent({
      userId: parsed.id,
      username: parsed.username,
      eventType: "ip_blocked",
      detail: `Session IP mismatch (${parsed.loginIp} -> ${clientIp})`,
      ipAddress: clientIp,
    });
    return {
      user: null,
      error: NextResponse.json(
        { error: "Session locked to login IP. Please sign in again." },
        { status: 401 }
      ),
    };
  }

  return {
    user: {
      ...parsed,
      groupName: ctx.groupName,
      permissions: ctx.permissions,
    },
    error: null,
  };
}

export async function requireAdmin(): Promise<
  { user: SessionUser; error: null } | { user: null; error: NextResponse }
> {
  const auth = await requireAuth();
  if (auth.error) return auth;
  if (auth.user.role !== "admin") {
    return {
      user: null,
      error: NextResponse.json(
        { error: "Forbidden: admin only" },
        { status: 403 }
      ),
    };
  }
  return auth;
}

export function extractClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export function isCookieSecure(
  transportMode: TransportMode,
  request: Request
): boolean {
  if (transportMode === "https") return true;
  if (transportMode === "http") return false;
  return (
    request.url.startsWith("https://") ||
    request.headers.get("x-forwarded-proto") === "https"
  );
}
