import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

type DrizzleDb = ReturnType<typeof drizzle<typeof schema>>;

const globalForDb = globalThis as unknown as {
  pgPool?: Pool;
  drizzleDb?: DrizzleDb;
  pgConnString?: string;
};

function getConnectionString(): string {
  return (
    process.env.DATABASE_URL ??
    "postgresql://bms:bms_password@localhost:5432/bms_seo"
  );
}

function createPool(connectionString = getConnectionString()): Pool {
  return new Pool({
    connectionString,
    max: 45,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
  });
}

function ensurePool(): Pool {
  const targetConn = getConnectionString();
  if (!globalForDb.pgPool || globalForDb.pgConnString !== targetConn) {
    if (globalForDb.pgPool) {
      void globalForDb.pgPool.end().catch(() => {});
    }
    globalForDb.pgPool = createPool(targetConn);
    globalForDb.drizzleDb = drizzle(globalForDb.pgPool, { schema });
    globalForDb.pgConnString = targetConn;
  }
  return globalForDb.pgPool;
}

export function getPool(): Pool {
  return ensurePool();
}

export function getDb(): DrizzleDb {
  ensurePool();
  return globalForDb.drizzleDb!;
}

export async function resetPool(newConnectionString: string): Promise<void> {
  process.env.DATABASE_URL = newConnectionString;
  const oldPool = globalForDb.pgPool;
  globalForDb.pgPool = createPool(newConnectionString);
  globalForDb.drizzleDb = drizzle(globalForDb.pgPool, { schema });
  globalForDb.pgConnString = newConnectionString;
  if (oldPool) {
    await oldPool.end().catch(() => {});
  }
}

export const pool = new Proxy({} as Pool, {
  get(_target, prop) {
    const p = ensurePool();
    const val = Reflect.get(p, prop, p);
    return typeof val === "function" ? val.bind(p) : val;
  },
});

export const db = new Proxy({} as DrizzleDb, {
  get(_target, prop) {
    const d = getDb();
    const val = Reflect.get(d, prop, d);
    return typeof val === "function" ? val.bind(d) : val;
  },
});
