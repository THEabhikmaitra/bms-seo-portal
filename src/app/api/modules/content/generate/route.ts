import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  contentItems,
  projectProfiles,
  projects,
  targetLinks,
  userAiConfigs,
} from "@/db/schema";
import { normalizeContentRequirements } from "@/lib/content-engine";
import {
  type FreeAiProvider,
  runFullFreeContentPipeline,
} from "@/lib/content-llm";
import { decryptSecret } from "@/lib/crypto";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getAssignedProjectIdsForUser } from "@/lib/rbac-server";

export const dynamic = "force-dynamic";

const generateSchema = z.object({
  contentItemId: z.coerce.number().int().positive(),
  provider: z
    .enum([
      "auto",
      "ollama",
      "gemini",
      "groq",
      "openrouter",
      "nvidia_nim",
      "deterministic",
    ])
    .optional(),
  model: z.string().trim().max(120).optional(),
});

async function executeGenerationWorker(params: {
  itemId: number;
  projectId: number;
  projectName: string;
  projectDomain: string;
  projectNiche: string | null;
  projectGuidelines: string | null;
  projectCompetitors: string | null;
  title: string;
  targetKeyword: string;
  stage: string;
  requirements: ReturnType<typeof normalizeContentRequirements>;
  customChecklist: Record<string, boolean>;
  internalLinks: Array<{ url: string; label: string | null }>;
  authorName: string;
  aiConfig: {
    provider: FreeAiProvider;
    model?: string | null;
    keys: {
      gemini?: string;
      groq?: string;
      openrouter?: string;
      nvidia_nim?: string;
    };
  };
}) {
  try {
    const result = await runFullFreeContentPipeline({
      projectName: params.projectName,
      projectDomain: params.projectDomain,
      projectNiche: params.projectNiche,
      projectGuidelines: params.projectGuidelines,
      projectCompetitors: params.projectCompetitors,
      title: params.title,
      targetKeyword: params.targetKeyword,
      requirements: params.requirements,
      internalLinks: params.internalLinks,
      authorName: params.authorName,
      customChecklist: params.customChecklist,
      aiConfig: params.aiConfig,
      onProgress: async (pct, step) => {
        await db
          .update(contentItems)
          .set({
            generationStatus: pct >= 100 ? "done" : "generating",
            generationProgress: pct,
            generationStep: step.slice(0, 120),
            updatedAt: new Date(),
          })
          .where(eq(contentItems.id, params.itemId));
      },
    });

    await db
      .update(contentItems)
      .set({
        bodyText: result.bodyText,
        wordCount: result.wordCount,
        seoBundleJson: result.seoBundle as unknown as Record<string, unknown>,
        stage: params.stage === "brief" ? "writing" : params.stage,
        generationStatus: "done",
        generationProgress: 100,
        generationStep: `Ready (${result.engineUsed})`.slice(0, 120),
        generationError: null,
        updatedAt: new Date(),
      })
      .where(eq(contentItems.id, params.itemId));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Generation failed";
    await db
      .update(contentItems)
      .set({
        generationStatus: "error",
        generationStep: "Failed",
        generationError: msg.slice(0, 400),
        updatedAt: new Date(),
      })
      .where(eq(contentItems.id, params.itemId));
  }
}

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  // Per-user independent rate limit so 50 team members never block each other
  const rl = consumeRateLimit(`content-gen:${auth.user.id}`, 15, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const parsed = generateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid generation request" }, { status: 400 });
  }

  const d = parsed.data;
  const [item] = await db
    .select()
    .from(contentItems)
    .where(eq(contentItems.id, d.contentItemId))
    .limit(1);

  if (!item) {
    return NextResponse.json({ error: "Content brief not found" }, { status: 404 });
  }

  if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
    const assigned = await getAssignedProjectIdsForUser(auth.user.id);
    if (!assigned.includes(item.projectId)) {
      return NextResponse.json({ error: "Forbidden project" }, { status: 403 });
    }
  }

  if (item.generationStatus === "generating") {
    return NextResponse.json({
      started: true,
      alreadyRunning: true,
      id: item.id,
    });
  }

  // Gather fast DB context upfront, then release Postgres pool before running slow LLM HTTP calls
  const [[proj], [prof], links, [aiCfg]] = await Promise.all([
    db
      .select({ id: projects.id, name: projects.name, domain: projects.domain })
      .from(projects)
      .where(eq(projects.id, item.projectId))
      .limit(1),
    db
      .select({
        niche: projectProfiles.niche,
        guidelines: projectProfiles.guidelines,
        competitors: projectProfiles.competitors,
      })
      .from(projectProfiles)
      .where(eq(projectProfiles.projectId, item.projectId))
      .limit(1),
    db
      .select({ url: targetLinks.url, label: targetLinks.label })
      .from(targetLinks)
      .where(
        and(eq(targetLinks.projectId, item.projectId), eq(targetLinks.isActive, true))
      )
      .limit(10),
    db
      .select()
      .from(userAiConfigs)
      .where(eq(userAiConfigs.userId, auth.user.id))
      .limit(1),
  ]);

  if (!proj) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  await db
    .update(contentItems)
    .set({
      generationStatus: "generating",
      generationProgress: 10,
      generationStep: "Queued in Free AI Pool",
      generationError: null,
      authorUserId: item.authorUserId ?? auth.user.id,
      updatedAt: new Date(),
    })
    .where(eq(contentItems.id, item.id));

  const resolvedProvider =
    (d.provider as FreeAiProvider | undefined) ??
    ((aiCfg?.preferredProvider as FreeAiProvider | undefined) || "auto");
  const resolvedModel = d.model ?? aiCfg?.modelName ?? undefined;

  void executeGenerationWorker({
    itemId: item.id,
    projectId: proj.id,
    projectName: proj.name,
    projectDomain: proj.domain,
    projectNiche: prof?.niche ?? null,
    projectGuidelines: prof?.guidelines ?? null,
    projectCompetitors: prof?.competitors ?? null,
    title: item.title,
    targetKeyword: item.targetKeyword,
    stage: item.stage,
    requirements: normalizeContentRequirements(item.requirementsJson),
    customChecklist: item.customChecklist ?? {},
    internalLinks: links,
    authorName: auth.user.displayName,
    aiConfig: {
      provider: resolvedProvider,
      model: resolvedModel,
      keys: {
        gemini: (aiCfg?.geminiKeyEnc ? decryptSecret(aiCfg.geminiKeyEnc) : null) ?? undefined,
        groq: (aiCfg?.groqKeyEnc ? decryptSecret(aiCfg.groqKeyEnc) : null) ?? undefined,
        openrouter:
          (aiCfg?.openrouterKeyEnc ? decryptSecret(aiCfg.openrouterKeyEnc) : null) ??
          undefined,
        nvidia_nim:
          (aiCfg?.nvidiaKeyEnc ? decryptSecret(aiCfg.nvidiaKeyEnc) : null) ?? undefined,
      },
    },
  });

  return NextResponse.json(
    {
      started: true,
      id: item.id,
      generationStatus: "generating",
      generationProgress: 10,
    },
    { status: 202 }
  );
}
