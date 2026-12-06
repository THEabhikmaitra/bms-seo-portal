import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import {
  checkRemoteUpdate,
  getMaintenanceMessage,
  getUpdateJobState,
  setMaintenanceMessage,
  startOneClickUpdate,
  triggerServerRestartAndSwap,
} from "@/lib/updater";

export const dynamic = "force-dynamic";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start_update") }),
  z.object({ action: z.literal("apply_restart") }),
  z.object({
    action: z.literal("set_maintenance"),
    message: z.string().max(200).nullable(),
  }),
  z.object({ action: z.literal("reset_job") }),
]);

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const forceRefresh = searchParams.get("refresh") === "1";
  const statusOnly = searchParams.get("status") === "1";

  const remote = statusOnly ? null : await checkRemoteUpdate(forceRefresh);
  return NextResponse.json(
    {
      remote,
      job: getUpdateJobState(),
      maintenanceMessage: getMaintenanceMessage(),
      isPrimaryAdmin: Boolean(auth.user.isPrimaryAdmin),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`admin-update:${auth.user.id}`, 20, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl);
  }

  if (!auth.user.isPrimaryAdmin) {
    return NextResponse.json(
      { error: "Forbidden: only the Primary Admin can run portal updates or restarts." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid update action", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const payload = parsed.data;
  if (payload.action === "set_maintenance") {
    const nextMsg = setMaintenanceMessage(payload.message);
    return NextResponse.json({ ok: true, maintenanceMessage: nextMsg });
  }

  if (payload.action === "start_update") {
    const job = startOneClickUpdate(auth.user.username);
    return NextResponse.json({ ok: true, job });
  }

  if (payload.action === "reset_job") {
    const job = getUpdateJobState();
    if (job.phase !== "running") {
      job.phase = "idle";
      job.percent = 0;
      job.stepLabel = "Ready";
      job.logs = [];
      job.error = null;
      job.requiresRestart = false;
    }
    return NextResponse.json({ ok: true, job });
  }

  // apply_restart
  triggerServerRestartAndSwap();
  return NextResponse.json({ ok: true, restarting: true });
}
