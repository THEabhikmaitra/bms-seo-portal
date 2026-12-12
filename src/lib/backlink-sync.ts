import { and, asc, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  backlinkLinkTypes,
  backlinkTypes,
  backlinks,
  projects,
  targetLinks,
} from "@/db/schema";
import { getTodayDateString } from "@/lib/dates";
import { checkAndPersistSingleBacklink } from "@/lib/http-checker";
import { enrichDomainMetadata } from "@/lib/site-meta";
import { normalizeAndHashUrl, safeFetchPublicUrl } from "@/lib/url";

export async function logBacklinkFromModule(params: {
  employeeId: number;
  publishedUrl: string;
  targetUrlHint?: string | null;
  projectId?: number | null;
  preferredTypeName?: string;
  anchorText?: string | null;
}): Promise<
  | { ok: true; backlinkId: number; duplicate: boolean; projectId: number }
  | { ok: false; error: string }
> {
  let normalized: ReturnType<typeof normalizeAndHashUrl>;
  try {
    normalized = normalizeAndHashUrl(params.publishedUrl);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Invalid published URL",
    };
  }

  // Pick explicit project, or match by targetUrlHost, or fallback to first active project
  let resolvedProject: { id: number; domain: string } | undefined;
  if (params.projectId) {
    [resolvedProject] = await db
      .select({ id: projects.id, domain: projects.domain })
      .from(projects)
      .where(and(eq(projects.id, params.projectId), eq(projects.isActive, true)))
      .limit(1);
  }
  if (!resolvedProject && params.targetUrlHint) {
    try {
      const hintDomain = new URL(
        params.targetUrlHint.startsWith("http")
          ? params.targetUrlHint
          : `https://${params.targetUrlHint}`
      ).hostname
        .toLowerCase()
        .replace(/^www\./, "");
      const allActive = await db
        .select({ id: projects.id, domain: projects.domain })
        .from(projects)
        .where(eq(projects.isActive, true))
        .orderBy(asc(projects.id));
      resolvedProject =
        allActive.find(
          (p) => hintDomain === p.domain || hintDomain.endsWith(`.${p.domain}`)
        ) ?? allActive[0];
    } catch {
      // ignore invalid hint
    }
  }
  if (!resolvedProject) {
    [resolvedProject] = await db
      .select({ id: projects.id, domain: projects.domain })
      .from(projects)
      .where(eq(projects.isActive, true))
      .orderBy(asc(projects.id))
      .limit(1);
  }
  if (!resolvedProject) {
    return { ok: false, error: "No active project found to attach backlink" };
  }

  // Ensure a targetLink exists for this project
  let targetUrlStr = params.targetUrlHint?.trim() || `https://${resolvedProject.domain}/`;
  if (targetUrlStr.startsWith("/")) {
    targetUrlStr = `https://${resolvedProject.domain}${targetUrlStr}`;
  } else if (!/^https?:\/\//i.test(targetUrlStr)) {
    targetUrlStr = `https://${resolvedProject.domain}/`;
  }

  const normTarget = normalizeAndHashUrl(targetUrlStr);
  let [tLink] = await db
    .select({ id: targetLinks.id })
    .from(targetLinks)
    .where(
      and(
        eq(targetLinks.projectId, resolvedProject.id),
        eq(targetLinks.urlHash, normTarget.hash)
      )
    )
    .limit(1);

  if (!tLink) {
    [tLink] = await db
      .insert(targetLinks)
      .values({
        projectId: resolvedProject.id,
        url: normTarget.normalizedUrl,
        normalizedUrl: normTarget.normalizedUrl,
        urlHash: normTarget.hash,
        label: "Module Auto-Target",
        isActive: true,
      })
      .onConflictDoNothing()
      .returning({ id: targetLinks.id });
    if (!tLink) {
      [tLink] = await db
        .select({ id: targetLinks.id })
        .from(targetLinks)
        .where(
          and(
            eq(targetLinks.projectId, resolvedProject.id),
            eq(targetLinks.urlHash, normTarget.hash)
          )
        )
        .limit(1);
    }
  }

  // Pick matching backlinkType or first active type
  const types = await db
    .select({ id: backlinkTypes.id, name: backlinkTypes.name })
    .from(backlinkTypes)
    .where(eq(backlinkTypes.isActive, true))
    .orderBy(asc(backlinkTypes.id));
  if (types.length === 0) {
    return { ok: false, error: "No active backlink types configured" };
  }
  const preferred = params.preferredTypeName
    ? types.find((t) =>
        t.name.toLowerCase().includes(params.preferredTypeName!.toLowerCase())
      )
    : undefined;
  const typeId = preferred?.id ?? types[0].id;

  const [existingDup] = await db
    .select({ id: backlinks.id })
    .from(backlinks)
    .where(eq(backlinks.publishedUrlHash, normalized.hash))
    .limit(1);
  if (existingDup) {
    return {
      ok: true,
      backlinkId: existingDup.id,
      duplicate: true,
      projectId: resolvedProject.id,
    };
  }

  const [inserted] = await db
    .insert(backlinks)
    .values({
      projectId: resolvedProject.id,
      employeeId: params.employeeId,
      backlinkTypeId: typeId,
      targetLinkId: tLink.id,
      publishedUrl: normalized.normalizedUrl,
      publishedUrlHash: normalized.hash,
      backlinkDomain: normalized.domain,
      publishDate: getTodayDateString(),
      isVisibleInReport: true,
      anchorText: params.anchorText?.trim().slice(0, 300) || null,
      qaStatus: "pending",
      versionCount: 1,
    })
    .returning({ id: backlinks.id });

  await db
    .insert(backlinkLinkTypes)
    .values({ backlinkId: inserted.id, backlinkTypeId: typeId })
    .onConflictDoNothing();

  void checkAndPersistSingleBacklink(inserted.id).catch(() => {});
  void enrichDomainMetadata(normalized.domain, [typeId]).catch(() => {});

  return {
    ok: true,
    backlinkId: inserted.id,
    duplicate: false,
    projectId: resolvedProject.id,
  };
}

