import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const SESSION_COOKIE_NAME = "bms_session";
export const SESSION_TTL_SECONDS = 8 * 60 * 60;

export interface SessionUser {
  id: number;
  username: string;
  displayName: string;
  role: "admin" | "employee";
}

function getSecretKey(): Uint8Array {
  const secret =
    process.env.JWT_SECRET ||
    "bms-local-dev-secret-change-in-production-min-32-chars";
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({
    sub: String(user.id),
    username: user.username,
    displayName: user.displayName,
    role: user.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    const id = Number(payload.sub);
    if (!Number.isInteger(id) || id <= 0) return null;
    const role = payload.role === "admin" ? "admin" : payload.role === "employee" ? "employee" : null;
    if (!role || typeof payload.username !== "string") return null;

    return {
      id,
      username: payload.username,
      displayName: typeof payload.displayName === "string" ? payload.displayName : payload.username,
      role,
    };
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function requireAuth(): Promise<
  { user: SessionUser; error: null } | { user: null; error: NextResponse }
> {
  const user = await getServerSession();
  if (!user) {
    return {
      user: null,
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  return { user, error: null };
}

export async function requireAdmin(): Promise<
  { user: SessionUser; error: null } | { user: null; error: NextResponse }
> {
  const auth = await requireAuth();
  if (auth.error) return auth;
  if (auth.user.role !== "admin") {
    return {
      user: null,
      error: NextResponse.json({ error: "Forbidden: admin only" }, { status: 403 }),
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
