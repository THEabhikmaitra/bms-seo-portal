import { db, pool } from "./index";
import { backlinkTypes } from "./schema";

try {
  process.loadEnvFile?.();
} catch {
  // .env optional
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

export function resetSeededCache(): void {
  seededFlag = false;
}

export async function ensureSeeded(): Promise<void> {
  if (seededFlag) return;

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
  console.log(
    "Backlink types seeded. Open /setup in your browser for first-time Admin & security configuration."
  );
  await pool.end();
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  });
}
