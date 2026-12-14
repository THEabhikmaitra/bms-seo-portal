import {
  parseMarkdownH2Sections,
  detectKeywordCannibalization,
  type ClusterRole,
} from "./content-cluster";
import { extractGeography, analyzeTopicContext } from "./content-intent";
import {
  countWordsClean,
  type ContentRequirements,
  type OldContentAuditSummary,
} from "./content-engine";
import { decodeHtmlEntities, safeFetchPublicUrl } from "./url";

export interface SerpResultItem {
  title: string;
  url: string;
  domain: string;
  snippet: string;
}

export interface CompetitorPageSnapshot {
  url: string;
  domain: string;
  title: string;
  wordCount: number;
  h1: string;
  h2List: string[];
  h3Count: number;
  avgSentenceWords: number;
  fleschGrade: number;
  toneLabel: string;
  tableCount: number;
  listItemCount: number;
  faqCount: number;
  schemaTypes: string[];
  hasPricingNumbers: boolean;
  hasPhoneOrAddress: boolean;
  hasCredentials: boolean;
  hasHoursOrEmergency: boolean;
  hasInsuranceOrPayment: boolean;
  entitiesFound: string[];
}

export interface SerpIntelligenceSnapshot {
  analyzedAt: string;
  queryUsed: string;
  competitorCount: number;
  competitors: Array<{
    domain: string;
    title: string;
    url: string;
    wordCount: number;
    readingGrade: number;
    toneLabel: string;
    h2Count: number;
    schemaTypes: string[];
  }>;
  medianWordCount: number;
  recommendedWordTarget: number;
  targetReadingGrade: number;
  dominantTone: string;
  tableStakesTopics: string[];
  commonSchemas: string[];
  uncontestedGaps: string[];
  aeoQuestions: string[];
  blockedOrEmptyReason?: string;
}

const AGGREGATOR_DOMAINS = new Set([
  "yelp.com",
  "yellowpages.com",
  "healthgrades.com",
  "zocdoc.com",
  "vitals.com",
  "webmd.com",
  "mapquest.com",
  "facebook.com",
  "instagram.com",
  "linkedin.com",
  "youtube.com",
  "tiktok.com",
  "bbb.org",
  "opencare.com",
  "expertise.com",
  "threebestrated.com",
]);

interface CachedSerpEntry {
  expiresAt: number;
  data: SerpIntelligenceSnapshot;
}

const SERP_CACHE = new Map<string, CachedSerpEntry>();
const MAX_SERP_CACHE = 120;

function stripDangerousHtmlBlocks(raw: string): string {
  let out = String(raw || "");
  let prev: string;
  do {
    prev = out;
    out = out
      .replace(/<script\b[^>]*>[\s\S]*?<\/\s*script[^>]*>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/\s*style[^>]*>/gi, " ")
      .replace(/<noscript\b[^>]*>[\s\S]*?<\/\s*noscript[^>]*>/gi, " ")
      .replace(/<svg\b[^>]*>[\s\S]*?<\/\s*svg[^>]*>/gi, " ");
  } while (out !== prev);
  return out;
}

function stripTagsClean(html: string): string {
  const stripped = stripDangerousHtmlBlocks(html)
    .replace(/<[^>]{0,1000}>/g, " ")
    .replace(/[<>]/g, " ");
  return decodeHtmlEntities(stripped)
    .replace(/\s+/g, " ")
    .trim();
}

function estimateSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, "");
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

export function computeFleschKincaidGrade(text: string): {
  avgSentenceWords: number;
  fleschGrade: number;
} {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => countWordsClean(s) >= 3);
  const words = text.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w));
  if (words.length < 20 || sentences.length === 0) {
    return { avgSentenceWords: 15, fleschGrade: 8 };
  }
  const avgSentenceWords = Math.round((words.length / sentences.length) * 10) / 10;
  let syllables = 0;
  const sample = words.slice(0, 600);
  for (const w of sample) syllables += estimateSyllables(w);
  const avgSyllablesPerWord = syllables / Math.max(1, sample.length);
  const rawGrade = 0.39 * (words.length / sentences.length) + 11.8 * avgSyllablesPerWord - 15.59;
  const fleschGrade = Math.max(4, Math.min(16, Math.round(rawGrade * 10) / 10));
  return { avgSentenceWords, fleschGrade };
}

