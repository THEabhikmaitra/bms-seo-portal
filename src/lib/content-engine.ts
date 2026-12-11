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
  tone: ContentTone;
  wordFloor: number;
  targetUrl: string;
  includeTables: boolean;
  includeFaqs: boolean;
  includeSchema: boolean;
  requireReviewerSignoff: boolean;
  customInstructions: string;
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

export interface ContentAuditCheck {
  category:
    | "Requirements"
    | "Structure"
    | "Readability"
    | "AI Risk"
    | "SEO & AEO"
    | "E-E-A-T & QA";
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
  authorName?: string;
  reviewerName?: string;
  reviewedAt?: string;
  auditReport?: ContentAuditReport;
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
  tone: "authoritative",
  wordFloor: 1500,
  targetUrl: "/",
  includeTables: true,
  includeFaqs: true,
  includeSchema: true,
  requireReviewerSignoff: true,
  customInstructions: "",
};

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
    authorName: typeof r.authorName === "string" ? r.authorName : undefined,
    reviewerName: typeof r.reviewerName === "string" ? r.reviewerName : undefined,
    reviewedAt: typeof r.reviewedAt === "string" ? r.reviewedAt : undefined,
    auditReport:
      r.auditReport && typeof r.auditReport === "object"
        ? (r.auditReport as ContentAuditReport)
        : undefined,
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
    /(\]\([^)\n]+\)|https?:\/\/[^\s)>\n]+|```[\s\S]*?```)/g,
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
      return preserveLinksDuringRewrite(line, (s) => {
        let cur = s;
        for (const [re, rep] of AI_FILLER_REPLACEMENTS) cur = cur.replace(re, rep);
        for (const [re, rep] of CONTRACTION_REPLACEMENTS) cur = cur.replace(re, rep);
        cur = cur
          .replace(/\s*\u2014\s*/g, ", ")
          .replace(/(\d)\s*\u2013\s*(\d)/g, "$1-$2")
          .replace(/\s*\u2013\s*/g, " - ")
          .replace(/[\u2190-\u2193\u21d0-\u21d3]/g, "to")
          .replace(/[\u2605\u2606\u2705\u2713\u2717\u274c\u26a0]/g, "")
          .replace(/[\uD83C-\uDBFF][\uDC00-\uDFFF]/g, "")
          .replace(/_/g, " ");
        return cur.replace(/[ \t]{2,}/g, " ");
      });
    });

  return cleanedLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function buildContentJsonLd(params: {
  title: string;
  metaDesc?: string;
  canonicalUrl?: string;
  authorName?: string;
  faqs?: ContentFaqItem[];
  dateModified?: string;
}): string {
  const iso = params.dateModified || new Date().toISOString().slice(0, 10);
  const graph: Array<Record<string, unknown>> = [
    {
      "@type": "Article",
      headline: params.title,
      description: params.metaDesc || params.title,
      dateModified: iso,
      ...(params.canonicalUrl ? { mainEntityOfPage: params.canonicalUrl } : {}),
      ...(params.authorName
        ? { author: { "@type": "Person", name: params.authorName } }
        : {}),
    },
  ];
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
}): ContentAuditReport {
  const md = input.bodyText || "";
  const tldr = input.bundle.tldrAnswer || "";
  const faqs = input.bundle.faqs ?? [];
  const faqText = faqs.map((f) => `${f.question} ${f.answer}`).join("\n");
  const full = [tldr, md, faqText].filter(Boolean).join("\n\n");
  const req = input.requirements;
  const kwLower = input.targetKeyword.trim().toLowerCase();

  const checks: ContentAuditCheck[] = [];
  const add = (
    category: ContentAuditCheck["category"],
    check: string,
    val: boolean | "warn",
    detail: string,
    maxScore: number,
    customScore?: number
  ) => {
    checks.push({
      category,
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
    "Primary keyword in Title / Meta Title",
    kwInTitle,
    kwInTitle ? `Matched "${input.targetKeyword}"` : `Missing "${input.targetKeyword}"`,
    6
  );

  const kwInIntro = Boolean(kwLower && full.slice(0, 600).toLowerCase().includes(kwLower));
  add(
    "Requirements",
    "Primary keyword in opening 150 words",
    kwInIntro ? true : "warn",
    kwInIntro ? "Present in opening paragraph" : "Mention keyword earlier",
    4
  );

  const internalLinks = matchCount(
    md,
    /\[[^\]\n]{1,200}\]\((\/|https?:\/\/)[^\s)\n]{0,200}\)/g
  );
  add(
    "Requirements",
    "Target / internal links included (>=2)",
    internalLinks >= 2 ? true : internalLinks >= 1 ? "warn" : false,
    `${internalLinks} link(s) found`,
    5
  );

  // 2. Structure
  const h2Count = matchCount(md, /^## /gm);
  add(
    "Structure",
    "H2 chapters >= 6",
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
      "Comparison / Spec tables >= 2",
      tableCount >= 2 ? true : tableCount >= 1 ? "warn" : false,
      `${tableCount} table(s)`,
      6
    );
  }
  const bulletsCount = matchCount(md, /^\s*[-*] /gm);
  const numberedCount = matchCount(md, /^\s*\d+\. /gm);
  add(
    "Structure",
    "Lists & Scannability (bullets + steps)",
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
    "Actionable summary / takeaway section",
    hasClosingVerdict,
    hasClosingVerdict ? "Closing section present" : "Add summary/next steps",
    4
  );

  // 3. Readability
  const sents = splitSentencesClean(full);
  const sentTotal = sents.length;
  const avgSent = sentTotal
    ? Math.round(sents.map((s) => countWordsClean(s)).reduce((a, b) => a + b, 0) / sentTotal)
    : 0;
  add(
    "Readability",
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
    "Zero / low AI cliché fillers (< 3)",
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
    "Natural contractions (>= 4)",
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
    "Clean typography (no em-dash, emoji, HR lines)",
    badPunct === 0,
    `${badPunct} formatting tell(s)`,
    6
  );

  // 5. SEO & AEO
  const mtLen = (input.bundle.metaTitle || "").trim().length;
  add(
    "SEO & AEO",
    "Meta Title 35-65 chars",
    mtLen >= 35 && mtLen <= 65 ? true : mtLen >= 20 && mtLen <= 75 ? "warn" : false,
    `${mtLen} chars`,
    5
  );
  const mdLen = (input.bundle.metaDesc || "").trim().length;
  add(
    "SEO & AEO",
    "Meta Description 110-165 chars",
    mdLen >= 110 && mdLen <= 165 ? true : mdLen >= 80 && mdLen <= 185 ? "warn" : false,
    `${mdLen} chars`,
    5
  );
  const tldrWords = countWordsClean(tldr);
  add(
    "SEO & AEO",
    "TL;DR direct answer (35-85 words)",
    tldrWords >= 35 && tldrWords <= 85 ? true : tldrWords >= 15 ? "warn" : false,
    `${tldrWords} words`,
    5
  );
  if (req.includeFaqs) {
    add(
      "SEO & AEO",
      "FAQ bank >= 8 questions",
      faqs.length >= 8 ? true : faqs.length >= 4 ? "warn" : false,
      `${faqs.length} FAQ(s)`,
      5
    );
  }
  const keyStatsCount = (input.bundle.keyStats ?? []).length;
  add(
    "SEO & AEO",
    "Key stats / benchmarks >= 4",
    keyStatsCount >= 4 ? true : keyStatsCount >= 2 ? "warn" : false,
    `${keyStatsCount} stat(s)`,
    4
  );
  if (req.includeSchema) {
    const hasSchema = Boolean(
      input.bundle.jsonLd && input.bundle.jsonLd.includes('"@context"')
    );
    add(
      "SEO & AEO",
      "Structured JSON-LD schema valid",
      hasSchema,
      hasSchema ? "Article + FAQPage JSON-LD ready" : "Schema missing",
      4
    );
  }

  // 6. E-E-A-T & QA
  add(
    "E-E-A-T & QA",
    "Named author assigned",
    Boolean(input.bundle.authorName?.trim()),
    input.bundle.authorName?.trim() || "Assign author",
    4
  );
  if (req.requireReviewerSignoff) {
    add(
      "E-E-A-T & QA",
      "Human HITL Reviewer sign-off",
      Boolean(input.bundle.reviewerName?.trim()),
      input.bundle.reviewerName?.trim()
        ? `Signed by ${input.bundle.reviewerName}`
        : "Pending reviewer sign-off",
      6
    );
  }
  const citeCount = (input.bundle.citations ?? []).length;
  add(
    "E-E-A-T & QA",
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
    `Manual agency checklist (${manualDone}/${MANUAL_CONTENT_CHECKLIST.length})`,
    manualDone >= 6 ? true : manualDone >= 3 ? "warn" : false,
    `${manualDone} / ${MANUAL_CONTENT_CHECKLIST.length} ticked`,
    5
  );

  if (input.liveUrl?.trim() && input.seoCheck) {
    const okLive =
      (input.seoCheck.status ?? 500) < 400 &&
      Boolean(input.seoCheck.titleOk) &&
      Boolean(input.seoCheck.h1Ok) &&
      Boolean(input.seoCheck.metaOk) &&
      !input.seoCheck.noindex;
    add(
      "E-E-A-T & QA",
      "Live URL HTTP + Meta + Indexable QA",
      okLive,
      okLive ? `HTTP ${input.seoCheck.status} OK` : "Check live page tags/noindex",
      5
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
  };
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
}): {
  metaTitle: string;
  metaDesc: string;
  tldrAnswer: string;
  bodyText: string;
  faqs: ContentFaqItem[];
  keyStats: ContentKeyStat[];
  citations: ContentCitation[];
} {
  const { projectName, projectDomain, title, keyword, requirements, internalLinks } = params;
  const niche = params.projectNiche?.trim() || `${projectName} solutions`;
  const primaryLink = internalLinks[0]?.url || requirements.targetUrl || `https://${projectDomain}/`;
  const secondaryLink = internalLinks[1]?.url || `https://${projectDomain}/`;
  const geoNote =
    requirements.geoTarget === "GLOBAL" ? "global teams" : `${requirements.geoTarget} buyers`;

  const metaTitle = `${title}`.slice(0, 62);
  const metaDesc = `Complete ${keyword} playbook for ${geoNote}: practical workflow, comparison table, checklist, and implementation steps from ${projectName}.`.slice(
    0,
    160
  );
  const tldrAnswer = `${keyword} helps ${geoNote} evaluate and execute ${niche} with measurable outcomes. Start by auditing baseline constraints, comparing key options side by side, validating technical readiness, and tracking performance against clear monthly targets.`;

  const bodyRaw = [
    `## What Is ${title} and Why It Matters`,
    ``,
    `In ${niche}, getting ${keyword} right starts with matching your setup to real operational goals rather than chasing generic checklists. We've found that teams across ${geoNote} save substantial time when they establish baseline metrics before selecting tools or committing budget. Review the core options alongside [the ${projectName} primary hub](${primaryLink}) so your workflow stays aligned from day one.`,
    ``,
    `## Core Evaluation Framework for ${geoNote}`,
    ``,
    `Before rolling out changes around ${keyword}, weigh reliability, total turnaround time, and ongoing maintenance effort. Don't overlook team capacity when sizing scope.`,
    ``,
    `- Define measurable success KPIs and target timelines upfront.`,
    `- Audit existing assets on [${projectDomain}](${secondaryLink}) for quick wins first.`,
    `- Confirm ownership across strategy, drafting, review, and QA.`,
    `- Document repeatable templates so new team members ramp quickly.`,
    ``,
    ...(requirements.includeTables
      ? [
          `## Side-by-Side Comparison Matrix`,
          ``,
          `| Criteria | Starter Approach | Growth Approach | Enterprise Standard |`,
          `| :--- | :--- | :--- | :--- |`,
          `| Scope | Core pages only | Multi-channel clusters | Full market coverage |`,
          `| QA Depth | Basic check | Editorial + technical QA | Multi-stage sign-off |`,
          `| Cadence | Monthly refresh | Bi-weekly sprints | Weekly optimization |`,
          `| Best For | Small teams | Growing agencies | High-volume portfolios |`,
          ``,
        ]
      : []),
    `## Step-by-Step Implementation Checklist`,
    ``,
    `1. Research high-intent queries tied directly to ${keyword} and map each to one clear URL.`,
    `2. Draft structured headings answering buyer questions clearly and concisely.`,
    `3. Verify technical headers, internal links, and canonical directives before publishing.`,
    `4. Monitor visibility weekly and refresh declining pages with stronger proof points.`,
    ``,
    `## Common Pitfalls to Avoid`,
    ``,
    `Many teams skip stakeholder alignment or publish thin pages without concrete steps. Frankly, a focused page backed by verified data outperforms ten rushed drafts every time. Keep your paragraphs tight, highlight real tradeoffs, and use active language readers trust.`,
    ``,
    `## Next Steps and Editorial Summary`,
    ``,
    `Use this ${requirements.contentType} structure as a repeatable baseline for ${projectName}. Once you verify facts, tick every item inside the Full Checklist tab, secure human reviewer sign-off, and connect the live URL straight to link building on [${projectName}](${primaryLink}).`,
  ].join("\n");

  const bodyText = humanizeContentMarkdown(bodyRaw);

  const faqs: ContentFaqItem[] = requirements.includeFaqs
    ? [
        {
          question: `What is the best way to plan ${keyword}?`,
          answer: `Start with your audience goals in ${geoNote}, audit current gaps, and assign clear review milestones before publishing.`,
        },
        {
          question: `How long should a ${keyword} page be?`,
          answer: `Aim for around ${requirements.wordFloor} words or whatever depth thoroughly answers search intent without fluff.`,
        },
        {
          question: `Which internal links help ${keyword} rank faster?`,
          answer: `Point contextually from supporting guides directly to ${primaryLink} using descriptive anchor text.`,
        },
        {
          question: `How often should ${keyword} content be updated?`,
          answer: `Review rankings and conversion performance quarterly and refresh outdated examples or statistics promptly.`,
        },
        {
          question: `What checks matter most before publishing ${keyword}?`,
          answer: `Confirm clean H1/Meta tags, mobile readability, zero noindex blocks, verified facts, and human editorial sign-off.`,
        },
        {
          question: `Does structured FAQ schema help ${keyword}?`,
          answer: `Yes, valid Article and FAQPage JSON-LD improves machine understanding across traditional search and AI answer engines.`,
        },
        {
          question: `Can small teams manage ${keyword} without enterprise tools?`,
          answer: `Yes, structured templates, shared checklists, and focused link outreach give lean teams predictable momentum.`,
        },
        {
          question: `What comes after publishing ${keyword}?`,
          answer: `Verify live indexability, track target keywords weekly, and build relevant editorial backlinks toward the published URL.`,
        },
      ]
    : [];

  const keyStats: ContentKeyStat[] = [
    { label: "Target Word Floor", value: `${requirements.wordFloor}w`, source: projectName },
    { label: "Target Market", value: requirements.geoTarget, source: "Project Scope" },
    { label: "Content Format", value: requirements.contentType, source: "Editorial Spec" },
    { label: "Primary Domain", value: projectDomain, source: "Project Registry" },
  ];

  const citations: ContentCitation[] = [
    { title: `${projectName} Primary Reference`, publisher: projectName, url: primaryLink },
    { title: `${projectName} Documentation & Overview`, publisher: projectDomain, url: secondaryLink },
  ];

  return {
    metaTitle,
    metaDesc,
    tldrAnswer,
    bodyText,
    faqs,
    keyStats,
    citations,
  };
}

