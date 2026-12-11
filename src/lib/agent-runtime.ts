import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { agentLogs, agentRagPlaybooks, outreachMailboxes, outreachProspects } from "@/db/schema";
import {
  type AgentPlaybookStep,
  type BlockerClassification,
  type DiscoveredForm,
  classifyBacklinkBlocker,
  detectCmsSignature,
  extractContactAndFormsFromHtml,
  normalizeErrorSignature,
  rankPlaybookLessons,
  shouldCommitRagLesson,
} from "./agent-rag";
import { logBacklinkFromModule } from "./backlink-sync";
import { generateWithFreeBestModel } from "./content-llm";
import { inspectHtmlForBacklink } from "./http-checker";
import { extractDomain, normalizeUrl, safeFetchPublicUrl } from "./url";

export interface SidecarStatus {
  online: boolean;
  url: string;
  engine: string;
}

export function getBrowserSidecarUrl(): string {
  return (process.env.AGENT_BROWSER_SIDECAR_URL || "http://127.0.0.1:8091").replace(/\/+$/, "");
}

export async function checkBrowserSidecarHealth(): Promise<SidecarStatus> {
  const url = getBrowserSidecarUrl();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 1400);
  try {
    const res = await fetch(`${url}/health`, { signal: ctrl.signal });
    if (!res.ok) return { online: false, url, engine: "ts-http-rag" };
    const data = (await res.json()) as { ok?: boolean; engine?: string };
    return {
      online: Boolean(data?.ok),
      url,
      engine: data?.engine || "browser-use+playwright",
    };
  } catch {
    return { online: false, url, engine: "ts-http-rag" };
  } finally {
    clearTimeout(t);
  }
}

export async function listAgentRagPlaybooks(limit = 30) {
  return db
    .select()
    .from(agentRagPlaybooks)
    .orderBy(desc(agentRagPlaybooks.verifiedLive200), desc(agentRagPlaybooks.successCount), desc(agentRagPlaybooks.updatedAt))
    .limit(limit);
}

export async function retrieveAgentRagPlaybooks(query: {
  domain: string;
  cmsSignature: string;
  moduleScope: "agent" | "outreach";
  backlinkType?: string;
  errorSignature?: string;
  limit?: number;
}) {
  const all = await listAgentRagPlaybooks(120);
  return rankPlaybookLessons(all, query).slice(0, query.limit ?? 5);
}