export function parseBingRssResults(xml: string): SerpResultItem[] {
  const items: SerpResultItem[] = [];
  const itemMatches = String(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/gi);
  for (const m of itemMatches) {
    const block = m[1] || "";
    const titleRaw = /<title>([\s\S]*?)<\/title>/i.exec(block)?.[1] || "";
    const linkRaw = /<link>([\s\S]*?)<\/link>/i.exec(block)?.[1] || "";
    const descRaw = /<description>([\s\S]*?)<\/description>/i.exec(block)?.[1] || "";
    const url = decodeHtmlEntities(linkRaw.replace(/<!\[CDATA\[|\]\]>/g, "").trim());
    if (!/^https?:\/\//i.test(url)) continue;
    let domain = "";
    try {
      domain = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      continue;
    }
    items.push({
      title: decodeHtmlEntities(titleRaw.replace(/<!\[CDATA\[|\]\]>/g, "").trim()),
      url,
      domain,
      snippet: decodeHtmlEntities(descRaw.replace(/<!\[CDATA\[|\]\]>/g, "").trim()),
    });
  }
  return items;
}

export function extractCompetitorPageSignals(
  url: string,
  fallbackTitle: string,
  rawHtml: string
): CompetitorPageSnapshot {
  const html = String(rawHtml || "").slice(0, 220_000);
  let domain = "";
  try {
    domain = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    domain = url;
  }

  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = decodeHtmlEntities(titleMatch?.[1] || fallbackTitle).slice(0, 180);
  const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const h1 = stripTagsClean(h1Match?.[1] || "").slice(0, 180);

  const h2List: string[] = [];
  for (const m of html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)) {
    const clean = stripTagsClean(m[1] || "");
    if (clean.length >= 3 && clean.length <= 120) h2List.push(clean);
    if (h2List.length >= 16) break;
  }
  const h3Count = (html.match(/<h3\b/gi) || []).length;
  const tableCount = (html.match(/<table\b/gi) || []).length;
  const listItemCount = (html.match(/<li\b/gi) || []).length;

  const schemaTypesSet = new Set<string>();
  for (const sm of html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  )) {
    const rawJson = (sm[1] || "").trim();
    for (const tm of rawJson.matchAll(/"@type"\s*:\s*(?:"([^"]+)"|\[([^\]]+)\])/gi)) {
      if (tm[1]) schemaTypesSet.add(tm[1].trim());
      if (tm[2]) {
        for (const sub of tm[2].split(",")) {
          const c = sub.replace(/["'\s]/g, "");
          if (c) schemaTypesSet.add(c);
        }
      }
    }
  }

  const bodyOnly =
    /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html)?.[1] ||
    /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1] ||
    /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1] ||
    html;

  const cleanText = stripTagsClean(bodyOnly);
  const wordCount = countWordsClean(cleanText);
  const { avgSentenceWords, fleschGrade } = computeFleschKincaidGrade(cleanText);

  const faqCount =
    (cleanText.match(/\?/g) || []).filter(() => true).length > 4
      ? Math.min(20, (html.match(/<summary\b|faq|frequently asked/gi) || []).length)
      : 0;

  const lower = cleanText.toLowerCase();
  const hasPricingNumbers = /\$\s?\d{2,5}|\b\d{2,5}\s?(?:usd|inr|rs\.?)\b/i.test(cleanText);
  const hasPhoneOrAddress =
    /\(\d{3}\)\s*\d{3}-\d{4}|\b\d{3,5}\s+[a-z0-9\s]{3,28}\s(?:st|street|ave|hwy|highway|rd|road|blvd|ln|dr|suite|ste)\b/i.test(
      cleanText
    );
  const hasCredentials =
    /\b(dds|dmd|md|board[- ]certified|licensed|tsbde|years of experience|fellowship|residency|bar number)\b/i.test(
      lower
    );
  const hasHoursOrEmergency =
    /\b(same[- ]day|emergency|saturday|evening hours|walk[- ]in|monday\s*-\s*friday|24\/7|urgent)\b/i.test(
      lower
    );
  const hasInsuranceOrPayment =
    /\b(ppo|delta dental|metlife|cigna|aetna|medicaid|chip|carecredit|financing|payment plan|in-network|insurance)\b/i.test(
      lower
    );

  let toneLabel = "Direct Commercial";
  if (fleschGrade <= 8.5 && /\b(you|your|our|we|family|friendly|comfortable)\b/i.test(lower)) {
    toneLabel = "Warm & Patient/Buyer-First";
  } else if (hasCredentials && fleschGrade > 9.5) {
    toneLabel = "Clinical / Authoritative";
  } else if (tableCount > 0 || listItemCount >= 12) {
    toneLabel = "Structured & Scannable";
  }

  const entitiesFound: string[] = [];
  for (const token of [
    "Delta Dental",
    "MetLife",
    "Medicaid",
    "CareCredit",
    "Invisalign",
    "Implants",
    "Emergency Care",
    "Saturday Hours",
    "Sedation",
    "Financing",
    "Warranty",
    "Free Consultation",
  ]) {
    if (lower.includes(token.toLowerCase())) entitiesFound.push(token);
  }

  return {
    url,
    domain,
    title: title || domain,
    wordCount,
    h1,
    h2List,
    h3Count,
    avgSentenceWords,
    fleschGrade,
    toneLabel,
    tableCount,
    listItemCount,
    faqCount,
    schemaTypes: Array.from(schemaTypesSet).slice(0, 10),
    hasPricingNumbers,
    hasPhoneOrAddress,
    hasCredentials,
    hasHoursOrEmergency,
    hasInsuranceOrPayment,
    entitiesFound,
  };
}

