import { NextResponse } from "next/server";
import { pool } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  try {
    await pool.query("SELECT 1");
    return NextResponse.json(
      {
        status: "ok",
        db: "up",
        uptimeSeconds: Math.floor(process.uptime()),
        latencyMs: Date.now() - startedAt,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    console.error("Healthcheck failed:", err);
    return NextResponse.json(
      {
        status: "degraded",
        db: "down",
        uptimeSeconds: Math.floor(process.uptime()),
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}
