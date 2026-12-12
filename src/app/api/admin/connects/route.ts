import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { outreachMailboxes, systemSettings, userAiConfigs, users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import {
  detectFreeProvidersSnapshot,
  FREE_PROVIDER_CATALOG,
} from "@/lib/content-llm";
import { getGoogleSafeSnapshot } from "@/lib/integration-store";
import { ensureModulesReady } from "@/lib/modules-db";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  await ensureModulesReady();

  const [google, aiSnap, [sys], mailboxes, aiRows, [myAi]] = await Promise.all([
    getGoogleSafeSnapshot(),
    detectFreeProvidersSnapshot(true),
    db.select().from(systemSettings).where(eq(systemSettings.id, 1)).limit(1),
    db
      .select({
        id: outreachMailboxes.id,
        label: outreachMailboxes.label,
        provider: outreachMailboxes.provider,
        email: outreachMailboxes.email,
        status: outreachMailboxes.status,
        dailyLimit: outreachMailboxes.dailyLimit,
        sentToday: outreachMailboxes.sentToday,
        ownerName: users.displayName,
      })
      .from(outreachMailboxes)
      .leftJoin(users, eq(outreachMailboxes.userId, users.id))
      .orderBy(desc(outreachMailboxes.updatedAt)),
    db
      .select({
        hasGemini: userAiConfigs.geminiKeyEnc,
        hasGroq: userAiConfigs.groqKeyEnc,
        hasOpenrouter: userAiConfigs.openrouterKeyEnc,
        hasNvidia: userAiConfigs.nvidiaKeyEnc,
      })
      .from(userAiConfigs),
    db
      .select()
      .from(userAiConfigs)
      .where(eq(userAiConfigs.userId, auth.user.id))
      .limit(1),
  ]);

  const teamKeyCounts = {
    gemini: aiRows.filter((r) => Boolean(r.hasGemini)).length,
    groq: aiRows.filter((r) => Boolean(r.hasGroq)).length,
    openrouter: aiRows.filter((r) => Boolean(r.hasOpenrouter)).length,
    nvidia_nim: aiRows.filter((r) => Boolean(r.hasNvidia)).length,
  };

  return NextResponse.json({
    google,
    redirectUris: [
      "http://localhost:3000/api/integrations/google/callback",
      "https://localhost:3443/api/integrations/google/callback",
      "http://127.0.0.1:3000/api/integrations/google/callback",
    ],
    ai: {
      catalog: FREE_PROVIDER_CATALOG,
      snapshot: aiSnap,
      teamKeyCounts,
      myConfig: {
        preferredProvider: myAi?.preferredProvider || "auto",
        modelName: myAi?.modelName || "",
        hasGeminiKey: Boolean(myAi?.geminiKeyEnc),
        hasGroqKey: Boolean(myAi?.groqKeyEnc),
        hasOpenrouterKey: Boolean(myAi?.openrouterKeyEnc),
        hasNvidiaKey: Boolean(myAi?.nvidiaKeyEnc),
      },
    },
    email: {
      systemSmtp: {
        configured: Boolean(sys?.smtpHost && sys?.smtpUser),
        host: sys?.smtpHost || "",
        port: sys?.smtpPort || 587,
        user: sys?.smtpUser || "",
        from: sys?.smtpFrom || "",
      },
      outreachMailboxes: mailboxes,
    },
  });
}
