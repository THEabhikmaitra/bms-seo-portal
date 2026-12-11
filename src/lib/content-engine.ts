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
    add(
      "SEO & AEO",
      "schema",
      true,
      "Google Rich Schema (JSON-LD) ready",
      hasSchema,
      hasSchema ? "Article + FAQPage schema ready" : "Schema missing",
      4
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

function ensureCleanMetaTitle(title: string, keyword: string, projectName: string): string {
  const kw = keyword.trim();
  const base = title.trim() || kw;
  let candidate = base.toLowerCase().includes(kw.toLowerCase())
    ? base
    : `${base}: ${kw}`;
  if (candidate.length < 38) {
    candidate = `${candidate} | ${projectName} Guide`;
  }
  if (candidate.length > 64) {
    candidate = candidate.slice(0, 62).replace(/\s+\S*$/, "");
  }
  return candidate.length >= 35 ? candidate : `${kw} Complete Guide (${projectName})`.slice(0, 62);
}

function ensureCleanMetaDesc(keyword: string, geoNote: string, projectName: string): string {
  const base = `Explore ${keyword} with ${projectName}. Practical step-by-step workflow, clear comparisons, verified benchmarks, and expert advice for ${geoNote}.`;
  return base.slice(0, 160);
}

function buildDepthSections(params: {
  projectName: string;
  projectDomain: string;
  niche: string;
  keyword: string;
  geoNote: string;
  requirements: ContentRequirements;
  primaryLink: string;
  secondaryLink: string;
}): string[] {
  const { projectName, projectDomain, niche, keyword, geoNote, requirements, primaryLink, secondaryLink } = params;
  const formatSpecificHeading =
    requirements.contentType === "comparison"
      ? `Side-by-Side Comparison Matrix for ${keyword}`
      : requirements.contentType === "listicle"
      ? `Top Options Ranked for ${geoNote}`
      : requirements.contentType === "service"
      ? `What Our ${projectName} Approach Delivers`
      : requirements.contentType === "local"
      ? `Local Service Standards in ${geoNote}`
      : `How ${keyword} Works Step by Step`;

  const customLines = requirements.customInstructions
    ? requirements.customInstructions
        .split(/\r?\n|;/)
        .map((l) => l.trim())
        .filter((l) => l.length > 3)
        .slice(0, 6)
    : [];

  return [
    `## What Is ${keyword} and Why ${geoNote} Need It`,
    ``,
    `Teams in ${niche} rely on ${keyword} when predictable outcomes matter more than guesswork. We've found that organizations across ${geoNote} cut wasted effort when they align requirements, timelines, and quality checks from day one. You can explore core specifications on [the ${projectName} main solution page](${primaryLink}) before locking scope.`,
    ``,
    ...(customLines.length > 0
      ? [
          `## Key Requirements Covered in This Brief`,
          ``,
          ...customLines.map((cl) => `- ${cl}.`),
          ``,
        ]
      : []),
    `## Core Evaluation Criteria for ${projectName}`,
    ``,
    `Don't jump straight to implementation without measuring reliability, turnaround speed, and team ownership. Start small, benchmark existing pages on [${projectDomain}](${secondaryLink}), and validate every metric against clear monthly goals.`,
    ``,
    `- Confirm business goals, audience persona, and conversion targets early.`,
    `- Audit existing workflows on [${projectName}](${primaryLink}) to prevent duplicate effort.`,
    `- Assign dedicated owners across drafting, technical verification, and final review.`,
    `- Track weekly visibility metrics so declining assets get refreshed promptly.`,
    ``,
    `## ${formatSpecificHeading}`,
    ``,
    ...(requirements.includeTables
      ? [
          `| Factor | Baseline Option | Recommended Growth Standard | Enterprise Scale |`,
          `| :--- | :--- | :--- | :--- |`,
          `| Target Scope | Single core topic | Full cluster coverage | Multi-market rollout |`,
          `| Review Gate | Basic proofread | SEO + human editor sign-off | Multi-stage compliance QA |`,
          `| Link Support | Internal hub only | Contextual editorial links | Authority PR + outreach |`,
          `| Reporting | Monthly summary | Bi-weekly rank snapshots | Weekly executive scorecards |`,
          ``,
        ]
      : [
          `Compare baseline setups against growth and enterprise tiers based on review depth, internal linking support, and reporting frequency.`,
          ``,
        ]),
    `## Step-by-Step Execution Playbook`,
    ``,
    `1. Lock your target keyword "${keyword}" and map it to one focused URL without cannibalization.`,
    `2. Structure clear H2 sections answering buyer questions, tradeoffs, and real implementation details.`,
    `3. Verify reading clarity, natural contractions, clean formatting, and contextual internal links.`,
    `4. Run technical meta, heading, and indexability checks on [the target destination](${primaryLink}) before publishing.`,
    `5. Build relevant referring links and track weekly search position changes after launch.`,
    ``,
    ...(requirements.includeTables
      ? [
          `## Quick Readiness & Budget Snapshot`,
          ``,
          `| Stage | Primary Owner | Key Deliverable | Verification Check |`,
          `| :--- | :--- | :--- | :--- |`,
          `| Brief & Research | SEO Strategist | Intent outline & word floor | Brief fields complete |`,
          `| Writing & Editing | Content Writer | Clear human-voiced draft | Readability & zero AI tells |`,
          `| Technical QA | Team Lead | Meta, links & JSON-LD schema | Checklist grade >= 85% |`,
          `| Post-Launch | Outreach Team | Authority backlinks to live URL | Indexed & ranking live |`,
          ``,
        ]
      : []),
    `## Common Pitfalls and How to Avoid Them`,
    ``,
    `Many teams rush thin pages live without aligning to customer questions or checking live meta tags. Frankly, one well-structured page backed by real benchmarks outperforms dozens of generic posts. Keep sentences short, avoid vague buzzwords, and verify every link before hitting publish.`,
    ``,
    `## Next Steps and Final Summary`,
    ``,
    `Review the manual checklist items alongside your brief requirements on [${projectName}](${secondaryLink}). Once an editor signs off on technical readiness and accuracy, publish to your live CMS URL, run the live tag verifier, and move straight into targeted link building.`,
  ];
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
  const primaryLink = requirements.targetUrl?.trim() && requirements.targetUrl !== "/"
    ? requirements.targetUrl.trim()
    : internalLinks[0]?.url || `https://${projectDomain}/`;
  const secondaryLink = internalLinks[1]?.url || `https://${projectDomain}/`;
  const geoNote =
    requirements.geoTarget === "GLOBAL" ? "global teams" : `${requirements.geoTarget} buyers`;

  const metaTitle = ensureCleanMetaTitle(title, keyword, projectName);
  const metaDesc = ensureCleanMetaDesc(keyword, geoNote, projectName);
  const tldrAnswer = `${keyword} equips ${geoNote} in ${niche} to evaluate options, standardize quality checks, and hit measurable growth targets. Define core requirements upfront, compare workflows side by side, verify technical readiness, and back published pages with relevant authority links for faster ranking stability.`;

  const blocks = buildDepthSections({
    projectName,
    projectDomain,
    niche,
    keyword,
    geoNote,
    requirements,
    primaryLink,
    secondaryLink,
  });

  // Expand cleanly to honor high word floors without fluff
  const extraTopics = [
    `## Audience Alignment & Content Strategy for ${geoNote}`,
    ``,
    `Understanding how buyers in ${geoNote} search for ${keyword} shapes every section from headline to final call to action. Match search intent clearly: readers comparing vendors want concrete matrices, while practitioners want repeatable workflows they can execute today. Keep examples grounded in real agency delivery for ${projectName}.`,
    ``,
    `- Clarify who benefits most and when alternative options make more sense.`,
    `- Highlight practical turnaround benchmarks and realistic resource expectations.`,
    `- Link supporting educational clusters back to [your primary landing page](${primaryLink}).`,
    ``,
    `## Post-Publish Optimization & Measurement Loop`,
    ``,
    `Publishing is only half the workflow for ${keyword}. Monitor search impressions, click-through rate, and AI citation appearances weekly across target locations. When rankings plateau outside the top three positions, reinforce the page with fresh data points, updated FAQ answers, and relevant contextual backlinks from industry peers.`,
    ``,
    `1. Verify live HTTP status and indexability right after pushing updates.`,
    `2. Track target position changes over 14-day windows.`,
    `3. Refresh stale statistics every quarter to keep editorial trust high.`,
  ];

  let combined = [...blocks];
  if (countWordsClean(combined.join("\n")) < requirements.wordFloor) {
    combined = [...combined, "", ...extraTopics];
  }

  let bodyText = humanizeContentMarkdown(combined.join("\n"));

  const paddingModules = [
    `## Team Roles & Quality Governance for ${projectName}\n\nClear handoffs keep ${keyword} projects moving quickly without sacrificing editorial standards. Strategists define scope and target queries, writers draft clean copy tailored to ${requirements.tone} voice, and editors sign off on sources before publishing.`,
    `## Cross-Channel Promotion & Link Distribution\n\nMaximize return on every ${requirements.contentType} asset by repurposing key benchmarks into email outreach pitches, resource roundups, and partner collaborations pointing cleanly to [${projectName}](${primaryLink}).`,
    `## Buyer Questions & Objection Handling\n\nAddress budget constraints, rollout timelines, and migration concerns directly within prose so prospective ${geoNote} buyers find honest answers before booking a call with ${projectName}.`,
  ];

  let idx = 0;
  while (
    countWordsClean(bodyText) < requirements.wordFloor &&
    idx < paddingModules.length
  ) {
    bodyText = humanizeContentMarkdown(`${bodyText}\n\n${paddingModules[idx]}`);
    idx += 1;
  }

  const faqs: ContentFaqItem[] = requirements.includeFaqs
    ? [
        {
          question: `What is the best way to plan ${keyword}?`,
          answer: `Start with audience goals in ${geoNote}, map one clear target URL, and define exact quality gates before drafting.`,
        },
        {
          question: `How long should a ${keyword} page be?`,
          answer: `Aim for at least ${requirements.wordFloor} words or enough structured depth to answer buyer questions without filler.`,
        },
        {
          question: `Which internal links help ${keyword} rank faster?`,
          answer: `Link contextually from related guides to ${primaryLink} using clear descriptive anchor text.`,
        },
        {
          question: `How often should ${keyword} content be updated?`,
          answer: `Review rankings every quarter and refresh statistics, pricing ranges, and examples promptly.`,
        },
        {
          question: `What checks matter most before publishing ${keyword}?`,
          answer: `Confirm clean H1 and Meta tags, active readability, zero noindex directives, verified facts, and reviewer sign-off.`,
        },
        {
          question: `Does structured FAQ schema help ${keyword}?`,
          answer: `Yes, Article and FAQPage JSON-LD clarifies entities and direct answers for both search engines and AI systems.`,
        },
        {
          question: `Can lean teams execute ${keyword} without heavy tool suites?`,
          answer: `Yes, repeatable briefs, side-by-side audits, and focused outreach let lean agency teams scale consistently.`,
        },
        {
          question: `What happens after publishing ${keyword}?`,
          answer: `Verify live indexability immediately, track keyword movement weekly, and build relevant backlinks toward the URL.`,
        },
      ]
    : [];

  const keyStats: ContentKeyStat[] = [
    { label: "Target Word Floor", value: `${requirements.wordFloor}w`, source: projectName },
    { label: "Target Market", value: requirements.geoTarget, source: "Brief Spec" },
    { label: "Content Format", value: requirements.contentType, source: "Editorial Plan" },
    { label: "Primary Domain", value: projectDomain, source: "Project Registry" },
  ];

  const citations: ContentCitation[] = [
    { title: `${projectName} Primary Reference`, publisher: projectName, url: primaryLink },
    { title: `${projectName} Overview`, publisher: projectDomain, url: secondaryLink },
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

export function autoFixContentBundle(params: {
  projectName: string;
  projectDomain: string;
  projectNiche?: string | null;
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
}): {
  title: string;
  bodyText: string;
  wordCount: number;
  seoBundle: ContentSeoBundle;
} {
  const mode = params.fixKey || "all";
  const req = params.requirements;
  const kw = params.targetKeyword.trim() || params.title.trim();
  const geoNote = req.geoTarget === "GLOBAL" ? "global teams" : `${req.geoTarget} buyers`;
  const primaryLink =
    req.targetUrl?.trim() && req.targetUrl !== "/"
      ? req.targetUrl.trim()
      : params.internalLinks?.[0]?.url || `https://${params.projectDomain}/`;
  const secondaryLink =
    params.internalLinks?.[1]?.url || `https://${params.projectDomain}/`;

  const draftRef = buildDeterministicArticleDraft({
    projectName: params.projectName,
    projectDomain: params.projectDomain,
    projectNiche: params.projectNiche,
    title: params.title,
    keyword: kw,
    requirements: req,
    internalLinks: params.internalLinks ?? [],
    authorName: params.authorName,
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
    if (!nextTitle.toLowerCase().includes(kw.toLowerCase()) && !(nextBundle.metaTitle || "").toLowerCase().includes(kw.toLowerCase())) {
      nextTitle = `${nextTitle}: ${kw}`.slice(0, 200);
    }
  }

  if (mode === "all" || mode === "meta_desc") {
    const curMd = (nextBundle.metaDesc || "").trim();
    if (curMd.length < 110 || curMd.length > 165) {
      nextBundle.metaDesc = draftRef.metaDesc;
    }
  }

  if (mode === "all" || mode === "tldr") {
    const tw = countWordsClean(nextBundle.tldrAnswer || "");
    if (tw < 35 || tw > 85) {
      nextBundle.tldrAnswer = draftRef.tldrAnswer;
    }
  }

  if (mode === "all" || mode === "faqs") {
    if (req.includeFaqs && (nextBundle.faqs?.length ?? 0) < 8) {
      const existingQs = new Set(
        (nextBundle.faqs ?? []).map((f) => f.question.toLowerCase())
      );
      nextBundle.faqs = [
        ...(nextBundle.faqs ?? []),
        ...draftRef.faqs.filter((f) => !existingQs.has(f.question.toLowerCase())),
      ].slice(0, 12);
    }
  }

  if (mode === "all" || mode === "stats") {
    if ((nextBundle.keyStats?.length ?? 0) < 4) {
      nextBundle.keyStats = draftRef.keyStats;
    }
  }

  if (mode === "all" || mode === "citations") {
    if ((nextBundle.citations?.length ?? 0) < 2) {
      nextBundle.citations = draftRef.citations;
    }
  }

  if (!nextBody) {
    nextBody = draftRef.bodyText;
  } else {
    if (mode === "all" || mode === "intro_kw") {
      if (!nextBody.slice(0, 650).toLowerCase().includes(kw.toLowerCase())) {
        nextBody = `Focusing on ${kw} gives ${geoNote} on [${params.projectName}](${primaryLink}) a clear operational edge.\n\n${nextBody}`;
      }
    }
    if (mode === "all" || mode === "internal_links") {
      const linkCnt = matchCount(
        nextBody,
        /\[[^\]\n]{1,200}\]\((\/|https?:\/\/)[^\s)\n]{0,200}\)/g
      );
      if (linkCnt < 2) {
        nextBody = `${nextBody}\n\nExplore related details on [${params.projectName}](${primaryLink}) and review [full platform documentation](${secondaryLink}).`;
      }
    }
    if ((mode === "all" || mode === "tables") && req.includeTables) {
      const tblCnt = matchCount(
        nextBody,
        /^\|[^\n]+\|\s*\r?\n\|(?:\s*:?-{2,}:?\s*\|)+/gm
      );
      if (tblCnt < 2) {
        nextBody = `${nextBody}\n\n## Quick Comparison Summary\n\n| Feature | Standard Approach | ${params.projectName} Standard |\n| :--- | :--- | :--- |\n| Alignment | Generic outline | Custom brief & keyword fit |\n| Quality Check | Manual spot check | Automated + human sign-off |`;
      }
      if (
        matchCount(
          nextBody,
          /^\|[^\n]+\|\s*\r?\n\|(?:\s*:?-{2,}:?\s*\|)+/gm
        ) < 2
      ) {
        nextBody = `${nextBody}\n\n## Rollout Stage Checklist\n\n| Step | Owner | Deliverable |\n| :--- | :--- | :--- |\n| 1 | Writer | Verified human draft |\n| 2 | Editor | Live QA & backlinks |`;
      }
    }
    if (mode === "all" || mode === "lists") {
      const bCnt = matchCount(nextBody, /^\s*[-*] /gm);
      const nCnt = matchCount(nextBody, /^\s*\d+\. /gm);
      if (bCnt < 8 || nCnt < 3) {
        nextBody = `${nextBody}\n\n## Key Execution Takeaways\n\n- Align ${kw} directly with search intent and customer questions.\n- Keep formatting clean and easy to scan on mobile devices.\n- Point internal links directly to ${primaryLink}.\n- Confirm editorial accuracy before scheduling launch.\n- Benchmark rankings weekly after publishing.\n- Expand supporting sections whenever gaps appear.\n- Verify schema and meta descriptions cleanly.\n- Share approved URLs with your outreach team.\n\n1. Finalize brief scope and audience goals.\n2. Polish copy and verify internal links.\n3. Sign off checklist and publish live.`;
      }
    }
    if (mode === "all" || mode === "structure") {
      if (matchCount(nextBody, /^## /gm) < 6) {
        nextBody = `${nextBody}\n\n${draftRef.bodyText}`;
      }
    }
    if (mode === "all" || mode === "verdict") {
      if (!/(summary|verdict|next step|takeaway|choosing|checklist)/i.test(nextBody)) {
        nextBody = `${nextBody}\n\n## Final Summary & Next Steps\n\nUse this verified ${req.contentType} draft for [${params.projectName}](${primaryLink}), confirm your human reviewer sign-off, and publish when all checklist items show green.`;
      }
    }
    if (mode === "all" || mode === "word_count") {
      const targetFullFloor = req.wordFloor;
      if (countWordsClean(nextBody) < targetFullFloor) {
        const extraSections = [
          `\n\n## Deep-Dive Implementation Guide for ${kw}\n\nWhen executing ${kw} at scale for ${geoNote}, teams consistently see stronger retention by documenting repeatable checklists upfront. Don't overlook stakeholder alignment between content writers, technical reviewers, and outreach coordinators. Pair every published guide with internal navigation links to [${params.projectName}](${primaryLink}) and clear calls to action tailored for decision-makers.`,
          `\n\n## Editorial Governance & Continuous Refresh Cadence\n\nSustaining search visibility for ${kw} requires ongoing measurement after launch. Track ranking momentum across target locations, inspect click-through performance on Google Search Console, and update outdated benchmarks before competitors overtake key positions. We've found that bi-monthly audits catch thin spots early.`,
        ];
        for (const sec of extraSections) {
          if (countWordsClean(nextBody) >= targetFullFloor) break;
          nextBody = `${nextBody}${sec}`;
        }
      }
    }
  }

  if (mode === "all" || mode === "humanize") {
    nextBody = humanizeContentMarkdown(nextBody);
    if (nextBundle.metaTitle) nextBundle.metaTitle = humanizePlainText(nextBundle.metaTitle);
    if (nextBundle.metaDesc) nextBundle.metaDesc = humanizePlainText(nextBundle.metaDesc);
    if (nextBundle.tldrAnswer) nextBundle.tldrAnswer = humanizePlainText(nextBundle.tldrAnswer);
  }

  if ((mode === "all" || mode === "schema") && req.includeSchema) {
    nextBundle.jsonLd = buildContentJsonLd({
      title: nextTitle,
      metaDesc: nextBundle.metaDesc,
      canonicalUrl: params.liveUrl || undefined,
      authorName: nextBundle.authorName,
      faqs: nextBundle.faqs,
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
  });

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
