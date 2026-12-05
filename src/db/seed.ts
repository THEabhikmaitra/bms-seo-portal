import bcrypt from "bcryptjs";
import { count } from "drizzle-orm";
import { db, pool } from "./index";
import { backlinkTypes, users } from "./schema";

try {
  process.loadEnvFile?.();
} catch {
  // .env optional when running inside Next.js or with env vars already set
}

export const DEFAULT_BACKLINK_TYPES = [
  { name: "Guest Post", color: "emerald" },
  { name: "Profile", color: "blue" },
  { name: "Web 2.0", color: "violet" },
  { name: "Directory", color: "amber" },
  { name: "Forum", color: "cyan" },
  { name: "Social Bookmark", color: "pink" },
  { name: "Article", color: "indigo" },
  { name: "Comment", color: "slate" },
  { name: "Press Release", color: "rose" },
  { name: "PDF Share", color: "orange" },
  { name: "Q&A", color: "teal" },
  { name: "Classified", color: "lime" },
] as const;

let seededFlag = false;

export async function ensureSeeded(): Promise<void> {
  if (seededFlag) return;

  const [{ totalUsers }] = await db.select({ totalUsers: count() }).from(users);
  if (totalUsers === 0) {
    const passwordHash = await bcrypt.hash("admin123", 10);
    await db
      .insert(users)
      .values({
        username: "admin",
        displayName: "Administrator",
        passwordHash,
        role: "admin",
        isActive: true,
      })
      .onConflictDoNothing({ target: users.username });
  }

  await db
    .insert(backlinkTypes)
    .values(
      DEFAULT_BACKLINK_TYPES.map((t) => ({
        name: t.name,
        color: t.color,
        isActive: true,
      }))
    )
    .onConflictDoNothing({ target: backlinkTypes.name });

  seededFlag = true;
}

async function main() {
  await ensureSeeded();
  console.log("Seed completed: default admin (admin / admin123) & backlink types ensured.");
  await pool.end();
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  });
}
