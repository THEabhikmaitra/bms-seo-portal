import crypto from "node:crypto";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, pool, resetPool } from "@/db";
import { bootstrapDatabaseSchema, ensureDatabaseCreated } from "@/db/bootstrap";
import { systemSettings, users } from "@/db/schema";
import { ensureSeeded, resetSeededCache } from "@/db/seed";
import { extractClientIp } from "@/lib/auth";
import { generateCaddyfileContent, upsertEnvFile } from "@/lib/env-writer";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getSetupState } from "@/lib/setup-state";

const completeSetupSchema = z.object({
  db: z.object({
    host: z.string().trim().min(1),
    port: z.coerce.number().int().min(1).max(65535).default(5432),
    database: z
      .string()
      .trim()
      .min(1)
      .regex(/^[a-zA-Z0-9_-]+$/),
    user: z.string().trim().min(1),
    password: z.string(),
  }),
  security: z.object({
    transportMode: z.enum(["http", "https"]),
    publicOrigin: z.string().trim().max(255).optional().nullable(),
    timezone: z.string().trim().min(1).max(64).default("UTC"),
  }),
  admin: z.object({
    username: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .regex(/^[a-zA-Z0-9._-]+$/, "Letters, numbers, ., _, - only"),
    displayName: z.string().trim().min(1).max(120),
    email: z.string().trim().email().optional().or(z.literal("")),
    password: z.string().min(6, "Minimum 6 characters").max(200),
  }),
});

export async function POST(request: Request) {
  const ipAddress = extractClientIp(request);
  const rl = consumeRateLimit(`setup-complete:${ipAddress}`, 10, 5 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl);
  }

  const state = await getSetupState();
  if (state.setupCompleted) {
    return NextResponse.json(
      { error: "Setup already completed and permanently locked." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = completeSetupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid setup form inputs", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { db: dbCfg, security, admin } = parsed.data;
  const connStr = `postgresql://${encodeURIComponent(
    dbCfg.user
  )}:${encodeURIComponent(dbCfg.password)}@${dbCfg.host}:${dbCfg.port}/${
    dbCfg.database
  }`;

  try {
    await ensureDatabaseCreated(connStr);
    await resetPool(connStr);
    await bootstrapDatabaseSchema(pool);
    resetSeededCache();
    await ensureSeeded();

    const passwordHash = await bcrypt.hash(admin.password, 10);
    const normalizedUsername = admin.username.toLowerCase();
    const cleanEmail = admin.email?.trim() || null;

    await db.transaction(async (tx) => {
      // Check if an admin/user with this username already exists (upgrade case)
      const [existingByUsername] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, normalizedUsername))
        .limit(1);

      if (existingByUsername) {
        await tx
          .update(users)
          .set({
            displayName: admin.displayName,
            email: cleanEmail,
            passwordHash,
            role: "admin",
            isPrimaryAdmin: true,
            isActive: true,
            updatedAt: new Date(),
          })
          .where(eq(users.id, existingByUsername.id));
      } else {
        await tx.insert(users).values({
          username: normalizedUsername,
          displayName: admin.displayName,
          email: cleanEmail,
          passwordHash,
          role: "admin",
          isPrimaryAdmin: true,
          isActive: true,
        });
      }

      await tx
        .insert(systemSettings)
        .values({
          id: 1,
          setupCompleted: true,
          transportMode: security.transportMode,
          publicOrigin: security.publicOrigin?.trim() || null,
          twoFactorPolicy: "off",
          defaultTwoFactorMethod: "totp",
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: systemSettings.id,
          set: {
            setupCompleted: true,
            transportMode: security.transportMode,
            publicOrigin: security.publicOrigin?.trim() || null,
            updatedAt: new Date(),
          },
        });
    });

    const existingJwt = process.env.JWT_SECRET?.trim();
    const isValidExistingJwt =
      existingJwt &&
      existingJwt !== "bms-local-dev-secret-change-in-production-min-32-chars" &&
      existingJwt.length >= 32;
    const jwtSecret = isValidExistingJwt
      ? existingJwt
      : crypto.randomBytes(32).toString("hex");
    process.env.JWT_SECRET = jwtSecret;

    await upsertEnvFile({
      DATABASE_URL: connStr,
      APP_TIMEZONE: security.timezone || "UTC",
      BMS_TRANSPORT_MODE: security.transportMode,
      JWT_SECRET: jwtSecret,
    });

    return NextResponse.json({
      ok: true,
      transportMode: security.transportMode,
      primaryAdminUsername: normalizedUsername,
      caddyfile:
        security.transportMode === "https"
          ? generateCaddyfileContent(security.publicOrigin)
          : null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Setup failed during DB initialization.",
      },
      { status: 500 }
    );
  }
}
