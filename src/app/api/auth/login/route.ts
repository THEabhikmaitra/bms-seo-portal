import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { loginLogs, users } from "@/db/schema";
import { ensureSeeded } from "@/db/seed";
import {
  extractClientIp,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionToken,
} from "@/lib/auth";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Username is required").max(64),
  password: z.string().min(1, "Password is required").max(200),
  gps: z
    .object({
      latitude: z.number().finite().min(-90).max(90),
      longitude: z.number().finite().min(-180).max(180),
      accuracy: z.number().finite().min(0),
    })
    .nullable()
    .optional(),
});

export async function POST(request: Request) {
  await ensureSeeded();

  const ipAddress = extractClientIp(request);
  const userAgent = (request.headers.get("user-agent") || "").slice(0, 300);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Username, password, and valid GPS coordinates are required." },
      { status: 400 }
    );
  }

  const { username, password, gps } = parsed.data;

  // Mandatory Geolocation enforcement on backend
  if (
    !gps ||
    typeof gps.latitude !== "number" ||
    typeof gps.longitude !== "number" ||
    typeof gps.accuracy !== "number"
  ) {
    await db.insert(loginLogs).values({
      userId: null,
      username,
      latitude: null,
      longitude: null,
      accuracy: null,
      ipAddress,
      userAgent,
      status: "rejected_no_gps",
    });

    return NextResponse.json(
      {
        error:
          "GPS location is mandatory. Enable browser location permission and try again.",
      },
      { status: 400 }
    );
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.username, username))
    .limit(1);

  if (!user || !user.isActive) {
    await db.insert(loginLogs).values({
      userId: user?.id ?? null,
      username,
      latitude: gps.latitude,
      longitude: gps.longitude,
      accuracy: gps.accuracy,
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
      latitude: gps.latitude,
      longitude: gps.longitude,
      accuracy: gps.accuracy,
      ipAddress,
      userAgent,
      status: "invalid_credentials",
    });
    return NextResponse.json(
      { error: "Invalid username or password." },
      { status: 401 }
    );
  }

  await db.insert(loginLogs).values({
    userId: user.id,
    username: user.username,
    latitude: gps.latitude,
    longitude: gps.longitude,
    accuracy: gps.accuracy,
    ipAddress,
    userAgent,
    status: "success",
  });

  const sessionUser = {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
  } as const;

  const token = await signSessionToken(sessionUser);
  const isHttps =
    request.url.startsWith("https://") ||
    request.headers.get("x-forwarded-proto") === "https";

  const response = NextResponse.json({ user: sessionUser });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });

  return response;
}
