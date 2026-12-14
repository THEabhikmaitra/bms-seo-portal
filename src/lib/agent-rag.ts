export interface AgentPlaybookStep {
  action: string;
  selector?: string;
  valueHint?: string;
  note?: string;
}

export interface AgentRagLessonLike {
  id: number;
  domainPattern: string;
  cmsSignature: string;
  moduleScope: string;
  backlinkType: string;
  errorSignature: string;
  title: string;
  stepsJson: AgentPlaybookStep[];
  fixPatch: string;
  successCount: number;
  failCount: number;
  verifiedLive200: boolean;
}

export type BlockerKind =
  | "ok"
  | "captcha_hitl"
  | "auth_email_verify"
  | "waf_rate_limit"
  | "selector_broken"
  | "form_validation";

export interface BlockerClassification {
  kind: BlockerKind;
  requiresHitl: boolean;
  canRetryWithRag: boolean;
  reason: string;
}

export interface DiscoveredFormField {
  name: string;
  type: string;
  required: boolean;
  placeholder?: string;
  label?: string;
}

export interface DiscoveredForm {
  actionUrl: string;
  method: "GET" | "POST";
  fields: DiscoveredFormField[];
  hasFileUpload: boolean;
  hasPasswordField: boolean;
  hasCaptchaCue: boolean;
}

export interface ContactDiscoveryResult {
  domain: string;
  cmsSignature: string;
  emails: string[];
  contactPages: string[];
  forms: DiscoveredForm[];
  blocker: BlockerClassification;
}

export function detectCmsSignature(html: string, url = ""): string {
  const lower = `${url}\n${html.slice(0, 60_000)}`.toLowerCase();
  if (/wp-content|wp-includes|wordpress|comment_post_id|wpcf7|wpforms/.test(lower)) {
    return "wordpress";
  }
  if (
    lower.includes("discourse-cdn") ||
    lower.includes('meta name="generator" content="discourse') ||
    (lower.includes("ember-application") && lower.includes("discourse"))
  ) {
    return "discourse";
  }
  if (/flarum\.core|id="flarum-loading"/.test(lower)) {
    return "flarum";
  }
  if (/phpbb|ucp\.php\?mode=register/.test(lower)) {
    return "phpbb";
  }
  if (/mediawiki|mw-content-text|special:userlogin/.test(lower)) {
    return "mediawiki";
  }
  if (/ghost\.io|content="ghost\s+\d|ghost-portal/.test(lower)) {
    return "ghost";
  }
  if (/webflow|data-wf-site/.test(lower)) {
    return "webflow";
  }
  if (/directory|listing|submit-site|add-listing|business-profile/.test(lower)) {
    return "directory";
  }
  return "generic";
}

