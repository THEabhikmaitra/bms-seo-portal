export type ClusterRole = "standalone" | "pillar_hub" | "sub_pillar" | "spoke";

export interface ParsedH2Section {
  index: number;
  heading: string;
  content: string;
  markdown: string;
  words: number;
}

export interface ParsedMarkdownDocument {
  intro: string;
  sections: ParsedH2Section[];
}

function countWordsSimple(text: string): number {
  const clean = String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*`|_\[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean ? clean.split(" ").filter(Boolean).length : 0;
}

/** Split markdown cleanly into optional intro + ordered ## H2 blocks (preserves ### inside each H2). */
export function parseMarkdownH2Sections(markdown: string): ParsedMarkdownDocument {
  const normalized = String(markdown || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return { intro: "", sections: [] };

  const lines = normalized.split("\n");
  const introLines: string[] = [];
  const rawSections: Array<{ heading: string; lines: string[] }> = [];
  let inCodeFence = false;

  for (const line of lines) {
    if (/^\s*```/.test(line)) inCodeFence = !inCodeFence;
    const h2 = !inCodeFence ? /^##\s+(.+?)\s*$/.exec(line) : null;
    if (h2) {
      rawSections.push({ heading: h2[1].trim(), lines: [] });
    } else if (rawSections.length === 0) {
      introLines.push(line);
    } else {
      rawSections[rawSections.length - 1].lines.push(line);
    }
  }

  const sections: ParsedH2Section[] = rawSections.map((s, idx) => {
    const content = s.lines.join("\n").trim();
    const md = content ? `## ${s.heading}\n\n${content}` : `## ${s.heading}`;
    return {
      index: idx,
      heading: s.heading,
      content,
      markdown: md,
      words: countWordsSimple(md),
    };
  });

  return {
    intro: introLines.join("\n").trim(),
    sections,
  };
}

/** Replace or update a single H2 block surgically without altering intro or sibling sections. */
export function replaceMarkdownH2Section(
  markdown: string,
  sectionIndex: number,
  nextSectionMarkdown: string
): string {
  const parsed = parseMarkdownH2Sections(markdown);
  if (sectionIndex < 0 || sectionIndex >= parsed.sections.length) {
    return markdown;
  }
  const cleanBlock = String(nextSectionMarkdown || "").replace(/\r\n/g, "\n").trim();
  const parts: string[] = [];
  if (parsed.intro) parts.push(parsed.intro);
  for (let i = 0; i < parsed.sections.length; i++) {
    if (i === sectionIndex) {
      if (cleanBlock) {
        parts.push(
          cleanBlock.startsWith("## ")
            ? cleanBlock
            : `## ${parsed.sections[i].heading}\n\n${cleanBlock}`
        );
      }
    } else {
      parts.push(parsed.sections[i].markdown);
    }
  }
  return parts.filter(Boolean).join("\n\n").trim();
}

/** Compute word 5-gram shingles for corpus plagiarism/footprint overlap detection. */
export function buildWordShingles(text: string, n = 5): Set<string> {
  const words = String(text || "")
    .toLowerCase()
    .replace(/\[([^\[\]]{1,200})\]\([^()\s]{1,400}\)/g, "$1")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w.length >= 2);
  const out = new Set<string>();
  if (words.length < n) {
    if (words.length >= 2) out.add(words.join(" "));
    return out;
  }
  for (let i = 0; i <= words.length - n; i++) {
    out.add(words.slice(i, i + n).join(" "));
  }
  return out;
}

export interface CorpusUniquenessResult {
  uniquenessPct: number;
  maxOverlapPct: number;
  closestSiblingId?: number;
  closestSiblingTitle?: string;
}

/** Measure how unique activeBody is compared against all sibling articles (100% = zero shared 5-grams). */
export function computeCorpusUniqueness(
  activeBody: string,
  siblings: Array<{ id: number; title: string; bodyText?: string | null }>
): CorpusUniquenessResult {
  const activeShingles = buildWordShingles(activeBody, 5);
  if (activeShingles.size === 0 || siblings.length === 0) {
    return { uniquenessPct: 100, maxOverlapPct: 0 };
  }

  let maxOverlap = 0;
  let closestId: number | undefined;
  let closestTitle: string | undefined;

  for (const sib of siblings) {
    if (!sib.bodyText || sib.bodyText.trim().length < 120) continue;
    const sibShingles = buildWordShingles(sib.bodyText, 5);
    if (sibShingles.size === 0) continue;
    let shared = 0;
    for (const sh of activeShingles) {
      if (sibShingles.has(sh)) shared += 1;
    }
    const overlapPct = Math.round((shared / Math.max(1, activeShingles.size)) * 100);
    if (overlapPct > maxOverlap) {
      maxOverlap = overlapPct;
      closestId = sib.id;
      closestTitle = sib.title;
    }
  }

  return {
    uniquenessPct: Math.max(0, 100 - maxOverlap),
    maxOverlapPct: maxOverlap,
    closestSiblingId: closestId,
    closestSiblingTitle: closestTitle,
  };
}

