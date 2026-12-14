import { NextResponse } from "next/server";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  backlinks,
  contentItems,
  projectKeywords,
  projectLocations,
  projectProfiles,
  projects,
  targetLinks,
  users,
} from "@/db/schema";
import { discoverProjectTargetUrls, isSitemapOrFeedUrl } from "@/lib/backlink-sync";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { resolveOsmLocationContext } from "@/lib/free-geo-osm";
import {
  fetchFreeCruxMetrics,
  fetchFreePageSpeedInsights,
  fetchGscSites,
  inspectFreeDomainSignals,
} from "@/lib/free-seo-apis";
import { getStoredGoogleApiKey, getValidGoogleAccessToken } from "@/lib/integration-store";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { normalizeProjectGroup, parseProjectTags } from "@/lib/project-tags";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getAssignedProjectIdsForUser } from "@/lib/rbac-server";
import { normalizeAndHashUrl, normalizeProjectDomain } from "@/lib/url";

export const dynamic = "force-dynamic";

const updateProfileSchema = z.object({
  projectId: z.coerce.number().int().positive(),
  name: z.string().trim().min(1).max(160).optional(),
  domain: z.string().trim().min(3).max(255).optional(),
  status: z.enum(["active", "paused", "archived"]).optional(),
  leadUserId: z.coerce.number().int().positive().nullable().optional(),
  tier: z.enum(["A", "B", "C"]).optional(),
  country: z.string().trim().min(1).max(32).optional(),
  niche: z.string().trim().max(80).nullable().optional(),
  clientName: z.string().trim().max(120).nullable().optional(),
  clientEmail: z.string().trim().max(255).nullable().optional(),
  cmsUrl: z.string().trim().max(500).nullable().optional(),
  credentials: z.string().max(4000).nullable().optional(),
  competitors: z.string().max(2000).nullable().optional(),
  guidelines: z.string().max(4000).nullable().optional(),
  checklist: z.record(z.string(), z.boolean()).optional(),
  monthlySummary: z.string().max(4000).nullable().optional(),
  monthlyLinksQuota: z.coerce.number().int().min(1).max(2000).optional(),
  monthlyArticlesQuota: z.coerce.number().int().min(0).max(500).optional(),
  groupName: z.string().trim().max(80).nullable().optional(),
  tags: z.union([z.array(z.string().max(32)), z.string().max(500)]).optional(),
});

const keywordActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add_keyword"),
    projectId: z.coerce.number().int().positive(),
    keyword: z.string().trim().min(1).max(200),
    targetUrl: z.string().trim().min(1).max(500),
    country: z.string().trim().min(1).max(24).default("US"),
    currentPos: z.coerce.number().int().min(1).max(200).nullable().optional(),
    priority: z.enum(["High", "Normal"]).default("Normal"),
  }),
  z.object({
    action: z.literal("bulk_keywords"),
    projectId: z.coerce.number().int().positive(),
    rawLines: z.string().min(1).max(20000),
    country: z.string().trim().min(1).max(24).default("US"),
  }),
  z.object({
    action: z.literal("update_keyword"),
    id: z.coerce.number().int().positive(),
    projectId: z.coerce.number().int().positive(),
    currentPos: z.coerce.number().int().min(1).max(200).nullable().optional(),
    gscClicks: z.coerce.number().int().min(0).optional(),
    gscImpressions: z.coerce.number().int().min(0).optional(),
    priority: z.enum(["High", "Normal"]).optional(),
  }),
  z.object({
    action: z.literal("delete_keyword"),
    id: z.coerce.number().int().positive(),
    projectId: z.coerce.number().int().positive(),
  }),
  z.object({
    action: z.literal("import_sitemap_targets"),
    projectId: z.coerce.number().int().positive(),
  }),
  z.object({
    action: z.literal("free_site_audit"),
    projectId: z.coerce.number().int().positive(),
  }),
  z.object({
    action: z.literal("add_osm_location"),
    projectId: z.coerce.number().int().positive(),
    query: z.string().trim().min(2).max(120),
  }),
]);