export async function teachAgentRagPatch(params: {
  domainPattern: string;
  cmsSignature: string;
  moduleScope: "agent" | "outreach";
  backlinkType: string;
  errorSignature: string;
  title: string;
  fixPatch: string;
  steps?: AgentPlaybookStep[];
  verifiedLive200?: boolean;
}) {
  const cleanDomain = params.domainPattern.trim().toLowerCase().replace(/^www\./, "") || "default";
  const errSig = normalizeErrorSignature(params.errorSignature);
  const [existing] = await db
    .select()
    .from(agentRagPlaybooks)
    .where(
      and(
        eq(agentRagPlaybooks.domainPattern, cleanDomain),
        eq(agentRagPlaybooks.cmsSignature, params.cmsSignature),
        eq(agentRagPlaybooks.moduleScope, params.moduleScope),
        eq(agentRagPlaybooks.errorSignature, errSig)
      )
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(agentRagPlaybooks)
      .set({
        title: params.title.slice(0, 160),
        fixPatch: params.fixPatch.slice(0, 2000),
        stepsJson: params.steps?.length ? params.steps : existing.stepsJson,
        verifiedLive200: Boolean(params.verifiedLive200 || existing.verifiedLive200),
        successCount: sql`${agentRagPlaybooks.successCount} + 1`,
        lastUsedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(agentRagPlaybooks.id, existing.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(agentRagPlaybooks)
    .values({
      domainPattern: cleanDomain,
      cmsSignature: params.cmsSignature,
      moduleScope: params.moduleScope,
      backlinkType: params.backlinkType || "citation",
      errorSignature: errSig,
      title: params.title.slice(0, 160),
      stepsJson: params.steps ?? [],
      fixPatch: params.fixPatch.slice(0, 2000),
      successCount: params.verifiedLive200 ? 1 : 0,
      failCount: 0,
      verifiedLive200: Boolean(params.verifiedLive200),
      lastUsedAt: new Date(),
    })
    .returning();
  return created;
}

export async function recordAgentRagOutcome(params: {
  matchedLessonId?: number | null;
  domain: string;
  cmsSignature: string;
  moduleScope: "agent" | "outreach";
  backlinkType: string;
  errorSignature: string;
  blockerKind: BlockerClassification["kind"];
  verifiedLive200: boolean;
  learnedFixPatch?: string;
  steps?: AgentPlaybookStep[];
}) {
  if (params.matchedLessonId) {
    await db
      .update(agentRagPlaybooks)
      .set(
        params.verifiedLive200
          ? {
              successCount: sql`${agentRagPlaybooks.successCount} + 1`,
              lastUsedAt: new Date(),
              updatedAt: new Date(),
            }
          : {
              failCount: sql`${agentRagPlaybooks.failCount} + 1`,
              lastUsedAt: new Date(),
              updatedAt: new Date(),
            }
      )
      .where(eq(agentRagPlaybooks.id, params.matchedLessonId));
  }

  if (
    params.learnedFixPatch?.trim() &&
    shouldCommitRagLesson({
      verifiedLive200: params.verifiedLive200,
      blockerKind: params.blockerKind,
    })
  ) {
    await teachAgentRagPatch({
      domainPattern: params.domain,
      cmsSignature: params.cmsSignature,
      moduleScope: params.moduleScope,
      backlinkType: params.backlinkType,
      errorSignature: params.errorSignature,
      title: `Auto-Learned Fix (${params.domain} / ${params.cmsSignature})`,
      fixPatch: params.learnedFixPatch,
      steps: params.steps,
      verifiedLive200: true,
    });
  }
}

async function callSidecarEndpoint<T>(path: string, payload: Record<string, unknown>, timeoutMs = 45_000): Promise<T | null> {
  const health = await checkBrowserSidecarHealth();
  if (!health.online) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${health.url}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function adviseSelfHealWithFreeLlm(params: {
  domain: string;
  cmsSignature: string;
  backlinkType: string;
  errorSignature: string;
  forms: DiscoveredForm[];
}): Promise<string> {
  const formSummary = params.forms
    .slice(0, 2)
    .map(
      (f) =>
        `${f.method} ${f.actionUrl} fields=[${f.fields.map((x) => `${x.name}:${x.type}${x.required ? "*" : ""}`).join(", ")}]`
    )
    .join(" | ");

  const res = await generateWithFreeBestModel({
    system:
      "You are a concise web form & CMS troubleshooting assistant. Output 2 crisp practical sentences explaining how to complete submission cleanly. Never suggest bypassing CAPTCHA or WAF.",
    user: `Domain: ${params.domain}\nCMS: ${params.cmsSignature}\nType: ${params.backlinkType}\nIssue: ${params.errorSignature}\nDetected Forms: ${formSummary || "No static HTML forms parsed"}`,
    jsonMode: false,
  });
  return res.ok && res.text.trim()
    ? res.text.trim().slice(0, 500)
    : `Inspect ${params.cmsSignature} form fields (${formSummary || "dynamic JS rendering"}), attach valid https:// URL, or launch local browser-use sidecar.`;
}

export async function runAutonomousBacklinkTask(params: {
  userId: number;
  username: string;
  targetSiteUrl: string;
  clientTargetUrl: string;
  anchorText?: string;
  companyName?: string;
  bioText?: string;
  backlinkType?: string;
  zeroHitl: boolean;
}) {
  const cleanSiteUrl = normalizeUrl(params.targetSiteUrl);
  const siteDomain = extractDomain(cleanSiteUrl);
  const backlinkType = params.backlinkType || "citation";
  let clientTarget = params.clientTargetUrl.trim();
  if (clientTarget && !/^https?:\/\//i.test(clientTarget)) {
    clientTarget = `https://${clientTarget}`;
  }

  let pageHtml = "";
  let pageStatus = 0;
  let fetchError = "";
  try {
    const res = await safeFetchPublicUrl(cleanSiteUrl, { timeoutMs: 8000 });
    pageStatus = res.status;
    pageHtml = (await res.text()).slice(0, 220_000);
  } catch (err) {
    fetchError = err instanceof Error ? err.message : "Fetch failed";
  }

  const cmsSignature = detectCmsSignature(pageHtml, cleanSiteUrl);
  const extracted = extractContactAndFormsFromHtml(pageHtml, cleanSiteUrl);
  const blocker = classifyBacklinkBlocker({
    status: pageStatus || undefined,
    html: pageHtml,
    error: fetchError,
  });

  const ragLessons = await retrieveAgentRagPlaybooks({
    domain: siteDomain,
    cmsSignature,
    moduleScope: "agent",
    backlinkType,
    errorSignature: normalizeErrorSignature(fetchError || blocker.kind),
    limit: 4,
  });

  if (blocker.requiresHitl) {
    await db.insert(agentLogs).values({
      userId: params.userId,
      username: params.username,
      playbook: `Agent Browser (${siteDomain})`,
      mode: "HITL-PAUSED",
      level: "warn",
      message: `${blocker.reason} (${cmsSignature}, RAG matched=${ragLessons.length})`,
    });
    return {
      status: "hitl_paused" as const,
      cmsSignature,
      blocker,
      formsFound: extracted.forms.length,
      ragMatches: ragLessons,
      publishedUrl: null,
      backlinkId: null,
      advice: "Human checkpoint required (CAPTCHA or WAF). Complete challenge manually, then click Sync Link.",
    };
  }

  // Query Outreach mailbox identity if verification email might be needed
  const [mailbox] = await db
    .select({ email: outreachMailboxes.email })
    .from(outreachMailboxes)
    .where(eq(outreachMailboxes.userId, params.userId))
    .limit(1);

  // Try Python browser-use + Ollama/Cloud sidecar if online
  const sidecarRes = await callSidecarEndpoint<{
    status: "ok" | "hitl_paused" | "failed";
    publishedUrl?: string;
    errorSignature?: string;
    learnedFixPatch?: string;
    message?: string;
  }>("/execute", {
    targetSiteUrl: cleanSiteUrl,
    clientTargetUrl: clientTarget,
    anchorText: params.anchorText || params.companyName || siteDomain,
    companyName: params.companyName || "BMS Client",
    bioText: params.bioText || `Trusted resource: ${clientTarget}`,
    outreachEmail: mailbox?.email || "",
    backlinkType,
    cmsSignature,
    zeroHitl: params.zeroHitl,
    ragPlaybooks: ragLessons.map((l) => ({
      id: l.id,
      title: l.title,
      steps: l.stepsJson,
      fixPatch: l.fixPatch,
    })),
  });

  if (sidecarRes?.status === "hitl_paused") {
    await db.insert(agentLogs).values({
      userId: params.userId,
      username: params.username,
      playbook: `Browser-Use (${siteDomain})`,
      mode: "HITL-PAUSED",
      level: "warn",
      message: sidecarRes.message || "Browser agent paused at CAPTCHA/login wall for HITL.",
    });
    return {
      status: "hitl_paused" as const,
      cmsSignature,
      blocker: {
        kind: "captcha_hitl" as const,
        requiresHitl: true,
        canRetryWithRag: false,
        reason: sidecarRes.message || "Browser agent paused at human challenge.",
      },
      formsFound: extracted.forms.length,
      ragMatches: ragLessons,
      publishedUrl: null,
      backlinkId: null,
      advice: sidecarRes.message || "Finish CAPTCHA/OTP in browser window and sync link.",
    };
  }

  if (sidecarRes?.status === "ok" && sidecarRes.publishedUrl) {
    let verified200 = false;
    try {
      const checkRes = await safeFetchPublicUrl(sidecarRes.publishedUrl, { timeoutMs: 8000 });
      const checkHtml = (await checkRes.text()).slice(0, 260_000);
      if (checkRes.status === 200 && clientTarget) {
        const qa = inspectHtmlForBacklink(checkHtml, checkRes.url || sidecarRes.publishedUrl, clientTarget);
        verified200 = qa.linkFound && !qa.isNoindex;
      } else {
        verified200 = checkRes.status === 200;
      }
    } catch {
      verified200 = false;
    }

    let backlinkId: number | null = null;
    if (verified200) {
      const synced = await logBacklinkFromModule({
        employeeId: params.userId,
        publishedUrl: sidecarRes.publishedUrl,
        targetUrlHint: clientTarget || undefined,
        preferredTypeName: backlinkType === "profile" ? "Profile" : "Citations",
        anchorText: params.anchorText,
      });
      if (synced.ok) backlinkId = synced.backlinkId ?? null;
    }

    await recordAgentRagOutcome({
      matchedLessonId: ragLessons[0]?.id,
      domain: siteDomain,
      cmsSignature,
      moduleScope: "agent",
      backlinkType,
      errorSignature: normalizeErrorSignature(sidecarRes.errorSignature || "none"),
      blockerKind: "ok",
      verifiedLive200: verified200,
      learnedFixPatch: sidecarRes.learnedFixPatch,
    });

    await db.insert(agentLogs).values({
      userId: params.userId,
      username: params.username,
      playbook: `Browser-Use (${siteDomain})`,
      mode: params.zeroHitl ? "0-HITL-AUTO" : "HITL-CHECKED",
      level: verified200 ? "ok" : "warn",
      message: verified200
        ? `Published & QA-verified (${sidecarRes.publishedUrl})${sidecarRes.learnedFixPatch ? " + saved RAG patch" : ""}.`
        : `Submitted ${sidecarRes.publishedUrl}, awaiting live QA verification (RAG not committed).`,
    });

    return {
      status: verified200 ? ("verified_live" as const) : ("submitted_pending" as const),
      cmsSignature,
      blocker,
      formsFound: extracted.forms.length,
      ragMatches: ragLessons,
      publishedUrl: sidecarRes.publishedUrl,
      backlinkId,
      advice: sidecarRes.learnedFixPatch || "Published and checked against live DOM.",
    };
  }

  // Fallback when Python browser-use sidecar isn't started: inspect forms + advise via RAG + Free LLM
  const errSig = normalizeErrorSignature(
    sidecarRes?.errorSignature || fetchError || (extracted.forms.length === 0 ? "selector_missing:form" : "none")
  );
  const advice = await adviseSelfHealWithFreeLlm({
    domain: siteDomain,
    cmsSignature,
    backlinkType,
    errorSignature: errSig,
    forms: extracted.forms,
  });

  await db.insert(agentLogs).values({
    userId: params.userId,
    username: params.username,
    playbook: `Inspect & RAG (${siteDomain})`,
    mode: "TS-RAG-READY",
    level: "info",
    message: `Detected CMS=${cmsSignature}, forms=${extracted.forms.length}, RAG matches=${ragLessons.length}. ${
      sidecarRes?.message || "Start Python browser-use sidecar (:8091) for live headless fill."
    }`,
  });

  return {
    status: "inspected_ready" as const,
    cmsSignature,
    blocker,
    formsFound: extracted.forms.length,
    forms: extracted.forms,
    ragMatches: ragLessons,
    publishedUrl: null,
    backlinkId: null,
    advice,
  };
}

export async function discoverOutreachContactAndForms(rawDomainOrUrl: string) {
  const cleanDomain = rawDomainOrUrl
    .trim()
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .toLowerCase();
  const baseUrl = `https://${cleanDomain}`;

  const visited = new Set<string>();
  const allEmails = new Set<string>();
  const allContactPages = new Set<string>();
  const allForms: DiscoveredForm[] = [];
  let cmsSignature = "generic";
  let lastBlocker: BlockerClassification = {
    kind: "ok",
    requiresHitl: false,
    canRetryWithRag: true,
    reason: "Scanned cleanly.",
  };

  const candidates = [
    baseUrl,
    `${baseUrl}/contact`,
    `${baseUrl}/write-for-us`,
    `${baseUrl}/contact-us`,
  ];

  for (let i = 0; i < candidates.length && visited.size < 4; i++) {
    const targetUrl = candidates[i];
    if (visited.has(targetUrl)) continue;
    visited.add(targetUrl);
    try {
      const res = await safeFetchPublicUrl(targetUrl, { timeoutMs: 6500 });
      const html = (await res.text()).slice(0, 180_000);
      if (i === 0) cmsSignature = detectCmsSignature(html, targetUrl);
      const blocker = classifyBacklinkBlocker({ status: res.status, html });
      if (blocker.requiresHitl) lastBlocker = blocker;
      const ext = extractContactAndFormsFromHtml(html, res.url || targetUrl);
      for (const em of ext.emails) allEmails.add(em);
      for (const cp of ext.contactPages) {
        allContactPages.add(cp);
        if (!visited.has(cp) && candidates.length < 7) candidates.push(cp);
      }
      for (const fm of ext.forms) {
        if (!allForms.some((x) => x.actionUrl === fm.actionUrl)) allForms.push(fm);
      }
      if (allEmails.size >= 2 && allForms.length >= 1) break;
    } catch {
      // Probe next candidate URL
    }
  }

  // Optional Browser-Use / Playwright SPA fallback if static crawl found nothing
  if (allEmails.size === 0 && allForms.length === 0) {
    const sidecarExt = await callSidecarEndpoint<{
      emails?: string[];
      contactPages?: string[];
      cmsSignature?: string;
    }>("/discover", { url: baseUrl });
    for (const em of sidecarExt?.emails ?? []) allEmails.add(em.toLowerCase());
    for (const cp of sidecarExt?.contactPages ?? []) allContactPages.add(cp);
    if (sidecarExt?.cmsSignature) cmsSignature = sidecarExt.cmsSignature;
  }

  const ragMatches = await retrieveAgentRagPlaybooks({
    domain: cleanDomain,
    cmsSignature,
    moduleScope: "outreach",
    backlinkType: allForms.length > 0 ? "contact_form" : "guest_post",
    limit: 3,
  });

  return {
    domain: cleanDomain,
    cmsSignature,
    emails: Array.from(allEmails).slice(0, 8),
    contactPages: Array.from(allContactPages).slice(0, 6),
    forms: allForms.slice(0, 4),
    blocker: lastBlocker,
    ragMatches,
  };
}

export async function submitOutreachFormViaAgent(params: {
  userId: number;
  prospectId: number;
  subject: string;
  draftBody: string;
}) {
  const [prospect] = await db
    .select()
    .from(outreachProspects)
    .where(eq(outreachProspects.id, params.prospectId))
    .limit(1);
  if (!prospect) return { ok: false as const, error: "Prospect not found" };

  if (prospect.stage === "hitl_review") {
    return {
      ok: false as const,
      error: "Approve this HITL draft first before running automated web-form submit.",
    };
  }

  const discovery = await discoverOutreachContactAndForms(prospect.domain);
  const targetForm = discovery.forms.find((f) => !f.hasPasswordField);
  if (!targetForm) {
    return {
      ok: false as const,
      error: `No open contact form discovered on ${prospect.domain}. Check Contact pages or send via SMTP.`,
      discovery,
    };
  }
  if (targetForm.hasCaptchaCue || discovery.blocker.requiresHitl) {
    return {
      ok: false as const,
      hitlPaused: true,
      error: `CAPTCHA / challenge detected on ${targetForm.actionUrl} — open page manually to submit.`,
      discovery,
    };
  }

  const sidecarRes = await callSidecarEndpoint<{
    status: "ok" | "hitl_paused" | "failed";
    message?: string;
    learnedFixPatch?: string;
  }>("/submit_form", {
    url: discovery.contactPages[0] || `https://${prospect.domain}/contact`,
    formAction: targetForm.actionUrl,
    fields: targetForm.fields,
    subject: params.subject,
    message: params.draftBody,
    name: prospect.contactName,
    targetUrl: prospect.targetUrl,
    ragPlaybooks: discovery.ragMatches.map((r) => ({
      id: r.id,
      title: r.title,
      steps: r.stepsJson,
      fixPatch: r.fixPatch,
    })),
  });

  if (!sidecarRes) {
    return {
      ok: false as const,
      sidecarOffline: true,
      error: `Found form (${targetForm.actionUrl}, ${targetForm.fields.length} fields). Start Python browser-use sidecar (:8091) to submit headless.`,
      discovery,
    };
  }

  const nextThread = Array.isArray(prospect.thread) ? [...prospect.thread] : [];
  nextThread.push({
    sender: "ai",
    at: new Date().toLocaleTimeString(),
    text:
      sidecarRes.status === "ok"
        ? `Web-form pitch submitted via Agent + RAG (${targetForm.actionUrl}).`
        : `Web-form attempt paused (${sidecarRes.message || sidecarRes.status}).`,
  });

  const [updated] = await db
    .update(outreachProspects)
    .set({
      stage: sidecarRes.status === "ok" ? "queued" : prospect.stage,
      thread: nextThread,
      updatedAt: new Date(),
    })
    .where(eq(outreachProspects.id, prospect.id))
    .returning();

  return {
    ok: sidecarRes.status === "ok",
    prospect: updated,
    message: sidecarRes.message,
    discovery,
  };
}
