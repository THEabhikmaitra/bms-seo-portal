import {
  computeCorpusUniqueness,
  type ClusterRole,
} from "./content-cluster";
import {
  analyzeTopicContext,
  buildReaderFocusedDraft,
  toTitleCaseSmart,
} from "./content-intent";

export type ContentType =
  | "guide"
  | "comparison"
  | "service"
  | "listicle"
  | "local"
  | "custom";

export type ContentGeoTarget = "GLOBAL" | "US" | "UK" | "IN" | "AU" | "EU";
export type ContentTone =
  | "authoritative"
  | "conversational"
  | "technical"
  | "executive";

export interface ContentRequirements {
  contentType: ContentType;
  geoTarget: ContentGeoTarget;
  geoState?: string;
  geoCity?: string;
  geoLocality?: string;
  businessAddress?: string;
  businessPhone?: string;
  businessHours?: string;
  priceRangeNote?: string;
  acceptedPayments?: string;
  competitorUrls?: string;
  clusterRole?: ClusterRole;
  hubItemId?: number | null;
  pillarTag?: string;
  seasonMode?: "off" | "auto_current" | "custom";
  seasonFocus?: string;
  projectGuidelinesNote?: string;
  projectCompetitorsNote?: string;
  tone: ContentTone;
  wordFloor: number;
  targetUrl: string;
  includeTables: boolean;
  includeFaqs: boolean;
  includeSchema: boolean;
  requireReviewerSignoff: boolean;
  customInstructions: string;
}

export interface ContentEngineScores {
  seo: number;
  aeo: number;
  geo: number;
  aao: number;
  serpMatch: number;
}

export interface OsmGeoDataSummary {
  fetchedAt: string;
  query: string;
  countryCode: ContentGeoTarget;
  countryName?: string;
  stateName?: string;
  stateCode?: string;
  county?: string;
  city?: string;
  locality?: string;
  zipCode?: string;
  lat?: number;
  lon?: number;
  displayName?: string;
  nearbyNeighborhoods: string[];
  nearbyLandmarks: string[];
  majorRoads: string[];
  transitStops: string[];
  errorNote?: string;
}

export interface PageSpeedSummary {
  url: string;
  strategy: "mobile" | "desktop";
  seoScore: number;
  performanceScore: number;
  accessibilityScore: number;
  bestPracticesScore: number;
  lcpMs?: number;
  cls?: number;
  tbtMs?: number;
  error?: string;
}

export interface SerpIntelligenceSummary {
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

export interface ContentFaqItem {
  question: string;
  answer: string;
}

export interface ContentKeyStat {
  label: string;
  value: string;
  source?: string;
}

export interface ContentCitation {
  title: string;
  publisher: string;
  url?: string;
}

export type ContentFixKey =
  | "word_count"
  | "meta_title"
  | "meta_desc"
  | "tldr"
  | "intro_kw"
  | "internal_links"
  | "structure"
  | "tables"
  | "lists"
  | "verdict"
  | "humanize"
  | "dedupe"
  | "ymyl"
  | "content_type"
  | "aao"
  | "serp_gap"
  | "settings_rules"
  | "uniqueness"
  | "seasonality"
  | "cluster_links"
  | "faqs"
  | "stats"
  | "citations"
  | "schema"
  | "reviewer"
  | "manual_checklist"
  | "live_qa";

export interface ContentAuditCheck {
  category:
    | "Requirements"
    | "Structure"
    | "Readability"
    | "AI Risk"
    | "SEO & AEO"
    | "E-E-A-T & QA";
  fixKey: ContentFixKey;
  autoFixable: boolean;
  check: string;
  status: "PASS" | "WARN" | "FAIL";
  detail: string;
  score: number;
  maxScore: number;
}

export interface ContentAuditReport {
  totalScore: number;
  maxScore: number;
  pct: number;
  grade: "A" | "B" | "C" | "D" | "F";
  categories: Array<{
    category: string;
    score: number;
    maxScore: number;
    pct: number;
  }>;
  checks: ContentAuditCheck[];
  topFixes: ContentAuditCheck[];
  readyToPublish: boolean;
  blockers: string[];
  engineScores?: ContentEngineScores;
}

export interface OldContentAuditSummary {
  checkedAt: string;
  sourceUrl?: string;
  verdict: "Keep (Minor Tweaks)" | "Patch Weak Sections" | "Merge Cannibal" | "Full Hero Refresh";
  wordCount: number;
  staleYearsFound: string[];
  decaySignals: string[];
  sectionPlan: Array<{
    heading: string;
    status: "KEEP" | "PATCH" | "ADD";
    reason: string;
  }>;
}

export interface ContentSeoBundle {
  metaTitle?: string;
  metaDesc?: string;
  tldrAnswer?: string;
  faqs?: ContentFaqItem[];
  keyStats?: ContentKeyStat[];
  citations?: ContentCitation[];
  jsonLd?: string;
  engineUsed?: string;
  engineError?: string;
  authorName?: string;
  reviewerName?: string;
  reviewedAt?: string;
  auditReport?: ContentAuditReport;
  serpReport?: SerpIntelligenceSummary;
  engineScores?: ContentEngineScores;
  osmData?: OsmGeoDataSummary;
  wikidataSameAs?: string[];
  pageSpeedReport?: PageSpeedSummary;
  oldContentAudit?: OldContentAuditSummary;
  uniquenessPct?: number;
}

export const MANUAL_CONTENT_CHECKLIST: Array<{
  key: string;
  label: string;
  hint: string;
}> = [
  {
    key: "brief_goal_met",
    label: "Matches Search Intent & Brief Goal",
    hint: "Covers every angle requested by client/team brief.",
  },
  {
    key: "facts_verified",
    label: "Stats, Pricing & Claims Verified",
    hint: "No hallucinated numbers, dates, or fake brands.",
  },
  {
    key: "internal_links_checked",
    label: "Internal & Target Links Verified",
    hint: "Links cleanly to project money/pillar pages.",
  },
  {
    key: "brand_voice_ok",
    label: "Brand Tone & Style Fit",
    hint: "Follows project guidelines & avoids banned competitor praise.",
  },
  {
    key: "originality_ok",
    label: "Plagiarism / Duplicate-Free Checked",
    hint: "Original examples, proprietary workflow steps, zero spun prose.",
  },
  {
    key: "visuals_alt_added",
    label: "Images / Media Alt Text Ready",
    hint: "Screenshots, diagrams, or featured image prepared.",
  },
  {
    key: "cta_conversion_ready",
    label: "Clear Reader Next Step / CTA Added",
    hint: "Includes helpful conversion or next-action path.",
  },
  {
    key: "editor_final_ok",
    label: "Final Human Editor Sign-Off",
    hint: "Approved for CMS publishing & link-building.",
  },
];

export const DEFAULT_CONTENT_REQUIREMENTS: ContentRequirements = {
  contentType: "guide",
  geoTarget: "GLOBAL",
  geoState: "",
  geoCity: "",
  geoLocality: "",
  businessAddress: "",
  businessPhone: "",
  businessHours: "",
  priceRangeNote: "",
  acceptedPayments: "",
  competitorUrls: "",
  clusterRole: "standalone",
  hubItemId: null,
  pillarTag: "",
  seasonMode: "auto_current",
  seasonFocus: "",
  projectGuidelinesNote: "",
  projectCompetitorsNote: "",
  tone: "authoritative",
  wordFloor: 1500,
  targetUrl: "/",
  includeTables: true,
  includeFaqs: true,
  includeSchema: true,
  requireReviewerSignoff: true,
  customInstructions: "",
};

function cleanGeoText(v: unknown, maxLen = 80): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, maxLen) : "";
}

export function normalizeContentRequirements(
  raw?: Record<string, unknown> | null
): ContentRequirements {
  const r = raw ?? {};
  const validTypes: ContentType[] = [
    "guide",
    "comparison",
    "service",
    "listicle",
    "local",
    "custom",
  ];
  const validGeos: ContentGeoTarget[] = ["GLOBAL", "US", "UK", "IN", "AU", "EU"];
  const validTones: ContentTone[] = [
    "authoritative",
    "conversational",
    "technical",
    "executive",
  ];
  const ct = validTypes.includes(r.contentType as ContentType)
    ? (r.contentType as ContentType)
    : "guide";
  const geo = validGeos.includes(r.geoTarget as ContentGeoTarget)
    ? (r.geoTarget as ContentGeoTarget)
    : "GLOBAL";
  const tone = validTones.includes(r.tone as ContentTone)
    ? (r.tone as ContentTone)
    : "authoritative";
  const wf = Number(r.wordFloor);
  return {
    contentType: ct,
    geoTarget: geo,
    geoState: cleanGeoText(r.geoState),
    geoCity: cleanGeoText(r.geoCity),
    geoLocality: cleanGeoText(r.geoLocality),
    businessAddress: cleanGeoText(r.businessAddress, 180),
    businessPhone: cleanGeoText(r.businessPhone, 60),
    businessHours: cleanGeoText(r.businessHours, 160),
    priceRangeNote: cleanGeoText(r.priceRangeNote, 180),
    acceptedPayments: cleanGeoText(r.acceptedPayments, 200),
    competitorUrls: typeof r.competitorUrls === "string" ? r.competitorUrls.trim().slice(0, 1200) : "",
    clusterRole: (["standalone", "pillar_hub", "sub_pillar", "spoke"].includes(String(r.clusterRole))
      ? r.clusterRole
      : "standalone") as ClusterRole,
    hubItemId: Number.isInteger(Number(r.hubItemId)) && Number(r.hubItemId) > 0 ? Number(r.hubItemId) : null,
    pillarTag: cleanGeoText(r.pillarTag, 100),
    seasonMode: (["off", "auto_current", "custom"].includes(String(r.seasonMode))
      ? r.seasonMode
      : "auto_current") as "off" | "auto_current" | "custom",
    seasonFocus: cleanGeoText(r.seasonFocus, 140),
    projectGuidelinesNote:
      typeof r.projectGuidelinesNote === "string" ? r.projectGuidelinesNote.slice(0, 1200) : "",
    projectCompetitorsNote:
      typeof r.projectCompetitorsNote === "string" ? r.projectCompetitorsNote.slice(0, 600) : "",
    tone,
    wordFloor: Number.isFinite(wf) && wf >= 400 && wf <= 8000 ? Math.round(wf) : 1500,
    targetUrl: typeof r.targetUrl === "string" && r.targetUrl.trim() ? r.targetUrl.trim() : "/",
    includeTables: typeof r.includeTables === "boolean" ? r.includeTables : true,
    includeFaqs: typeof r.includeFaqs === "boolean" ? r.includeFaqs : true,
    includeSchema: typeof r.includeSchema === "boolean" ? r.includeSchema : true,
    requireReviewerSignoff:
      typeof r.requireReviewerSignoff === "boolean" ? r.requireReviewerSignoff : true,
    customInstructions:
      typeof r.customInstructions === "string" ? r.customInstructions.slice(0, 2000) : "",
  };
}