async function checkProjectAllowed(
  userId: number,
  role: "admin" | "employee",
  strictIsolation: boolean | undefined,
  projectId: number
): Promise<boolean> {
  if (role === "admin" || !strictIsolation) return true;
  const assigned = await getAssignedProjectIdsForUser(userId);
  return assigned.includes(projectId);
}

export async function GET(request: Request) {
  const auth = await requireModuleApi("canViewManage");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const canSecrets =
    auth.user.role === "admin" || Boolean(auth.user.permissions?.canViewProjectSecrets);
  const { searchParams } = new URL(request.url);
  const requestedPid = Number(searchParams.get("projectId"));

  let allowedIds: number[] | null = null;
  if (auth.user.role === "employee" && auth.user.permissions?.strictProjectIsolation) {
    allowedIds = await getAssignedProjectIdsForUser(auth.user.id);
    if (allowedIds.length === 0) {
      return NextResponse.json({ projects: [], staff: [], detail: null });
    }
  }

  if (Number.isInteger(requestedPid) && requestedPid > 0) {
    if (allowedIds && !allowedIds.includes(requestedPid)) {
      return NextResponse.json({ error: "Forbidden project access" }, { status: 403 });
    }

    const [[proj], [profile], keywords, [linkStats], [contentStats]] = await Promise.all([
      db.select().from(projects).where(eq(projects.id, requestedPid)).limit(1),
      db
        .select()
        .from(projectProfiles)
        .where(eq(projectProfiles.projectId, requestedPid))
        .limit(1),
      db
        .select()
        .from(projectKeywords)
        .where(eq(projectKeywords.projectId, requestedPid))
        .orderBy(asc(projectKeywords.currentPos), asc(projectKeywords.id)),
      db
        .select({
          total: sql<number>`COUNT(*)::int`,
          verified: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} = 'verified')::int`,
          broken: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} IN ('broken','lost'))::int`,
          lastDate: sql<string | null>`MAX(${backlinks.publishDate})::text`,
        })
        .from(backlinks)
        .where(eq(backlinks.projectId, requestedPid)),
      db
        .select({
          total: sql<number>`COUNT(*)::int`,
          published: sql<number>`COUNT(*) FILTER (WHERE ${contentItems.stage} = 'published')::int`,
        })
        .from(contentItems)
        .where(eq(contentItems.projectId, requestedPid)),
    ]);

    if (!proj) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    return NextResponse.json({
      detail: {
        project: {
          ...proj,
          groupName: proj.groupName ?? null,
          tags: parseProjectTags(proj.tags),
        },
        profile: {
          projectId: proj.id,
          leadUserId: profile?.leadUserId ?? null,
          tier: profile?.tier ?? "B",
          country: profile?.country ?? "US",
          niche: profile?.niche ?? "",
          clientName: profile?.clientName ?? "",
          clientEmail: canSecrets ? profile?.clientEmail ?? "" : "",
          cmsUrl: profile?.cmsUrl ?? "",
          credentials: canSecrets && profile?.encryptedCredentials
            ? decryptSecret(profile.encryptedCredentials) ?? ""
            : "",
          competitors: profile?.competitors ?? "",
          guidelines: profile?.guidelines ?? "",
          checklist: profile?.checklist ?? {
            gsc: false,
            ga4: false,
            sitemap: false,
            meta: false,
            schema: false,
          },
          monthlySummary: profile?.monthlySummary ?? "",
          monthlyLinksQuota: profile?.monthlyLinksQuota ?? 20,
          monthlyArticlesQuota: profile?.monthlyArticlesQuota ?? 4,
        },
        canViewSecrets: canSecrets,
        keywords,
        linkStats: linkStats ?? { total: 0, verified: 0, broken: 0, lastDate: null },
        contentStats: contentStats ?? { total: 0, published: 0 },
      },
    });
  }

  const projectQuery = allowedIds
    ? db.select().from(projects).where(inArray(projects.id, allowedIds)).orderBy(asc(projects.name))
    : db.select().from(projects).orderBy(asc(projects.name));

  const [projectRows, profileRows, linkAgg, kwAgg, staffRows] = await Promise.all([
    projectQuery,
    db.select().from(projectProfiles),
    db
      .select({
        projectId: backlinks.projectId,
        totalLinks: sql<number>`COUNT(*)::int`,
        brokenLinks: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} IN ('broken','lost'))::int`,
        lastLinkDate: sql<string | null>`MAX(${backlinks.publishDate})::text`,
      })
      .from(backlinks)
      .groupBy(backlinks.projectId),
    db
      .select({
        projectId: projectKeywords.projectId,
        totalKws: sql<number>`COUNT(*)::int`,
        droppedKws: sql<number>`COUNT(*) FILTER (WHERE ${projectKeywords.previousPos} IS NOT NULL AND ${projectKeywords.currentPos} > ${projectKeywords.previousPos} + 5)::int`,
      })
      .from(projectKeywords)
      .groupBy(projectKeywords.projectId),
    db
      .select({
        id: users.id,
        displayName: users.displayName,
        role: users.role,
      })
      .from(users)
      .where(eq(users.isActive, true))
      .orderBy(asc(users.displayName)),
  ]);

  const profMap = new Map(profileRows.map((p) => [p.projectId, p]));
  const linkMap = new Map(linkAgg.map((l) => [l.projectId, l]));
  const kwMap = new Map(kwAgg.map((k) => [k.projectId, k]));

  const summaryList = projectRows.map((p) => {
    const prof = profMap.get(p.id);
    const lStats = linkMap.get(p.id);
    const kStats = kwMap.get(p.id);
    const broken = lStats?.brokenLinks ?? 0;
    const drops = kStats?.droppedKws ?? 0;
    const totalLinks = lStats?.totalLinks ?? 0;
    return {
      id: p.id,
      name: p.name,
      domain: p.domain,
      isActive: p.isActive,
      reportToken: p.reportToken,
      groupName: p.groupName ?? null,
      tags: parseProjectTags(p.tags),
      tier: prof?.tier ?? "B",
      country: prof?.country ?? "US",
      niche: prof?.niche ?? "",
      leadUserId: prof?.leadUserId ?? null,
      totalLinks,
      brokenLinks: broken,
      lastLinkDate: lStats?.lastLinkDate ?? null,
      totalKeywords: kStats?.totalKws ?? 0,
      droppedKeywords: drops,
      hasAlert: broken > 0 || drops > 0 || totalLinks === 0,
    };
  });

  return NextResponse.json({
    projects: summaryList,
    staff: staffRows,
    canViewSecrets: canSecrets,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireModuleApi("canViewManage");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`manage-patch:${auth.user.id}`, 40, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid project details" }, { status: 400 });
  }

  const d = parsed.data;
  const allowed = await checkProjectAllowed(
    auth.user.id,
    auth.user.role,
    auth.user.permissions?.strictProjectIsolation,
    d.projectId
  );
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden project access" }, { status: 403 });
  }

  const canSecrets =
    auth.user.role === "admin" || Boolean(auth.user.permissions?.canViewProjectSecrets);

  const [existing] = await db
    .select()
    .from(projectProfiles)
    .where(eq(projectProfiles.projectId, d.projectId))
    .limit(1);

  const encryptedCreds =
    canSecrets && d.credentials !== undefined
      ? d.credentials?.trim()
        ? encryptSecret(d.credentials.trim())
        : null
      : existing?.encryptedCredentials ?? null;

  const clientEmailVal =
    canSecrets && d.clientEmail !== undefined
      ? d.clientEmail?.trim() || null
      : existing?.clientEmail ?? null;

  const values = {
    projectId: d.projectId,
    leadUserId: d.leadUserId !== undefined ? d.leadUserId : existing?.leadUserId ?? null,
    tier: d.tier ?? existing?.tier ?? "B",
    country: d.country ?? existing?.country ?? "US",
    niche: d.niche !== undefined ? d.niche?.trim() || null : existing?.niche ?? null,
    clientName:
      d.clientName !== undefined ? d.clientName?.trim() || null : existing?.clientName ?? null,
    clientEmail: clientEmailVal,
    cmsUrl: d.cmsUrl !== undefined ? d.cmsUrl?.trim() || null : existing?.cmsUrl ?? null,
    encryptedCredentials: encryptedCreds,
    competitors:
      d.competitors !== undefined
        ? d.competitors?.trim() || null
        : existing?.competitors ?? null,
    guidelines:
      d.guidelines !== undefined ? d.guidelines?.trim() || null : existing?.guidelines ?? null,
    checklist: d.checklist ?? existing?.checklist ?? {
      gsc: false,
      ga4: false,
      sitemap: false,
      meta: false,
      schema: false,
    },
    monthlySummary:
      d.monthlySummary !== undefined
        ? d.monthlySummary?.trim() || null
        : existing?.monthlySummary ?? null,
    monthlyLinksQuota: d.monthlyLinksQuota ?? existing?.monthlyLinksQuota ?? 20,
    monthlyArticlesQuota: d.monthlyArticlesQuota ?? existing?.monthlyArticlesQuota ?? 4,
    updatedAt: new Date(),
  };

  if (existing) {
    await db
      .update(projectProfiles)
      .set(values)
      .where(eq(projectProfiles.projectId, d.projectId));
  } else {
    await db.insert(projectProfiles).values(values);
  }

  if (
    d.name !== undefined ||
    d.domain !== undefined ||
    d.status !== undefined ||
    d.groupName !== undefined ||
    d.tags !== undefined
  ) {
    const projUpdates: {
      name?: string;
      domain?: string;
      status?: string;
      isActive?: boolean;
      groupName?: string | null;
      tags?: string[];
    } = {};
    if (d.name !== undefined) projUpdates.name = d.name;
    if (d.domain !== undefined) {
      try {
        projUpdates.domain = normalizeProjectDomain(d.domain);
      } catch (err) {
        return NextResponse.json(
          { error: err instanceof Error ? err.message : "Invalid domain" },
          { status: 400 }
        );
      }
    }
    if (d.status !== undefined && auth.user.role === "admin") {
      projUpdates.status = d.status;
      projUpdates.isActive = d.status === "active";
    }
    if (d.groupName !== undefined) {
      projUpdates.groupName = normalizeProjectGroup(d.groupName);
    }
    if (d.tags !== undefined) {
      projUpdates.tags = parseProjectTags(d.tags);
    }
    try {
      await db
        .update(projects)
        .set(projUpdates)
        .where(eq(projects.id, d.projectId));
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === "23505") {
        return NextResponse.json({ error: "Domain already exists" }, { status: 409 });
      }
      throw err;
    }
  }

  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewManage");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`manage-kw:${auth.user.id}`, 40, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const parsed = keywordActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid keyword input" }, { status: 400 });
  }

  const d = parsed.data;
  const allowed = await checkProjectAllowed(
    auth.user.id,
    auth.user.role,
    auth.user.permissions?.strictProjectIsolation,
    d.projectId
  );
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden project access" }, { status: 403 });
  }

  if (d.action === "free_site_audit") {
    const [proj] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, d.projectId))
      .limit(1);
    if (!proj) return NextResponse.json({ error: "Project not found" }, { status: 404 });

    const cleanDomain = proj.domain.toLowerCase().replace(/^www\./, "");
    const homeUrl = `https://${proj.domain}/`;
    const [apiKey, gToken, psi, crux, intel, sitemapUrls] = await Promise.all([
      getStoredGoogleApiKey(),
      getValidGoogleAccessToken(),
      fetchFreePageSpeedInsights(homeUrl, null, "mobile").catch(() => null),
      fetchFreeCruxMetrics(homeUrl, null).catch(() => null),
      inspectFreeDomainSignals(proj.domain),
      discoverProjectTargetUrls(proj.domain).catch(() => []),
    ]);
    const finalPsi =
      psi && (!psi.error || !apiKey)
        ? psi
        : apiKey
        ? await fetchFreePageSpeedInsights(homeUrl, apiKey, "mobile").catch(() => psi)
        : psi;
    const finalCrux = apiKey
      ? await fetchFreeCruxMetrics(homeUrl, apiKey).catch(() => crux)
      : crux;

    let gscMatched = false;
    if (gToken) {
      try {
        const gSites = await fetchGscSites(gToken);
        gscMatched = gSites.some((s) => {
          const su = s.siteUrl.toLowerCase();
          return su === `sc-domain:${cleanDomain}` || su.includes(`://${cleanDomain}`);
        });
      } catch {
        // Ignore non-fatal GSC check
      }
    }

    const [curProf] = await db
      .select()
      .from(projectProfiles)
      .where(eq(projectProfiles.projectId, d.projectId))
      .limit(1);
    const curCheck = curProf?.checklist ?? {
      gsc: false,
      ga4: false,
      sitemap: false,
      meta: false,
      schema: false,
    };
    const nextChecklist = {
      ...curCheck,
      gsc: Boolean(curCheck.gsc || gscMatched),
      sitemap: Boolean(curCheck.sitemap || sitemapUrls.length > 0),
      meta: Boolean(curCheck.meta || ((finalPsi?.seoScore ?? 0) >= 80)),
    };

    if (curProf) {
      await db
        .update(projectProfiles)
        .set({ checklist: nextChecklist, updatedAt: new Date() })
        .where(eq(projectProfiles.projectId, d.projectId));
    } else {
      await db.insert(projectProfiles).values({
        projectId: d.projectId,
        checklist: nextChecklist,
      });
    }

    return NextResponse.json({
      audit: {
        domain: proj.domain,
        gscVerified: gscMatched,
        sitemapUrlsFound: sitemapUrls.length,
        pageSpeed: finalPsi,
        crux: finalCrux,
        domainSignals: intel,
      },
      checklist: nextChecklist,
    });
  }

  if (d.action === "add_osm_location") {
    const osm = await resolveOsmLocationContext({ keyword: d.query, forceRefresh: true });
    if (!osm.city && !osm.locality && !osm.stateName) {
      return NextResponse.json(
        { error: osm.errorNote || "Location not found in OpenStreetMap" },
        { status: 404 }
      );
    }
    const label = [osm.locality, osm.city, osm.stateCode || osm.stateName]
      .filter(Boolean)
      .join(", ")
      .slice(0, 120);
    const [loc] = await db
      .insert(projectLocations)
      .values({
        projectId: d.projectId,
        label,
        city: (osm.city || osm.locality || null)?.slice(0, 80) ?? null,
        country: osm.countryCode === "GLOBAL" ? "US" : osm.countryCode,
      })
      .onConflictDoNothing()
      .returning();
    return NextResponse.json({ location: loc ?? { label, city: osm.city }, osm }, { status: 201 });
  }

  if (d.action === "import_sitemap_targets") {
    const [proj] = await db
      .select({ id: projects.id, domain: projects.domain })
      .from(projects)
      .where(eq(projects.id, d.projectId))
      .limit(1);
    if (!proj) return NextResponse.json({ error: "Project not found" }, { status: 404 });

    const existingLinks = await db
      .select({ id: targetLinks.id, url: targetLinks.url, urlHash: targetLinks.urlHash })
      .from(targetLinks)
      .where(eq(targetLinks.projectId, proj.id));

    // Prune/deactivate previously imported raw sitemap XML/GZ rows without cascading backlinks
    const badSitemapIds = existingLinks
      .filter((e) => isSitemapOrFeedUrl(e.url))
      .map((e) => e.id);
    if (badSitemapIds.length > 0) {
      const referenced = await db
        .selectDistinct({ targetLinkId: backlinks.targetLinkId })
        .from(backlinks)
        .where(inArray(backlinks.targetLinkId, badSitemapIds));
      const refSet = new Set(referenced.map((r) => r.targetLinkId));
      const deletableIds = badSitemapIds.filter((id) => !refSet.has(id));
      const disableIds = badSitemapIds.filter((id) => refSet.has(id));
      if (deletableIds.length > 0) {
        await db.delete(targetLinks).where(inArray(targetLinks.id, deletableIds));
      }
      if (disableIds.length > 0) {
        await db
          .update(targetLinks)
          .set({ isActive: false })
          .where(inArray(targetLinks.id, disableIds));
      }
    }

    const found = (await discoverProjectTargetUrls(proj.domain, 25)).filter(
      (item) => !isSitemapOrFeedUrl(item.url)
    );
    const existingSet = new Set(
      existingLinks.filter((e) => !isSitemapOrFeedUrl(e.url)).map((e) => e.urlHash)
    );
    const rowsToInsert = found
      .map((item) => {
        try {
          const norm = normalizeAndHashUrl(item.url);
          return {
            projectId: proj.id,
            url: norm.normalizedUrl,
            normalizedUrl: norm.normalizedUrl,
            urlHash: norm.hash,
            label: item.label,
            isActive: true,
          };
        } catch {
          return null;
        }
      })
      .filter((r): r is NonNullable<typeof r> => r !== null && !existingSet.has(r.urlHash));

    if (rowsToInsert.length > 0) {
      await db.insert(targetLinks).values(rowsToInsert).onConflictDoNothing();
    }
    return NextResponse.json({ addedCount: rowsToInsert.length, totalFound: found.length });
  }

  if (d.action === "delete_keyword") {
    await db
      .delete(projectKeywords)
      .where(and(eq(projectKeywords.id, d.id), eq(projectKeywords.projectId, d.projectId)));
    return NextResponse.json({ deletedId: d.id });
  }

  if (d.action === "update_keyword") {
    const [cur] = await db
      .select()
      .from(projectKeywords)
      .where(and(eq(projectKeywords.id, d.id), eq(projectKeywords.projectId, d.projectId)))
      .limit(1);
    if (!cur) return NextResponse.json({ error: "Keyword not found" }, { status: 404 });

    const nextPos = d.currentPos !== undefined ? d.currentPos : cur.currentPos;
    const prevPos =
      d.currentPos !== undefined && cur.currentPos !== null && d.currentPos !== cur.currentPos
        ? cur.currentPos
        : cur.previousPos;
    const nextBest =
      nextPos !== null
        ? cur.bestPos !== null
          ? Math.min(cur.bestPos, nextPos)
          : nextPos
        : cur.bestPos;

    const [updated] = await db
      .update(projectKeywords)
      .set({
        currentPos: nextPos,
        previousPos: prevPos,
        bestPos: nextBest,
        gscClicks: d.gscClicks ?? cur.gscClicks,
        gscImpressions: d.gscImpressions ?? cur.gscImpressions,
        priority: d.priority ?? cur.priority,
        lastCheckedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(projectKeywords.id, d.id))
      .returning();

    return NextResponse.json({ keyword: updated });
  }

  if (d.action === "bulk_keywords") {
    const [proj] = await db
      .select({ domain: projects.domain })
      .from(projects)
      .where(eq(projects.id, d.projectId))
      .limit(1);
    const defaultUrl = proj ? `https://${proj.domain}/` : "/";

    const lines = d.rawLines
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 200);

    const rowsToInsert = lines.map((line) => {
      const parts = line.split(/[,\t|]/).map((s) => s.trim());
      const kw = (parts[0] || "").slice(0, 200);
      const url = parts[1] || defaultUrl;
      const posNum = parts[2] ? Number(parts[2]) : NaN;
      const pos =
        Number.isInteger(posNum) && posNum >= 1 && posNum <= 200 ? posNum : null;
      return {
        projectId: d.projectId,
        keyword: kw,
        targetUrl: url,
        country: d.country,
        currentPos: pos,
        bestPos: pos,
        lastCheckedAt: pos !== null ? new Date() : null,
      };
    }).filter((r) => r.keyword.length > 0);

    if (rowsToInsert.length === 0) {
      return NextResponse.json({ error: "No valid keywords found" }, { status: 400 });
    }

    const inserted = await db.insert(projectKeywords).values(rowsToInsert).returning();
    return NextResponse.json({ keywords: inserted }, { status: 201 });
  }

  // add_keyword
  const [created] = await db
    .insert(projectKeywords)
    .values({
      projectId: d.projectId,
      keyword: d.keyword,
      targetUrl: d.targetUrl,
      country: d.country,
      currentPos: d.currentPos ?? null,
      bestPos: d.currentPos ?? null,
      priority: d.priority,
      lastCheckedAt: d.currentPos ? new Date() : null,
    })
    .returning();

  return NextResponse.json({ keyword: created }, { status: 201 });
}
