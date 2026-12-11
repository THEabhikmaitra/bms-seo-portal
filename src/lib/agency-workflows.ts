import type { EmployeePermissions } from "./rbac";

export const TIER_QUOTA_PRESETS: Record<
  "A" | "B" | "C",
  { monthlyLinksQuota: number; monthlyArticlesQuota: number }
> = {
  A: { monthlyLinksQuota: 40, monthlyArticlesQuota: 8 },
  B: { monthlyLinksQuota: 20, monthlyArticlesQuota: 4 },
  C: { monthlyLinksQuota: 10, monthlyArticlesQuota: 2 },
};

export function computeQuotaMeter(
  actual: number,
  quota: number
): { pct: number; tone: "green" | "amber" | "red"; remaining: number } {
  const safeQuota = Math.max(1, quota);
  const pct = Math.min(100, Math.round((actual / safeQuota) * 100));
  const tone = pct >= 100 ? "green" : pct >= 50 ? "amber" : "red";
  return { pct, tone, remaining: Math.max(0, safeQuota - actual) };
}

export function computeTeamStandupStatus(
  actual: number,
  target: number
): "green" | "amber" | "red" {
  if (target <= 0) return actual > 0 ? "green" : "amber";
  const ratio = actual / target;
  if (ratio >= 1) return "green";
  if (ratio >= 0.5) return "amber";
  return "red";
}

export function parseBulkRankPasteGrid(rawText: string): Array<Array<number | null>> {
  return rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/\r/g, ""))
    .filter((line) => line.trim().length > 0)
    .slice(0, 500)
    .map((line) => {
      const cells = line.includes("\t") ? line.split("\t") : line.split(",");
      return cells.slice(0, 60).map((cell) => {
        const cleaned = cell.trim().replace(/^#/, "");
        if (!cleaned || /^[-—na]+$/i.test(cleaned)) return null;
        const n = Number(cleaned);
        return Number.isInteger(n) && n >= 1 && n <= 200 ? n : null;
      });
    });
}

export function scoreContentTrafficLight(input: {
  wordCount: number;
  hasDraftOrDoc: boolean;
  seoCheck?: {
    status?: number;
    titleOk?: boolean;
    h1Ok?: boolean;
    metaOk?: boolean;
    noindex?: boolean;
  } | null;
}): {
  color: "green" | "amber" | "red";
  score: number;
  checks: Array<{ label: string; ok: boolean }>;
} {
  const checks: Array<{ label: string; ok: boolean }> = [
    { label: "Words >= 600", ok: input.wordCount >= 600 },
    { label: "Draft / Doc", ok: input.hasDraftOrDoc },
    { label: "Title Tag", ok: Boolean(input.seoCheck?.titleOk) },
    { label: "H1 Heading", ok: Boolean(input.seoCheck?.h1Ok) },
    { label: "Meta Description", ok: Boolean(input.seoCheck?.metaOk) },
    {
      label: "Indexable",
      ok: input.seoCheck ? !input.seoCheck.noindex && (input.seoCheck.status ?? 200) < 400 : true,
    },
  ];
  const passed = checks.filter((c) => c.ok).length;
  const score = Math.round((passed / checks.length) * 100);
  const color = input.seoCheck?.noindex
    ? "red"
    : score >= 80
    ? "green"
    : score >= 45
    ? "amber"
    : "red";
  return { color, score, checks };
}

export type OutreachTemplateId =
  | "guest_post"
  | "broken_fix"
  | "unlinked_mention"
  | "resource_swap";

export const OUTREACH_TEMPLATES: Array<{
  id: OutreachTemplateId;
  label: string;
  subjectTpl: string;
  bodyTpl: string;
}> = [
  {
    id: "guest_post",
    label: "Guest Post",
    subjectTpl: "Quick guest article idea for {domain}",
    bodyTpl:
      "Hi {name},\n\nLoved your recent posts on {domain}. I'd love to contribute an original, actionable guide tailored for your audience referencing {targetUrl} ({anchor}).\n\nCan I send over 2 quick topic outlines?",
  },
  {
    id: "broken_fix",
    label: "Broken Link Fix",
    subjectTpl: "Quick broken link fix on {domain}",
    bodyTpl:
      "Hi {name},\n\nWhile reading {domain}, I noticed a dead external resource link. We published an updated guide at {targetUrl} ({anchor}) that makes a clean drop-in replacement for your readers.\n\nHope that helps keep the page clean!",
  },
  {
    id: "unlinked_mention",
    label: "Brand Mention",
    subjectTpl: "Quick attribution on {domain}",
    bodyTpl:
      "Hi {name},\n\nThanks for mentioning us on {domain}! Would you mind linking \"{anchor}\" to {targetUrl} so visitors can click straight through?\n\nReally appreciate it!",
  },
  {
    id: "resource_swap",
    label: "Resource Swap",
    subjectTpl: "Resource addition for {domain}",
    bodyTpl:
      "Hi {name},\n\nYour resource hub on {domain} is super helpful. We just released fresh benchmark data at {targetUrl} ({anchor}) that fits alongside your listed tools — plus we'd happily highlight your guide in our partner roundup.\n\nLet me know if you'd like the snippet!",
  },
];

