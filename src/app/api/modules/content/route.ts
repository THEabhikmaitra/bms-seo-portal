import { NextResponse } from "next/server";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  contentItems,
  projectKeywords,
  projectProfiles,
  projects,
  targetLinks,
  userAiConfigs,
  users,
} from "@/db/schema";
import {
  buildClusterInternalLinks,
  generateHubAndSpokePlan,
  type ClusterRole,
} from "@/lib/content-cluster";
import {
  auditContentAgainstChecklist,
  autoFixContentBundle,
  buildContentJsonLd,
  type ContentFixKey,
  type ContentGeoTarget,
  type ContentRequirements,
  countWordsClean,
  humanizeContentMarkdown,
  humanizePlainText,
  normalizeContentRequirements,
  normalizeSeoBundle,
} from "@/lib/content-engine";
import {
  discoverFreeKeywordTopics,
  runSingleSectionAiPipeline,
  type FreeAiProvider,
  type SingleSectionMode,
} from "@/lib/content-llm";
import {
  analyzeLiveSerpCompetitors,
  analyzeOldContentAudit,
  fetchAndAuditOldContentUrl,
} from "@/lib/content-serp";
import { decryptSecret } from "@/lib/crypto";
import { resolveOsmLocationContext } from "@/lib/free-geo-osm";
import {
  fetchFreeOpenAlexAndWikidata,
  fetchFreePageSpeedInsights,
  submitFreeIndexNow,
} from "@/lib/free-seo-apis";
import { getGoogleSafeSnapshot, getStoredGoogleApiKey } from "@/lib/integration-store";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getAssignedProjectIdsForUser } from "@/lib/rbac-server";
import { resolveTargetUrlForProject, safeFetchPublicUrl } from "@/lib/url";

export const dynamic = "force-dynamic";

const requirementsSchema = z
  .object({
    contentType: z
      .enum(["guide", "comparison", "service", "listicle", "local", "custom"])
      .optional(),
    geoTarget: z.enum(["GLOBAL", "US", "UK", "IN", "AU", "EU"]).optional(),
    geoState: z.string().trim().max(80).optional(),
    geoCity: z.string().trim().max(80).optional(),
    geoLocality: z.string().trim().max(80).optional(),
    businessAddress: z.string().trim().max(180).optional(),
    businessPhone: z.string().trim().max(60).optional(),
    businessHours: z.string().trim().max(160).optional(),
    priceRangeNote: z.string().trim().max(180).optional(),
    acceptedPayments: z.string().trim().max(200).optional(),
    competitorUrls: z.string().max(1200).optional(),
    clusterRole: z.enum(["standalone", "pillar_hub", "sub_pillar", "spoke"]).optional(),
    hubItemId: z.coerce.number().int().positive().nullable().optional(),
    pillarTag: z.string().trim().max(100).optional(),
    seasonMode: z.enum(["off", "auto_current", "custom"]).optional(),
    seasonFocus: z.string().trim().max(140).optional(),
    projectGuidelinesNote: z.string().max(1200).optional(),
    projectCompetitorsNote: z.string().max(600).optional(),
    tone: z
      .enum(["authoritative", "conversational", "technical", "executive"])
      .optional(),
    wordFloor: z.coerce.number().int().min(400).max(8000).optional(),
    targetUrl: z.string().trim().max(500).optional(),
    includeTables: z.boolean().optional(),
    includeFaqs: z.boolean().optional(),
    includeSchema: z.boolean().optional(),
    requireReviewerSignoff: z.boolean().optional(),
    customInstructions: z.string().max(2000).optional(),
  })
  .optional();

const createContentSchema = z.object({
  projectId: z.coerce.number().int().positive(),
  title: z.string().trim().min(2).max(240),
  targetKeyword: z.string().trim().min(1).max(200),
  wordCount: z.coerce.number().int().min(100).max(20000).default(1500),
  docUrl: z.string().trim().max(500).nullable().optional(),
  bodyText: z.string().max(80000).nullable().optional(),
  requirements: requirementsSchema,
});

const discoverSchema = z.object({
  action: z.literal("discover_topics"),
  seedQuery: z.string().trim().min(2).max(160),
  geoTarget: z.enum(["GLOBAL", "US", "UK", "IN", "AU", "EU"]).default("GLOBAL"),
});

const bulkCreateSchema = z.object({
  action: z.literal("bulk_briefs"),
  projectId: z.coerce.number().int().positive(),
  rawLines: z.string().trim().min(2).max(12000),
  requirements: requirementsSchema,
});

const analyzeSerpSchema = z.object({
  action: z.literal("analyze_serp"),
  contentItemId: z.coerce.number().int().positive(),
  competitorUrls: z.string().max(1200).optional(),
  forceRefresh: z.boolean().optional(),
});

const enrichOsmSchema = z.object({
  action: z.literal("enrich_osm"),
  contentItemId: z.coerce.number().int().positive(),
  forceRefresh: z.boolean().optional(),
});

const runFreeQaSchema = z.object({
  action: z.literal("run_free_qa"),
  contentItemId: z.coerce.number().int().positive(),
  pingIndexNow: z.boolean().optional(),
});

const createClusterSchema = z.object({
  action: z.literal("create_cluster"),
  projectId: z.coerce.number().int().positive(),
  seedKeyword: z.string().trim().min(2).max(160),
  requirements: requirementsSchema,
});

const auditOldContentSchema = z.object({
  action: z.literal("audit_old_content"),
  contentItemId: z.coerce.number().int().positive(),
  liveUrl: z.string().trim().max(500).optional(),
  importBody: z.boolean().optional(),
});

