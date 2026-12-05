import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-zA-Z0-9._-]+$/, "Username allows letters, numbers, ., _, -"),
  displayName: z.string().trim().min(1).max(120),
  password: z.string().min(4).max(200),
  role: z.enum(["admin", "employee"]).default("employee"),
  isActive: z.boolean().optional(),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      role: users.role,
      isActive: users.isActive,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
    })
    .from(users)
    .orderBy(asc(users.id));

  return NextResponse.json({ users: rows });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid user input", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const passwordHash = await bcrypt.hash(data.password, 10);

  const inserted = await db
    .insert(users)
    .values({
      username: data.username.toLowerCase(),
      displayName: data.displayName,
      passwordHash,
      role: data.role,
      isActive: data.isActive ?? true,
    })
    .onConflictDoNothing({ target: users.username })
    .returning({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      role: users.role,
      isActive: users.isActive,
      createdAt: users.createdAt,
    });

  if (inserted.length === 0) {
    return NextResponse.json(
      { error: "Username already exists" },
      { status: 409 }
    );
  }

  return NextResponse.json({ user: inserted[0] }, { status: 201 });
}