export function synthesizeSerpGapReport(params: {
  keyword: string;
  requirements: ContentRequirements;
  projectName: string;
  projectDomain: string;
  pages: CompetitorPageSnapshot[];
  blockedOrEmptyReason?: string;
}): SerpIntelligenceSnapshot {
  const geo = extractGeography(params.keyword, params.requirements);
  const ctx = analyzeTopicContext({
    title: params.keyword,
    keyword: params.keyword,
    requirements: params.requirements,
    projectName: params.projectName,
    projectDomain: params.projectDomain,
  });

  const valid = params.pages.filter((p) => p.wordCount >= 80);
  if (valid.length === 0) {
    return {
      analyzedAt: new Date().toISOString(),
      queryUsed: [params.keyword, geo.locality, geo.city, geo.stateCode || geo.stateName]
        .filter(Boolean)
        .join(" "),
      competitorCount: 0,
      competitors: [],
      medianWordCount: params.requirements.wordFloor,
      recommendedWordTarget: params.requirements.wordFloor,
      targetReadingGrade: 8,
      dominantTone: "Warm, Clear & Authoritative",
      tableStakesTopics: [
        `Named Specialist & Credentials (${ctx.authorityReference.publisher})`,
        `Core Services & Process in ${geo.displayPlace}`,
        `Accepted Insurance / Payment Clarity & Contact Info`,
      ],
      commonSchemas: ["Article", "FAQPage", "LocalBusiness"],
      uncontestedGaps: [
        "Publish transparent price ranges & out-of-pocket examples (most local sites hide pricing)",
        `Include direct ${ctx.authorityReference.publisher} licensing verification instructions`,
        `Add explicit 4-tier coverage (${geo.hierarchyLabel}) + parking/urgent cutoff`,
        "Include AEO <=50w summary box + AAO machine-readable hours & booking JSON-LD",
      ],
      aeoQuestions: [
        `How much does ${params.keyword} cost in ${geo.displayPlace}?`,
        `Who offers same-day or weekend appointments near ${geo.locality || geo.city || geo.displayPlace}?`,
      ],
      blockedOrEmptyReason:
        params.blockedOrEmptyReason ||
        "No live competitor pages fetched (paste 1-3 competitor URLs in Brief for instant direct reverse-engineering).",
    };
  }

  const sortedWords = [...valid.map((v) => v.wordCount)].sort((a, b) => a - b);
  const medianWordCount = sortedWords[Math.floor(sortedWords.length / 2)] || 900;
  const recommendedWordTarget = Math.max(
    params.requirements.wordFloor,
    Math.min(3200, Math.round((medianWordCount * 1.25) / 50) * 50)
  );
  const targetReadingGrade =
    Math.round(
      (valid.reduce((acc, v) => acc + v.fleschGrade, 0) / valid.length) * 10
    ) / 10;

  const toneCounts = new Map<string, number>();
  const schemaCounts = new Map<string, number>();
  const h2TopicSet = new Set<string>();

  for (const p of valid) {
    toneCounts.set(p.toneLabel, (toneCounts.get(p.toneLabel) || 0) + 1);
    for (const s of p.schemaTypes) schemaCounts.set(s, (schemaCounts.get(s) || 0) + 1);
    for (const h of p.h2List.slice(0, 6)) {
      if (h.length >= 6) h2TopicSet.add(h);
    }
  }

  const dominantTone =
    Array.from(toneCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ||
    "Warm & Patient/Buyer-First";

  const commonSchemas = Array.from(schemaCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([s]) => s);

  const gaps: string[] = [];
  const pctWith = (pred: (p: CompetitorPageSnapshot) => boolean) =>
    valid.filter(pred).length / valid.length;

  if (pctWith((p) => p.hasPricingNumbers) < 0.4) {
    gaps.push(
      `Pricing Gap: ${Math.round((1 - pctWith((p) => p.hasPricingNumbers)) * 100)}% of ranking competitors omit real dollar fee ranges — add realistic itemized fee table.`
    );
  }
  if (pctWith((p) => p.tableCount > 0) < 0.4) {
    gaps.push(
      "Structure / GEO Gap: Most competitors lack comparison Markdown tables — add structured price, SLA & criteria tables for Google AI Overview & ChatGPT citations."
    );
  }
  if (pctWith((p) => p.hasCredentials) < 0.5) {
    gaps.push(
      `YMYL E-E-A-T Gap: Add explicit named credentials and ${ctx.authorityReference.title} verification steps.`
    );
  }
  if (pctWith((p) => p.hasHoursOrEmergency) < 0.6) {
    gaps.push(
      "Urgent Care / AAO Gap: Clarify same-day cutoff, weekend hours, and emergency vs non-urgent triage."
    );
  }
  if (pctWith((p) => p.faqCount > 0 || p.schemaTypes.includes("FAQPage")) < 0.4) {
    gaps.push(
      "AEO Question Gap: Competitors miss structured FAQPage Q&A capsules for direct voice & People-Also-Ask answers."
    );
  }
  if (geo.locality && pctWith((p) => p.h2List.join(" ").toLowerCase().includes(geo.locality!.toLowerCase())) < 0.5) {
    gaps.push(
      `Hyper-Local Gap: Competitors ignore ${geo.locality} micro-corridor directions, parking & neighborhood landmarks.`
    );
  }

  return {
    analyzedAt: new Date().toISOString(),
    queryUsed: [params.keyword, geo.locality, geo.city, geo.stateCode]
      .filter(Boolean)
      .join(" "),
    competitorCount: valid.length,
    competitors: valid.map((p) => ({
      domain: p.domain,
      title: p.title,
      url: p.url,
      wordCount: p.wordCount,
      readingGrade: p.fleschGrade,
      toneLabel: p.toneLabel,
      h2Count: p.h2List.length,
      schemaTypes: p.schemaTypes,
    })),
    medianWordCount,
    recommendedWordTarget,
    targetReadingGrade,
    dominantTone,
    tableStakesTopics: Array.from(h2TopicSet).slice(0, 12),
    commonSchemas,
    uncontestedGaps: gaps.slice(0, 6),
    aeoQuestions: valid
      .flatMap((p) => p.h2List.filter((h) => h.includes("?")))
      .slice(0, 6),
  };
}

// Type-safe helper note: TS clean above (removed leftover typo line below by clean Map usage)
export async function analyzeLiveSerpCompetitors(params: {
  keyword: string;
  requirements: ContentRequirements;
  projectName: string;
  projectDomain: string;
  manualUrls?: string[];
  forceRefresh?: boolean;
}): Promise<SerpIntelligenceSnapshot> {
  const geo = extractGeography(params.keyword, params.requirements);
  const queryParts = [params.keyword.trim()];
  if (geo.locality && !params.keyword.toLowerCase().includes(geo.locality.toLowerCase())) {
    queryParts.push(geo.locality);
  }
  if (geo.city && !params.keyword.toLowerCase().includes(geo.city.toLowerCase())) {
    queryParts.push(geo.city);
  }
  if (geo.stateCode && !params.keyword.toLowerCase().includes(geo.stateCode.toLowerCase())) {
    queryParts.push(geo.stateCode);
  }
  const queryUsed = queryParts.join(" ").trim();
  const manualList = (params.manualUrls ?? [])
    .map((u) => u.trim())
    .filter((u) => /^https?:\/\//i.test(u))
    .slice(0, 5);

  const cacheKey = `${queryUsed.toLowerCase()}|${manualList.join(",")}`;
  const cached = SERP_CACHE.get(cacheKey);
  if (!params.forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let candidateUrls: Array<{ url: string; title: string }> = manualList.map((url) => ({
    url,
    title: url,
  }));
  let blockedOrEmptyReason: string | undefined;

  if (candidateUrls.length < 3) {
    try {
      const mkt =
        params.requirements.geoTarget === "IN"
          ? "en-IN"
          : params.requirements.geoTarget === "UK"
          ? "en-GB"
          : params.requirements.geoTarget === "AU"
          ? "en-AU"
          : "en-US";
      const rssUrl = `https://www.bing.com/search?q=${encodeURIComponent(queryUsed)}&format=rss&mkt=${mkt}`;
      const res = await safeFetchPublicUrl(rssUrl, {
        timeoutMs: 5000,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; BMSContentAnalyzer/1.0)",
          Accept: "application/rss+xml, application/xml, text/xml",
        },
      });
      if (res.ok) {
        const xml = (await res.text()).slice(0, 120_000);
        const parsed = parseBingRssResults(xml);
        const selfDomain = params.projectDomain.toLowerCase().replace(/^www\./, "");
        const directFirst = parsed.filter(
          (r) =>
            r.domain !== selfDomain &&
            !AGGREGATOR_DOMAINS.has(r.domain) &&
            !candidateUrls.some((c) => c.url === r.url)
        );
        const fallbackOthers = parsed.filter(
          (r) =>
            r.domain !== selfDomain &&
            !candidateUrls.some((c) => c.url === r.url) &&
            !directFirst.includes(r)
        );
        for (const r of [...directFirst, ...fallbackOthers]) {
          candidateUrls.push({ url: r.url, title: r.title });
          if (candidateUrls.length >= 5) break;
        }
      } else {
        blockedOrEmptyReason = `Live search returned HTTP ${res.status}`;
      }
    } catch (err) {
      blockedOrEmptyReason =
        err instanceof Error ? err.message : "Live SERP search unavailable";
    }
  }

  candidateUrls = candidateUrls.slice(0, 5);
  const fetched = await Promise.allSettled(
    candidateUrls.map(async (item) => {
      const pageRes = await safeFetchPublicUrl(item.url, {
        timeoutMs: 4500,
        maxRedirects: 2,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          Accept: "text/html,application/xhtml+xml",
        },
      });
      if (!pageRes.ok) throw new Error(`HTTP ${pageRes.status}`);
      const ctype = pageRes.headers.get("content-type") || "";
      if (!ctype.includes("html") && !ctype.includes("xml") && ctype !== "") {
        throw new Error("Non-HTML page");
      }
      const html = (await pageRes.text()).slice(0, 220_000);
      return extractCompetitorPageSignals(item.url, item.title, html);
    })
  );

  const pages = fetched
    .filter((r): r is PromiseFulfilledResult<CompetitorPageSnapshot> => r.status === "fulfilled")
    .map((r) => r.value);

  const report = synthesizeSerpGapReport({
    keyword: params.keyword,
    requirements: params.requirements,
    projectName: params.projectName,
    projectDomain: params.projectDomain,
    pages,
    blockedOrEmptyReason: pages.length === 0 ? blockedOrEmptyReason : undefined,
  });

  if (SERP_CACHE.size >= MAX_SERP_CACHE) {
    const oldest = SERP_CACHE.keys().next().value;
    if (oldest) SERP_CACHE.delete(oldest);
  }
  SERP_CACHE.set(cacheKey, { expiresAt: Date.now() + 30 * 60_000, data: report });
  return report;
}