export function normalizeSeoBundle(raw?: Record<string, unknown> | null): ContentSeoBundle {
  const r = raw ?? {};
  return {
    metaTitle: typeof r.metaTitle === "string" ? r.metaTitle : undefined,
    metaDesc: typeof r.metaDesc === "string" ? r.metaDesc : undefined,
    tldrAnswer: typeof r.tldrAnswer === "string" ? r.tldrAnswer : undefined,
    faqs: Array.isArray(r.faqs) ? (r.faqs as ContentFaqItem[]) : [],
    keyStats: Array.isArray(r.keyStats) ? (r.keyStats as ContentKeyStat[]) : [],
    citations: Array.isArray(r.citations) ? (r.citations as ContentCitation[]) : [],
    jsonLd: typeof r.jsonLd === "string" ? r.jsonLd : undefined,
    engineUsed: typeof r.engineUsed === "string" ? r.engineUsed : undefined,
    engineError: typeof r.engineError === "string" ? r.engineError : undefined,
    authorName: typeof r.authorName === "string" ? r.authorName : undefined,
    reviewerName: typeof r.reviewerName === "string" ? r.reviewerName : undefined,
    reviewedAt: typeof r.reviewedAt === "string" ? r.reviewedAt : undefined,
    auditReport:
      r.auditReport && typeof r.auditReport === "object"
        ? (r.auditReport as ContentAuditReport)
        : undefined,
    serpReport:
      r.serpReport && typeof r.serpReport === "object"
        ? (r.serpReport as SerpIntelligenceSummary)
        : undefined,
    engineScores:
      r.engineScores && typeof r.engineScores === "object"
        ? (r.engineScores as ContentEngineScores)
        : undefined,
    osmData:
      r.osmData && typeof r.osmData === "object"
        ? (r.osmData as OsmGeoDataSummary)
        : undefined,
    wikidataSameAs: Array.isArray(r.wikidataSameAs) ? (r.wikidataSameAs as string[]) : undefined,
    pageSpeedReport:
      r.pageSpeedReport && typeof r.pageSpeedReport === "object"
        ? (r.pageSpeedReport as PageSpeedSummary)
        : undefined,
    oldContentAudit:
      r.oldContentAudit && typeof r.oldContentAudit === "object"
        ? (r.oldContentAudit as OldContentAuditSummary)
        : undefined,
    uniquenessPct: typeof r.uniquenessPct === "number" ? r.uniquenessPct : undefined,
  };
}

export function countWordsClean(text: string): number {
  const cleaned = String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*`|_\[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(" ").filter(Boolean).length;
}

const AI_FILLER_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bit is important to note that\s+/gi, ""],
  [/\bit is worth noting that\s+/gi, "Notably, "],
  [/\bit should be noted that\s+/gi, "Notably, "],
  [/\bplease note that\s+/gi, ""],
  [/\bdue to the fact that\b/gi, "because"],
  [/\bin order to\b/gi, "to"],
  [/\bwith that being said,?\s*/gi, "However, "],
  [/\bthat being said,?\s*/gi, "However, "],
  [/\bit is recommended to\b/gi, "we recommend you"],
  [/\bone should\b/gi, "you should"],
  [/\bin today'?s fast[- ]paced (digital )?landscape,?\s*/gi, ""],
  [/\bin the ever[- ]evolving world of\s+/gi, "in "],
  [/\bdelve into\b/gi, "explore"],
  [/\bleverage\b/gi, "use"],
];

const CONTRACTION_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bIt is\b/g, "It's"],
  [/\bit is\b/g, "it's"],
  [/\bYou will\b/g, "You'll"],
  [/\byou will\b/g, "you'll"],
  [/\bYou are\b/g, "You're"],
  [/\byou are\b/g, "you're"],
  [/\bDo not\b/g, "Don't"],
  [/\bdo not\b/g, "don't"],
  [/\bDoes not\b/g, "Doesn't"],
  [/\bdoes not\b/g, "doesn't"],
  [/\bDid not\b/g, "Didn't"],
  [/\bdid not\b/g, "didn't"],
  [/\bCannot\b/g, "Can't"],
  [/\bcannot\b/g, "can't"],
  [/\bWill not\b/g, "Won't"],
  [/\bwill not\b/g, "won't"],
  [/\bIs not\b/g, "Isn't"],
  [/\bis not\b/g, "isn't"],
  [/\bAre not\b/g, "Aren't"],
  [/\bare not\b/g, "aren't"],
  [/\bThey are\b/g, "They're"],
  [/\bthey are\b/g, "they're"],
  [/\bWe are\b/g, "We're"],
  [/\bwe are\b/g, "we're"],
  [/\bThat is\b/g, "That's"],
  [/\bthat is\b/g, "that's"],
];

function preserveLinksDuringRewrite(
  input: string,
  rewriter: (safe: string) => string
): string {
  const preserved: string[] = [];
  const tokened = input.replace(
    /(\]\([^)\n]{1,500}\)|https?:\/\/[^\s)>\n]{1,500}|```[\s\S]{0,12000}?```)/g,
    (m) => {
      preserved.push(m);
      return `\u0001L${preserved.length - 1}\u0002`;
    }
  );
  const out = rewriter(tokened);
  return out.replace(/\u0001L(\d+)\u0002/g, (_, idx) => preserved[Number(idx)] || "");
}

export function humanizePlainText(input: string): string {
  let out = String(input || "");
  out = preserveLinksDuringRewrite(out, (s) => {
    let cur = s;
    for (const [re, rep] of AI_FILLER_REPLACEMENTS) cur = cur.replace(re, rep);
    for (const [re, rep] of CONTRACTION_REPLACEMENTS) cur = cur.replace(re, rep);
    cur = cur
      .replace(/\s*\u2014\s*/g, ", ")
      .replace(/\s*\u2013\s*/g, "-")
      .replace(/[\u2190-\u2193\u21d0-\u21d3]/g, "to")
      .replace(/[\u2605\u2606\u2705\u2713\u2717\u274c\u26a0]/g, "")
      .replace(/[\uD83C-\uDBFF][\uDC00-\uDFFF]/g, "");
    return cur;
  });
  return out.replace(/[ \t]{2,}/g, " ").trim();
}

function splitOverlongProseLine(line: string): string {
  const trimmed = line.trim();
  // Never alter headings, tables, list items, or code blocks
  if (
    !trimmed ||
    trimmed.startsWith("#") ||
    trimmed.startsWith("|") ||
    trimmed.startsWith("-") ||
    trimmed.startsWith("*") ||
    /^\d+\./.test(trimmed) ||
    trimmed.startsWith("```")
  ) {
    return line;
  }
  if (countWordsClean(trimmed) <= 24) return line;
  return line
    .replace(/,\s+(and|but|so|while|which)\s+([a-z]{2,})/gi, (_m, conj: string, nextW: string) => {
      const c = conj.toLowerCase();
      if (c === "but") return `. Still, ${nextW}`;
      if (c === "so") return `. That means ${nextW}`;
      if (c === "which") return `. This ${nextW}`;
      return `. ${nextW.charAt(0).toUpperCase()}${nextW.slice(1)}`;
    })
    .replace(/;\s+([a-z]{2,})/g, (_m, nextW: string) => `. ${nextW.charAt(0).toUpperCase()}${nextW.slice(1)}`);
}

