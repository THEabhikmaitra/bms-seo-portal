import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import {
  buildDesktopLauncher,
  type LauncherMode,
  type LauncherOs,
  validateLauncherOrigin,
} from "@/lib/launcher";

export async function GET(request: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`app-launcher:${auth.user.id}`, 20, 5 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl, "Too many desktop launcher downloads. Wait a moment.");
  }

  const { searchParams } = new URL(request.url);
  const osParam = (searchParams.get("os") || "windows").toLowerCase();
  const os: LauncherOs =
    osParam === "mac" ? "mac" : osParam === "linux" ? "linux" : "windows";
  const modeParam = (searchParams.get("mode") || "auto").toLowerCase();
  const mode: LauncherMode =
    modeParam === "host"
      ? "host"
      : modeParam === "client"
      ? "client"
      : "auto";

  if (mode === "host" && auth.user.role !== "admin") {
    return NextResponse.json(
      { error: "Admin role required for Host Auto-Start installer" },
      { status: 403 }
    );
  }

  const rawOrigin =
    searchParams.get("origin") || new URL(request.url).origin;

  let validatedOrigin: string;
  try {
    validatedOrigin = validateLauncherOrigin(rawOrigin);
  } catch {
    return NextResponse.json({ error: "Invalid origin URL" }, { status: 400 });
  }

  const file = buildDesktopLauncher(validatedOrigin, os, mode);
  return new NextResponse(file.body, {
    status: 200,
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="${file.filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