function escapeHtmlBasic(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildExportHtml(params: {
  title: string;
  metaTitle?: string;
  metaDesc?: string;
  tldrAnswer?: string;
  bodyText?: string | null;
  faqs?: ContentFaqItem[];
  jsonLd?: string;
}): string {
  const bodyHtml = String(params.bodyText || "")
    .split(/\n{2,}/)
    .map((block) => {
      const t = block.trim();
      if (!t) return "";
      if (t.startsWith("## ")) return `<h2>${escapeHtmlBasic(t.slice(3))}</h2>`;
      if (t.startsWith("### ")) return `<h3>${escapeHtmlBasic(t.slice(4))}</h3>`;
      if (t.startsWith("- ")) {
        const items = t
          .split("\n")
          .map((l) => `<li>${escapeHtmlBasic(l.replace(/^[-*]\s+/, ""))}</li>`)
          .join("");
        return `<ul>${items}</ul>`;
      }
      return `<p>${escapeHtmlBasic(t)}</p>`;
    })
    .filter(Boolean)
    .join("\n");

  const faqHtml =
    params.faqs && params.faqs.length > 0
      ? `<section><h2>Frequently Asked Questions</h2>${params.faqs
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
    `  <title>${escapeHtmlBasic(params.metaTitle || params.title)}</title>`,
    `  <meta name="description" content="${escapeHtmlBasic(params.metaDesc || "")}" />`,
    `  ${schemaScript}`,
    `</head>`,
    `<body>`,
    `<article>`,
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