export function normalizeErrorSignature(rawErr: string): string {
  const txt = String(rawErr || "")
    .trim()
    .toLowerCase();
  if (!txt) return "none";
  if (/captcha|turnstile|recaptcha|hcaptcha|verify you are human/.test(txt)) {
    return "captcha_hitl";
  }
  if (/403|cloudflare|waf|access denied|429|rate limit/.test(txt)) {
    return "http_waf_or_ratelimit";
  }
  if (/verify.{0,40}email|activation link|confirm your email|\botp\b/.test(txt)) {
    return "email_verify_required";
  }
  if (/selector|locator|not found|timeout waiting|element.{0,30}missing/.test(txt)) {
    const token =
      /(?:input|button|textarea|form|[#.\w-]{3,28})/.exec(txt)?.[0] || "element";
    return `selector_missing:${token.slice(0, 28)}`;
  }
  if (/required|invalid|missing field|validation/.test(txt)) {
    return "form_validation";
  }
  return txt.replace(/[^a-z0-9:_-]+/g, "_").slice(0, 80) || "unknown";
}

export function classifyBacklinkBlocker(input: {
  status?: number;
  html?: string;
  error?: string;
}): BlockerClassification {
  const htmlLow = String(input.html || "").slice(0, 80_000).toLowerCase();
  const errLow = String(input.error || "").toLowerCase();
  const combined = `${htmlLow}\n${errLow}`;

  // Never attempt automated CAPTCHA or anti-bot bypass; escalate cleanly to HITL
  if (
    /\b(g-recaptcha|h-captcha|cf-turnstile|challenges\.cloudflare\.com|verify you are human|captcha-box|arkoselabs)\b/.test(
      combined
    )
  ) {
    return {
      kind: "captcha_hitl",
      requiresHitl: true,
      canRetryWithRag: false,
      reason: "CAPTCHA or human verification challenge detected — paused for HITL checkpoint.",
    };
  }

  if (
    input.status === 403 ||
    input.status === 429 ||
    /\b(cf-chl-|just a moment|access denied|rate limit)\b/.test(combined)
  ) {
    return {
      kind: "waf_rate_limit",
      requiresHitl: true,
      canRetryWithRag: false,
      reason: `Site returned HTTP ${input.status ?? "blocked"} WAF/rate restriction — skipped automated retries.`,
    };
  }

  if (/\b(confirm your email|verify your email|activation email|enter verification code)\b/.test(combined)) {
    return {
      kind: "auth_email_verify",
      requiresHitl: false,
      canRetryWithRag: true,
      reason: "Account verification email required — route through Outreach mailbox IMAP check.",
    };
  }

  if (/selector|locator|element.{0,30}missing|timeout waiting/.test(errLow)) {
    return {
      kind: "selector_broken",
      requiresHitl: false,
      canRetryWithRag: true,
      reason: "DOM selector mismatch — eligible for RAG self-heal retry.",
    };
  }

  if (/required|validation|missing field/.test(errLow)) {
    return {
      kind: "form_validation",
      requiresHitl: false,
      canRetryWithRag: true,
      reason: "Form validation requirement — inspect fields and apply learned patch.",
    };
  }

  return {
    kind: "ok",
    requiresHitl: false,
    canRetryWithRag: true,
    reason: "Clear public page ready for inspection or submission.",
  };
}

export function shouldCommitRagLesson(params: {
  verifiedLive200: boolean;
  blockerKind: BlockerKind;
}): boolean {
  // Anti-poisoning gate: never memorize broken patches or blocked targets
  return params.verifiedLive200 === true && params.blockerKind === "ok";
}

export function rankPlaybookLessons<T extends AgentRagLessonLike>(
  lessons: T[],
  query: {
    domain: string;
    cmsSignature: string;
    moduleScope: "agent" | "outreach";
    backlinkType?: string;
    errorSignature?: string;
  }
): Array<T & { relevanceScore: number }> {
  const dom = query.domain.trim().toLowerCase().replace(/^www\./, "");
  const cms = query.cmsSignature.trim().toLowerCase();
  const bt = (query.backlinkType || "").trim().toLowerCase();
  const errSig = (query.errorSignature || "").trim().toLowerCase();

  return lessons
    .map((l) => {
      let score = 0;
      const lp = l.domainPattern.toLowerCase().replace(/^www\./, "");
      if (lp === dom) score += 60;
      else if (lp !== "default" && dom.endsWith(lp)) score += 35;
      else if (lp === "default") score += 10;

      if (l.cmsSignature.toLowerCase() === cms) score += 30;
      if (l.moduleScope.toLowerCase() === query.moduleScope) score += 20;
      if (bt && l.backlinkType.toLowerCase() === bt) score += 15;
      if (errSig && errSig !== "none") {
        if (l.errorSignature.toLowerCase() === errSig) score += 40;
        else if (
          l.errorSignature !== "none" &&
          errSig.split(":")[0] === l.errorSignature.toLowerCase().split(":")[0]
        ) {
          score += 20;
        }
      }
      if (l.verifiedLive200) score += 15;
      const netWins = Math.min(25, Math.max(-15, l.successCount * 2 - l.failCount * 3));
      score += netWins;

      return { ...l, relevanceScore: score };
    })
    .sort((a, b) => b.relevanceScore - a.relevanceScore);
}

function resolveSafeHttpUrl(rawHref: string, baseUrl: string): string | null {
  try {
    const resolved = new URL(rawHref.trim(), baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    resolved.hash = "";
    return resolved.toString();
  } catch {
    return null;
  }
}

function isUsefulContactEmail(raw: string): boolean {
  const e = raw.trim().toLowerCase();
  return (
    !/^(noreply|no-reply|donotreply|support@sentry|example@)/.test(e) &&
    !/@(sentry\.io|example\.com|wixpress\.com|w3\.org)$/i.test(e) &&
    !/\.(png|jpg|jpeg|svg|webp|gif|css|js)$/i.test(e)
  );
}

export function extractContactAndFormsFromHtml(html: string, baseUrl: string): {
  emails: string[];
  contactPages: string[];
  forms: DiscoveredForm[];
} {
  const rawHtml = String(html || "").slice(0, 260_000);
  const emailSet = new Set<string>();

  for (const m of rawHtml.matchAll(/mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi)) {
    const e = m[1].toLowerCase();
    if (isUsefulContactEmail(e)) emailSet.add(e);
  }

  let strippedHtml = rawHtml;
  let prevHtml: string;
  do {
    prevHtml = strippedHtml;
    strippedHtml = strippedHtml
      .replace(/<script\b[^>]*>[\s\S]*?<\/\s*script[^>]*>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/\s*style[^>]*>/gi, " ");
  } while (strippedHtml !== prevHtml);
  const textOnly = strippedHtml.replace(/<[^>]{0,1000}>/g, " ").replace(/[<>]/g, " ");
  for (const m of textOnly.matchAll(/\b([a-zA-Z0-9._%+-]{2,64}@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,12})\b/g)) {
    const e = m[1].toLowerCase();
    if (isUsefulContactEmail(e)) {
      emailSet.add(e);
    }
  }

  const contactPageSet = new Set<string>();
  const baseHost = (() => {
    try {
      return new URL(baseUrl).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      return "";
    }
  })();

  for (const m of rawHtml.matchAll(/<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]{0,160}?)<\/a>/gi)) {
    const href = m[1];
    const anchor = m[2].replace(/<[^>]+>/g, " ").toLowerCase();
    if (
      /\b(contact|write[- ]for[- ]us|guest[- ]post|submit|contribute|advertise|about|editorial|register|signup)\b/i.test(
        `${href} ${anchor}`
      )
    ) {
      const resolved = resolveSafeHttpUrl(href, baseUrl);
      if (resolved) {
        try {
          const h = new URL(resolved).hostname.toLowerCase().replace(/^www\./, "");
          if (!baseHost || h === baseHost || h.endsWith(`.${baseHost}`)) {
            contactPageSet.add(resolved);
          }
        } catch {
          // Skip invalid URL
        }
      }
    }
  }

  const forms: DiscoveredForm[] = [];
  for (const fm of rawHtml.matchAll(/<form([^>]*)>([\s\S]{0,40000}?)<\/form>/gi)) {
    const attrs = fm[1] || "";
    const inner = fm[2] || "";
    const actionMatch = /\baction=["']([^"']*)["']/i.exec(attrs);
    const methodMatch = /\bmethod=["'](get|post)["']/i.exec(attrs);
    const actionUrl = resolveSafeHttpUrl(actionMatch?.[1] || baseUrl, baseUrl) || baseUrl;
    const method = (methodMatch?.[1]?.toUpperCase() === "GET" ? "GET" : "POST") as "GET" | "POST";

    const fields: DiscoveredFormField[] = [];
    for (const inp of inner.matchAll(/<(input|textarea|select)([^>]*)>/gi)) {
      const tag = inp[1].toLowerCase();
      const fAttrs = inp[2] || "";
      const nameMatch = /\bname=["']([^"']+)["']/i.exec(fAttrs);
      if (!nameMatch?.[1]) continue;
      const typeMatch = /\btype=["']([^"']+)["']/i.exec(fAttrs);
      const phMatch = /\bplaceholder=["']([^"']+)["']/i.exec(fAttrs);
      const ariaMatch = /\baria-label=["']([^"']+)["']/i.exec(fAttrs);
      const type = tag === "textarea" ? "textarea" : tag === "select" ? "select" : (typeMatch?.[1] || "text").toLowerCase();
      if (type === "hidden" || type === "submit" || type === "button") continue;
      fields.push({
        name: nameMatch[1],
        type,
        required: /\brequired\b/i.test(fAttrs),
        placeholder: phMatch?.[1],
        label: ariaMatch?.[1],
      });
    }

    const hasFileUpload = /\btype=["']file["']/i.test(inner);
    const hasPasswordField = /\btype=["']password["']/i.test(inner);
    const hasCaptchaCue = /\b(recaptcha|hcaptcha|turnstile|captcha)\b/i.test(inner);

    if (fields.length > 0) {
      forms.push({
        actionUrl,
        method,
        fields: fields.slice(0, 20),
        hasFileUpload,
        hasPasswordField,
        hasCaptchaCue,
      });
    }
  }

  return {
    emails: Array.from(emailSet).slice(0, 12),
    contactPages: Array.from(contactPageSet).slice(0, 8),
    forms: forms.slice(0, 6),
  };
}

export interface SiteAccountLike {
  id: number;
  projectId: number | null;
  domain: string;
  loginUrl: string | null;
  label: string;
  username: string;
  sessionKey: string;
}

export function resolveSessionProfileKey(params: {
  accountId?: number | null;
  projectId?: number | null;
}): string {
  if (params.accountId && params.accountId > 0) return `acct_${params.accountId}`;
  if (params.projectId && params.projectId > 0) return `proj_${params.projectId}`;
  return "default";
}

export function pickBestSiteAccount<T extends SiteAccountLike>(
  accounts: T[],
  query: {
    domain: string;
    projectId?: number | null;
    accountId?: number | null;
  }
): { account: T | null; sessionKey: string } {
  const dom = query.domain.trim().toLowerCase().replace(/^www\./, "");
  const pid = query.projectId ?? null;

  if (query.accountId && query.accountId > 0) {
    const explicit = accounts.find((a) => a.id === query.accountId) ?? null;
    if (explicit) {
      return {
        account: explicit,
        sessionKey: explicit.sessionKey || resolveSessionProfileKey({ accountId: explicit.id }),
      };
    }
  }

  const domainMatches = accounts.filter((a) => {
    const ad = a.domain.trim().toLowerCase().replace(/^www\./, "");
    return Boolean(ad) && (dom === ad || dom.endsWith(`.${ad}`) || ad.endsWith(`.${dom}`));
  });

  if (domainMatches.length === 0) {
    return {
      account: null,
      sessionKey: resolveSessionProfileKey({ projectId: pid }),
    };
  }

  // Project-specific credential strictly wins over shared/global (projectId === null)
  const exactProj = pid ? domainMatches.find((a) => a.projectId === pid) : null;
  if (exactProj) {
    return {
      account: exactProj,
      sessionKey: exactProj.sessionKey || resolveSessionProfileKey({ accountId: exactProj.id }),
    };
  }

  const globalFallback = domainMatches.find((a) => a.projectId === null) ?? null;
  if (globalFallback) {
    return {
      account: globalFallback,
      sessionKey: globalFallback.sessionKey || resolveSessionProfileKey({ accountId: globalFallback.id }),
    };
  }

  // Never cross-contaminate Project A's account onto Project B when Project B lacks an account!
  return {
    account: null,
    sessionKey: resolveSessionProfileKey({ projectId: pid }),
  };
}
