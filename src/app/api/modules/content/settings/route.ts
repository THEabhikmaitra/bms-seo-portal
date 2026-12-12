import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userAiConfigs } from "@/db/schema";
import {
  detectFreeProvidersSnapshot,
  FREE_PROVIDER_CATALOG,
  generateWithFreeBestModel,
  resolveActiveFreeModel,
  type FreeAiProvider,
} from "@/lib/content-llm";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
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
      modelName:
        cfg?.preferredProvider &&
        cfg.preferredProvider !== "auto" &&
        cfg.preferredProvider !== "deterministic"
          ? resolveActiveFreeModel(cfg.preferredProvider as Exclude<FreeAiProvider, "auto">, cfg?.modelName)
          : cfg?.modelName || "",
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

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const body = (await request.json().catch(() => ({}))) as {
    geminiKey?: string;
    groqKey?: string;
    openrouterKey?: string;
    nvidiaKey?: string;
  };
  const [snap, [cfg]] = await Promise.all([
    detectFreeProvidersSnapshot(true),
    db.select().from(userAiConfigs).where(eq(userAiConfigs.userId, auth.user.id)).limit(1),
  ]);

  const safeDec = (v?: string | null) => {
    if (!v) return undefined;
    try {
      return decryptSecret(v);
    } catch {
      return undefined;
    }
  };

  const keys = {
    gemini: body.geminiKey?.trim() || safeDec(cfg?.geminiKeyEnc),
    groq: body.groqKey?.trim() || safeDec(cfg?.groqKeyEnc),
    openrouter: body.openrouterKey?.trim() || safeDec(cfg?.openrouterKeyEnc),
    nvidia_nim: body.nvidiaKey?.trim() || safeDec(cfg?.nvidiaKeyEnc),
  };

  const targets: Array<"openrouter" | "nvidia_nim" | "groq" | "gemini" | "ollama"> = [];
  if (keys.openrouter) targets.push("openrouter");
  if (keys.nvidia_nim) targets.push("nvidia_nim");
  if (keys.groq) targets.push("groq");
  if (keys.gemini) targets.push("gemini");
  if (snap.ollama.online) targets.push("ollama");

  const results = await Promise.all(
    targets.map(async (p) => {
      const t0 = Date.now();
      const res = await generateWithFreeBestModel({
        system: "Reply clearly.",
        user: "Write one short 15-word sentence about local business quality checklists.",
        cfg: { provider: p, keys },
      });
      return {
        provider: p,
        ok: res.ok && res.engineUsed.startsWith(p),
        engineUsed: res.engineUsed,
        latencyMs: Date.now() - t0,
        error: res.error,
      };
    })
  );

  return NextResponse.json({ results });
}