export async function discoverProjectTargetUrls(
  domain: string,
  limit = 20
): Promise<Array<{ url: string; label: string }>> {
  const clean = domain.replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase();
  const discovered = new Map<string, string>();
  discovered.set(`https://${clean}/`, "Homepage");

  // Try sitemap.xml first, then fallback to homepage links
  const candidates = [`https://${clean}/sitemap.xml`, `https://${clean}/`];
  for (const endpoint of candidates) {
    try {
      const res = await safeFetchPublicUrl(endpoint, { timeoutMs: 4000, maxRedirects: 2 });
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        continue;
      }
      const text = await res.text();
      if (endpoint.endsWith("sitemap.xml")) {
        const locRe = /<loc>\s*(https?:\/\/[^<\s]+)\s*<\/loc>/gi;
        let m: RegExpExecArray | null;
        while ((m = locRe.exec(text)) !== null && discovered.size < limit) {
          try {
            const u = new URL(m[1]);
            const host = u.hostname.toLowerCase().replace(/^www\./, "");
            if (host === clean || host.endsWith(`.${clean}`)) {
              const label =
                u.pathname === "/"
                  ? "Homepage"
                  : u.pathname.replace(/^\/|\/$/g, "").slice(0, 60);
              discovered.set(u.origin + u.pathname, label || "Page");
            }
          } catch {
            // ignore bad URL
          }
        }
        if (discovered.size > 1) break;
      } else {
        const hrefRe = /href=["']([^"']+)["']/gi;
        let m: RegExpExecArray | null;
        while ((m = hrefRe.exec(text)) !== null && discovered.size < limit) {
          const raw = m[1].trim();
          if (raw.startsWith("#") || raw.startsWith("mailto:") || raw.startsWith("tel:")) {
            continue;
          }
          try {
            const u = new URL(raw, `https://${clean}/`);
            const host = u.hostname.toLowerCase().replace(/^www\./, "");
            if (
              (host === clean || host.endsWith(`.${clean}`)) &&
              !/\.(css|js|png|jpg|jpeg|svg|webp|ico|woff2?|pdf)$/i.test(u.pathname)
            ) {
              const label =
                u.pathname === "/"
                  ? "Homepage"
                  : u.pathname.replace(/^\/|\/$/g, "").slice(0, 60);
              discovered.set(u.origin + u.pathname, label || "Page");
            }
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // continue to fallback
    }
  }

  return Array.from(discovered.entries()).map(([url, label]) => ({ url, label }));
}

export async function getRecentDomainCooldownsForProjects(
  projectIds: number[],
  minDateYmd: string
): Promise<Array<{ projectId: number; domain: string }>> {
  if (projectIds.length === 0) return [];
  const rows = await db
    .selectDistinct({
      projectId: backlinks.projectId,
      domain: backlinks.backlinkDomain,
    })
    .from(backlinks)
    .where(
      and(
        inArray(backlinks.projectId, projectIds),
        gte(backlinks.publishDate, minDateYmd)
      )
    )
    .limit(5000);
  return rows;
}
