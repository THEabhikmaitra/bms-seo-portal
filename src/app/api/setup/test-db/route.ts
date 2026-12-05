import { NextResponse } from "next/server";
import { Pool } from "pg";
import { z } from "zod";
import { bootstrapDatabaseSchema, ensureDatabaseCreated } from "@/db/bootstrap";
import { getSetupState } from "@/lib/setup-state";

const testDbSchema = z.object({
  host: z.string().trim().min(1),
  port: z.coerce.number().int().min(1).max(65535).default(5432),
  database: z
    .string()
    .trim()
    .min(1)
    .regex(/^[a-zA-Z0-9_-]+$/, "Use letters, numbers, _, -"),
  user: z.string().trim().min(1),
  password: z.string(),
});

export async function POST(request: Request) {
  const state = await getSetupState();
  if (state.setupCompleted) {
    return NextResponse.json(
      { error: "Setup already completed and locked." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = testDbSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid database fields", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { host, port, database, user, password } = parsed.data;
  const connStr = `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(
    password
  )}@${host}:${port}/${database}`;

  try {
    await ensureDatabaseCreated(connStr);
    const testPool = new Pool({
      connectionString: connStr,
      max: 2,
      connectionTimeoutMillis: 5000,
    });
    try {
      await bootstrapDatabaseSchema(testPool);
      const countRes = await testPool.query<{ cnt: number }>(
        "SELECT COUNT(*)::int AS cnt FROM users"
      );
      return NextResponse.json({
        ok: true,
        existingUsersCount: countRes.rows[0]?.cnt ?? 0,
      });
    } finally {
      await testPool.end().catch(() => {});
    }
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to connect or provision PostgreSQL database.",
      },
      { status: 400 }
    );
  }
}
