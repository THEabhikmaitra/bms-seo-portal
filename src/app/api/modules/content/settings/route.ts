import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userAiConfigs } from "@/db/schema";
import {
  detectFreeProvidersSnapshot,
  FREE_PROVIDER_CATALOG,
} from "@/lib/content-llm";
import { encryptSecret } from "@/lib/crypto";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";

export const dynamic = "force-dynamic";

const saveSettingsSchema = z.object({
  preferredProvider: z.enum([
    "auto",
    "ollama",
    "gemini",
    "groq",
    "openrouter",
    "nvidia_nim",
    "deterministic",
  ]),
  modelName: z.string().trim().max(120).nullable().optional(),
  geminiKey: z.string().trim().max(300).optional(),
  groqKey: z.string().trim().max(300).optional(),
  openrouterKey: z.string().trim().max(300).optional(),
  nvidiaKey: z.string().trim().max(300).optional(),
});

export async function GET() {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const [snap, [cfg]] = await Promise.all([
    detectFreeProvidersSnapshot(true),
    db
      .select()
      .from(userAiConfigs)
      .where(eq(userAiConfigs.userId, auth.user.id))
      .limit(1),
  ]);

  return NextResponse.json({
    catalog: FREE_PROVIDER_CATALOG,
    snapshot: snap,
    userConfig: {
      preferredProvider: cfg?.preferredProvider || "auto",
      modelName: cfg?.modelName || "",
      hasGeminiKey: Boolean(cfg?.geminiKeyEnc),
      hasGroqKey: Boolean(cfg?.groqKeyEnc),
      hasOpenrouterKey: Boolean(cfg?.openrouterKeyEnc),
      hasNvidiaKey: Boolean(cfg?.nvidiaKeyEnc),
    },
  });
}

export async function PATCH(request: Request) {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const parsed = saveSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid AI settings" }, { status: 400 });
  }

  const d = parsed.data;
  const [existing] = await db
    .select()
    .from(userAiConfigs)
    .where(eq(userAiConfigs.userId, auth.user.id))
    .limit(1);

  const resolveKeyEnc = (raw: string | undefined, prev: string | null | undefined) => {
    if (raw === undefined) return prev ?? null;
    if (raw === "") return null; // Explicit clear
    return encryptSecret(raw);
  };

  const payload = {
    userId: auth.user.id,
    preferredProvider: d.preferredProvider,
    modelName: d.modelName?.trim() || null,
    geminiKeyEnc: resolveKeyEnc(d.geminiKey, existing?.geminiKeyEnc),
    groqKeyEnc: resolveKeyEnc(d.groqKey, existing?.groqKeyEnc),
    openrouterKeyEnc: resolveKeyEnc(d.openrouterKey, existing?.openrouterKeyEnc),
    nvidiaKeyEnc: resolveKeyEnc(d.nvidiaKey, existing?.nvidiaKeyEnc),
    updatedAt: new Date(),
  };

  if (existing) {
    await db
      .update(userAiConfigs)
      .set(payload)
      .where(eq(userAiConfigs.userId, auth.user.id));
  } else {
    await db.insert(userAiConfigs).values(payload);
  }

  return NextResponse.json({
    saved: true,
    userConfig: {
      preferredProvider: payload.preferredProvider,
      modelName: payload.modelName || "",
      hasGeminiKey: Boolean(payload.geminiKeyEnc),
      hasGroqKey: Boolean(payload.groqKeyEnc),
      hasOpenrouterKey: Boolean(payload.openrouterKeyEnc),
      hasNvidiaKey: Boolean(payload.nvidiaKeyEnc),
    },
  });
}
