import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, pool } from "@/db";
import { loginLogs, users } from "@/db/schema";
import { getServerSession, requireAuth } from "@/lib/auth";
import { sanitizeVoiceSettings, voiceSettingsSchema } from "@/lib/voice-commands";

let voiceColReady = false;
async function ensureVoiceColumn(): Promise<void> {
  if (voiceColReady) return;
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS voice_settings JSONB");
  voiceColReady = true;
}

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email().nullable().optional().or(z.literal("")),
  avatarData: z
    .string()
    .max(150_000, "Profile picture too large (max ~100KB)")
    .regex(
      /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/,
      "Only PNG/JPEG/WEBP images allowed"
    )
    .nullable()
    .optional(),
  voiceSettings: voiceSettingsSchema.optional(),
});

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureVoiceColumn();

  const [[profile], [latestSuccess]] = await Promise.all([
    db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        email: users.email,
        role: users.role,
        isPrimaryAdmin: users.isPrimaryAdmin,
        avatarData: users.avatarData,
        voiceSettings: users.voiceSettings,
      })
      .from(users)
      .where(eq(users.id, session.id))
      .limit(1),
    db
      .select({ loggedInAt: loginLogs.loggedInAt })
      .from(loginLogs)
      .where(and(eq(loginLogs.userId, session.id), eq(loginLogs.status, "success")))
      .orderBy(desc(loginLogs.loggedInAt))
      .limit(1),
  ]);

  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    user: {
      ...profile,
      voiceSettings: sanitizeVoiceSettings(profile.voiceSettings),
      groupName: session.groupName ?? null,
      permissions: session.permissions ?? null,
      loginAt:
        session.loginAt ||
        latestSuccess?.loggedInAt?.toISOString() ||
        new Date().toISOString(),
    },
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  await ensureVoiceColumn();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid profile fields", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.displayName !== undefined) {
    updates.displayName = parsed.data.displayName;
  }
  if (parsed.data.email !== undefined) {
    updates.email = parsed.data.email?.trim() || null;
  }
  if (parsed.data.avatarData !== undefined) {
    updates.avatarData = parsed.data.avatarData;
  }
  if (parsed.data.voiceSettings !== undefined) {
    updates.voiceSettings = sanitizeVoiceSettings(parsed.data.voiceSettings);
  }

  const [updated] = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, auth.user.id))
    .returning({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      email: users.email,
      role: users.role,
      isPrimaryAdmin: users.isPrimaryAdmin,
      avatarData: users.avatarData,
      voiceSettings: users.voiceSettings,
    });

  if (!updated) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json({
    user: {
      ...updated,
      voiceSettings: sanitizeVoiceSettings(updated.voiceSettings),
      loginAt: auth.user.loginAt || new Date().toISOString(),
    },
  });
}