export function fillOutreachTemplate(
  templateId: OutreachTemplateId,
  vars: {
    domain: string;
    contactName?: string;
    targetUrl: string;
    anchorText: string;
  }
): { subject: string; body: string } {
  const tpl =
    OUTREACH_TEMPLATES.find((t) => t.id === templateId) ?? OUTREACH_TEMPLATES[0];
  const name = vars.contactName?.trim() || "there";
  const applyVars = (s: string) =>
    s
      .replaceAll("{domain}", vars.domain)
      .replaceAll("{name}", name)
      .replaceAll("{targetUrl}", vars.targetUrl)
      .replaceAll("{anchor}", vars.anchorText);
  return {
    subject: applyVars(tpl.subjectTpl),
    body: applyVars(tpl.bodyTpl),
  };
}

export interface RolePreset {
  id: string;
  label: string;
  description: string;
  policy: Omit<EmployeePermissions, "allowedCidrs"> & { allowedCidrs: string };
}

export const ADMIN_ROLE_PRESETS: RolePreset[] = [
  {
    id: "intern",
    label: "Intern (Locked)",
    description: "Assigned sites only, masked URLs, no export/copy, watermark ON.",
    policy: {
      canViewBacklinks: true,
      canBulkImport: false,
      canCopyRow: false,
      canBulkCopy: false,
      canExport: false,
      maskUrls: true,
      rankingScope: "self_only",
      historyDaysLimit: 7,
      maxPageSize: 25,
      canViewManage: false,
      strictProjectIsolation: true,
      scopeDomainHints: true,
      canViewProjectSecrets: false,
      canViewContent: false,
      canViewOutreach: false,
      canViewAgent: false,
      canViewExchange: false,
      canViewMarket: false,
      canViewAccount: true,
      watermarkEnabled: true,
      disablePrint: true,
      bindSessionToIp: false,
      autoRevokeOnScrape: true,
      readRateLimitPerMin: 20,
      revealQuotaPerMin: 10,
      allowedCidrs: "",
    },
  },
  {
    id: "link_builder",
    label: "Link Builder",
    description: "Backlinks + Projects/Rankings + Content read/submit; no bulk export.",
    policy: {
      canViewBacklinks: true,
      canBulkImport: true,
      canCopyRow: false,
      canBulkCopy: false,
      canExport: false,
      maskUrls: false,
      rankingScope: "self_only",
      historyDaysLimit: 30,
      maxPageSize: 100,
      canViewManage: true,
      strictProjectIsolation: false,
      scopeDomainHints: false,
      canViewProjectSecrets: false,
      canViewContent: true,
      canViewOutreach: false,
      canViewAgent: false,
      canViewExchange: false,
      canViewMarket: false,
      canViewAccount: true,
      watermarkEnabled: false,
      disablePrint: true,
      bindSessionToIp: false,
      autoRevokeOnScrape: false,
      readRateLimitPerMin: 40,
      revealQuotaPerMin: 20,
      allowedCidrs: "",
    },
  },
  {
    id: "writer",
    label: "Content Writer",
    description: "Content + Rankings + Projects (no secrets, no backlinks export).",
    policy: {
      canViewBacklinks: false,
      canBulkImport: false,
      canCopyRow: false,
      canBulkCopy: false,
      canExport: false,
      maskUrls: true,
      rankingScope: "off",
      historyDaysLimit: 30,
      maxPageSize: 50,
      canViewManage: true,
      strictProjectIsolation: true,
      scopeDomainHints: true,
      canViewProjectSecrets: false,
      canViewContent: true,
      canViewOutreach: false,
      canViewAgent: false,
      canViewExchange: false,
      canViewMarket: false,
      canViewAccount: true,
      watermarkEnabled: false,
      disablePrint: true,
      bindSessionToIp: false,
      autoRevokeOnScrape: false,
      readRateLimitPerMin: 30,
      revealQuotaPerMin: 15,
      allowedCidrs: "",
    },
  },
  {
    id: "team_lead",
    label: "Team Lead",
    description: "Full Links, Projects, Content, Outreach & Export access.",
    policy: {
      canViewBacklinks: true,
      canBulkImport: true,
      canCopyRow: true,
      canBulkCopy: true,
      canExport: true,
      maskUrls: false,
      rankingScope: "full",
      historyDaysLimit: 0,
      maxPageSize: 500,
      canViewManage: true,
      strictProjectIsolation: false,
      scopeDomainHints: false,
      canViewProjectSecrets: true,
      canViewContent: true,
      canViewOutreach: true,
      canViewAgent: true,
      canViewExchange: false,
      canViewMarket: false,
      canViewAccount: true,
      watermarkEnabled: false,
      disablePrint: false,
      bindSessionToIp: false,
      autoRevokeOnScrape: false,
      readRateLimitPerMin: 120,
      revealQuotaPerMin: 60,
      allowedCidrs: "",
    },
  },
  {
    id: "client_ops",
    label: "Growth & Market Ops",
    description: "Full Outreach, Agent, Exchange & Market modules.",
    policy: {
      canViewBacklinks: true,
      canBulkImport: true,
      canCopyRow: true,
      canBulkCopy: true,
      canExport: true,
      maskUrls: false,
      rankingScope: "full",
      historyDaysLimit: 0,
      maxPageSize: 200,
      canViewManage: true,
      strictProjectIsolation: false,
      scopeDomainHints: false,
      canViewProjectSecrets: false,
      canViewContent: true,
      canViewOutreach: true,
      canViewAgent: true,
      canViewExchange: true,
      canViewMarket: true,
      canViewAccount: true,
      watermarkEnabled: false,
      disablePrint: false,
      bindSessionToIp: false,
      autoRevokeOnScrape: false,
      readRateLimitPerMin: 90,
      revealQuotaPerMin: 40,
      allowedCidrs: "",
    },
  },
];