export function humanizeContentMarkdown(markdown: string): string {
  const normalized = String(markdown || "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const cleanedLines = lines
    .filter((line) => {
      const t = line.trim();
      if (/^([-*_]){3,}$/.test(t) || /^<hr\s*\/?>$/i.test(t)) return false;
      return true;
    })
    .map((line) => {
      // Preserve markdown table delimiter rows verbatim
      if (/^\|\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/.test(line.trim())) {
        return line;
      }
      const rewritten = preserveLinksDuringRewrite(line, (s) => {
        let cur = s;
        for (const [re, rep] of AI_FILLER_REPLACEMENTS) cur = cur.replace(re, rep);
        for (const [re, rep] of CONTRACTION_REPLACEMENTS) cur = cur.replace(re, rep);
        cur = cur
          .replace(/\bcan be verified\b/gi, "you can verify")
          .replace(/\bcan be confirmed\b/gi, "you can confirm")
          .replace(/\bare included\b/gi, "come standard")
          .replace(/\bis recommended\b/gi, "helps")
          .replace(/\bshould be checked\b/gi, "you'll want to check")
          .replace(/\s*\u2014\s*/g, ", ")
          .replace(/(\d)\s*\u2013\s*(\d)/g, "$1-$2")
          .replace(/\s*\u2013\s*/g, " - ")
          .replace(/[\u2190-\u2193\u21d0-\u21d3]/g, "to")
          .replace(/[\u2605\u2606\u2705\u2713\u2717\u274c\u26a0]/g, "")
          .replace(/[\uD83C-\uDBFF][\uDC00-\uDFFF]/g, "")
          .replace(/_/g, " ");
        return splitOverlongProseLine(cur).replace(/[ \t]{2,}/g, " ");
      });
      return rewritten;
    });

  return cleanedLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function buildContentJsonLd(params: {
  title: string;
  metaDesc?: string;
  canonicalUrl?: string;
  authorName?: string;
  faqs?: ContentFaqItem[];
  citations?: ContentCitation[];
  dateModified?: string;
  projectName?: string;
  projectDomain?: string;
  targetKeyword?: string;
  requirements?: ContentRequirements;
  osmData?: OsmGeoDataSummary | null;
  wikidataSameAs?: string[];
}): string {
  const iso = params.dateModified || new Date().toISOString().slice(0, 10);
  const req = params.requirements;
  const ctx =
    req && params.targetKeyword
      ? analyzeTopicContext({
          title: params.title,
          keyword: params.targetKeyword,
          requirements: req,
          projectName: params.projectName || "Organization",
          projectDomain: params.projectDomain || "example.com",
        })
      : null;

  const actionUrl =
    params.canonicalUrl ||
    (req?.targetUrl && /^https?:\/\//i.test(req.targetUrl)
      ? req.targetUrl
      : params.projectDomain
      ? `https://${params.projectDomain}/`
      : undefined);

  const entityType =
    ctx?.industryCluster === "healthcare_dental"
      ? "Dentist"
      : ctx?.industryCluster === "healthcare_medical"
      ? "MedicalClinic"
      : ctx?.industryCluster === "finance_legal"
      ? "ProfessionalService"
      : ctx?.industryCluster === "home_local_trades"
      ? "HomeAndConstructionBusiness"
      : ctx?.industryCluster === "saas_b2b"
      ? "SoftwareApplication"
      : "LocalBusiness";

  const articleNode: Record<string, unknown> = {
    "@type": "Article",
    headline: params.title,
    description: params.metaDesc || params.title,
    dateModified: iso,
    ...(params.targetKeyword ? { about: params.targetKeyword } : {}),
    ...(actionUrl ? { mainEntityOfPage: actionUrl } : {}),
    ...(params.authorName
      ? { author: { "@type": "Person", name: params.authorName } }
      : {}),
    speakable: {
      "@type": "SpeakableSpecification",
      cssSelector: ["h1", "blockquote", ".faq"],
    },
    ...(params.citations && params.citations.length > 0
      ? {
          citation: params.citations
            .filter((c) => c.url || c.title)
            .map((c) => ({
              "@type": "CreativeWork",
              name: c.title,
              publisher: c.publisher,
              ...(c.url ? { url: c.url } : {}),
            })),
        }
      : {}),
  };

  const graph: Array<Record<string, unknown>> = [articleNode];

  if (ctx || params.projectName || req?.businessAddress || req?.businessPhone) {
    const areaServed = Array.from(
      new Set(
        [
          ctx?.geography.locality,
          ctx?.geography.city,
          ctx?.geography.stateName,
          ctx?.geography.countryName !== "International" ? ctx?.geography.countryName : undefined,
          ...(params.osmData?.nearbyNeighborhoods ?? []),
        ].filter(Boolean) as string[]
      )
    );

    const entityNode: Record<string, unknown> = {
      "@type": entityType,
      name: params.projectName || params.title,
      ...(actionUrl ? { url: actionUrl } : {}),
      ...(req?.businessPhone ? { telephone: req.businessPhone } : {}),
      ...(req?.businessHours ? { openingHours: req.businessHours } : {}),
      ...(req?.priceRangeNote ? { priceRange: req.priceRangeNote } : {}),
      ...(req?.acceptedPayments ? { paymentAccepted: req.acceptedPayments } : {}),
      ...(typeof params.osmData?.lat === "number" && typeof params.osmData?.lon === "number"
        ? {
            geo: {
              "@type": "GeoCoordinates",
              latitude: params.osmData.lat,
              longitude: params.osmData.lon,
            },
          }
        : {}),
      ...(params.wikidataSameAs && params.wikidataSameAs.length > 0
        ? { sameAs: params.wikidataSameAs }
        : {}),
      ...(ctx?.specialistFacts.providerName
        ? {
            employee: {
              "@type": "Person",
              name: ctx.specialistFacts.providerName,
              ...(ctx.specialistFacts.experienceYears
                ? { description: ctx.specialistFacts.experienceYears }
                : {}),
            },
          }
        : {}),
      ...(req?.businessAddress || ctx?.geography.city || ctx?.geography.stateName
        ? {
            address: {
              "@type": "PostalAddress",
              ...(req?.businessAddress ? { streetAddress: req.businessAddress } : {}),
              ...(ctx?.geography.city
                ? { addressLocality: ctx.geography.city }
                : ctx?.geography.locality
                ? { addressLocality: ctx.geography.locality }
                : {}),
              ...(ctx?.geography.stateCode || ctx?.geography.stateName
                ? { addressRegion: ctx.geography.stateCode || ctx.geography.stateName }
                : {}),
              ...(ctx?.geography.zipCode ? { postalCode: ctx.geography.zipCode } : {}),
              ...(ctx?.geography.countryCode && ctx.geography.countryCode !== "GLOBAL"
                ? { addressCountry: ctx.geography.countryCode }
                : {}),
            },
          }
        : {}),
      ...(areaServed.length > 0 ? { areaServed } : {}),
      ...(actionUrl
        ? {
            potentialAction: {
              "@type":
                ctx?.industryCluster === "healthcare_dental" ||
                ctx?.industryCluster === "healthcare_medical" ||
                req?.contentType === "service" ||
                req?.contentType === "local"
                  ? "ScheduleAction"
                  : "InteractAction",
              target: actionUrl,
            },
          }
        : {}),
    };
    graph.push(entityNode);
  }

  const validFaqs = (params.faqs ?? []).filter(
    (f) => f.question?.trim() && f.answer?.trim()
  );
  if (validFaqs.length > 0) {
    graph.push({
      "@type": "FAQPage",
      mainEntity: validFaqs.map((f) => ({
        "@type": "Question",
        name: f.question.trim(),
        acceptedAnswer: {
          "@type": "Answer",
          text: f.answer.trim(),
        },
      })),
    });
  }
  return JSON.stringify(
    {
      "@context": "https://schema.org",
      "@graph": graph,
    },
    null,
    2
  );
}

function splitSentencesClean(s: string): string[] {
  const normalized = String(s || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => !/^\|\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/.test(line.trim()))
    .map((line) => {
      const t = line.trim();
      if (t.startsWith("|") && !/[.!?]$/.test(t)) return `${t}.`;
      return line;
    })
    .join("\n");
  return normalized
    .split(/(?<=[.!?])\s+/)
    .filter((b) => b.trim().length > 10);
}

function matchCount(s: string, re: RegExp): number {
  return (String(s || "").match(re) || []).length;
}

export function auditContentAgainstChecklist(input: {
  title: string;
  targetKeyword: string;
  bodyText?: string | null;
  liveUrl?: string | null;
  seoCheck?: {
    status?: number;
    titleOk?: boolean;
    h1Ok?: boolean;
    metaOk?: boolean;
    noindex?: boolean;
  } | null;
  requirements: ContentRequirements;
  bundle: ContentSeoBundle;
  customChecklist?: Record<string, boolean> | null;
  projectName?: string;
  projectDomain?: string;
  projectNiche?: string | null;
  projectGuidelines?: string | null;
  projectCompetitors?: string | null;
  siblingCorpus?: Array<{ id: number; title: string; bodyText?: string | null }>;
}): ContentAuditReport {
  const md = input.bodyText || "";
  const tldr = input.bundle.tldrAnswer || "";
  const faqs = input.bundle.faqs ?? [];
  const faqText = faqs.map((f) => `${f.question} ${f.answer}`).join("\n");
  const full = [tldr, md, faqText].filter(Boolean).join("\n\n");
  const req = input.requirements;
  const kwLower = input.targetKeyword.trim().toLowerCase();
  const ctx = analyzeTopicContext({
    title: input.title,
    keyword: input.targetKeyword,
    requirements: req,
    projectName: input.projectName || "Client",
    projectDomain: input.projectDomain || "example.com",
    projectNiche: input.projectNiche,
    projectGuidelines: input.projectGuidelines,
    projectCompetitors: input.projectCompetitors,
  });

  const checks: ContentAuditCheck[] = [];
  const add = (
    category: ContentAuditCheck["category"],
    fixKey: ContentFixKey,
    autoFixable: boolean,
    check: string,
    val: boolean | "warn",
    detail: string,
    maxScore: number,
    customScore?: number
  ) => {
    checks.push({
      category,
      fixKey,
      autoFixable,
      check,
      status: val === true ? "PASS" : val === "warn" ? "WARN" : "FAIL",
      detail,
      score:
        val === true
          ? customScore ?? maxScore
          : val === "warn"
          ? Math.round((customScore ?? maxScore) * 0.6)
          : 0,
      maxScore,
    });
  };

  // 1. Requirements Match
  const totalWords = countWordsClean(full);
  add(
    "Requirements",
    "word_count",
    true,
    `Word count >= ${req.wordFloor.toLocaleString()}w target`,
    totalWords >= req.wordFloor
      ? true
      : totalWords >= Math.round(req.wordFloor * 0.75)
      ? "warn"
      : false,
    `${totalWords.toLocaleString()} / ${req.wordFloor.toLocaleString()} words`,
    10
  );

  const kwInTitle = Boolean(
    kwLower &&
      (input.title.toLowerCase().includes(kwLower) ||
        (input.bundle.metaTitle || "").toLowerCase().includes(kwLower))
  );
  add(
    "Requirements",
    "meta_title",
    true,
    "Primary keyword in Title / Google Title",
    kwInTitle,
    kwInTitle ? `Matched "${input.targetKeyword}"` : `Missing "${input.targetKeyword}"`,
    6
  );

  const kwInIntro = Boolean(kwLower && full.slice(0, 700).toLowerCase().includes(kwLower));
  add(
    "Requirements",
    "intro_kw",
    true,
    "Primary keyword in opening section",
    kwInIntro ? true : "warn",
    kwInIntro ? "Present in opening section" : "Mention keyword earlier",
    4
  );

  const internalLinks = matchCount(
    md,
    /\[[^\]\n]{1,200}\]\((\/|https?:\/\/)[^\s)\n]{0,200}\)/g
  );
  add(
    "Requirements",
    "internal_links",
    true,
    "Target / internal links included (>=2)",
    internalLinks >= 2 ? true : internalLinks >= 1 ? "warn" : false,
    `${internalLinks} link(s) found`,
    5
  );

  // 2. Structure
  const h2Count = matchCount(md, /^## /gm);
  add(
    "Structure",
    "structure",
    true,
    "Main sections (H2 headings >= 6)",
    h2Count >= 6 ? true : h2Count >= 3 ? "warn" : false,
    `${h2Count} H2 headings`,
    6
  );
  const tableCount = matchCount(
    md,
    /^\|[^\n]+\|\s*\r?\n\|(?:\s*:?-{2,}:?\s*\|)+/gm
  );
  if (req.includeTables) {
    add(
      "Structure",
      "tables",
      true,
      "Comparison tables >= 2",
      tableCount >= 2 ? true : tableCount >= 1 ? "warn" : false,
      `${tableCount} table(s)`,
      6
    );
  } else if (tableCount > 0) {
    add(
      "Structure",
      "tables",
      true,
      "Strict Settings: Zero tables requested",
      false,
      `${tableCount} unwanted table(s) found`,
      5
    );
  }
  const bulletsCount = matchCount(md, /^\s*[-*] /gm);
  const numberedCount = matchCount(md, /^\s*\d+\. /gm);
  add(
    "Structure",
    "lists",
    true,
    "Bullet lists (>=8) & action steps (>=3)",
    bulletsCount >= 8 && numberedCount >= 3
      ? true
      : bulletsCount >= 4 || numberedCount >= 2
      ? "warn"
      : false,
    `${bulletsCount} bullets, ${numberedCount} steps`,
    5
  );
  const hasClosingVerdict = /(summary|verdict|next step|takeaway|choosing|checklist)/i.test(md);
  add(
    "Structure",
    "verdict",
    true,
    "Actionable summary / takeaway section",
    hasClosingVerdict,
    hasClosingVerdict ? "Closing section present" : "Add summary/next steps",
    4
  );

  // Selected Content Type format check
  let formatOk = true;
  let formatDetail = `Matches ${req.contentType} layout`;
  if (req.contentType === "comparison") {
    const hasVs = /\b(vs\.?|versus|compare|comparison|pros\b|cons\b|option a|option b|side-by-side)\b/i.test(md);
    formatOk = hasVs && tableCount >= 1;
    formatDetail = formatOk ? "Comparison matrix & vs breakdown present" : "Add side-by-side VS comparison & table";
  } else if (req.contentType === "listicle") {
    const numberedH2 = matchCount(md, /^##\s*(?:#?\d+[\.\)]|\d+\s*[-:])/gm);
    const rankedHits = matchCount(md, /\b(best overall|best budget|best value|runner-up|top pick|#1|#2|#3)\b/gi);
    formatOk = numberedH2 >= 3 || rankedHits >= 2;
    formatDetail = formatOk ? `${Math.max(numberedH2, rankedHits)} ranked picks structured` : "Add numbered ## 1..5 ranked list sections";
  } else if (req.contentType === "service") {
    const hasSvc = /\b(deliverables|included scope|service tier|book|consultation|request a quote|our process)\b/i.test(md);
    formatOk = hasSvc;
    formatDetail = formatOk ? "Service scope, process & booking CTA present" : "Add deliverables, tiers & consultation CTA";
  } else if (req.contentType === "local") {
    const hasLocalCtx = Boolean(ctx.geography.city || ctx.geography.locality || /\b(neighborhood|locality|hours|parking|directions|service area)\b/i.test(md));
    formatOk = hasLocalCtx;
    formatDetail = formatOk ? `Local hierarchy (${ctx.geography.displayPlace}) covered` : "Add state/city/locality service coverage";
  } else if (req.contentType === "guide") {
    const hasSteps = numberedCount >= 3 || /^##\s*step\s+\d+/im.test(md);
    formatOk = hasSteps;
    formatDetail = formatOk ? "Step-by-step instructional flow present" : "Add numbered step-by-step walkthrough";
  }
  add(
    "Requirements",
    "content_type",
    true,
    `Matches Article Type (${req.contentType})`,
    formatOk,
    formatDetail,
    6
  );

  // 3. Readability
  const sents = splitSentencesClean(full);
  const sentTotal = sents.length;
  const avgSent = sentTotal
    ? Math.round(sents.map((s) => countWordsClean(s)).reduce((a, b) => a + b, 0) / sentTotal)
    : 0;
  add(
    "Readability",
    "humanize",
    true,
    "Avg sentence length <= 22 words",
    sentTotal > 0 && avgSent <= 22 ? true : avgSent <= 25 ? "warn" : false,
    sentTotal ? `${avgSent} words/sentence` : "No prose yet",
    7
  );

  const passiveCount =
    matchCount(full, /\b(is|are|was|were|be|been|being)\s+([\w]+ed)\b/gi) +
    matchCount(full, /\b(it is|it was|there is|there are)\b/gi);
  const passivePct = sentTotal ? Math.round((passiveCount / sentTotal) * 100) : 0;
  add(
    "Readability",
    "humanize",
    true,
    "Passive voice < 15%",
    sentTotal > 0 && passivePct < 15 ? true : passivePct <= 22 ? "warn" : false,
    `${passivePct}% passive (${passiveCount}/${sentTotal})`,
    5
  );

  // 4. AI Risk & Typography
  const fillerCount = matchCount(
    full,
    /\b(it is (important|worth noting|crucial) to|in order to|due to the fact that|that being said|delve into|fast[- ]paced landscape)\b/gi
  );
  add(
    "AI Risk",
    "humanize",
    true,
    "Zero / low AI cliche fillers (< 3)",
    fillerCount < 3 ? true : fillerCount < 6 ? "warn" : false,
    `${fillerCount} filler phrase(s)`,
    7
  );
  const contractionsCount = matchCount(
    full,
    /\b(don't|can't|won't|it's|you'll|you're|we're|isn't|aren't|that's|they're|doesn't|didn't)\b/gi
  );
  add(
    "AI Risk",
    "humanize",
    true,
    "Natural human contractions (>= 4)",
    contractionsCount >= 4 ? true : contractionsCount >= 1 ? "warn" : false,
    `${contractionsCount} contraction(s)`,
    4
  );
  const badPunct =
    matchCount(full, /[\u2014\u2013\u2190-\u2193]/g) +
    matchCount(full, /[\u2605\u2606\u2705\u2713\u2717\u274c\u26a0]/g) +
    matchCount(md, /^\s*([-*_]){3,}\s*$/gm);
  add(
    "AI Risk",
    "humanize",
    true,
    "Clean typography (no em-dash, emoji, HR lines)",
    badPunct === 0,
    `${badPunct} formatting tell(s)`,
    6
  );

  // 5. SEO & AEO
  const mtLen = (input.bundle.metaTitle || "").trim().length;
  add(
    "SEO & AEO",
    "meta_title",
    true,
    "Google Title 35-65 chars",
    mtLen >= 35 && mtLen <= 65 ? true : mtLen >= 20 && mtLen <= 75 ? "warn" : false,
    `${mtLen} chars`,
    5
  );
  const mdLen = (input.bundle.metaDesc || "").trim().length;
  add(
    "SEO & AEO",
    "meta_desc",
    true,
    "Google Description 110-165 chars",
    mdLen >= 110 && mdLen <= 165 ? true : mdLen >= 80 && mdLen <= 185 ? "warn" : false,
    `${mdLen} chars`,
    5
  );
  const tldrWords = countWordsClean(tldr);
  add(
    "SEO & AEO",
    "tldr",
    true,
    "Quick Summary snippet (35-85 words)",
    tldrWords >= 35 && tldrWords <= 85 ? true : tldrWords >= 15 ? "warn" : false,
    `${tldrWords} words`,
    5
  );
  if (req.includeFaqs) {
    add(
      "SEO & AEO",
      "faqs",
      true,
      "FAQ bank >= 8 questions",
      faqs.length >= 8 ? true : faqs.length >= 4 ? "warn" : false,
      `${faqs.length} FAQ(s)`,
      5
    );
  }
  const keyStatsCount = (input.bundle.keyStats ?? []).length;
  add(
    "SEO & AEO",
    "stats",
    true,
    "Key facts / stats >= 4",
    keyStatsCount >= 4 ? true : keyStatsCount >= 2 ? "warn" : false,
    `${keyStatsCount} stat(s)`,
    4
  );
  if (req.includeSchema) {
    const hasSchema = Boolean(
      input.bundle.jsonLd && input.bundle.jsonLd.includes('"@context"')
    );
    const hasSpeakable = Boolean(input.bundle.jsonLd?.includes("SpeakableSpecification"));
    add(
      "SEO & AEO",
      "schema",
      true,
      "Rich Schema (Article + FAQ + Local + Speakable)",
      hasSchema && hasSpeakable ? true : hasSchema ? "warn" : false,
      hasSchema
        ? hasSpeakable
          ? "Article + FAQPage + Entity + Speakable ready"
          : "Basic JSON-LD present (upgrade for Speakable & Entity)"
        : "Schema missing",
      5
    );
  }

  // AAO Machine-Actionable Signals (Agent Booking Action + Clear Proof / Hours / Pricing)
  const hasPotentialAction = Boolean(input.bundle.jsonLd?.includes("potentialAction"));
  const hasActionClarity = /\b(book|schedule|call|verify|pricing|hours|insurance|same-day|estimate)\b/i.test(md);
  add(
    "SEO & AEO",
    "aao",
    true,
    "AAO Agent-Ready Action Schema & Proof",
    hasPotentialAction && hasActionClarity ? true : hasPotentialAction || hasActionClarity ? "warn" : false,
    hasPotentialAction && hasActionClarity
      ? "Action schema + unambiguous hours/pricing cues"
      : "Auto-fix adds ScheduleAction JSON-LD & verified action scope",
    5
  );

  // SERP Gap & Information Gain alignment
  const serpGaps = input.bundle.serpReport?.uncontestedGaps ?? [];
  if (serpGaps.length > 0) {
    const hasPriceInfo = /\$\s?\d+|out-of-pocket|itemized/i.test(md);
    const hasTablesAndFaqs = tableCount >= 1 && faqs.length >= 6;
    const serpGapPass = hasPriceInfo && hasTablesAndFaqs;
    add(
      "Requirements",
      "serp_gap",
      true,
      `SERP Info-Gain Coverage (${input.bundle.serpReport?.competitorCount || 0} competitors)`,
      serpGapPass ? true : "warn",
      serpGapPass
        ? `Addresses pricing, structure & FAQ gaps vs SERP median (${input.bundle.serpReport?.recommendedWordTarget || req.wordFloor}w)`
        : "Missing competitor pricing/table/FAQ Information Gain",
      6
    );
  }

  // 6. E-E-A-T & QA
  add(
    "E-E-A-T & QA",
    "reviewer",
    false,
    "Named author assigned",
    Boolean(input.bundle.authorName?.trim()),
    input.bundle.authorName?.trim() || "Assign author",
    4
  );
  if (req.requireReviewerSignoff) {
    add(
      "E-E-A-T & QA",
      "reviewer",
      false,
      "Human Editor Review sign-off",
      Boolean(input.bundle.reviewerName?.trim()),
      input.bundle.reviewerName?.trim()
        ? `Signed by ${input.bundle.reviewerName}`
        : "Click Approve as Reviewer",
      6
    );
  }
  const citeCount = (input.bundle.citations ?? []).length;
  add(
    "E-E-A-T & QA",
    "citations",
    true,
    "Sources / references >= 2",
    citeCount >= 2 ? true : citeCount >= 1 ? "warn" : false,
    `${citeCount} source(s)`,
    4
  );

  const manualDone = MANUAL_CONTENT_CHECKLIST.filter((c) =>
    Boolean(input.customChecklist?.[c.key])
  ).length;
  add(
    "E-E-A-T & QA",
    "manual_checklist",
    false,
    `Team Manual Sign-Off (${manualDone}/${MANUAL_CONTENT_CHECKLIST.length})`,
    manualDone >= 6 ? true : manualDone >= 3 ? "warn" : false,
    `${manualDone} / ${MANUAL_CONTENT_CHECKLIST.length} ticked`,
    5
  );

  // Reader Intent, Geography, Zero Duplicate Loops & YMYL Quality Gates
  if (!ctx.isSeoTopic) {
    const seoLeakHits = matchCount(
      `${faqText}\n${md}`,
      /\b(how long should a .* page be|internal links?|json-ld|schema markup|meta tags?|lean agency teams|outreach team|tracking rank)\b/gi
    );
    add(
      "AI Risk",
      "humanize",
      true,
      "Reader-first topic (zero SEO/agency jargon)",
      seoLeakHits === 0,
      seoLeakHits === 0
        ? "Zero agency/SEO jargon"
        : `${seoLeakHits} SEO-meta leak(s) in reader copy`,
      7
    );
  }

  const deepDiveLoops = matchCount(md, /^## .*?\(Deep Dive \d+\)/gm);
  const h2Titles = (md.match(/^## .+$/gm) ?? []).map((h) => h.trim().toLowerCase());
  const dupH2Count = h2Titles.length - new Set(h2Titles).size;
  add(
    "Structure",
    "dedupe",
    true,
    "Zero duplicate or padded sections",
    deepDiveLoops === 0 && dupH2Count === 0,
    deepDiveLoops === 0 && dupH2Count === 0
      ? "Every section unique"
      : `${deepDiveLoops} padded Deep Dive + ${dupH2Count} duplicate H2(s)`,
    7
  );

  if (ctx.geography.locality || ctx.geography.city || ctx.geography.stateName) {
    const bodyLower = `${input.title}\n${md}\n${faqText}`.toLowerCase();
    const checksGeo: Array<[string, boolean]> = [];
    if (ctx.geography.locality) checksGeo.push([ctx.geography.locality, bodyLower.includes(ctx.geography.locality.toLowerCase())]);
    if (ctx.geography.city) checksGeo.push([ctx.geography.city, bodyLower.includes(ctx.geography.city.toLowerCase())]);
    if (ctx.geography.stateName) {
      const stateCodeUpper = ctx.geography.stateCode?.toUpperCase() || "";
      const hasStateCode =
        Boolean(stateCodeUpper) &&
        /^[A-Z]{2,4}$/.test(stateCodeUpper) &&
        `${input.title}\n${md}\n${faqText}`
          .toUpperCase()
          .split(/[^A-Z0-9]+/)
          .includes(stateCodeUpper);
      checksGeo.push([
        ctx.geography.stateName,
        bodyLower.includes(ctx.geography.stateName.toLowerCase()) || hasStateCode,
      ]);
    }
    const passedTiers = checksGeo.filter(([, ok]) => ok).length;
    const geoStatus = passedTiers === checksGeo.length ? true : passedTiers >= 1 ? "warn" : false;
    add(
      "Requirements",
      "intro_kw",
      true,
      `Local hierarchy (${ctx.geography.hierarchyLabel})`,
      geoStatus,
      passedTiers === checksGeo.length
        ? `All ${checksGeo.length} local tiers covered`
        : `Missing: ${checksGeo.filter(([, ok]) => !ok).map(([n]) => n).join(", ")}`,
      6
    );
  }

  if (ctx.ymylLevel !== "standard") {
    const hasLicensingOrNotice =
      /\b(license|board|dds|dmd|tsbde|ada|notice|disclaimer|certified|bar association|fiduciary)\b/i.test(
        `${md}\n${faqText}`
      );
    add(
      "E-E-A-T & QA",
      "ymyl",
      true,
      "YMYL Credentials, Licensing & Safety Notice",
      hasLicensingOrNotice,
      hasLicensingOrNotice
        ? "Licensing & safety guidance included"
        : `Add ${ctx.authorityReference.publisher} / licensing check`,
      7
    );
  }

  if (input.liveUrl?.trim() && input.seoCheck) {
    const okLive =
      (input.seoCheck.status ?? 500) < 400 &&
      Boolean(input.seoCheck.titleOk) &&
      Boolean(input.seoCheck.h1Ok) &&
      Boolean(input.seoCheck.metaOk) &&
      !input.seoCheck.noindex;
    add(
      "E-E-A-T & QA",
      "live_qa",
      false,
      "Live URL Technical SEO Check",
      okLive,
      okLive ? `HTTP ${input.seoCheck.status} OK` : "Check live page tags/noindex",
      5
    );
  }

  // Always Follow Project Guidelines / Banned Rules
  if (ctx.brandRules.bannedTerms.length > 0) {
    const bodyLow = full.toLowerCase();
    const hits = ctx.brandRules.bannedTerms.filter((t) => bodyLow.includes(t));
    add(
      "Requirements",
      "settings_rules",
      true,
      "Project Guidelines & Banned Rules Respected",
      hits.length === 0,
      hits.length === 0
        ? "Zero banned phrases/competitor names"
        : `Violates rule: ${hits.slice(0, 3).join(", ")}`,
      6
    );
  }

  // Local Seasonality Impact Check
  if (ctx.seasonality.enabled && md.trim().length > 0) {
    const hasSeasonalCue =
      md.toLowerCase().includes(ctx.seasonality.seasonWindow.slice(0, 8).toLowerCase()) ||
      /\b(seasonal|december|january|holiday|benefits reset|monsoon|hurricane|storm|tax|fiscal|quarterly|school)\b/i.test(
        `${md}\n${faqText}`
      );
    add(
      "Requirements",
      "seasonality",
      true,
      `Local Seasonality (${ctx.seasonality.seasonWindow})`,
      hasSeasonalCue ? true : "warn",
      hasSeasonalCue
        ? "Seasonal local impact covered"
        : `Add ${ctx.seasonality.angleTitle}`,
      4
    );
  }

  // Corpus 5-Gram Uniqueness Check
  if (input.siblingCorpus && input.siblingCorpus.length > 0 && md.trim().length > 100) {
    const uniq = computeCorpusUniqueness(md, input.siblingCorpus);
    add(
      "AI Risk",
      "uniqueness",
      true,
      "Corpus 5-Gram Uniqueness (>= 82%)",
      uniq.uniquenessPct >= 82 ? true : uniq.uniquenessPct >= 68 ? "warn" : false,
      `${uniq.uniquenessPct}% unique${uniq.closestSiblingTitle ? ` (closest: ${uniq.closestSiblingTitle.slice(0, 28)})` : ""}`,
      6
    );
  }

  const catMap = new Map<string, { score: number; maxScore: number }>();
  for (const c of checks) {
    const cur = catMap.get(c.category) ?? { score: 0, maxScore: 0 };
    cur.score += c.score;
    cur.maxScore += c.maxScore;
    catMap.set(c.category, cur);
  }
  const categories = Array.from(catMap.entries()).map(([category, v]) => ({
    category,
    score: v.score,
    maxScore: v.maxScore,
    pct: v.maxScore ? Math.round((v.score / v.maxScore) * 100) : 100,
  }));

  const totalScore = checks.reduce((s, c) => s + c.score, 0);
  const maxScore = checks.reduce((s, c) => s + c.maxScore, 0);
  const pct = maxScore ? Math.round((totalScore / maxScore) * 100) : 100;
  const grade: ContentAuditReport["grade"] =
    pct >= 90 ? "A" : pct >= 80 ? "B" : pct >= 70 ? "C" : pct >= 60 ? "D" : "F";

  const topFixes = checks
    .filter((c) => c.status !== "PASS")
    .sort((a, b) => b.maxScore - b.score - (a.maxScore - a.score));

  const blockers: string[] = [];
  if (totalWords < Math.round(req.wordFloor * 0.85)) {
    blockers.push(`Word count ${totalWords} below target ${req.wordFloor}`);
  }
  if (req.requireReviewerSignoff && !input.bundle.reviewerName?.trim()) {
    blockers.push("Pending HITL Reviewer Sign-Off");
  }
  if (input.seoCheck?.noindex) {
    blockers.push("Live URL marked noindex");
  }

  const pickPct = (pred: (c: ContentAuditCheck) => boolean) => {
    const sub = checks.filter(pred);
    const s = sub.reduce((a, b) => a + b.score, 0);
    const m = sub.reduce((a, b) => a + b.maxScore, 0);
    return m ? Math.round((s / m) * 100) : pct;
  };

  const engineScores: ContentEngineScores = {
    seo: pickPct((c) => ["word_count", "meta_title", "meta_desc", "internal_links", "structure", "intro_kw", "content_type"].includes(c.fixKey)),
    aeo: pickPct((c) => ["tldr", "faqs", "lists", "verdict"].includes(c.fixKey)),
    geo: pickPct((c) => ["tables", "stats", "citations", "ymyl", "dedupe", "humanize"].includes(c.fixKey)),
    aao: pickPct((c) => ["schema", "aao", "intro_kw", "ymyl"].includes(c.fixKey)),
    serpMatch: input.bundle.serpReport
      ? pickPct((c) => ["serp_gap", "word_count", "tables", "faqs", "ymyl"].includes(c.fixKey))
      : pct,
  };

  return {
    totalScore,
    maxScore,
    pct,
    grade,
    categories,
    checks,
    topFixes,
    readyToPublish: pct >= 75 && blockers.length === 0,
    blockers,
    engineScores,
  };
}

function ensureCleanMetaTitle(title: string, keyword: string, projectName: string): string {
  const kw = keyword.trim();
  const base = toTitleCaseSmart(title.trim() || kw);
  let candidate = base.toLowerCase().includes(kw.toLowerCase())
    ? base
    : `${base}: ${toTitleCaseSmart(kw)}`;
  if (candidate.length < 38) {
    candidate = `${candidate} | ${projectName}`;
  }
  if (candidate.length > 64) {
    candidate = candidate.slice(0, 62).replace(/\s+\S*$/, "");
  }
  return candidate.length >= 35 ? candidate : `${toTitleCaseSmart(kw)} Guide | ${projectName}`.slice(0, 62);
}

export function buildDeterministicArticleDraft(params: {
  projectName: string;
  projectDomain: string;
  projectNiche?: string | null;
  title: string;
  keyword: string;
  requirements: ContentRequirements;
  internalLinks: Array<{ url: string; label?: string | null }>;
  authorName: string;
  osmData?: OsmGeoDataSummary | null;
}): {
  metaTitle: string;
  metaDesc: string;
  tldrAnswer: string;
  bodyText: string;
  faqs: ContentFaqItem[];
  keyStats: ContentKeyStat[];
  citations: ContentCitation[];
} {
  const ctx = analyzeTopicContext({
    title: params.title,
    keyword: params.keyword,
    requirements: params.requirements,
    projectName: params.projectName,
    projectDomain: params.projectDomain,
    projectNiche: params.projectNiche,
  });
  const draft = buildReaderFocusedDraft({
    ctx,
    projectName: params.projectName,
    projectDomain: params.projectDomain,
    title: params.title,
    requirements: params.requirements,
    internalLinks: params.internalLinks,
    osmData: params.osmData,
  });
  return {
    metaTitle: humanizePlainText(draft.metaTitle),
    metaDesc: humanizePlainText(draft.metaDesc),
    tldrAnswer: humanizePlainText(draft.tldrAnswer),
    bodyText: humanizeContentMarkdown(draft.bodyText),
    faqs: draft.faqs.map((f) => ({
      question: humanizePlainText(f.question),
      answer: humanizePlainText(f.answer),
    })),
    keyStats: draft.keyStats,
    citations: draft.citations,
  };
}

function stripDuplicateAndSeoLeakBlocks(md: string, isSeoTopic: boolean): string {
  const sections = String(md || "").split(/\n(?=## )/);
  const seenHeadings = new Set<string>();
  const kept: string[] = [];

  for (const sec of sections) {
    const trimmed = sec.trim();
    if (!trimmed) continue;
    const firstLine = trimmed.split("\n")[0] || "";
    const isPaddedDeepDive = /\(Deep Dive \d+\)/i.test(firstLine);
    if (isPaddedDeepDive) continue;

    const normHead = firstLine.toLowerCase().trim();
    if (firstLine.startsWith("## ") && seenHeadings.has(normHead)) continue;
    if (firstLine.startsWith("## ")) seenHeadings.add(normHead);

    let cleanedSec = trimmed;
    if (!isSeoTopic) {
      cleanedSec = cleanedSec
        .split("\n")
        .filter(
          (line) =>
            !/\b(how long should a .* page be|json-ld|schema markup|meta tags?|internal links?|lean agency teams|outreach team|tracking rank|full platform documentation)\b/i.test(
              line
            )
        )
        .join("\n");
    }
    kept.push(cleanedSec);
  }
  return kept.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

function clampWordsRange(text: string, minWords: number, maxWords: number, padSentence: string): string {
  let out = String(text || "").trim();
  if (countWordsClean(out) < minWords && padSentence) {
    out = `${out} ${padSentence}`.trim();
  }
  const words = out.split(/\s+/).filter(Boolean);
  if (words.length > maxWords) {
    out = `${words.slice(0, maxWords).join(" ").replace(/[.,;:!?-]+$/, "")}.`;
  }
  return out;
}

function buildReaderDepthModules(params: {
  kw: string;
  projectName: string;
  primaryLink: string;
  displayPlace: string;
  hierarchyLabel: string;
  customerPersona: string;
  publisherTitle: string;
  publisherUrl?: string;
  acceptedPayments?: string;
  businessHours?: string;
  priceRangeNote?: string;
  includeTables: boolean;
}): string[] {
  const { kw, projectName, primaryLink, displayPlace, hierarchyLabel, customerPersona, publisherTitle } = params;
  const payText = params.acceptedPayments?.trim() || "major cards, PPO plans, HSA/FSA, or flexible payment plans";
  const hoursText = params.businessHours?.trim() || "weekday daytime plus confirmed same-day urgent windows";
  const feeText = params.priceRangeNote?.trim() || "typical itemized visit estimates ($95-$250 for standard evaluations)";

  return [
    `## Evaluating Credentials & Licensing for ${toTitleCaseSmart(kw)} in ${displayPlace}\n\nWhen ${customerPersona} compare options in ${displayPlace}, verifying active licensing protects both safety and your budget. Don't rely on generic online star averages alone. You'll want to confirm the exact practitioner name, active state board standing via ${publisherTitle}, and how long the location has served ${displayPlace}. Ask whether urgent visits route directly to an on-site specialist or get referred elsewhere. A dependable team answers pricing and training questions clearly before you ever sign a consent form on [${projectName}](${primaryLink}).\n\n- Confirm active state license status and clean board history via official lookup records.\n- Ask who handles follow-up adjustments or complications after the initial visit.\n- Check whether diagnostic imaging, labs, or materials carry separate third-party bills.`,
    `## Itemized Pricing & Out-of-Pocket Transparency (${displayPlace})\n\nSurprise bills are the #1 frustration reported by buyers and patients comparing ${kw}. Before committing, request an itemized written breakdown showing ${feeText} alongside optional upgrades. It's completely reasonable to ask for a good-faith out-of-pocket figure up front. Confirm accepted payment methods (${payText}) and ask if preventive checkups follow predictable flat rates.\n\n1. Request a plain-English cost sheet listing base service fees separately from add-ons.\n2. Verify benefit coverage or reimbursement rules with your plan 48 hours ahead.\n3. Confirm cancellation and rescheduling policies so an unexpected delay won't trigger fees.`,
    `## Pre-Visit Preparation & Questions to Ask First\n\nShowing up prepared speeds up your appointment and prevents missed details. You don't need technical background to spot a well-run office. Bring any prior records, recent scans, or written notes on symptoms and goals so you get clear recommendations on day one. Clear communication before you arrive saves both repeat visits and extra co-pays.\n\n- Write down your top three goals or concerns before booking via [${projectName}](${primaryLink}).\n- Bring photo ID, benefit cards, and a summary of prior treatments from the past 24 months.\n- Ask what realistic recovery or turnaround windows look like before leaving the desk.`,
    `## Same-Day Access, Urgent Visits & Office Hours Coverage\n\nTiming matters when urgent issues interrupt your week in ${displayPlace}. Check published hours (${hoursText}) and verify how same-day openings are triaged for urgent cases. If an office keeps dedicated urgent slots each morning, you won't lose days waiting for callbacks. Always confirm after-hours guidance so you know the exact escalation path over weekends or holidays.`,
    `## Comparing Standard vs. Priority & Complex Care Tiers\n\nNot every situation calls for top-tier comprehensive packages. Standard care works cleanly when needs are routine and predictable, while priority or multi-stage pathways fit complex timelines better. Compare scope side by side before choosing so you don't pay for extras you won't use.\n\n${params.includeTables ? "| Care Option | Best Fit For | Turnaround & Transparency |\n| :--- | :--- | :--- |\n| Standard Visit | Routine checks & preventive baseline | Clear flat fee & single appointment |\n| Focused Same-Day | Urgent relief or time-sensitive issue | Fast triage & immediate next steps |\n| Comprehensive Plan | Multi-stage restoration or ongoing care | Phased timeline & written milestones |" : "- **Standard Visit:** Ideal for routine baseline checks with predictable single-visit pricing.\n- **Focused Same-Day:** Built for urgent issues needing fast diagnostics and clear immediate relief.\n- **Comprehensive Plan:** Structured multi-step pathway with written milestones and clear budgets."}`,
    `## Service Quality Standards & Regional Expectations (${hierarchyLabel})\n\nLocal expectations across ${hierarchyLabel} go beyond clean waiting rooms. Strong providers explain trade-offs clearly without pressuring immediate add-ons. Watch how staff coordinate records, verify consent, and follow up after major procedures. Consistent local accountability separates long-standing providers on [${projectName}](${primaryLink}) from high-turnover clinics.`,
    `## Red Flags to Watch Before Signing Up\n\nSpotting warning signs early helps you avoid rushed work and billing disputes. If a provider won't state exact fees in writing, pushes unnecessary bundled packages before an exam, or avoids answering who performs the core procedure, pause and get a second opinion.\n\n- Refusal to share written estimates or separate itemized billing line items.\n- Unclear staff credentials or reluctance to list the lead practitioner's full name.\n- High-pressure same-day upgrade pitches before baseline diagnostic clarity.`,
    `## Long-Term Maintenance & Follow-Up Planning\n\nResults hold up best when follow-up care is mapped out from the first visit. Confirm scheduled check-in intervals, preventive habits between visits, and what warranty or adjustment policies apply if comfort changes. Staying proactive costs far less than emergency repairs down the road.`,
    `## Real-World Scenarios in ${displayPlace}\n\n### Scenario 1: First-Time Resident Booking Routine Care\n\nA newcomer settling in ${displayPlace} needs a straightforward baseline evaluation without hidden diagnostics fees. Reviewing accepted payment options (${payText}) and booking an unhurried baseline appointment lets you verify provider communication firsthand.\n\n### Scenario 2: Urgent Comfort Issue Needing Fast Triage\n\nWhen sudden discomfort hits before travel or work deadlines, clear scheduling rules (${hoursText}) matter most. Having verified triage contacts at [${projectName}](${primaryLink}) saves wasted emergency room trips.`,
    `## Local Neighborhood Access & Practical Logistics\n\nTravel ease directly affects whether you keep follow-up appointments across ${displayPlace}. Before booking, verify exact parking validation, ground-floor accessibility, public transit stops nearby, and typical check-in wait windows during peak morning hours.`,
  ];
}

export function autoFixContentBundle(params: {
  projectName: string;
  projectDomain: string;
  projectNiche?: string | null;
  projectGuidelines?: string | null;
  projectCompetitors?: string | null;
  clusterLinksMarkdown?: string | null;
  title: string;
  targetKeyword: string;
  bodyText?: string | null;
  liveUrl?: string | null;
  seoCheck?: {
    status?: number;
    titleOk?: boolean;
    h1Ok?: boolean;
    metaOk?: boolean;
    noindex?: boolean;
  } | null;
  requirements: ContentRequirements;
  bundle: ContentSeoBundle;
  customChecklist?: Record<string, boolean> | null;
  internalLinks?: Array<{ url: string; label?: string | null }>;
  authorName: string;
  fixKey?: ContentFixKey | "all";
  siblingCorpus?: Array<{ id: number; title: string; bodyText?: string | null }>;
}): {
  title: string;
  bodyText: string;
  wordCount: number;
  seoBundle: ContentSeoBundle;
} {
  const mode = params.fixKey || "all";
  const req = params.requirements;
  const kw = params.targetKeyword.trim() || params.title.trim();
  const ctx = analyzeTopicContext({
    title: params.title,
    keyword: kw,
    requirements: req,
    projectName: params.projectName,
    projectDomain: params.projectDomain,
    projectNiche: params.projectNiche,
    projectGuidelines: params.projectGuidelines,
    projectCompetitors: params.projectCompetitors,
  });
  const primaryLink =
    req.targetUrl?.trim() && req.targetUrl !== "/"
      ? req.targetUrl.trim()
      : params.internalLinks?.[0]?.url || `https://${params.projectDomain}/`;
  const secondaryLink =
    params.internalLinks?.[1]?.url ||
    (primaryLink !== `https://${params.projectDomain}/`
      ? `https://${params.projectDomain}/`
      : ctx.authorityReference.url || `https://${params.projectDomain}/contact`);

  const draftRef = buildDeterministicArticleDraft({
    projectName: params.projectName,
    projectDomain: params.projectDomain,
    projectNiche: params.projectNiche,
    title: params.title,
    keyword: kw,
    requirements: req,
    internalLinks: params.internalLinks ?? [],
    authorName: params.authorName,
    osmData: params.bundle.osmData,
  });

  let nextTitle = params.title;
  let nextBody = params.bodyText?.trim() || "";
  const nextBundle: ContentSeoBundle = {
    ...params.bundle,
    authorName: params.bundle.authorName?.trim() || params.authorName,
  };

  if (mode === "all" || mode === "meta_title") {
    const curMt = (nextBundle.metaTitle || "").trim();
    if (
      curMt.length < 35 ||
      curMt.length > 65 ||
      !curMt.toLowerCase().includes(kw.toLowerCase())
    ) {
      nextBundle.metaTitle = ensureCleanMetaTitle(nextTitle, kw, params.projectName);
    }
    if (
      !nextTitle.toLowerCase().includes(kw.toLowerCase()) &&
      !(nextBundle.metaTitle || "").toLowerCase().includes(kw.toLowerCase())
    ) {
      nextTitle = `${nextTitle}: ${toTitleCaseSmart(kw)}`.slice(0, 200);
    }
  }

  if (mode === "all" || mode === "meta_desc") {
    const curMd = (nextBundle.metaDesc || "").trim();
    if (curMd.length < 110 || curMd.length > 165) {
      let mdCandidate = draftRef.metaDesc.trim();
      if (mdCandidate.length < 115) {
        mdCandidate = `${mdCandidate} Confirm verified availability, pricing clarity, and booking options on ${params.projectName}.`;
      }
      if (mdCandidate.length > 162) {
        mdCandidate = `${mdCandidate.slice(0, 159).replace(/\s+\S*$/, "")}.`;
      }
      nextBundle.metaDesc = mdCandidate;
    }
  }

  if (mode === "all" || mode === "tldr") {
    const tw = countWordsClean(nextBundle.tldrAnswer || "");
    if (tw < 35 || tw > 85) {
      nextBundle.tldrAnswer = clampWordsRange(
        draftRef.tldrAnswer,
        38,
        80,
        `Check verified qualifications, itemized cost clarity, and booking details on ${params.projectName} before your visit.`
      );
    }
  }

  if (mode === "all" || mode === "faqs" || mode === "humanize" || mode === "serp_gap") {
    const existingClean = (nextBundle.faqs ?? []).filter((f) =>
      ctx.isSeoTopic
        ? true
        : !/\b(page be|internal link|json-ld|schema|meta tag|lean agency)\b/i.test(
            `${f.question} ${f.answer}`
          )
    );
    if (req.includeFaqs) {
      const existingQs = new Set(existingClean.map((f) => f.question.toLowerCase()));
      const extraBuyerFaqs: ContentFaqItem[] = [
        {
          question: `What should I check before choosing ${kw} in ${ctx.geography.displayPlace}?`,
          answer: `Verify active licensing with ${ctx.authorityReference.title}, ask for written itemized estimates before starting, and confirm office hours directly on ${params.projectName}.`,
        },
        {
          question: `How can I confirm transparent pricing for ${kw}?`,
          answer: `Request an itemized out-of-pocket estimate covering exams, diagnostics, and follow-up visits up front before committing.`,
        },
        {
          question: `What records or items help during a first ${kw} appointment?`,
          answer: `Bring photo ID, active plan cards, recent prior records, and a list of key questions to make your initial visit productive.`,
        },
      ];
      const merged = [
        ...existingClean,
        ...draftRef.faqs.filter((f) => !existingQs.has(f.question.toLowerCase())),
      ];
      const mergedQs = new Set(merged.map((f) => f.question.toLowerCase()));
      for (const ef of extraBuyerFaqs) {
        if (merged.length >= 8) break;
        if (!mergedQs.has(ef.question.toLowerCase())) {
          merged.push(ef);
          mergedQs.add(ef.question.toLowerCase());
        }
      }
      nextBundle.faqs = merged.slice(0, 12);
    } else if (mode === "all" || mode === "faqs") {
      nextBundle.faqs = [];
    } else if (!ctx.isSeoTopic && existingClean.length !== (nextBundle.faqs ?? []).length) {
      nextBundle.faqs = existingClean;
    }
  }

  if (mode === "all" || mode === "stats") {
    const curStats = nextBundle.keyStats ?? [];
    if (curStats.length < 4) {
      nextBundle.keyStats = [...curStats, ...draftRef.keyStats].slice(0, 6);
    }
  }

  if (mode === "all" || mode === "citations") {
    const curCites = nextBundle.citations ?? [];
    if (curCites.length < 2) {
      nextBundle.citations = [...curCites, ...draftRef.citations].slice(0, 5);
    }
  }

  if (!nextBody) {
    nextBody = draftRef.bodyText;
  }

  if (mode === "all" || mode === "dedupe" || mode === "humanize") {
    nextBody = stripDuplicateAndSeoLeakBlocks(nextBody, ctx.isSeoTopic);
  }

  if (mode === "all" || mode === "intro_kw" || mode === "content_type") {
    if (!nextBody.slice(0, 650).toLowerCase().includes(kw.toLowerCase())) {
      nextBody = `If you're looking for ${kw} in ${ctx.geography.displayPlace}, this ${req.contentType} covers real scope, verified qualifications, and pricing transparency on [${params.projectName}](${primaryLink}).\n\n${nextBody}`;
    }
    const missingGeoParts = [ctx.geography.locality, ctx.geography.city, ctx.geography.stateName].filter(
      (g): g is string => Boolean(g && !nextBody.toLowerCase().includes(g.toLowerCase()))
    );
    if (missingGeoParts.length > 0 && !nextBody.toLowerCase().includes("service area")) {
      nextBody = `${nextBody}\n\n## Service Area Coverage (${ctx.geography.hierarchyLabel})\n\nReaders and clients in **${ctx.geography.displayPlace}** (${ctx.geography.hierarchyLabel}) can verify exact office directions, neighborhood access, hours, and booking availability on [${params.projectName}](${primaryLink}).`;
    }
  }

  if (mode === "all" || mode === "ymyl") {
    if (
      ctx.ymylLevel !== "standard" &&
      !/\b(license|board|dds|dmd|tsbde|notice|disclaimer|certified)\b/i.test(nextBody)
    ) {
      nextBody = `${nextBody}\n\n## Verification & Clinical Safety Notice\n\n${ctx.ymylDisclaimer}`;
    }
  }

  if (mode === "all" || mode === "internal_links" || mode === "cluster_links") {
    const linkCnt = matchCount(
      nextBody,
      /\[[^\]\n]{1,200}\]\((\/|https?:\/\/)[^\s)\n]{0,200}\)/g
    );
    if (linkCnt < 2) {
      nextBody = `${nextBody}\n\nCheck scheduling and clinic availability directly at [${params.projectName}](${primaryLink}) and review [verified local service details](${secondaryLink}).`;
    }
    if (params.clusterLinksMarkdown?.trim() && !nextBody.includes("Related Deep Guide") && !nextBody.includes("Main Pillar Hub")) {
      nextBody = `${nextBody}\n\n## Related Guides in This Topic Cluster\n\n${params.clusterLinksMarkdown.trim()}`;
    }
  }

  if (req.includeTables && (mode === "all" || mode === "tables" || mode === "serp_gap" || mode === "content_type")) {
    const tblRe = /^\|[^\n]+\|\s*\r?\n\|(?:\s*:?-{2,}:?\s*\|)+(?:\r?\n\|[^\n]+\|)*/gm;
    let tblCnt = matchCount(nextBody, /^\|[^\n]+\|\s*\r?\n\|(?:\s*:?-{2,}:?\s*\|)+/gm);
    if (tblCnt < 2) {
      const draftTables = draftRef.bodyText.match(tblRe) ?? [];
      for (const dt of draftTables) {
        if (!nextBody.includes(dt.slice(0, 32))) {
          nextBody = `${nextBody}\n\n## Quick Comparison Breakdown for ${toTitleCaseSmart(kw)}\n\n${dt}`;
          tblCnt += 1;
          if (tblCnt >= 2) break;
        }
      }
      if (tblCnt < 2) {
        nextBody = `${nextBody}\n\n## Transparent Plan & Scope Comparison (${ctx.geography.displayPlace})\n\n| Option / Tier | What's Included | What to Confirm First |\n| :--- | :--- | :--- |\n| Standard Evaluation | Baseline check, consultation & care roadmap | Itemized out-of-pocket estimate & hours |\n| Priority / Same-Day | Fast triage for urgent needs or tight timelines | Exact slot availability & urgent fee structure |`;
      }
    }
  } else if (!req.includeTables && (mode === "all" || mode === "tables" || mode === "settings_rules")) {
    nextBody = nextBody.replace(
      /^\|[^\n]+\|\s*\r?\n\|(?:\s*:?-{2,}:?\s*\|)+(?:\r?\n\|[^\n]+\|)*/gm,
      ""
    );
  }

  if (!req.includeFaqs && (mode === "all" || mode === "faqs" || mode === "settings_rules")) {
    nextBundle.faqs = [];
  }

  if (mode === "all" || mode === "lists" || mode === "content_type") {
    const bulletsCount = matchCount(nextBody, /^\s*[-*] /gm);
    const numberedCount = matchCount(nextBody, /^\s*\d+\. /gm);
    if (bulletsCount < 8 || numberedCount < 3) {
      const addedBullets =
        bulletsCount < 8
          ? [
              `- Verify active credentials and direct practitioner details for ${ctx.geography.displayPlace}.`,
              `- Request itemized written fees before any diagnostic or procedure step.`,
              `- Check accepted insurance, HSA/FSA, or flexible payment rules early.`,
              `- Confirm same-day urgent turnaround windows and weekend coverage.`,
              `- Compare baseline scope vs. add-on options side by side.`,
              `- Bring prior records, X-rays, or recent summaries to prevent duplicate testing.`,
              `- Verify parking, transit access, and ground-floor entrance directions.`,
              `- Ask who manages follow-up adjustments after the first appointment.`,
            ].slice(0, Math.max(4, 8 - bulletsCount))
          : [];
      const addedSteps =
        numberedCount < 3
          ? [
              `1. Confirm exact scope and office hours directly on [${params.projectName}](${primaryLink}).`,
              `2. Verify licensing standing and written fee ranges before booking.`,
              `3. Arrive with ID, records, and three priority questions ready.`,
              `4. Review written follow-up instructions before leaving the office.`,
            ]
          : [];
      nextBody = `${nextBody}\n\n## Practical Preparation & Step-by-Step Checklist\n\n${addedBullets.join("\n")}${addedBullets.length && addedSteps.length ? "\n\n" : ""}${addedSteps.join("\n")}`;
    }
  }

  if ((mode === "all" || mode === "seasonality") && ctx.seasonality.enabled) {
    if (!nextBody.toLowerCase().includes(ctx.seasonality.seasonWindow.slice(0, 8).toLowerCase())) {
      nextBody = `${nextBody}\n\n## Seasonal Timing in ${ctx.geography.displayPlace} (${ctx.seasonality.seasonWindow})\n\n**${ctx.seasonality.angleTitle}:** ${ctx.seasonality.readerImpact}\n\n- **Smart Seasonal Action:** ${ctx.seasonality.actionTip}`;
    }
  }

  const existingH2Set = () =>
    new Set(
      (nextBody.match(/^##\s+.+$/gm) ?? []).map((h) =>
        h.replace(/^##\s+/, "").trim().toLowerCase()
      )
    );

  if (mode === "all" || mode === "structure" || mode === "content_type") {
    const seen = existingH2Set();
    const draftSections = draftRef.bodyText
      .split(/(?=^##\s+)/gm)
      .map((s) => s.trim())
      .filter((s) => s.startsWith("## "));
    for (const sec of draftSections) {
      if (matchCount(nextBody, /^## /gm) >= 7) break;
      const h = (sec.split("\n")[0] || "").replace(/^##\s+/, "").trim().toLowerCase();
      if (h && !seen.has(h) && !nextBody.toLowerCase().includes(h.slice(0, 20))) {
        nextBody = `${nextBody}\n\n${sec}`;
        seen.add(h);
      }
    }
    if (req.contentType === "comparison" && !/\b(vs\.?|versus|compare|comparison|option a|option b)\b/i.test(nextBody)) {
      nextBody = `${nextBody}\n\n## Option A vs. Option B: Side-by-Side Comparison\n\nCompare standard preventive care versus priority multi-stage pathways side-by-side based on fee clarity, urgency, and follow-up support.`;
    } else if (req.contentType === "listicle" && matchCount(nextBody, /^##\s*(?:#?\d+[\.\)]|\d+\s*[-:])/gm) < 3) {
      nextBody = `${nextBody}\n\n## 1. Best Overall: Direct Local Verification\n\nPrioritize transparent credentials and clear pricing.\n\n## 2. Best Budget Fit: Preventative Baseline Visits\n\nKeep routine visits predictable and itemized.\n\n## 3. Best Urgent Option: Same-Day Triage Support\n\nConfirm dedicated urgent openings before committing.`;
    } else if (req.contentType === "service" && !/\b(deliverables|included scope|service tier|book|consultation)\b/i.test(nextBody)) {
      nextBody = `${nextBody}\n\n## Included Deliverables & Consultation Process\n\nReview our included scope, service tiers, clear milestones, and request a consultation directly on [${params.projectName}](${primaryLink}).`;
    }
  }

  if (mode === "all" || mode === "uniqueness") {
    const needsUniq =
      params.siblingCorpus &&
      params.siblingCorpus.length > 0 &&
      computeCorpusUniqueness(nextBody, params.siblingCorpus).uniquenessPct < 82;
    if (needsUniq && !nextBody.includes("Local Context & Buyer Verification Angle")) {
      const osmHint = nextBundle.osmData?.nearbyNeighborhoods?.length
        ? ` spanning nearby areas such as ${nextBundle.osmData.nearbyNeighborhoods.slice(0, 3).join(", ")}`
        : "";
      nextBody = `${nextBody}\n\n## Local Context & Buyer Verification Angle (${params.projectName})\n\nEvery decision around **${kw}** in **${ctx.geography.displayPlace}**${osmHint} depends on verified scope, transparent billing, and direct answers tailored to ${ctx.customerPersona}.`;
    }
  }

  const depthModules = buildReaderDepthModules({
    kw,
    projectName: params.projectName,
    primaryLink,
    displayPlace: ctx.geography.displayPlace,
    hierarchyLabel: ctx.geography.hierarchyLabel,
    customerPersona: ctx.customerPersona,
    publisherTitle: ctx.authorityReference.title,
    publisherUrl: ctx.authorityReference.url,
    acceptedPayments: req.acceptedPayments,
    businessHours: req.businessHours,
    priceRangeNote: req.priceRangeNote,
    includeTables: req.includeTables,
  });

  const targetBodyWords = req.wordFloor + 80;
  if ((mode === "all" || mode === "word_count" || mode === "serp_gap") && countWordsClean(nextBody) < targetBodyWords) {
    const seen = existingH2Set();
    // 1. Add missing H2 chapters from draftRef
    const draftSections = draftRef.bodyText
      .split(/(?=^##\s+)/gm)
      .map((s) => s.trim())
      .filter((s) => s.startsWith("## "));
    for (const sec of draftSections) {
      if (countWordsClean(nextBody) >= targetBodyWords) break;
      const headingLine = (sec.split("\n")[0] || "").replace(/^##\s+/, "").trim().toLowerCase();
      if (headingLine && !seen.has(headingLine)) {
        nextBody = `${nextBody}\n\n${sec}`;
        seen.add(headingLine);
      }
    }
    // 2. Add unique buyer-utility depth chapters until full targetBodyWords reached
    for (const mod of depthModules) {
      if (countWordsClean(nextBody) >= targetBodyWords) break;
      const modHead = (mod.split("\n")[0] || "").replace(/^##\s+/, "").trim().toLowerCase();
      if (modHead && !seen.has(modHead)) {
        nextBody = `${nextBody}\n\n${mod}`;
        seen.add(modHead);
      }
    }
    // 3. Final high-target scenario expansion for 3000w-4500w pillar briefs
    let scenarioIdx = 1;
    while (countWordsClean(nextBody) < targetBodyWords && scenarioIdx <= 12) {
      const scenarioHead = `Specific Case Check #${scenarioIdx}`;
      if (!nextBody.includes(scenarioHead)) {
        nextBody = `${nextBody}\n\n## ${scenarioHead}: Tailored Planning for ${toTitleCaseSmart(kw)}\n\nWhen planning ${kw} in ${ctx.geography.displayPlace} (${scenarioIdx === 1 ? "first-time evaluation" : scenarioIdx === 2 ? "urgent comfort triage" : `multi-step follow-up phase ${scenarioIdx}`}), you'll want clear written documentation covering expected timelines, exact out-of-pocket costs, and direct provider contact details on [${params.projectName}](${primaryLink}). Don't rush past written policy checks. Ask which parts are preventive versus specialized care, confirm whether records transfer cleanly if needed, and verify total time commitments upfront.`;
      }
      scenarioIdx += 1;
    }
  }

  if ((mode === "all" || mode === "serp_gap" || mode === "aao") && !/\$\s?\d+|out-of-pocket|itemized/i.test(nextBody)) {
    nextBody = `${nextBody}\n\n## Verified Fee Clarity & Direct Booking Info\n\nBefore starting, confirm written itemized out-of-pocket fees (typical routine evaluations range from $95-$250 depending on scope), accepted payment options${req.acceptedPayments ? ` (${req.acceptedPayments})` : ""}, exact hours${req.businessHours ? ` (${req.businessHours})` : ""}, and availability on [${params.projectName}](${primaryLink}).`;
  }

  if (mode === "all" || mode === "verdict") {
    if (!/(summary|verdict|next step|takeaway|choosing|checklist)/i.test(nextBody)) {
      nextBody = `${nextBody}\n\n## Final Summary & Next Steps\n\nReview verified details on [${params.projectName}](${primaryLink}) and confirm questions directly before your appointment.`;
    }
  }

  if ((mode === "all" || mode === "settings_rules") && ctx.brandRules.bannedTerms.length > 0) {
    for (const banned of ctx.brandRules.bannedTerms) {
      const escaped = banned.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(escaped, "gi");
      nextBody = nextBody.replace(re, "[verified detail]");
      nextTitle = nextTitle.replace(re, "").replace(/\s{2,}/g, " ").trim() || params.title;
      if (nextBundle.metaTitle) nextBundle.metaTitle = nextBundle.metaTitle.replace(re, "").trim();
      if (nextBundle.metaDesc) nextBundle.metaDesc = nextBundle.metaDesc.replace(re, "[verified detail]").trim();
      if (nextBundle.tldrAnswer) nextBundle.tldrAnswer = nextBundle.tldrAnswer.replace(re, "[verified detail]").trim();
      if (nextBundle.faqs) {
        nextBundle.faqs = nextBundle.faqs.map((f) => ({
          question: f.question.replace(re, "[verified detail]"),
          answer: f.answer.replace(re, "[verified detail]"),
        }));
      }
    }
  }

  if (mode === "all" || mode === "dedupe" || mode === "humanize") {
    nextBody = stripDuplicateAndSeoLeakBlocks(nextBody, ctx.isSeoTopic);
  }

  if (mode === "all" || mode === "humanize") {
    nextBody = humanizeContentMarkdown(nextBody);
    if (nextBundle.metaTitle) nextBundle.metaTitle = humanizePlainText(nextBundle.metaTitle);
    if (nextBundle.metaDesc) nextBundle.metaDesc = humanizePlainText(nextBundle.metaDesc);
    if (nextBundle.tldrAnswer) nextBundle.tldrAnswer = humanizePlainText(nextBundle.tldrAnswer);
    const curContractions = matchCount(
      `${nextBody}\n${nextBundle.tldrAnswer || ""}`,
      /\b(don't|can't|won't|it's|you'll|you're|we're|isn't|aren't|that's|they're|doesn't|didn't)\b/gi
    );
    if (curContractions < 4) {
      nextBody = `${nextBody}\n\nIt's smart to verify details early so you don't hit surprise fees, and you won't regret confirming hours before heading out—you'll get clearer answers from [${params.projectName}](${primaryLink}) right away.`;
      nextBody = humanizeContentMarkdown(nextBody);
    }
  }

  if ((mode === "all" || mode === "schema" || mode === "aao") && req.includeSchema) {
    nextBundle.jsonLd = buildContentJsonLd({
      title: nextTitle,
      metaDesc: nextBundle.metaDesc,
      canonicalUrl: params.liveUrl || undefined,
      authorName: nextBundle.authorName,
      faqs: nextBundle.faqs,
      citations: nextBundle.citations,
      projectName: params.projectName,
      projectDomain: params.projectDomain,
      targetKeyword: kw,
      requirements: req,
      osmData: nextBundle.osmData,
      wikidataSameAs: nextBundle.wikidataSameAs,
    });
  }

  nextBundle.auditReport = auditContentAgainstChecklist({
    title: nextTitle,
    targetKeyword: kw,
    bodyText: nextBody,
    liveUrl: params.liveUrl,
    seoCheck: params.seoCheck,
    requirements: req,
    bundle: nextBundle,
    customChecklist: params.customChecklist,
    projectName: params.projectName,
    projectDomain: params.projectDomain,
    projectNiche: params.projectNiche,
    projectGuidelines: params.projectGuidelines,
    projectCompetitors: params.projectCompetitors,
    siblingCorpus: params.siblingCorpus,
  });
  nextBundle.engineScores = nextBundle.auditReport.engineScores;
  if (params.siblingCorpus && params.siblingCorpus.length > 0 && nextBody.trim().length > 100) {
    nextBundle.uniquenessPct = computeCorpusUniqueness(nextBody, params.siblingCorpus).uniquenessPct;
  }

  return {
    title: nextTitle,
    bodyText: nextBody,
    wordCount: Math.max(100, countWordsClean(nextBody)),
    seoBundle: nextBundle,
  };
}

function escapeHtmlBasic(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatInlineMarkdownSafe(raw: string): string {
  const escaped = escapeHtmlBasic(raw);
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
    );
}

export function buildExportHtml(params: {
  title: string;
  metaTitle?: string;
  metaDesc?: string;
  tldrAnswer?: string;
  bodyText?: string | null;
  faqs?: ContentFaqItem[];
  jsonLd?: string;
  authorName?: string;
  reviewerName?: string;
  projectName?: string;
}): string {
  const blocks = String(params.bodyText || "").replace(/\r\n/g, "\n").split(/\n{2,}/);
  const bodyHtml = blocks
    .map((block) => {
      const t = block.trim();
      if (!t) return "";
      if (t.startsWith("### ")) return `<h3>${formatInlineMarkdownSafe(t.slice(4))}</h3>`;
      if (t.startsWith("## ")) return `<h2>${formatInlineMarkdownSafe(t.slice(3))}</h2>`;
      const lines = t.split("\n").map((l) => l.trim());
      if (
        lines.length >= 3 &&
        lines[0].startsWith("|") &&
        /^\|(?:\s*:?-{2,}:?\s*\|)+$/.test(lines[1])
      ) {
        const parseCells = (row: string) =>
          row
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((c) => formatInlineMarkdownSafe(c.trim()));
        const headers = parseCells(lines[0])
          .map((h) => `<th>${h}</th>`)
          .join("");
        const bodyRows = lines
          .slice(2)
          .filter((r) => r.startsWith("|"))
          .map(
            (r) =>
              `<tr>${parseCells(r)
                .map((c) => `<td>${c}</td>`)
                .join("")}</tr>`
          )
          .join("");
        return `<table><thead><tr>${headers}</tr></thead><tbody>${bodyRows}</tbody></table>`;
      }
      if (lines.every((l) => /^[-*]\s+/.test(l))) {
        return `<ul>${lines
          .map((l) => `<li>${formatInlineMarkdownSafe(l.replace(/^[-*]\s+/, ""))}</li>`)
          .join("")}</ul>`;
      }
      if (lines.every((l) => /^\d+\.\s+/.test(l))) {
        return `<ol>${lines
          .map((l) => `<li>${formatInlineMarkdownSafe(l.replace(/^\d+\.\s+/, ""))}</li>`)
          .join("")}</ol>`;
      }
      return `<p>${formatInlineMarkdownSafe(t).replace(/\n/g, "<br/>")}</p>`;
    })
    .filter(Boolean)
    .join("\n");

  const faqHtml =
    params.faqs && params.faqs.length > 0
      ? `<section class="faq"><h2>Frequently Asked Questions</h2>${params.faqs
          .map(
            (f) =>
              `<details><summary><strong>${escapeHtmlBasic(f.question)}</strong></summary><p>${escapeHtmlBasic(f.answer)}</p></details>`
          )
          .join("\n")}</section>`
      : "";

  const schemaScript = params.jsonLd
    ? `<script type="application/ld+json">\n${params.jsonLd.replace(/<\/script/gi, "<\\/script")}\n</script>`
    : "";

  return [
    `<!doctype html>`,
    `<html lang="en">`,
    `<head>`,
    `  <meta charset="utf-8" />`,
    `  <meta name="viewport" content="width=device-width, initial-scale=1" />`,
    `  <title>${escapeHtmlBasic(params.metaTitle || params.title)}</title>`,
    `  <meta name="description" content="${escapeHtmlBasic(params.metaDesc || "")}" />`,
    `  <style>`,
    `    body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:28px 16px;line-height:1.7}`,
    `    article{max-width:780px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:32px}`,
    `    .meta{font-size:12px;color:#475569;margin-bottom:14px;display:flex;flex-wrap:wrap;gap:12px}`,
    `    h1{font-size:30px;line-height:1.25;margin:0 0 14px}`,
    `    h2{font-size:21px;margin:28px 0 10px;border-bottom:1px solid #f1f5f9;padding-bottom:6px}`,
    `    blockquote{margin:16px 0;padding:14px 18px;background:#f5f3ff;border-left:4px solid #7c3aed;border-radius:6px}`,
    `    table{width:100%;border-collapse:collapse;margin:16px 0;font-size:14px}`,
    `    th,td{border:1px solid #e2e8f0;padding:8px 10px;text-align:left}`,
    `    th{background:#f8fafc;font-weight:600}`,
    `    a{color:#2563eb} details{border:1px solid #e2e8f0;border-radius:8px;padding:10px 14px;margin:8px 0}`,
    `  </style>`,
    `  ${schemaScript}`,
    `</head>`,
    `<body>`,
    `<article>`,
    params.projectName || params.authorName || params.reviewerName
      ? `  <div class="meta">${params.projectName ? `<span><strong>Project:</strong> ${escapeHtmlBasic(params.projectName)}</span>` : ""}${params.authorName ? `<span><strong>Author:</strong> ${escapeHtmlBasic(params.authorName)}</span>` : ""}${params.reviewerName ? `<span><strong>Reviewed by:</strong> ${escapeHtmlBasic(params.reviewerName)}</span>` : ""}</div>`
      : "",
    `  <h1>${escapeHtmlBasic(params.title)}</h1>`,
    params.tldrAnswer
      ? `  <blockquote><strong>Quick Summary:</strong> ${escapeHtmlBasic(params.tldrAnswer)}</blockquote>`
      : "",
    bodyHtml,
    faqHtml,
    `</article>`,
    `</body>`,
    `</html>`,
  ]
    .filter(Boolean)
    .join("\n");
}