const rewriteSectionSchema = z.object({
  action: z.literal("rewrite_section"),
  contentItemId: z.coerce.number().int().positive(),
  sectionIndex: z.coerce.number().int().min(0).max(40),
  mode: z.enum(["rewrite", "make_unique", "add_seasonality", "expand", "to_table"]),
  customNote: z.string().trim().max(300).optional(),
  bodyText: z.string().max(80000).optional(),
});

async function inheritProjectContextForCreation(
  projectId: number,
  reqObj: ContentRequirements
) {
  const [[proj], [prof]] = await Promise.all([
    db
      .select({ name: projects.name, domain: projects.domain })
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1),
    db
      .select({
        country: projectProfiles.country,
        niche: projectProfiles.niche,
        guidelines: projectProfiles.guidelines,
        competitors: projectProfiles.competitors,
      })
      .from(projectProfiles)
      .where(eq(projectProfiles.projectId, projectId))
      .limit(1),
  ]);

  const validGeos: ContentGeoTarget[] = ["GLOBAL", "US", "UK", "IN", "AU", "EU"];
  const mappedCountry = prof?.country?.toUpperCase() as ContentGeoTarget | undefined;
  const nextReq: ContentRequirements = {
    ...reqObj,
    geoTarget:
      reqObj.geoTarget === "GLOBAL" && mappedCountry && validGeos.includes(mappedCountry)
        ? mappedCountry
        : reqObj.geoTarget,
    projectGuidelinesNote: reqObj.projectGuidelinesNote || prof?.guidelines || "",
    projectCompetitorsNote: reqObj.projectCompetitorsNote || prof?.competitors || "",
  };
  return { proj, prof, reqObj: nextReq };
}

const patchContentSchema = z.object({
  id: z.coerce.number().int().positive(),
  title: z.string().trim().min(2).max(240).optional(),
  targetKeyword: z.string().trim().min(1).max(200).optional(),
  stage: z.enum(["brief", "writing", "review", "qa", "published"]).optional(),
  wordCount: z.coerce.number().int().min(100).max(20000).optional(),
  docUrl: z.string().trim().max(500).nullable().optional(),
  bodyText: z.string().max(80000).nullable().optional(),
  liveUrl: z.string().trim().max(500).nullable().optional(),
  reviewNote: z.string().trim().max(400).nullable().optional(),
  requirements: requirementsSchema,
  seoBundle: z.record(z.string(), z.unknown()).optional(),
  customChecklist: z.record(z.string(), z.boolean()).optional(),
  checkLive: z.boolean().optional(),
  humanize: z.boolean().optional(),
  signOffReview: z.boolean().optional(),
  autoFixKey: z.string().trim().max(40).optional(),
});

function serializeContentRow(r: typeof contentItems.$inferSelect) {
  return {
    id: r.id,
    projectId: r.projectId,
    authorUserId: r.authorUserId ?? null,
    reviewerUserId: r.reviewerUserId ?? null,
    title: r.title,
    targetKeyword: r.targetKeyword,
    stage: r.stage || "brief",
    wordCount: r.wordCount,
    docUrl: r.docUrl,
    bodyText: r.bodyText,
    liveUrl: r.liveUrl,
    seoCheck: r.seoCheck ?? null,
    requirements: normalizeContentRequirements(r.requirementsJson),
    seoBundle: normalizeSeoBundle(r.seoBundleJson),
    customChecklist: r.customChecklist ?? {},
    generationStatus: r.generationStatus || "idle",
    generationProgress: r.generationProgress ?? 0,
    generationStep: r.generationStep ?? null,
    generationError: r.generationError ?? null,
    reviewNote: r.reviewNote,
  };
}