export function analyzeOldContentAudit(params: {
  sourceUrl?: string;
  title: string;
  keyword: string;
  bodyTextOrCleanText: string;
  h2Headings?: string[];
  hasTable?: boolean;
  hasSchema?: boolean;
  requirements: ContentRequirements;
  projectName: string;
  projectDomain: string;
  rankingDropInfo?: Array<{ keyword: string; currentPos: number | null; previousPos: number | null }>;
  siblingItems?: Array<{ id: number; projectId: number; title: string; targetKeyword: string; clusterRole?: ClusterRole }>;
  itemId?: number;
  projectId?: number;
}): OldContentAuditSummary {
  const curYear = new Date().getFullYear();
  const txt = String(params.bodyTextOrCleanText || "");
  const wc = countWordsClean(txt);
  const ctx = analyzeTopicContext({
    title: params.title,
    keyword: params.keyword,
    requirements: params.requirements,
    projectName: params.projectName,
    projectDomain: params.projectDomain,
  });

  const staleYearsSet = new Set<string>();
  for (const ym of txt.matchAll(/\b(201\d|202[0-5])\b/g)) {
    const yr = Number(ym[1]);
    if (yr < curYear) staleYearsSet.add(ym[1]);
  }
  const staleYearsFound = Array.from(staleYearsSet).sort();

  const decaySignals: string[] = [];
  if (wc < Math.round(params.requirements.wordFloor * 0.7)) {
    decaySignals.push(`Thin content: ${wc}w vs ${params.requirements.wordFloor}w target`);
  }
  if (staleYearsFound.length > 0) {
    decaySignals.push(`Outdated year references: ${staleYearsFound.join(", ")}`);
  }
  if (params.hasTable === false && params.requirements.includeTables) {
    decaySignals.push("Missing structured comparison tables (GEO & featured-snippet disadvantage)");
  }
  if (params.hasSchema === false && params.requirements.includeSchema) {
    decaySignals.push("Missing JSON-LD schema (AEO/AAO machine readability gap)");
  }
  if (ctx.ymylLevel !== "standard" && !/\b(license|board|dds|dmd|tsbde|dci|gdc|notice)\b/i.test(txt)) {
    decaySignals.push(`Missing YMYL credential check (${ctx.authorityReference.publisher})`);
  }
  for (const r of params.rankingDropInfo ?? []) {
    if (r.previousPos && r.currentPos && r.currentPos > r.previousPos + 2) {
      decaySignals.push(
        `Ranking drop on "${r.keyword}": #${r.previousPos} -> #${r.currentPos}`
      );
    }
  }

  const cannibals =
    params.siblingItems && params.itemId && params.projectId
      ? detectKeywordCannibalization(
          {
            id: params.itemId,
            projectId: params.projectId,
            title: params.title,
            targetKeyword: params.keyword,
            clusterRole: params.requirements.clusterRole,
          },
          params.siblingItems
        )
      : [];
  if (cannibals.length > 0) {
    decaySignals.push(
      `Keyword cannibalization (${cannibals[0].overlapScore}% overlap with "${cannibals[0].conflictingTitle}")`
    );
  }

  const sectionPlan: OldContentAuditSummary["sectionPlan"] = [];
  const parsed = parseMarkdownH2Sections(txt);
  const headingsList = parsed.sections.length > 0
    ? parsed.sections.map((s) => ({ heading: s.heading, words: s.words, raw: s.markdown }))
    : (params.h2Headings ?? []).slice(0, 12).map((h) => ({ heading: h, words: Math.round(wc / Math.max(1, params.h2Headings?.length || 1)), raw: h }));

  for (const sec of headingsList) {
    const low = sec.raw.toLowerCase();
    const hasStaleYr = staleYearsFound.some((y) => low.includes(y));
    if (hasStaleYr || sec.words < 55) {
      sectionPlan.push({
        heading: sec.heading,
        status: "PATCH",
        reason: hasStaleYr
          ? `Refresh outdated ${staleYearsFound.join("/")} references while preserving URL equity`
          : `Thin section (${sec.words}w) — expand with concrete reader proof`,
      });
    } else {
      sectionPlan.push({
        heading: sec.heading,
        status: "KEEP",
        reason: `Solid coverage (${sec.words}w) — keep intact`,
      });
    }
  }

  const fullLow = txt.toLowerCase();
  if (!/\$\s?\d+|pricing|cost|fee|insurance/i.test(fullLow)) {
    sectionPlan.push({
      heading: `Pricing & Insurance Clarity in ${ctx.geography.displayPlace}`,
      status: "ADD",
      reason: "High-intent buyer & SERP Information-Gain gap",
    });
  }
  if (ctx.seasonality.enabled && !fullLow.includes(ctx.seasonality.seasonWindow.slice(0, 6).toLowerCase())) {
    sectionPlan.push({
      heading: `Seasonal Timing (${ctx.seasonality.seasonWindow})`,
      status: "ADD",
      reason: "Add current local seasonal impact to signal freshness",
    });
  }

  const patchCount = sectionPlan.filter((s) => s.status !== "KEEP").length;
  let verdict: OldContentAuditSummary["verdict"] = "Keep (Minor Tweaks)";
  if (cannibals.some((c) => c.severity === "high")) {
    verdict = "Merge Cannibal";
  } else if (wc < 350 || (decaySignals.length >= 4 && headingsList.length < 3)) {
    verdict = "Full Hero Refresh";
  } else if (patchCount >= 1 || decaySignals.length >= 1) {
    verdict = "Patch Weak Sections";
  }

  return {
    checkedAt: new Date().toISOString(),
    sourceUrl: params.sourceUrl,
    verdict,
    wordCount: wc,
    staleYearsFound,
    decaySignals,
    sectionPlan: sectionPlan.slice(0, 14),
  };
}

