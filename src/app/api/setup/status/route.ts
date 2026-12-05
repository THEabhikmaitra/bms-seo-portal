import { NextResponse } from "next/server";
import { getSetupState } from "@/lib/setup-state";

export async function GET() {
  const state = await getSetupState();
  if (state.setupCompleted) {
    return NextResponse.json({
      setupCompleted: true,
      dbConnected: true,
      transportMode: state.transportMode,
    });
  }

  let defaultHost = "localhost";
  let defaultPort = "5432";
  let defaultDatabase = "bms_seo";
  let defaultUser = "bms";

  try {
    if (process.env.DATABASE_URL) {
      const u = new URL(process.env.DATABASE_URL);
      defaultHost = u.hostname || "localhost";
      defaultPort = u.port || "5432";
      defaultDatabase = u.pathname.replace(/^\//, "") || "bms_seo";
      defaultUser = decodeURIComponent(u.username || "bms");
    }
  } catch {
    // Ignore invalid env url
  }

  return NextResponse.json({
    setupCompleted: false,
    dbConnected: state.dbConnected,
    transportMode: state.transportMode,
    defaultHost,
    defaultPort,
    defaultDatabase,
    defaultUser,
    defaultTimezone: process.env.APP_TIMEZONE || "UTC",
  });
}