export interface ClusterNodeRef {
  id: number;
  projectId: number;
  title: string;
  targetKeyword: string;
  liveUrl?: string | null;
  targetUrl?: string | null;
  clusterRole: ClusterRole;
  hubItemId?: number | null;
  pillarTag?: string;
}

export interface ClusterLinkPlan {
  parentHub?: ClusterNodeRef;
  childSpokes: ClusterNodeRef[];
  siblingPages: ClusterNodeRef[];
  recommendedLinksMarkdown: string;
}

function getNodeHref(node: ClusterNodeRef, projectDomain: string): string {
  if (node.liveUrl && /^https?:\/\//i.test(node.liveUrl)) return node.liveUrl;
  if (node.targetUrl && /^(\/|https?:\/\/)/i.test(node.targetUrl) && node.targetUrl !== "/") {
    return node.targetUrl;
  }
  const slug = node.targetKeyword
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const cleanDomain = (projectDomain || "example.com").replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  return `https://${cleanDomain}/${slug || "guide"}`;
}

/** Build Hub <-> Sub-Pillar <-> Spoke internal link mesh automatically from project items. */
export function buildClusterInternalLinks(
  active: ClusterNodeRef,
  allItems: ClusterNodeRef[],
  projectDomain: string
): ClusterLinkPlan {
  const sameProject = allItems.filter((x) => x.projectId === active.projectId && x.id !== active.id);
  const tagLower = (active.pillarTag || "").trim().toLowerCase();

  const parentHub = active.hubItemId
    ? sameProject.find((x) => x.id === active.hubItemId)
    : tagLower
    ? sameProject.find(
        (x) =>
          (x.clusterRole === "pillar_hub" ||
            (active.clusterRole === "spoke" && x.clusterRole === "sub_pillar")) &&
          (x.pillarTag || "").toLowerCase() === tagLower
      )
    : undefined;

  const childSpokes = sameProject.filter(
    (x) =>
      x.hubItemId === active.id ||
      (active.clusterRole === "pillar_hub" &&
        tagLower &&
        (x.pillarTag || "").toLowerCase() === tagLower &&
        x.clusterRole !== "pillar_hub")
  );

  const siblingPages = sameProject
    .filter(
      (x) =>
        x.id !== parentHub?.id &&
        !childSpokes.some((c) => c.id === x.id) &&
        ((active.hubItemId && x.hubItemId === active.hubItemId) ||
          (tagLower && (x.pillarTag || "").toLowerCase() === tagLower))
    )
    .slice(0, 4);

  const lines: string[] = [];
  if (parentHub) {
    lines.push(
      `- **Main Pillar Hub:** Explore our complete overview on [${parentHub.title}](${getNodeHref(parentHub, projectDomain)}).`
    );
  }
  for (const child of childSpokes.slice(0, 6)) {
    lines.push(
      `- **Related Deep Guide:** Read [${child.title}](${getNodeHref(child, projectDomain)}) for ${child.targetKeyword}.`
    );
  }
  for (const sib of siblingPages.slice(0, 3)) {
    lines.push(
      `- **See Also:** [${sib.title}](${getNodeHref(sib, projectDomain)}).`
    );
  }

  return {
    parentHub,
    childSpokes: childSpokes.slice(0, 12),
    siblingPages,
    recommendedLinksMarkdown: lines.join("\n"),
  };
}

export interface CannibalizationWarning {
  severity: "high" | "medium";
  conflictingId: number;
  conflictingTitle: string;
  conflictingKeyword: string;
  overlapScore: number;
  recommendation: string;
}

function tokenizeIntent(s: string): Set<string> {
  const stop = new Set(["in", "of", "the", "a", "an", "for", "to", "and", "or", "near", "best", "top", "how"]);
  return new Set(
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !stop.has(w))
  );
}