function inspectOnPageHtml(html: string, status: number) {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const metaDesc =
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i.exec(html) ||
    /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i.exec(html);
  const noindex = /<meta[^>]+content=["'][^"']*noindex[^"']*["']/i.test(html);

  return {
    status,
    titleOk: Boolean(titleMatch?.[1]?.trim()),
    h1Ok: Boolean(h1Match?.[1]?.trim()),
    metaOk: Boolean(metaDesc?.[1]?.trim()),
    noindex,
  };
}

export async function GET(request: Request) {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const { searchParams } = new URL(request.url);
  const projectIdParam = Number(searchParams.get("projectId"));
  const mode = searchParams.get("mode");
  const singleId = Number(searchParams.get("id"));

  let allowedIds: number[] | null = null;
  if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
    allowedIds = await getAssignedProjectIdsForUser(auth.user.id);
    if (allowedIds.length === 0) {
      return NextResponse.json({ items: [], projects: [], statusItems: [], userNameMap: {} });
    }
  }

  if (Number.isInteger(singleId) && singleId > 0) {
    const [singleRow] = await db
      .select()
      .from(contentItems)
      .where(
        allowedIds
          ? and(eq(contentItems.id, singleId), inArray(contentItems.projectId, allowedIds))
          : eq(contentItems.id, singleId)
      )
      .limit(1);
    return NextResponse.json({
      item: singleRow ? serializeContentRow(singleRow) : null,
    });
  }

  const conds = [];
  if (allowedIds) conds.push(inArray(contentItems.projectId, allowedIds));
  if (Number.isInteger(projectIdParam) && projectIdParam > 0) {
    conds.push(eq(contentItems.projectId, projectIdParam));
  }

  if (mode === "status") {
    const statusItems = await db
      .select({
        id: contentItems.id,
        stage: contentItems.stage,
        wordCount: contentItems.wordCount,
        generationStatus: contentItems.generationStatus,
        generationProgress: contentItems.generationProgress,
        generationStep: contentItems.generationStep,
        generationError: contentItems.generationError,
      })
      .from(contentItems)
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(contentItems.updatedAt));
    return NextResponse.json({ statusItems });
  }

  const projectRows = await (allowedIds
    ? db
        .select({ id: projects.id, name: projects.name, domain: projects.domain })
        .from(projects)
        .where(inArray(projects.id, allowedIds))
        .orderBy(asc(projects.name))
    : db
        .select({ id: projects.id, name: projects.name, domain: projects.domain })
        .from(projects)
        .orderBy(asc(projects.name)));

  const [items, userRows] = await Promise.all([
    db
      .select()
      .from(contentItems)
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(contentItems.updatedAt)),
    db.select({ id: users.id, displayName: users.displayName }).from(users),
  ]);

  const userNameMap = Object.fromEntries(userRows.map((u) => [u.id, u.displayName]));

  return NextResponse.json({
    items: items.map(serializeContentRow),
    projects: projectRows,
    userNameMap,
  });
}

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`content-post:${auth.user.id}`, 40, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const rawAction =
    typeof body === "object" && body !== null
      ? (body as { action?: string }).action
      : undefined;

  if (rawAction === "discover_topics") {
    const dp = discoverSchema.safeParse(body);
    if (!dp.success) {
      return NextResponse.json({ error: "Enter valid seed keyword" }, { status: 400 });
    }
    const topics = await discoverFreeKeywordTopics({
      seedQuery: dp.data.seedQuery,
      geoTarget: dp.data.geoTarget,
      maxResults: 20,
    });
    return NextResponse.json({ topics });
  }

  if (rawAction === "analyze_serp") {
    const sp = analyzeSerpSchema.safeParse(body);
    if (!sp.success) {
      return NextResponse.json({ error: "Invalid SERP analysis request" }, { status: 400 });
    }
    const [existing] = await db
      .select()
      .from(contentItems)
      .where(eq(contentItems.id, sp.data.contentItemId))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: "Content brief not found" }, { status: 404 });
    }
    if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
      const assigned = await getAssignedProjectIdsForUser(auth.user.id);
      if (!assigned.includes(existing.projectId)) {
        return NextResponse.json({ error: "Forbidden project" }, { status: 403 });
      }
    }
    const [proj] = await db
      .select({ name: projects.name, domain: projects.domain })
      .from(projects)
      .where(eq(projects.id, existing.projectId))
      .limit(1);
    const reqObj = normalizeContentRequirements(existing.requirementsJson);
    const manualUrls = (sp.data.competitorUrls ?? reqObj.competitorUrls ?? "")
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const serpReport = await analyzeLiveSerpCompetitors({
      keyword: existing.targetKeyword,
      requirements: reqObj,
      projectName: proj?.name || "Client Project",
      projectDomain: proj?.domain || "example.com",
      manualUrls,
      forceRefresh: sp.data.forceRefresh,
    });
    const curBundle = normalizeSeoBundle(existing.seoBundleJson);
    const nextBundle = {
      ...curBundle,
      serpReport,
      auditReport: auditContentAgainstChecklist({
        title: existing.title,
        targetKeyword: existing.targetKeyword,
        bodyText: existing.bodyText,
        liveUrl: existing.liveUrl,
        seoCheck: existing.seoCheck,
        requirements: reqObj,
        bundle: { ...curBundle, serpReport },
        customChecklist: existing.customChecklist ?? {},
        projectName: proj?.name,
        projectDomain: proj?.domain,
      }),
    };
    const [updated] = await db
      .update(contentItems)
      .set({
        seoBundleJson: nextBundle as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(eq(contentItems.id, existing.id))
      .returning();
    return NextResponse.json({ item: serializeContentRow(updated), serpReport });
  }

  if (rawAction === "enrich_osm") {
    const ep = enrichOsmSchema.safeParse(body);
    if (!ep.success) {
      return NextResponse.json({ error: "Invalid OSM enrichment request" }, { status: 400 });
    }
    const [existing] = await db
      .select()
      .from(contentItems)
      .where(eq(contentItems.id, ep.data.contentItemId))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: "Content brief not found" }, { status: 404 });
    }
    if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
      const assigned = await getAssignedProjectIdsForUser(auth.user.id);
      if (!assigned.includes(existing.projectId)) {
        return NextResponse.json({ error: "Forbidden project" }, { status: 403 });
      }
    }
    const [proj] = await db
      .select({ name: projects.name, domain: projects.domain })
      .from(projects)
      .where(eq(projects.id, existing.projectId))
      .limit(1);
    const reqObj = normalizeContentRequirements(existing.requirementsJson);
    const [osmData, openAlex] = await Promise.all([
      resolveOsmLocationContext({
        keyword: existing.targetKeyword,
        geoTarget: reqObj.geoTarget,
        geoState: reqObj.geoState,
        geoCity: reqObj.geoCity,
        geoLocality: reqObj.geoLocality,
        forceRefresh: ep.data.forceRefresh,
      }),
      fetchFreeOpenAlexAndWikidata(existing.targetKeyword, 2),
    ]);
    const nextReqs = {
      ...reqObj,
      geoTarget: reqObj.geoTarget === "GLOBAL" ? osmData.countryCode : reqObj.geoTarget,
      geoState: reqObj.geoState || osmData.stateName || "",
      geoCity: reqObj.geoCity || osmData.city || "",
      geoLocality: reqObj.geoLocality || osmData.locality || "",
    };
    const curBundle = normalizeSeoBundle(existing.seoBundleJson);
    const nextBundle = {
      ...curBundle,
      osmData,
      wikidataSameAs: openAlex.wikidataSameAs.length ? openAlex.wikidataSameAs : curBundle.wikidataSameAs,
      citations: [
        ...(curBundle.citations ?? []),
        ...openAlex.citations.filter(
          (c) => !(curBundle.citations ?? []).some((e) => e.title === c.title)
        ),
      ].slice(0, 5),
    };
    nextBundle.auditReport = auditContentAgainstChecklist({
      title: existing.title,
      targetKeyword: existing.targetKeyword,
      bodyText: existing.bodyText,
      liveUrl: existing.liveUrl,
      seoCheck: existing.seoCheck,
      requirements: nextReqs,
      bundle: nextBundle,
      customChecklist: existing.customChecklist ?? {},
      projectName: proj?.name,
      projectDomain: proj?.domain,
    });
    const [updated] = await db
      .update(contentItems)
      .set({
        requirementsJson: nextReqs as unknown as Record<string, unknown>,
        seoBundleJson: nextBundle as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(eq(contentItems.id, existing.id))
      .returning();
    return NextResponse.json({ item: serializeContentRow(updated), osmData });
  }

  if (rawAction === "run_free_qa") {
    const qp = runFreeQaSchema.safeParse(body);
    if (!qp.success || !qp.data) {
      return NextResponse.json({ error: "Invalid QA request" }, { status: 400 });
    }
    const [existing] = await db
      .select()
      .from(contentItems)
      .where(eq(contentItems.id, qp.data.contentItemId))
      .limit(1);
    if (!existing || !existing.liveUrl?.trim()) {
      return NextResponse.json({ error: "Add Published Live URL first." }, { status: 400 });
    }
    const [apiKey, gSnap] = await Promise.all([
      getStoredGoogleApiKey(),
      getGoogleSafeSnapshot(),
    ]);
    const pageSpeedReport = await fetchFreePageSpeedInsights(existing.liveUrl.trim(), apiKey, "mobile");
    let indexNowResult: { ok: boolean; status: number; detail: string } | undefined;
    if (qp.data.pingIndexNow && gSnap.indexNowKey) {
      indexNowResult = await submitFreeIndexNow({
        urls: [existing.liveUrl.trim()],
        key: gSnap.indexNowKey,
      });
    }
    const curBundle = normalizeSeoBundle(existing.seoBundleJson);
    const nextBundle = {
      ...curBundle,
      pageSpeedReport,
    };
    const [updated] = await db
      .update(contentItems)
      .set({
        seoBundleJson: nextBundle as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(eq(contentItems.id, existing.id))
      .returning();
    return NextResponse.json({
      item: serializeContentRow(updated),
      pageSpeedReport,
      indexNowResult,
    });
  }

  if (rawAction === "create_cluster") {
    const cp = createClusterSchema.safeParse(body);
    if (!cp.success) {
      return NextResponse.json({ error: "Enter valid pillar topic keyword" }, { status: 400 });
    }
    if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
      const assigned = await getAssignedProjectIdsForUser(auth.user.id);
      if (!assigned.includes(cp.data.projectId)) {
        return NextResponse.json({ error: "Forbidden project" }, { status: 403 });
      }
    }
    const baseReq = normalizeContentRequirements((cp.data.requirements as Record<string, unknown>) ?? {});
    const { proj, prof, reqObj } = await inheritProjectContextForCreation(cp.data.projectId, baseReq);
    const placeLabel = [reqObj.geoLocality, reqObj.geoCity, reqObj.geoState]
      .filter(Boolean)
      .join(", ");
    const plan = generateHubAndSpokePlan({
      seedKeyword: cp.data.seedKeyword,
      placeLabel: placeLabel || undefined,
    });
    const pillarTag = cp.data.seedKeyword.trim().slice(0, 90);

    const hubSeed = plan[0];
    const hubReq: ContentRequirements = {
      ...reqObj,
      contentType: hubSeed.contentType,
      clusterRole: "pillar_hub",
      pillarTag,
      wordFloor: hubSeed.wordFloor,
    };
    const [hubRow] = await db
      .insert(contentItems)
      .values({
        projectId: cp.data.projectId,
        authorUserId: auth.user.id,
        title: hubSeed.title,
        targetKeyword: hubSeed.keyword,
        stage: "brief",
        wordCount: 0,
        requirementsJson: hubReq as unknown as Record<string, unknown>,
        seoBundleJson: {
          authorName: auth.user.displayName,
          auditReport: auditContentAgainstChecklist({
            title: hubSeed.title,
            targetKeyword: hubSeed.keyword,
            bodyText: "",
            requirements: hubReq,
            bundle: { authorName: auth.user.displayName },
            customChecklist: {},
            projectName: proj?.name,
            projectDomain: proj?.domain,
            projectNiche: prof?.niche,
            projectGuidelines: prof?.guidelines,
            projectCompetitors: prof?.competitors,
          }),
        } as unknown as Record<string, unknown>,
      })
      .returning();

    const childRows = await db
      .insert(contentItems)
      .values(
        plan.slice(1).map((seed) => {
          const cReq: ContentRequirements = {
            ...reqObj,
            contentType: seed.contentType,
            clusterRole: seed.clusterRole,
            hubItemId: hubRow.id,
            pillarTag,
            wordFloor: seed.wordFloor,
          };
          return {
            projectId: cp.data.projectId,
            authorUserId: auth.user.id,
            title: seed.title,
            targetKeyword: seed.keyword,
            stage: "brief",
            wordCount: 0,
            requirementsJson: cReq as unknown as Record<string, unknown>,
            seoBundleJson: {
              authorName: auth.user.displayName,
              auditReport: auditContentAgainstChecklist({
                title: seed.title,
                targetKeyword: seed.keyword,
                bodyText: "",
                requirements: cReq,
                bundle: { authorName: auth.user.displayName },
                customChecklist: {},
                projectName: proj?.name,
                projectDomain: proj?.domain,
                projectNiche: prof?.niche,
                projectGuidelines: prof?.guidelines,
                projectCompetitors: prof?.competitors,
              }),
            } as unknown as Record<string, unknown>,
          };
        })
      )
      .returning();

    return NextResponse.json(
      { items: [hubRow, ...childRows].map(serializeContentRow) },
      { status: 201 }
    );
  }

  if (rawAction === "audit_old_content") {
    const ap = auditOldContentSchema.safeParse(body);
    if (!ap.success) {
      return NextResponse.json({ error: "Invalid audit request" }, { status: 400 });
    }
    const [existing] = await db
      .select()
      .from(contentItems)
      .where(eq(contentItems.id, ap.data.contentItemId))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: "Content brief not found" }, { status: 404 });
    }
    if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
      const assigned = await getAssignedProjectIdsForUser(auth.user.id);
      if (!assigned.includes(existing.projectId)) {
        return NextResponse.json({ error: "Forbidden project" }, { status: 403 });
      }
    }
    const [[proj], [prof], kwRows, sibRows] = await Promise.all([
      db.select({ name: projects.name, domain: projects.domain }).from(projects).where(eq(projects.id, existing.projectId)).limit(1),
      db.select({ niche: projectProfiles.niche, guidelines: projectProfiles.guidelines, competitors: projectProfiles.competitors }).from(projectProfiles).where(eq(projectProfiles.projectId, existing.projectId)).limit(1),
      db.select({ keyword: projectKeywords.keyword, currentPos: projectKeywords.currentPos, previousPos: projectKeywords.previousPos }).from(projectKeywords).where(eq(projectKeywords.projectId, existing.projectId)).limit(30),
      db.select({ id: contentItems.id, projectId: contentItems.projectId, title: contentItems.title, targetKeyword: contentItems.targetKeyword, requirementsJson: contentItems.requirementsJson }).from(contentItems).where(eq(contentItems.projectId, existing.projectId)).limit(40),
    ]);

    const reqObj = normalizeContentRequirements(existing.requirementsJson);
    const targetUrl = ap.data.liveUrl?.trim() || existing.liveUrl?.trim();
    const sibRefs = sibRows.map((s) => ({
      id: s.id,
      projectId: s.projectId,
      title: s.title,
      targetKeyword: s.targetKeyword,
      clusterRole: (normalizeContentRequirements(s.requirementsJson).clusterRole ?? "standalone") as ClusterRole,
    }));

    let auditSummary;
    let nextBody = existing.bodyText;
    if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
      const fetched = await fetchAndAuditOldContentUrl({
        url: targetUrl,
        title: existing.title,
        keyword: existing.targetKeyword,
        requirements: reqObj,
        projectName: proj?.name || "Client Project",
        projectDomain: proj?.domain || "example.com",
        rankingDropInfo: kwRows,
        siblingItems: sibRefs,
        itemId: existing.id,
        projectId: existing.projectId,
      });
      auditSummary = fetched.audit;
      if (ap.data.importBody && fetched.extractedMarkdown.length > 100) {
        nextBody = fetched.extractedMarkdown;
      }
    } else {
      auditSummary = analyzeOldContentAudit({
        title: existing.title,
        keyword: existing.targetKeyword,
        bodyTextOrCleanText: existing.bodyText || "",
        requirements: reqObj,
        projectName: proj?.name || "Client Project",
        projectDomain: proj?.domain || "example.com",
        rankingDropInfo: kwRows,
        siblingItems: sibRefs,
        itemId: existing.id,
        projectId: existing.projectId,
      });
    }

    const curBundle = normalizeSeoBundle(existing.seoBundleJson);
    const nextBundle = {
      ...curBundle,
      oldContentAudit: auditSummary,
      auditReport: auditContentAgainstChecklist({
        title: existing.title,
        targetKeyword: existing.targetKeyword,
        bodyText: nextBody,
        liveUrl: targetUrl || existing.liveUrl,
        seoCheck: existing.seoCheck,
        requirements: reqObj,
        bundle: { ...curBundle, oldContentAudit: auditSummary },
        customChecklist: existing.customChecklist ?? {},
        projectName: proj?.name,
        projectDomain: proj?.domain,
        projectNiche: prof?.niche,
        projectGuidelines: prof?.guidelines,
        projectCompetitors: prof?.competitors,
      }),
    };
    const [updated] = await db
      .update(contentItems)
      .set({
        liveUrl: targetUrl || existing.liveUrl,
        bodyText: nextBody,
        wordCount: nextBody ? countWordsClean(nextBody) : existing.wordCount,
        seoBundleJson: nextBundle as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(eq(contentItems.id, existing.id))
      .returning();

    return NextResponse.json({ item: serializeContentRow(updated), oldContentAudit: auditSummary });
  }

  if (rawAction === "rewrite_section") {
    const rp = rewriteSectionSchema.safeParse(body);
    if (!rp.success) {
      return NextResponse.json({ error: "Invalid section rewrite request" }, { status: 400 });
    }
    const [existing] = await db
      .select()
      .from(contentItems)
      .where(eq(contentItems.id, rp.data.contentItemId))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: "Content brief not found" }, { status: 404 });
    }
    if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
      const assigned = await getAssignedProjectIdsForUser(auth.user.id);
      if (!assigned.includes(existing.projectId)) {
        return NextResponse.json({ error: "Forbidden project" }, { status: 403 });
      }
    }
    const sourceMd = rp.data.bodyText ?? existing.bodyText ?? "";
    if (!sourceMd.trim()) {
      return NextResponse.json({ error: "Write or generate article draft first." }, { status: 400 });
    }
    const [[proj], [prof], [aiCfg], sibRows] = await Promise.all([
      db.select({ name: projects.name, domain: projects.domain }).from(projects).where(eq(projects.id, existing.projectId)).limit(1),
      db.select({ niche: projectProfiles.niche, guidelines: projectProfiles.guidelines, competitors: projectProfiles.competitors }).from(projectProfiles).where(eq(projectProfiles.projectId, existing.projectId)).limit(1),
      db.select().from(userAiConfigs).where(eq(userAiConfigs.userId, auth.user.id)).limit(1),
      db.select({ id: contentItems.id, title: contentItems.title, bodyText: contentItems.bodyText }).from(contentItems).where(eq(contentItems.projectId, existing.projectId)).orderBy(desc(contentItems.updatedAt)).limit(30),
    ]);

    const reqObj = normalizeContentRequirements(existing.requirementsJson);
    const out = await runSingleSectionAiPipeline({
      projectName: proj?.name || "Client Project",
      projectDomain: proj?.domain || "example.com",
      projectNiche: prof?.niche ?? null,
      projectGuidelines: prof?.guidelines ?? null,
      projectCompetitors: prof?.competitors ?? null,
      title: existing.title,
      targetKeyword: existing.targetKeyword,
      bodyText: sourceMd,
      sectionIndex: rp.data.sectionIndex,
      mode: rp.data.mode as SingleSectionMode,
      customNote: rp.data.customNote,
      requirements: reqObj,
      aiConfig: {
        provider: ((aiCfg?.preferredProvider as FreeAiProvider | undefined) || "auto"),
        model: aiCfg?.modelName ?? undefined,
        keys: {
          gemini: (aiCfg?.geminiKeyEnc ? decryptSecret(aiCfg.geminiKeyEnc) : null) ?? undefined,
          groq: (aiCfg?.groqKeyEnc ? decryptSecret(aiCfg.groqKeyEnc) : null) ?? undefined,
          openrouter: (aiCfg?.openrouterKeyEnc ? decryptSecret(aiCfg.openrouterKeyEnc) : null) ?? undefined,
          nvidia_nim: (aiCfg?.nvidiaKeyEnc ? decryptSecret(aiCfg.nvidiaKeyEnc) : null) ?? undefined,
        },
      },
    });

    const siblingCorpus = sibRows.filter((s) => s.id !== existing.id);
    const curBundle = normalizeSeoBundle(existing.seoBundleJson);
    const nextBundle = {
      ...curBundle,
      auditReport: auditContentAgainstChecklist({
        title: existing.title,
        targetKeyword: existing.targetKeyword,
        bodyText: out.nextBody,
        liveUrl: existing.liveUrl,
        seoCheck: existing.seoCheck,
        requirements: reqObj,
        bundle: curBundle,
        customChecklist: existing.customChecklist ?? {},
        projectName: proj?.name,
        projectDomain: proj?.domain,
        projectNiche: prof?.niche,
        projectGuidelines: prof?.guidelines,
        projectCompetitors: prof?.competitors,
        siblingCorpus,
      }),
    };
    const [updated] = await db
      .update(contentItems)
      .set({
        bodyText: out.nextBody,
        wordCount: countWordsClean(out.nextBody),
        seoBundleJson: nextBundle as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(eq(contentItems.id, existing.id))
      .returning();

    return NextResponse.json({
      item: serializeContentRow(updated),
      sectionHeading: out.sectionHeading,
      engineUsed: out.engineUsed,
    });
  }

  if (rawAction === "bulk_briefs") {
    const bp = bulkCreateSchema.safeParse(body);
    if (!bp.success) {
      return NextResponse.json({ error: "Invalid bulk keywords" }, { status: 400 });
    }
    if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
      const assigned = await getAssignedProjectIdsForUser(auth.user.id);
      if (!assigned.includes(bp.data.projectId)) {
        return NextResponse.json({ error: "Forbidden project" }, { status: 403 });
      }
    }
    const baseReq = normalizeContentRequirements(
      (bp.data.requirements as Record<string, unknown>) ?? {}
    );
    const { proj, prof, reqObj } = await inheritProjectContextForCreation(bp.data.projectId, baseReq);
    const lines = bp.data.rawLines
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 50);

    const rowsToInsert = lines.map((line) => {
      const parts = line.split(/[,\t|]/).map((s) => s.trim());
      const kw = (parts[0] || "").slice(0, 200);
      const title =
        (parts[1] || kw.replace(/\b\w/g, (c) => c.toUpperCase())).slice(0, 240);
      const bundle = {
        authorName: auth.user.displayName,
        auditReport: auditContentAgainstChecklist({
          title,
          targetKeyword: kw,
          bodyText: "",
          requirements: reqObj,
          bundle: { authorName: auth.user.displayName },
          customChecklist: {},
          projectName: proj?.name,
          projectDomain: proj?.domain,
          projectNiche: prof?.niche,
          projectGuidelines: prof?.guidelines,
          projectCompetitors: prof?.competitors,
        }),
      };
      return {
        projectId: bp.data.projectId,
        authorUserId: auth.user.id,
        title,
        targetKeyword: kw,
        stage: "brief",
        wordCount: 0,
        requirementsJson: reqObj as unknown as Record<string, unknown>,
        seoBundleJson: bundle as unknown as Record<string, unknown>,
      };
    });

    const created = await db.insert(contentItems).values(rowsToInsert).returning();
    return NextResponse.json({ items: created.map(serializeContentRow) }, { status: 201 });
  }

  const parsed = createContentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Check project, title, and keyword." }, { status: 400 });
  }

  const d = parsed.data;
  if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
    const assigned = await getAssignedProjectIdsForUser(auth.user.id);
    if (!assigned.includes(d.projectId)) {
      return NextResponse.json({ error: "Forbidden project" }, { status: 403 });
    }
  }

  const baseReq = normalizeContentRequirements(
    (d.requirements as Record<string, unknown>) ?? { wordFloor: d.wordCount }
  );
  const { proj, prof, reqObj } = await inheritProjectContextForCreation(d.projectId, baseReq);
  const initialBundle = {
    authorName: auth.user.displayName,
    auditReport: auditContentAgainstChecklist({
      title: d.title,
      targetKeyword: d.targetKeyword,
      bodyText: d.bodyText ?? "",
      requirements: reqObj,
      bundle: { authorName: auth.user.displayName },
      customChecklist: {},
      projectName: proj?.name,
      projectDomain: proj?.domain,
      projectNiche: prof?.niche,
      projectGuidelines: prof?.guidelines,
      projectCompetitors: prof?.competitors,
    }),
  };

  const [created] = await db
    .insert(contentItems)
    .values({
      projectId: d.projectId,
      authorUserId: auth.user.id,
      title: d.title,
      targetKeyword: d.targetKeyword,
      stage: "brief",
      wordCount: d.bodyText?.trim() ? countWordsClean(d.bodyText) : 0,
      docUrl: d.docUrl?.trim() || null,
      bodyText: d.bodyText ?? null,
      requirementsJson: reqObj as unknown as Record<string, unknown>,
      seoBundleJson: initialBundle as unknown as Record<string, unknown>,
    })
    .returning();

  return NextResponse.json({ item: serializeContentRow(created) }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`content-patch:${auth.user.id}`, 60, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const parsed = patchContentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update" }, { status: 400 });
  }

  const d = parsed.data;
  const [existing] = await db
    .select()
    .from(contentItems)
    .where(eq(contentItems.id, d.id))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Content item not found" }, { status: 404 });
  }

  if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
    const assigned = await getAssignedProjectIdsForUser(auth.user.id);
    if (!assigned.includes(existing.projectId)) {
      return NextResponse.json({ error: "Forbidden project" }, { status: 403 });
    }
  }

  const nextLiveUrl = d.liveUrl !== undefined ? d.liveUrl?.trim() || null : existing.liveUrl;
  let nextSeoCheck = existing.seoCheck ?? null;

  if (d.checkLive && nextLiveUrl) {
    try {
      const res = await safeFetchPublicUrl(nextLiveUrl, { timeoutMs: 8000 });
      const html = (await res.text()).slice(0, 262_144);
      nextSeoCheck = inspectOnPageHtml(html, res.status);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Fetch failed";
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  const nextTitle = d.title ?? existing.title;
  const nextKeyword = d.targetKeyword ?? existing.targetKeyword;
  const nextReqs = d.requirements
    ? normalizeContentRequirements({
        ...(existing.requirementsJson ?? {}),
        ...d.requirements,
      })
    : normalizeContentRequirements(existing.requirementsJson);

  let nextTitleFinal = nextTitle;
  let nextBody = d.bodyText !== undefined ? d.bodyText : existing.bodyText;
  let nextBundle = normalizeSeoBundle(
    d.seoBundle
      ? { ...(existing.seoBundleJson ?? {}), ...d.seoBundle }
      : existing.seoBundleJson
  );
  if (!nextBundle.authorName) {
    nextBundle.authorName = auth.user.displayName;
  }

  if (d.humanize) {
    if (nextBody) nextBody = humanizeContentMarkdown(nextBody);
    if (nextBundle.metaTitle) nextBundle.metaTitle = humanizePlainText(nextBundle.metaTitle);
    if (nextBundle.metaDesc) nextBundle.metaDesc = humanizePlainText(nextBundle.metaDesc);
    if (nextBundle.tldrAnswer) nextBundle.tldrAnswer = humanizePlainText(nextBundle.tldrAnswer);
    if (nextBundle.faqs?.length) {
      nextBundle.faqs = nextBundle.faqs.map((f) => ({
        question: humanizePlainText(f.question),
        answer: humanizePlainText(f.answer),
      }));
    }
  }

  let nextReviewerId = existing.reviewerUserId;
  if (d.signOffReview) {
    nextReviewerId = auth.user.id;
    nextBundle.reviewerName = auth.user.displayName;
    nextBundle.reviewedAt = new Date().toISOString();
  }

  if (nextReqs.includeSchema) {
    const [projMeta] = await db
      .select({ name: projects.name, domain: projects.domain })
      .from(projects)
      .where(eq(projects.id, existing.projectId))
      .limit(1);
    nextBundle.jsonLd = buildContentJsonLd({
      title: nextTitleFinal,
      metaDesc: nextBundle.metaDesc,
      canonicalUrl: nextLiveUrl || undefined,
      authorName: nextBundle.authorName,
      faqs: nextBundle.faqs,
      citations: nextBundle.citations,
      projectName: projMeta?.name,
      projectDomain: projMeta?.domain,
      targetKeyword: nextKeyword,
      requirements: nextReqs,
    });
  }

  const nextCustomChecklist = d.customChecklist ?? existing.customChecklist ?? {};

  if (d.autoFixKey) {
    const [[proj], [prof], projLinks, sibRows] = await Promise.all([
      db
        .select({ name: projects.name, domain: projects.domain })
        .from(projects)
        .where(eq(projects.id, existing.projectId))
        .limit(1),
      db
        .select({
          niche: projectProfiles.niche,
          guidelines: projectProfiles.guidelines,
          competitors: projectProfiles.competitors,
        })
        .from(projectProfiles)
        .where(eq(projectProfiles.projectId, existing.projectId))
        .limit(1),
      db
        .select({ url: targetLinks.url, label: targetLinks.label })
        .from(targetLinks)
        .where(
          and(
            eq(targetLinks.projectId, existing.projectId),
            eq(targetLinks.isActive, true)
          )
        )
        .limit(6),
      db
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
        .where(eq(contentItems.projectId, existing.projectId))
        .orderBy(desc(contentItems.updatedAt))
        .limit(30),
    ]);

    const clusterPlan = buildClusterInternalLinks(
      {
        id: existing.id,
        projectId: existing.projectId,
        title: nextTitleFinal,
        targetKeyword: nextKeyword,
        liveUrl: nextLiveUrl,
        targetUrl: nextReqs.targetUrl,
        clusterRole: (nextReqs.clusterRole ?? "standalone") as ClusterRole,
        hubItemId: nextReqs.hubItemId ?? null,
        pillarTag: nextReqs.pillarTag ?? "",
      },
      sibRows.map((s) => {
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
      proj?.domain || "example.com"
    );

    const fixed = autoFixContentBundle({
      projectName: proj?.name || "Client Project",
      projectDomain: proj?.domain || "example.com",
      projectNiche: prof?.niche ?? null,
      projectGuidelines: prof?.guidelines ?? null,
      projectCompetitors: prof?.competitors ?? null,
      clusterLinksMarkdown: clusterPlan.recommendedLinksMarkdown,
      title: nextTitleFinal,
      targetKeyword: nextKeyword,
      bodyText: nextBody,
      liveUrl: nextLiveUrl,
      seoCheck: nextSeoCheck,
      requirements: nextReqs,
      bundle: nextBundle,
      customChecklist: nextCustomChecklist,
      internalLinks: projLinks,
      authorName: nextBundle.authorName || auth.user.displayName,
      fixKey: d.autoFixKey as ContentFixKey | "all",
      siblingCorpus: sibRows.filter((s) => s.id !== existing.id),
    });
    nextTitleFinal = fixed.title;
    nextBody = fixed.bodyText;
    nextBundle = fixed.seoBundle;
  } else {
    const [[proj], [prof], sibRows] = await Promise.all([
      db.select({ name: projects.name, domain: projects.domain }).from(projects).where(eq(projects.id, existing.projectId)).limit(1),
      db.select({ niche: projectProfiles.niche, guidelines: projectProfiles.guidelines, competitors: projectProfiles.competitors }).from(projectProfiles).where(eq(projectProfiles.projectId, existing.projectId)).limit(1),
      db.select({ id: contentItems.id, title: contentItems.title, bodyText: contentItems.bodyText }).from(contentItems).where(eq(contentItems.projectId, existing.projectId)).limit(30),
    ]);
    nextBundle = {
      ...nextBundle,
      auditReport: auditContentAgainstChecklist({
        title: nextTitleFinal,
        targetKeyword: nextKeyword,
        bodyText: nextBody,
        liveUrl: nextLiveUrl,
        seoCheck: nextSeoCheck,
        requirements: nextReqs,
        bundle: nextBundle,
        customChecklist: nextCustomChecklist,
        projectName: proj?.name,
        projectDomain: proj?.domain,
        projectNiche: prof?.niche,
        projectGuidelines: prof?.guidelines,
        projectCompetitors: prof?.competitors,
        siblingCorpus: sibRows.filter((s) => s.id !== existing.id),
      }),
    };
  }

  const nextStage = d.stage ?? existing.stage;
  if (nextStage === "published" && nextLiveUrl) {
    const [proj] = await db
      .select({ domain: projects.domain })
      .from(projects)
      .where(eq(projects.id, existing.projectId))
      .limit(1);
    if (proj) {
      try {
        const resolved = resolveTargetUrlForProject(nextLiveUrl, proj.domain, true);
        await db
          .insert(targetLinks)
          .values({
            projectId: existing.projectId,
            url: nextLiveUrl,
            normalizedUrl: resolved.normalizedUrl,
            urlHash: resolved.hash,
            label: nextTitleFinal.slice(0, 160),
            createdBy: auth.user.id,
          })
          .onConflictDoNothing();
      } catch {
        // Invalid URL skips auto target registration cleanly
      }
    }
  }

  const computedWc =
    nextBody && nextBody.trim().length > 0
      ? countWordsClean(nextBody)
      : 0;

  const [updated] = await db
    .update(contentItems)
    .set({
      title: nextTitleFinal,
      targetKeyword: nextKeyword,
      stage: nextStage,
      wordCount: computedWc,
      docUrl: d.docUrl !== undefined ? d.docUrl?.trim() || null : existing.docUrl,
      bodyText: nextBody,
      liveUrl: nextLiveUrl,
      seoCheck: nextSeoCheck,
      requirementsJson: nextReqs as unknown as Record<string, unknown>,
      seoBundleJson: nextBundle as unknown as Record<string, unknown>,
      customChecklist: nextCustomChecklist,
      reviewNote:
        d.reviewNote !== undefined ? d.reviewNote?.trim() || null : existing.reviewNote,
      reviewerUserId:
        d.stage === "published" || d.stage === "qa"
          ? auth.user.id
          : nextReviewerId,
      updatedAt: new Date(),
    })
    .where(eq(contentItems.id, d.id))
    .returning();

  return NextResponse.json({ item: serializeContentRow(updated) });
}

export async function DELETE(request: Request) {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  const [existing] = await db
    .select({ id: contentItems.id, projectId: contentItems.projectId })
    .from(contentItems)
    .where(eq(contentItems.id, id))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
    const assigned = await getAssignedProjectIdsForUser(auth.user.id);
    if (!assigned.includes(existing.projectId)) {
      return NextResponse.json({ error: "Forbidden project" }, { status: 403 });
    }
  }

  await db.delete(contentItems).where(eq(contentItems.id, id));
  return NextResponse.json({ deletedId: id });
}
