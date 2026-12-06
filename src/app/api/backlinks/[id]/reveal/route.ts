import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { backlinks } from "@/db/schema";
import { extractClientIp, requireAuth } from "@/lib/auth";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { ADMIN_FULL_PERMISSIONS } from "@/lib/rbac";
import {
  bumpUserSessionVersion,
  logDataAuditEvent,
} from "@/lib/rbac-server";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid backlink ID" }, { status: 400 });
  }

  const perms = auth.user.permissions ?? ADMIN_FULL_PERMISSIONS;
  const ipAddress = extractClientIp(request);

  if (auth.user.role === "employee") {
    const rl = consumeRateLimit(
      `url-reveal:${auth.user.id}`,
      Math.max(1, perms.revealQuotaPerMin),
      60_000
    );
    if (!rl.allowed) {
      await logDataAuditEvent({
        userId: auth.user.id,
        username: auth.user.username,
        eventType: "scrape_throttle",
        detail: `URL reveal quota exceeded (${perms.revealQuotaPerMin}/min)`,
        ipAddress,
      });
      if (perms.autoRevokeOnScrape) {
        await bumpUserSessionVersion(auth.user.id);
        await logDataAuditEvent({
          userId: auth.user.id,
          username: auth.user.username,
          eventType: "session_revoked",
          detail: "Auto-revoked session after reveal quota violation",
          ipAddress,
        });
      }
      return rateLimitResponse(
        rl,
        "Reveal quota exceeded. Wait before revealing additional URLs."
      );
    }
  }

  const [row] = await db
    .select({
      id: backlinks.id,
      employeeId: backlinks.employeeId,
      publishedUrl: backlinks.publishedUrl,
    })
    .from(backlinks)
    .where(eq(backlinks.id, id))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "Backlink not found" }, { status: 404 });
  }

  if (auth.user.role === "employee" && row.employeeId !== auth.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (auth.user.role === "employee") {
    await logDataAuditEvent({
      userId: auth.user.id,
      username: auth.user.username,
      eventType: "url_reveal",
      detail: `Revealed backlink #${row.id}`,
      ipAddress,
    });
  }

  return NextResponse.json({ id: row.id, publishedUrl: row.publishedUrl });
}