/** Detect keyword/intent cannibalization across sibling project articles before ranking competition hurts both URLs. */
export function detectKeywordCannibalization(
  active: { id: number; projectId: number; title: string; targetKeyword: string; clusterRole?: ClusterRole },
  siblings: Array<{ id: number; projectId: number; title: string; targetKeyword: string; clusterRole?: ClusterRole }>
): CannibalizationWarning[] {
  const activeTokens = tokenizeIntent(active.targetKeyword);
  if (activeTokens.size === 0) return [];

  const warnings: CannibalizationWarning[] = [];
  for (const sib of siblings) {
    if (sib.projectId !== active.projectId || sib.id === active.id) continue;
    const sibTokens = tokenizeIntent(sib.targetKeyword);
    if (sibTokens.size === 0) continue;

    let inter = 0;
    for (const t of activeTokens) {
      if (sibTokens.has(t)) inter += 1;
    }
    const union = new Set([...activeTokens, ...sibTokens]).size;
    const jaccard = union ? inter / union : 0;
    const exactMatch =
      active.targetKeyword.trim().toLowerCase() === sib.targetKeyword.trim().toLowerCase();

    if (exactMatch || jaccard >= 0.72) {
      warnings.push({
        severity: exactMatch ? "high" : "medium",
        conflictingId: sib.id,
        conflictingTitle: sib.title,
        conflictingKeyword: sib.targetKeyword,
        overlapScore: Math.round(jaccard * 100),
        recommendation: exactMatch
          ? `Exact keyword conflict with "${sib.title}". Merge or differentiate angle (cost / emergency / comparison / spoke).`
          : `Strong overlap (${Math.round(jaccard * 100)}%) with "${sib.title}". Link cleanly as Sub-Pillar/Spoke under one Pillar Hub.`,
      });
    }
  }
  return warnings.sort((a, b) => b.overlapScore - a.overlapScore).slice(0, 5);
}

export interface ClusterBlueprintSeed {
  title: string;
  keyword: string;
  contentType: "local" | "service" | "guide" | "comparison" | "listicle";
  clusterRole: ClusterRole;
  wordFloor: number;
}

/** Auto-plan 1 Pillar Hub + 3 Sub-Pillars + 6 Spokes from 1 seed keyword + place without cannibalizing. */
export function generateHubAndSpokePlan(params: {
  seedKeyword: string;
  placeLabel?: string;
}): ClusterBlueprintSeed[] {
  const cleanKw = params.seedKeyword.trim();
  const kwTokens = cleanKw.split(/\s+/);
  const prepPos = kwTokens.findIndex(
    (tok, i) => i > 0 && (tok.toLowerCase() === "in" || tok.toLowerCase() === "near")
  );
  const baseWords = (prepPos > 0 ? kwTokens.slice(0, prepPos).join(" ") : cleanKw).trim() || cleanKw;
  const place = (params.placeLabel || "").trim();
  const locSuffix = place ? ` in ${place}` : "";
  const cap = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

  return [
    {
      title: `${cap(baseWords)}${locSuffix}: Complete Pillar Guide`,
      keyword: cleanKw,
      contentType: place ? "local" : "guide",
      clusterRole: "pillar_hub",
      wordFloor: 2400,
    },
    {
      title: `${cap(baseWords)} Cost, Pricing & Insurance Breakdown${locSuffix}`,
      keyword: `${baseWords} cost${locSuffix}`,
      contentType: "guide",
      clusterRole: "sub_pillar",
      wordFloor: 1600,
    },
    {
      title: `Same-Day & Emergency ${cap(baseWords)}${locSuffix}`,
      keyword: `emergency ${baseWords}${locSuffix}`,
      contentType: "service",
      clusterRole: "sub_pillar",
      wordFloor: 1500,
    },
    {
      title: `How to Compare Top ${cap(baseWords)} Options${locSuffix}`,
      keyword: `best ${baseWords}${locSuffix}`,
      contentType: "comparison",
      clusterRole: "sub_pillar",
      wordFloor: 1600,
    },
    {
      title: `First Visit & Prep Checklist for ${cap(baseWords)}`,
      keyword: `what to expect ${baseWords}`,
      contentType: "guide",
      clusterRole: "spoke",
      wordFloor: 1100,
    },
    {
      title: `Top 5 Questions to Ask Before Booking ${cap(baseWords)}`,
      keyword: `questions to ask ${baseWords}`,
      contentType: "listicle",
      clusterRole: "spoke",
      wordFloor: 1100,
    },
    {
      title: `${cap(baseWords)} Without Insurance or Payment Plans${locSuffix}`,
      keyword: `affordable ${baseWords}${locSuffix}`,
      contentType: "service",
      clusterRole: "spoke",
      wordFloor: 1200,
    },
    {
      title: `Common Mistakes Choosing ${cap(baseWords)} & Red Flags`,
      keyword: `${baseWords} red flags mistakes`,
      contentType: "guide",
      clusterRole: "spoke",
      wordFloor: 1100,
    },
    {
      title: `Neighborhood Directions, Hours & Local Access${locSuffix}`,
      keyword: `${baseWords} hours location${locSuffix}`,
      contentType: "local",
      clusterRole: "spoke",
      wordFloor: 1100,
    },
    {
      title: `Long-Term Maintenance & Follow-Up Guide for ${cap(baseWords)}`,
      keyword: `${baseWords} follow up care`,
      contentType: "guide",
      clusterRole: "spoke",
      wordFloor: 1000,
    },
  ];
}