export async function fetchAndAuditOldContentUrl(params: {
  url: string;
  title: string;
  keyword: string;
  requirements: ContentRequirements;
  projectName: string;
  projectDomain: string;
  rankingDropInfo?: Array<{ keyword: string; currentPos: number | null; previousPos: number | null }>;
  siblingItems?: Array<{ id: number; projectId: number; title: string; targetKeyword: string; clusterRole?: ClusterRole }>;
  itemId?: number;
  projectId?: number;
}): Promise<{ audit: OldContentAuditSummary; extractedMarkdown: string }> {
  const res = await safeFetchPublicUrl(params.url, {
    timeoutMs: 6500,
    maxRedirects: 3,
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; BMSContentAuditor/1.0)",
      Accept: "text/html,application/xhtml+xml",
    },
  });
  if (!res.ok) {
    throw new Error(`Live page returned HTTP ${res.status}`);
  }
  const html = (await res.text()).slice(0, 240_000);
  const sig = extractCompetitorPageSignals(params.url, params.title, html);
  const bodyBlock =
    /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html)?.[1] ||
    /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1] ||
    /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1] ||
    html;

  // Build readable Markdown from old page headings + paragraphs for safe section patching
  const mdChunks: string[] = [];
  const cleanBlocks = stripDangerousHtmlBlocks(bodyBlock).matchAll(
    /<(h1|h2|h3|p|li)[^>]*>([\s\S]*?)<\/\1>/gi
  );
  for (const b of cleanBlocks) {
    const tag = b[1].toLowerCase();
    const txt = stripTagsClean(b[2]);
    if (!txt) continue;
    if (tag === "h2") mdChunks.push(`\n## ${txt}`);
    else if (tag === "h3") mdChunks.push(`### ${txt}`);
    else if (tag === "li") mdChunks.push(`- ${txt}`);
    else if (tag === "p") mdChunks.push(txt);
    if (mdChunks.length >= 160) break;
  }
  const extractedMarkdown = mdChunks.join("\n\n").trim();

  const audit = analyzeOldContentAudit({
    sourceUrl: params.url,
    title: sig.title || params.title,
    keyword: params.keyword,
    bodyTextOrCleanText: extractedMarkdown || bodyBlock,
    h2Headings: sig.h2List,
    hasTable: sig.tableCount > 0,
    hasSchema: sig.schemaTypes.length > 0,
    requirements: params.requirements,
    projectName: params.projectName,
    projectDomain: params.projectDomain,
    rankingDropInfo: params.rankingDropInfo,
    siblingItems: params.siblingItems,
    itemId: params.itemId,
    projectId: params.projectId,
  });

  return { audit, extractedMarkdown };
}
