import { NextResponse } from "next/server";
import { and, desc, eq, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  contentItems,
  projectProfiles,
  projects,
  targetLinks,
  userAiConfigs,
} from "@/db/schema";
import { buildClusterInternalLinks, type ClusterRole } from "@/lib/content-cluster";
import { normalizeContentRequirements } from "@/lib/content-engine";
import {
  type FreeAiProvider,
  runFullFreeContentPipeline,
} from "@/lib/content-llm";
import { analyzeLiveSerpCompetitors } from "@/lib/content-serp";
import { resolveOsmLocationContext } from "@/lib/free-geo-osm";
import { fetchFreeOpenAlexAndWikidata } from "@/lib/free-seo-apis";
import { decryptSecret } from "@/lib/crypto";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getAssignedProjectIdsForUser } from "@/lib/rbac-server";

export const dynamic = "force-dynamic";

const MAX_ACTIVE_WORKER_JOBS = 75;
const globalGenState = globalThis as unknown as {
  bmsActiveContentWorkers?: number;
};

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
  existingSeoBundle?: Record<string, unknown> | null;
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
  globalGenState.bmsActiveContentWorkers =
    (globalGenState.bmsActiveContentWorkers ?? 0) + 1;
  try {
    let serpReport =
      params.existingSeoBundle?.serpReport &&
      typeof params.existingSeoBundle.serpReport === "object"
        ? (params.existingSeoBundle.serpReport as Parameters<typeof runFullFreeContentPipeline>[0]["serpReport"])
        : null;

    let osmData =
      params.existingSeoBundle?.osmData &&
      typeof params.existingSeoBundle.osmData === "object"
        ? (params.existingSeoBundle.osmData as Parameters<typeof runFullFreeContentPipeline>[0]["osmData"])
        : null;
    let openAlexCitations: Parameters<typeof runFullFreeContentPipeline>[0]["openAlexCitations"] = [];
    let wikidataSameAs: string[] = Array.isArray(params.existingSeoBundle?.wikidataSameAs)
      ? (params.existingSeoBundle.wikidataSameAs as string[])
      : [];

    if (!serpReport || !osmData || (serpReport.competitorCount === 0 && params.requirements.competitorUrls)) {
      try {
        await db
          .update(contentItems)
          .set({
            generationStatus: "generating",
            generationProgress: 14,
            generationStep: "Scanning SERP, OpenStreetMap local signals & authority sources",
            updatedAt: new Date(),
          })
          .where(eq(contentItems.id, params.itemId))
          .catch(() => {});

        const manualUrls = (params.requirements.competitorUrls || "")
          .split(/[\r\n,]+/)
          .map((s) => s.trim())
          .filter(Boolean);

        const [fetchedSerp, fetchedOsm, fetchedOpenAlex] = await Promise.race([
          Promise.all([
            !serpReport || (serpReport.competitorCount === 0 && manualUrls.length > 0)
              ? analyzeLiveSerpCompetitors({
                  keyword: params.targetKeyword,
                  requirements: params.requirements,
                  projectName: params.projectName,
                  projectDomain: params.projectDomain,
                  manualUrls,
                }).catch(() => serpReport)
              : Promise.resolve(serpReport),
            !osmData &&
            (params.requirements.contentType === "local" ||
              params.requirements.contentType === "service" ||
              Boolean(params.requirements.geoCity || params.requirements.geoLocality))
              ? resolveOsmLocationContext({
                  keyword: params.targetKeyword,
                  geoTarget: params.requirements.geoTarget,
                  geoState: params.requirements.geoState,
                  geoCity: params.requirements.geoCity,
                  geoLocality: params.requirements.geoLocality,
                }).catch(() => null)
              : Promise.resolve(osmData),
            fetchFreeOpenAlexAndWikidata(params.targetKeyword, 2).catch(() => ({
              citations: [],
              wikidataSameAs: [],
            })),
          ]),
          new Promise<[typeof serpReport, typeof osmData, { citations: never[]; wikidataSameAs: string[] }]>(
            (resolve) =>
              setTimeout(
                () => resolve([serpReport, osmData, { citations: [], wikidataSameAs: [] }]),
                6500
              )
          ),
        ]);
        if (fetchedSerp) serpReport = fetchedSerp;
        if (fetchedOsm) osmData = fetchedOsm;
        if (fetchedOpenAlex?.citations?.length) openAlexCitations = fetchedOpenAlex.citations;
        if (fetchedOpenAlex?.wikidataSameAs?.length) wikidataSameAs = fetchedOpenAlex.wikidataSameAs;
      } catch {
        // Non-fatal: continue drafting cleanly if external lookups time out
      }
    }

    const siblingRows = await db
      .select({
        id: contentItems.id,
        projectId: contentItems.projectId,
        title: contentItems.title,
        targetKeyword: contentItems.targetKeyword,
        liveUrl: contentItems.liveUrl,
        bodyText: contentItems.bodyText,
        requirementsJson: contentItems.requirementsJson,
      })
      .from(contentItems)
      .where(eq(contentItems.projectId, params.projectId))
      .orderBy(desc(contentItems.updatedAt))
      .limit(40);

    const siblingCorpus = siblingRows
      .filter((s) => s.id !== params.itemId)
      .map((s) => ({ id: s.id, title: s.title, bodyText: s.bodyText }));

    const clusterPlan = buildClusterInternalLinks(
      {
        id: params.itemId,
        projectId: params.projectId,
        title: params.title,
        targetKeyword: params.targetKeyword,
        targetUrl: params.requirements.targetUrl,
        clusterRole: (params.requirements.clusterRole ?? "standalone") as ClusterRole,
        hubItemId: params.requirements.hubItemId ?? null,
        pillarTag: params.requirements.pillarTag ?? "",
      },
      siblingRows.map((s) => {
        const sr = normalizeContentRequirements(s.requirementsJson);
        return {
          id: s.id,
          projectId: s.projectId,
          title: s.title,
          targetKeyword: s.targetKeyword,
          liveUrl: s.liveUrl,
          targetUrl: sr.targetUrl,
          clusterRole: (sr.clusterRole ?? "standalone") as ClusterRole,
          hubItemId: sr.hubItemId ?? null,
          pillarTag: sr.pillarTag ?? "",
        };
      }),
      params.projectDomain
    );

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
      serpReport,
      osmData,
      openAlexCitations,
      wikidataSameAs,
      clusterLinksMarkdown: clusterPlan.recommendedLinksMarkdown,
      siblingCorpus,
      onProgress: async (pct, step) => {
        try {
          await db
            .update(contentItems)
            .set({
              generationStatus: pct >= 100 ? "done" : "generating",
              generationProgress: pct,
              generationStep: step.slice(0, 120),
              updatedAt: new Date(),
            })
            .where(eq(contentItems.id, params.itemId));
        } catch {
          // Transient pool wait during progress tick must not fail worker
        }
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
    try {
      await db
        .update(contentItems)
        .set({
          generationStatus: "error",
          generationStep: "Failed",
          generationError: msg.slice(0, 400),
          updatedAt: new Date(),
        })
        .where(eq(contentItems.id, params.itemId));
    } catch {
      // Ignore secondary DB failure
    }
  } finally {
    globalGenState.bmsActiveContentWorkers = Math.max(
      0,
      (globalGenState.bmsActiveContentWorkers ?? 1) - 1
    );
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

  if ((globalGenState.bmsActiveContentWorkers ?? 0) >= MAX_ACTIVE_WORKER_JOBS) {
    return NextResponse.json(
      { error: "AI queue busy across team — retry in 10 seconds." },
      { status: 429, headers: { "Retry-After": "10" } }
    );
  }

  // Atomic conditional lock claim: prevents double-start races & recovers orphaned jobs > 5 min old
  const staleCutoff = new Date(Date.now() - 5 * 60_000);
  const claimedRows = await db
    .update(contentItems)
    .set({
      generationStatus: "generating",
      generationProgress: 10,
      generationStep: "Queued in Free AI Pool",
      generationError: null,
      authorUserId: item.authorUserId ?? auth.user.id,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(contentItems.id, item.id),
        or(
          ne(contentItems.generationStatus, "generating"),
          lt(contentItems.updatedAt, staleCutoff)
        )
      )
    )
    .returning({ id: contentItems.id });

  if (claimedRows.length === 0) {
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
    await db
      .update(contentItems)
      .set({
        generationStatus: "error",
        generationError: "Project not found",
        updatedAt: new Date(),
      })
      .where(eq(contentItems.id, item.id));
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  void sql`SELECT 1`;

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
    existingSeoBundle: item.seoBundleJson ?? null,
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
