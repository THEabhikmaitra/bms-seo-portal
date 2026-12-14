import {
  parseMarkdownH2Sections,
  replaceMarkdownH2Section,
} from "./content-cluster";
import {
  autoFixContentBundle,
  buildDeterministicArticleDraft,
  countWordsClean,
  humanizeContentMarkdown,
  humanizePlainText,
  type ContentCitation,
  type ContentFaqItem,
  type ContentKeyStat,
  type ContentRequirements,
  type ContentSeoBundle,
  type OsmGeoDataSummary,
  type SerpIntelligenceSummary,
} from "./content-engine";
import { analyzeTopicContext } from "./content-intent";

export type FreeAiProvider =
  | "auto"
  | "ollama"
  | "gemini"
  | "groq"
  | "openrouter"
  | "nvidia_nim"
  | "deterministic";

export interface UserFreeAiKeys {
  gemini?: string | null;
  groq?: string | null;
  openrouter?: string | null;
  nvidia_nim?: string | null;
}

export interface FreeAiRuntimeConfig {
  provider?: FreeAiProvider;
  model?: string | null;
  keys?: UserFreeAiKeys;
}

export const FREE_PROVIDER_CATALOG: Array<{
  id: Exclude<FreeAiProvider, "auto">;
  label: string;
  costNote: string;
  defaultModel: string;
  models: string[];
  keyUrl?: string;
}> = [
  {
    id: "ollama",
    label: "Local Ollama (CPU/GPU)",
    costNote: "100% Free Unlimited Local",
    defaultModel: "qwen2.5:3b",
    models: ["qwen2.5:7b", "qwen2.5:3b", "llama3.2:latest", "mistral:latest"],
  },
  {
    id: "gemini",
    label: "Google Gemini Free",
    costNote: "Free AI Studio Tier",
    defaultModel: "gemini-2.5-flash",
    models: ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"],
    keyUrl: "https://aistudio.google.com/apikey",
  },
  {
    id: "groq",
    label: "Groq Cloud Free",
    costNote: "Fast Free Tier",
    defaultModel: "llama-3.3-70b-versatile",
    models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "qwen/qwen3-32b"],
    keyUrl: "https://console.groq.com/keys",
  },
  {
    id: "openrouter",
    label: "OpenRouter :free Models",
    costNote: "$0 Free Models Only",
    defaultModel: "nvidia/nemotron-3.5-super-vl:free",
    models: [
      "nvidia/nemotron-3.5-super-vl:free",
      "google/gemma-4-31b-it:free",
      "openrouter/free",
      "google/gemma-4-26b-a4b-it:free",
      "nvidia/nemotron-3.5-lightning:free",
      "nvidia/nemotron-3-ultra-550b-a55b:free",
    ],
    keyUrl: "https://openrouter.ai/keys",
  },
  {
    id: "nvidia_nim",
    label: "NVIDIA NIM Free Credits",
    costNote: "Free Developer API",
    defaultModel: "nvidia/nemotron-3.5-super-vl-120b-a12b",
    models: [
      "nvidia/nemotron-3.5-super-vl-120b-a12b",
      "nvidia/nemotron-3.5-lightning-30b-a3b",
      "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
      "nvidia/nemotron-3-ultra-550b-a55b",
    ],
    keyUrl: "https://build.nvidia.com/explore/discover",
  },
  {
    id: "deterministic",
    label: "Built-in Structured Writer",
    costNote: "Offline Instant Blueprint",
    defaultModel: "bms-blueprint-v1",
    models: ["bms-blueprint-v1"],
  },
];

/**
 * Bounded async semaphore so 50+ simultaneous users smoothly multiplex across
 * free LLM endpoints without exhausting sockets, local Ollama RAM, or Postgres connections.
 */
export class AsyncConcurrencySemaphore {
  private active = 0;
  private queue: Array<{
    resolve: () => void;
    reject: (err: Error) => void;
    timer?: ReturnType<typeof setTimeout>;
  }> = [];

  constructor(
    private readonly maxConcurrent: number,
    private readonly maxQueueSize = 150,
    private readonly maxWaitMs = 90_000
  ) {}

  get inFlight(): number {
    return this.active;
  }

  get waiting(): number {
    return this.queue.length;
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      if (this.queue.length >= this.maxQueueSize) {
        throw new Error("Queue full under high concurrency");
      }
      await new Promise<void>((resolve, reject) => {
        const entry: (typeof this.queue)[number] = { resolve, reject };
        if (this.maxWaitMs > 0) {
          entry.timer = setTimeout(() => {
            const idx = this.queue.indexOf(entry);
            if (idx !== -1) this.queue.splice(idx, 1);
            reject(new Error("Queue wait timeout"));
          }, this.maxWaitMs);
        }
        this.queue.push(entry);
      });
    }
    this.active += 1;
    try {
      return await fn();
    } finally {
      this.active -= 1;
      const next = this.queue.shift();
      if (next) {
        if (next.timer) clearTimeout(next.timer);
        next.resolve();
      }
    }
  }
}

const ollamaSemaphore = new AsyncConcurrencySemaphore(2, 60, 180_000);
const cloudKeySemaphores = new Map<string, AsyncConcurrencySemaphore>();
const MAX_KEY_SEMAPHORES = 250;

function getProviderSemaphore(provider: string, keyFingerprint: string): AsyncConcurrencySemaphore {
  if (provider === "ollama") return ollamaSemaphore;
  const k = `${provider}:${keyFingerprint}`;
  let sem = cloudKeySemaphores.get(k);
  if (!sem) {
    if (cloudKeySemaphores.size >= MAX_KEY_SEMAPHORES) {
      const oldest = cloudKeySemaphores.keys().next().value;
      if (oldest) cloudKeySemaphores.delete(oldest);
    }
    sem = new AsyncConcurrencySemaphore(8, 120, 90_000);
    cloudKeySemaphores.set(k, sem);
  }
  return sem;
}

const providerCooldownUntil = new Map<string, number>();

function isOnCooldown(key: string): boolean {
  const until = providerCooldownUntil.get(key) ?? 0;
  if (until === 0) return false;
  if (Date.now() >= until) {
    providerCooldownUntil.delete(key);
    return false;
  }
  return true;
}

function markCooldown(key: string, ms = 30_000) {
  const now = Date.now();
  if (providerCooldownUntil.size > 500) {
    for (const [k, exp] of providerCooldownUntil) {
      if (exp <= now) providerCooldownUntil.delete(k);
    }
  }
  providerCooldownUntil.set(key, now + ms);
}

export interface DetectedProvidersSnapshot {
  ollama: {
    online: boolean;
    installedModels: string[];
  };
  serverEnvConfigured: {
    gemini: boolean;
    groq: boolean;
    openrouter: boolean;
    nvidia_nim: boolean;
  };
  inFlightByProvider: Record<string, { active: number; waiting: number }>;
}

let cachedOllama: { online: boolean; models: string[]; expiresAt: number } | null = null;

export async function detectFreeProvidersSnapshot(
  forceFresh = false
): Promise<DetectedProvidersSnapshot> {
  let ollamaOnline = false;
  let installedModels: string[] = [];

  if (!forceFresh && cachedOllama && Date.now() < cachedOllama.expiresAt) {
    ollamaOnline = cachedOllama.online;
    installedModels = cachedOllama.models;
  } else if (process.env.DISABLE_LOCAL_LLM !== "true") {
    const baseUrl = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434";
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 700);
      const res = await fetch(`${baseUrl}/api/tags`, {
        signal: ctrl.signal,
        cache: "no-store",
      });
      clearTimeout(t);
      if (res.ok) {
        const data = (await res.json()) as { models?: Array<{ name?: string }> };
        ollamaOnline = true;
        installedModels = Array.isArray(data?.models)
          ? data.models.map((m) => String(m.name || "")).filter(Boolean)
          : [];
      }
    } catch {
      ollamaOnline = false;
    }
    cachedOllama = {
      online: ollamaOnline,
      models: installedModels,
      expiresAt: Date.now() + 15_000,
    };
  }

  return {
    ollama: {
      online: ollamaOnline,
      installedModels,
    },
    serverEnvConfigured: {
      gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
      groq: Boolean(process.env.GROQ_API_KEY?.trim()),
      openrouter: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
      nvidia_nim: Boolean(process.env.NVIDIA_NIM_API_KEY?.trim()),
    },
    inFlightByProvider: {
      ollama: { active: ollamaSemaphore.inFlight, waiting: ollamaSemaphore.waiting },
      cloudKeysTracked: {
        active: Array.from(cloudKeySemaphores.values()).reduce((s, x) => s + x.inFlight, 0),
        waiting: Array.from(cloudKeySemaphores.values()).reduce((s, x) => s + x.waiting, 0),
      },
    },
  };
}

async function callOpenAiCompatible(
  endpoint: string,
  apiKey: string,
  model: string,
  system: string,
  user: string,
  timeoutMs = 28_000
): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const endpointHost = (() => {
    try {
      return new URL(endpoint).hostname.toLowerCase();
    } catch {
      return "";
    }
  })();
  const isOpenRouter =
    endpointHost === "openrouter.ai" || endpointHost.endsWith(".openrouter.ai");
  const isNvidiaNim = endpointHost === "integrate.api.nvidia.com";
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        ...(isOpenRouter
          ? {
              "HTTP-Referer": "https://bms.local",
              "X-Title": "BMS Content Studio",
            }
          : {}),
      },
      body: JSON.stringify({
        model,
        temperature: 0.5,
        max_tokens: 6000,
        ...(isOpenRouter ? { reasoning: { effort: "minimal" } } : {}),
        ...(isNvidiaNim ? { chat_template_kwargs: { enable_thinking: false } } : {}),
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 160)}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return String(data?.choices?.[0]?.message?.content || "").trim();
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiFree(
  apiKey: string,
  model: string,
  system: string,
  user: string,
  timeoutMs = 75_000
): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { temperature: 0.5, maxOutputTokens: 4096 },
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini ${res.status}: ${errText.slice(0, 160)}`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const parts = data?.candidates?.[0]?.content?.parts || [];
    return parts.map((p) => p.text || "").join("").trim();
  } finally {
    clearTimeout(timer);
  }
}

async function callOllamaLocal(
  model: string,
  system: string,
  user: string,
  jsonMode: boolean,
  timeoutMs = 150_000
): Promise<string> {
  const baseUrl = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        keep_alive: "15m",
        ...(jsonMode ? { format: "json" } : {}),
        options: { temperature: 0.45, num_ctx: 6144, num_predict: jsonMode ? 900 : 1800 },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Ollama ${res.status}: ${errText.slice(0, 140)}`);
    }
    const data = (await res.json()) as { message?: { content?: string } };
    return String(data?.message?.content || "").trim();
  } finally {
    clearTimeout(timer);
  }
}

function getKeyForProvider(
  p: "gemini" | "groq" | "openrouter" | "nvidia_nim",
  cfg?: FreeAiRuntimeConfig
): string {
  const userKey = cfg?.keys?.[p]?.trim();
  if (userKey) return userKey;
  if (p === "gemini") return process.env.GEMINI_API_KEY?.trim() || "";
  if (p === "groq") return process.env.GROQ_API_KEY?.trim() || "";
  if (p === "openrouter") return process.env.OPENROUTER_API_KEY?.trim() || "";
  return process.env.NVIDIA_NIM_API_KEY?.trim() || "";
}

function getDefaultModelForProvider(p: Exclude<FreeAiProvider, "auto">): string {
  const found = FREE_PROVIDER_CATALOG.find((x) => x.id === p);
  return found?.defaultModel || "gemini-2.5-flash";
}

const RETIRED_FREE_MODELS: Record<string, string> = {
  "google/gemma-3-27b-it:free": "nvidia/nemotron-3.5-super-vl:free",
  "meta-llama/llama-3.3-70b-instruct:free": "openrouter/free",
  "qwen/qwen-2.5-72b-instruct:free": "nvidia/nemotron-3.5-super-vl:free",
  "mistralai/mistral-small-3.1-24b-instruct:free": "openrouter/free",
  "meta/llama-3.3-70b-instruct": "nvidia/nemotron-3.5-super-vl-120b-a12b",
  "qwen/qwen2.5-72b-instruct": "nvidia/nemotron-3.5-super-vl-120b-a12b",
};

export function resolveActiveFreeModel(
  p: Exclude<FreeAiProvider, "auto">,
  requestedModel?: string | null
): string {
  const raw = requestedModel?.trim() || "";
  const remapped = raw && RETIRED_FREE_MODELS[raw] ? RETIRED_FREE_MODELS[raw] : raw;
  const candidate = remapped || getDefaultModelForProvider(p);
  if (p === "openrouter" && candidate !== "openrouter/free" && !candidate.endsWith(":free")) {
    return getDefaultModelForProvider("openrouter");
  }
  return candidate;
}

const PROVIDER_FALLBACK_ORDER: Array<
  Exclude<FreeAiProvider, "auto" | "deterministic">
> = ["gemini", "groq", "openrouter", "nvidia_nim", "ollama"];

export async function generateWithFreeBestModel(params: {
  system: string;
  user: string;
  cfg?: FreeAiRuntimeConfig;
  jsonMode?: boolean;
}): Promise<{ ok: boolean; engineUsed: string; text: string; error?: string }> {
  const chosen = params.cfg?.provider || "auto";
  if (chosen === "deterministic") {
    return { ok: false, engineUsed: "bms-blueprint-v1", text: "" };
  }

  // Always start with preferred provider, then fail over automatically across any other configured provider or local Ollama
  const order: Array<Exclude<FreeAiProvider, "auto" | "deterministic">> =
    chosen !== "auto"
      ? [chosen, ...PROVIDER_FALLBACK_ORDER.filter((x) => x !== chosen)]
      : PROVIDER_FALLBACK_ORDER;

  const errorTrail: string[] = [];
  const snap = await detectFreeProvidersSnapshot();

  for (const p of order) {
    if (p === "ollama") {
      if (!snap.ollama.online || isOnCooldown("ollama")) continue;
      const model =
        (chosen === "ollama" && params.cfg?.model) ||
        snap.ollama.installedModels[0] ||
        getDefaultModelForProvider("ollama");
      try {
        const text = await ollamaSemaphore.run(() =>
          callOllamaLocal(
            model,
            params.system,
            params.user,
            Boolean(params.jsonMode),
            150_000
          )
        );
        if (text.length > 40) {
          return { ok: true, engineUsed: `ollama:${model}`, text };
        }
        errorTrail.push(`ollama:${model}: empty output`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Ollama failed";
        errorTrail.push(`ollama: ${msg.slice(0, 90)}`);
        markCooldown("ollama", 25_000);
      }
      continue;
    }

    const key = getKeyForProvider(p, params.cfg);
    if (!key) continue;
    const cooldownKey = `${p}:${key.slice(-6)}`;
    if (isOnCooldown(cooldownKey)) continue;

    const primaryModel = resolveActiveFreeModel(
      p,
      chosen === p ? params.cfg?.model : undefined
    );
    const catModels = FREE_PROVIDER_CATALOG.find((x) => x.id === p)?.models ?? [];
    const candidateModels = Array.from(
      new Set([primaryModel, ...catModels.filter((m) => resolveActiveFreeModel(p, m) === m)])
    ).slice(0, 2);

    let authInvalid = false;
    for (const model of candidateModels) {
      try {
        const sem = getProviderSemaphore(p, key.slice(-8));
        const text = await sem.run(async () => {
          if (p === "gemini") {
            return callGeminiFree(key, model, params.system, params.user);
          }
          if (p === "groq") {
            return callOpenAiCompatible(
              "https://api.groq.com/openai/v1/chat/completions",
              key,
              model,
              params.system,
              params.user
            );
          }
          if (p === "openrouter") {
            return callOpenAiCompatible(
              "https://openrouter.ai/api/v1/chat/completions",
              key,
              model,
              params.system,
              params.user
            );
          }
          return callOpenAiCompatible(
            "https://integrate.api.nvidia.com/v1/chat/completions",
            key,
            model,
            params.system,
            params.user
          );
        });
        if (text.length > 40) {
          return { ok: true, engineUsed: `${p}:${model}`, text };
        }
        errorTrail.push(`${p}:${model}: empty content`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errorTrail.push(`${p}:${model}: ${msg.slice(0, 90)}`);
        if (/API key not valid|Unauthorized|\b401\b|\b403\b/i.test(msg)) {
          markCooldown(cooldownKey, 45_000);
          authInvalid = true;
          break;
        }
      }
    }
    if (!authInvalid) {
      markCooldown(cooldownKey, 20_000);
    }
  }

  return {
    ok: false,
    engineUsed: "bms-blueprint-v1",
    text: "",
    error: errorTrail.join(" | ") || "No free API key configured or Ollama offline",
  };
}

function tryParseJsonBlock<T>(raw: string): T | null {
  if (!raw) return null;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const candidate = fenced ? fenced[1].trim() : raw.trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

export interface FullGenerationInput {
  projectName: string;
  projectDomain: string;
  projectNiche?: string | null;
  projectGuidelines?: string | null;
  projectCompetitors?: string | null;
  title: string;
  targetKeyword: string;
  requirements: ContentRequirements;
  internalLinks: Array<{ url: string; label?: string | null }>;
  authorName: string;
  customChecklist?: Record<string, boolean>;
  aiConfig?: FreeAiRuntimeConfig;
  serpReport?: SerpIntelligenceSummary | null;
  osmData?: OsmGeoDataSummary | null;
  openAlexCitations?: ContentCitation[];
  wikidataSameAs?: string[];
  clusterLinksMarkdown?: string | null;
  siblingCorpus?: Array<{ id: number; title: string; bodyText?: string | null }>;
  onProgress?: (pct: number, step: string) => Promise<void> | void;
}

export async function runFullFreeContentPipeline(input: FullGenerationInput): Promise<{
  title: string;
  bodyText: string;
  wordCount: number;
  seoBundle: ContentSeoBundle;
  engineUsed: string;
}> {
  const req = input.requirements;
  await input.onProgress?.(20, "Analyzing reader intent, geography & E-E-A-T brief");

  const ctx = analyzeTopicContext({
    title: input.title,
    keyword: input.targetKeyword,
    requirements: req,
    projectName: input.projectName,
    projectDomain: input.projectDomain,
    projectNiche: input.projectNiche,
    projectGuidelines: input.projectGuidelines,
    projectCompetitors: input.projectCompetitors,
  });

  const fallback = buildDeterministicArticleDraft({
    projectName: input.projectName,
    projectDomain: input.projectDomain,
    projectNiche: input.projectNiche,
    title: input.title,
    keyword: input.targetKeyword,
    requirements: req,
    internalLinks: input.internalLinks,
    authorName: input.authorName,
    osmData: input.osmData,
  });

  const linksSummary =
    input.internalLinks.length > 0
      ? input.internalLinks
          .slice(0, 6)
          .map((l) => `- ${l.label || "Target"}: ${l.url}`)
          .join("\n")
      : `- Primary Page: ${req.targetUrl}`;

  const factsLines = [
    ...ctx.specialistFacts.normalizedFacts,
    ...(req.customInstructions?.trim() ? [`Raw brief note: ${req.customInstructions.trim()}`] : []),
  ]
    .slice(0, 6)
    .join(" | ");

  const systemMetaPrompt = [
    `You are a domain-accurate subject-matter editor writing exclusively for real readers visiting ${input.projectName} (${input.projectDomain}).`,
    `Audience persona: ${ctx.customerPersona}.`,
    `Geography: ${ctx.geography.displayPlace}.`,
    `Search intent: ${ctx.searchIntent}. YMYL sensitivity: ${ctx.ymylLevel}.`,
    input.projectNiche ? `Industry niche: ${input.projectNiche}.` : "",
    input.projectGuidelines ? `Brand rules: ${input.projectGuidelines}.` : "",
    !ctx.isSeoTopic
      ? `CRITICAL: NEVER output SEO/agency meta topics (forbidden terms: ${ctx.avoidTerms.join(", ")}). Every FAQ and heading must answer real customer/patient questions.`
      : "",
    `Return strict JSON only. Zero preambles.`,
  ]
    .filter(Boolean)
    .join(" ");

  const serp = input.serpReport ?? null;
  const serpSummaryPrompt = serp
    ? `\nSERP Intelligence (${serp.competitorCount} live competitors): Median ${serp.medianWordCount}w | Target Grade ${serp.targetReadingGrade} | Tone "${serp.dominantTone}".
Match table-stakes topics: ${serp.tableStakesTopics.slice(0, 6).join("; ")}.
WIN Information-Gain gaps competitors missed: ${serp.uncontestedGaps.slice(0, 5).join(" | ")}.
Real AEO Questions searched: ${serp.aeoQuestions.slice(0, 4).join(" | ")}.`
    : "";

  const osm = input.osmData ?? null;
  const osmPrompt = osm
    ? `\nOpenStreetMap Hyper-Local Signals (${osm.city || osm.locality || ctx.geography.displayPlace}${osm.zipCode ? ` ${osm.zipCode}` : ""}):
${osm.nearbyNeighborhoods.length ? `- Nearby Neighborhoods: ${osm.nearbyNeighborhoods.join(", ")}` : ""}
${osm.majorRoads.length ? `- Major Highways / Corridors: ${osm.majorRoads.join(", ")}` : ""}
${osm.nearbyLandmarks.length ? `- Landmarks / Hospitals / Colleges: ${osm.nearbyLandmarks.join(", ")}` : ""}
${osm.transitStops.length ? `- Transit Stops: ${osm.transitStops.join(", ")}` : ""}`
    : "";

  const userMetaPrompt = `Target Keyword: "${input.targetKeyword}"
Working Title: "${input.title}"
Article Type: ${req.contentType} (${ctx.blueprint.label})
Structural Goal: ${ctx.blueprint.structuralGoal}
Local Hierarchy (Country -> State -> City -> Locality): ${ctx.geography.hierarchyLabel}
Display Location: ${ctx.geography.displayPlace} (${req.geoTarget}) | Tone: ${req.tone} | Word Floor: ${req.wordFloor}
Reader Use Case: ${ctx.useCaseSummary}
Demography & Local Context: ${ctx.demographyNote}
Verified Provider / Brief Facts: ${factsLines || "None provided - do NOT invent fake addresses, phones, or licenses."}
YMYL Authority Benchmark: ${ctx.authorityReference.title} (${ctx.authorityReference.publisher})${serpSummaryPrompt}${osmPrompt}

MULTI-ENGINE OPTIMIZATION (SINGLE PAGE SERVING ALL):
- SEO: exact keyword + local hierarchy naturally placed.
- AEO (Answer Engine): concise 45-55w tldrAnswer + direct factual 2-sentence FAQs.
- GEO (Generative AI Citation): structured verifiable facts, pricing factors, regulatory authority URL.
- AAO (AI Agent Action): clear booking link, verified hours/payments/price range when given.

Return valid JSON:
{
  "metaTitle": "35-62 char title containing keyword",
  "metaDesc": "120-160 char compelling meta description for a real reader",
  "tldrAnswer": "45-55 word crisp AEO answer capsule for readers & AI Overviews",
  "outlineHeadings": ["6 to 9 H2 headings tailored strictly to ${req.contentType} format and ${ctx.geography.displayPlace}, without Deep Dive clones"],
  "faqs": [{"question": "real customer/patient question mentioning ${ctx.geography.locality || ctx.geography.city || ctx.geography.displayPlace}", "answer": "concise factual 2-sentence AEO answer"}] (6-10 items),
  "keyStats": [{"label": "practical metric/price/check", "value": "realistic fact or verify-with-clinic note", "source": "relevant public authority"}] (4-6 items),
  "citations": [{"title": "${ctx.authorityReference.title}", "publisher": "${ctx.authorityReference.publisher}", "url": "${ctx.authorityReference.url || ""}"}] (2-3 items)
}`;

  const metaRes = await generateWithFreeBestModel({
    system: systemMetaPrompt,
    user: userMetaPrompt,
    cfg: input.aiConfig,
    jsonMode: true,
  });

  const parsedMeta = metaRes.ok
    ? tryParseJsonBlock<{
        metaTitle?: string;
        metaDesc?: string;
        tldrAnswer?: string;
        outlineHeadings?: string[];
        faqs?: ContentFaqItem[];
        keyStats?: ContentKeyStat[];
        citations?: ContentCitation[];
      }>(metaRes.text)
    : null;

  await input.onProgress?.(55, `Drafting ${req.wordFloor}w body (${metaRes.ok ? metaRes.engineUsed : "blueprint"})`);

  const headings =
    parsedMeta?.outlineHeadings && parsedMeta.outlineHeadings.length >= 4
      ? parsedMeta.outlineHeadings.slice(0, 10)
      : ctx.blueprint.requiredH2Guides;

  let bodyRaw = fallback.bodyText;
  let finalEngine = "bms-blueprint-v1";
  let lastAiError = metaRes.error || "";

  if (input.aiConfig?.provider !== "deterministic") {
    const bodySystem = [
      `You are an expert writer serving ${ctx.customerPersona} in ${ctx.geography.displayPlace}.`,
      `Write natural, crisp, genuinely helpful human prose in ${req.tone} tone.`,
      `Address the real reader's problem directly. Use contractions naturally (don't, it's, you'll) and active voice.`,
      `Never invent fake street addresses, phone numbers, license numbers, or insurance contracts not stated in the brief.`,
      !ctx.isSeoTopic
        ? `CRITICAL: NEVER write SEO-agency jargon (${ctx.avoidTerms.join(", ")}). Never add repetitive Deep Dive padding chapters.`
        : "",
      `Never use em-dashes, arrows, emojis, or horizontal rules (---).`,
    ]
      .filter(Boolean)
      .join(" ");

    const bodyUser = `Write a complete Markdown article (start directly with the first ## heading, no # title) for ${input.projectName} (${input.projectDomain}).
Keyword: "${input.targetKeyword}"
Title: "${input.title}"
Article Type Blueprint: ${req.contentType} — ${ctx.blueprint.label}
Format Requirement: ${ctx.blueprint.structuralGoal}
Target Reader: ${ctx.customerPersona}
Full Location Hierarchy (Country -> State -> City -> Locality): ${ctx.geography.hierarchyLabel}
Demography & Location: ${ctx.geography.displayPlace} — ${ctx.demographyNote}
Reader Use Case: ${ctx.useCaseSummary}
YMYL Level: ${ctx.ymylLevel} (include clear verification guidance citing ${ctx.authorityReference.title})
Verified Provider Facts to weave naturally: ${factsLines || "Only refer to facts you can verify from the project page."}
Target Length: write rich, non-repetitive prose (~${Math.min(1300, req.wordFloor)} words for this initial pass; never pad with filler).
Required H2 Headings:
${headings.map((h) => (h.startsWith("## ") ? `- ${h}` : `- ## ${h}`)).join("\n")}

Include:
${req.includeTables ? "- At least 2 structured Markdown comparison tables relevant to a real buyer/patient (plus local service-area coverage when city/locality is set)." : "- Prose & lists without tables."}
- Practical bullet lists and numbered preparation/decision steps.
- At least 2 natural internal links chosen from:\n${linksSummary}
- Exact keyword "${input.targetKeyword}" and local target "${ctx.geography.displayPlace}" naturally in the first 120 words.
- MULTI-ENGINE RULE: Serve Google SEO + Maps (local NAP/corridor), AEO (concise direct Q&A blocks), GEO (structured Markdown tables + verifiable entities/authority sources for ChatGPT/Perplexity/Google AIO), and AAO (unambiguous hours/pricing/booking CTA).${ctx.seasonality.enabled ? `\n- LOCAL SEASONALITY: Highlight ${ctx.seasonality.angleTitle} (${ctx.seasonality.seasonWindow}) — ${ctx.seasonality.readerImpact}` : ""}${ctx.brandRules.bannedTerms.length > 0 ? `\n- HARD BANNED TERMS (NEVER USE): ${ctx.brandRules.bannedTerms.join(", ")}` : ""}${input.clusterLinksMarkdown ? `\n- TOPIC CLUSTER INTERNAL LINKS (weave naturally):\n${input.clusterLinksMarkdown}` : ""}${serp ? `\n- COMPETITOR GAP TARGET: Beat SERP median ${serp.medianWordCount}w with tone matching "${serp.dominantTone}" (Grade ~${serp.targetReadingGrade}), and solve these uncontested gaps: ${serp.uncontestedGaps.slice(0, 4).join(" | ")}` : ""}${osm && (osm.nearbyNeighborhoods.length || osm.majorRoads.length || osm.nearbyLandmarks.length) ? `\n- OPENSTREETMAP LOCALIZATION: Naturally mention nearby communities (${osm.nearbyNeighborhoods.slice(0, 4).join(", ")}) and corridors/landmarks (${[...osm.majorRoads, ...osm.nearbyLandmarks].slice(0, 5).join(", ")}) as real local context.` : ""}
${input.projectCompetitors ? `Differentiate cleanly without praising competitors: ${input.projectCompetitors}` : ""}`;

    const pickWinnerCfg = (engineUsed?: string): FreeAiRuntimeConfig | undefined => {
      if (!engineUsed || !engineUsed.includes(":")) return input.aiConfig;
      const idx = engineUsed.indexOf(":");
      const prov = engineUsed.slice(0, idx) as FreeAiProvider;
      const mod = engineUsed.slice(idx + 1);
      if (!prov || !mod || prov === "deterministic") return input.aiConfig;
      return { ...input.aiConfig, provider: prov, model: mod };
    };

    const bodyRes = await generateWithFreeBestModel({
      system: bodySystem,
      user: bodyUser,
      cfg: metaRes.ok ? pickWinnerCfg(metaRes.engineUsed) : input.aiConfig,
      jsonMode: false,
    });
    if (bodyRes.ok && bodyRes.text.trim().length > 400) {
      bodyRaw = bodyRes.text.trim();
      finalEngine = bodyRes.engineUsed;
      lastAiError = "";

      // Multi-turn LLM expansion when target wordFloor > initial draft (e.g. 2500w-4000w briefs)
      const expandCfg = pickWinnerCfg(bodyRes.engineUsed);
      let passCount = 0;
      while (countWordsClean(bodyRaw) < Math.round(req.wordFloor * 0.85) && passCount < 2) {
        const currentWords = countWordsClean(bodyRaw);
        await input.onProgress?.(68 + passCount * 8, `Expanding article depth (${currentWords}/${req.wordFloor}w via ${bodyRes.engineUsed})`);
        const remaining = req.wordFloor - currentWords;
        const existingHeadings = Array.from(bodyRaw.matchAll(/^##\s+(.+)$/gm)).map((m) => m[1].trim());
        const expandRes = await generateWithFreeBestModel({
          system: bodySystem,
          user: `Continue expanding this "${input.title}" guide (${input.targetKeyword}) for ${ctx.customerPersona} in ${ctx.geography.displayPlace}. Write ${Math.min(1800, Math.max(600, remaining))} additional words using NEW non-repeating ## H2 chapters (patient/buyer scenarios, realistic procedure/service cost ranges, appointment prep, follow-up expectations). Do NOT repeat these existing headings: ${existingHeadings.join(" | ")}. Never add SEO meta advice or conclusion filler.`,
          cfg: expandCfg,
          jsonMode: false,
        });
        if (!expandRes.ok || expandRes.text.trim().length < 200) break;
        bodyRaw = `${bodyRaw}\n\n${expandRes.text.trim()}`;
        passCount += 1;
      }
    } else if (bodyRes.error) {
      lastAiError = bodyRes.error;
    }
  }

  await input.onProgress?.(
    85,
    finalEngine === "bms-blueprint-v1" && req.wordFloor > 1500
      ? "Reader-first draft ready (configure a fast free API key for longer AI prose expansion)"
      : "Running E-E-A-T, Intent & Humanizer Audit"
  );

  const cleanBody = humanizeContentMarkdown(bodyRaw);
  const metaTitle = humanizePlainText(parsedMeta?.metaTitle || fallback.metaTitle).slice(
    0,
    70
  );
  const metaDesc = humanizePlainText(parsedMeta?.metaDesc || fallback.metaDesc).slice(
    0,
    170
  );
  const tldrAnswer = humanizePlainText(
    parsedMeta?.tldrAnswer || fallback.tldrAnswer
  );
  const faqs = req.includeFaqs
    ? (parsedMeta?.faqs && parsedMeta.faqs.length >= 4
        ? parsedMeta.faqs
        : fallback.faqs
      ).map((f) => ({
        question: humanizePlainText(f.question),
        answer: humanizePlainText(f.answer),
      }))
    : [];
  const keyStats =
    parsedMeta?.keyStats && parsedMeta.keyStats.length >= 2
      ? parsedMeta.keyStats
      : fallback.keyStats;
  const citations = [
    ...(parsedMeta?.citations && parsedMeta.citations.length >= 1
      ? parsedMeta.citations
      : fallback.citations),
    ...(input.openAlexCitations ?? []),
  ].slice(0, 5);

  const partialBundle: ContentSeoBundle = {
    metaTitle,
    metaDesc,
    tldrAnswer,
    faqs,
    keyStats,
    citations,
    engineUsed: finalEngine,
    ...(finalEngine === "bms-blueprint-v1" && lastAiError ? { engineError: lastAiError.slice(0, 260) } : {}),
    authorName: input.authorName,
    ...(input.serpReport ? { serpReport: input.serpReport } : {}),
    ...(input.osmData ? { osmData: input.osmData } : {}),
    ...(input.wikidataSameAs?.length ? { wikidataSameAs: input.wikidataSameAs } : {}),
  };

  // Guarantee strict alignment with every brief requirement (wordFloor, tables, links, FAQs, schema, humanizer)
  const fixed = autoFixContentBundle({
    projectName: input.projectName,
    projectDomain: input.projectDomain,
    projectNiche: input.projectNiche,
    projectGuidelines: input.projectGuidelines,
    projectCompetitors: input.projectCompetitors,
    clusterLinksMarkdown: input.clusterLinksMarkdown,
    title: input.title,
    targetKeyword: input.targetKeyword,
    bodyText: cleanBody,
    requirements: req,
    bundle: partialBundle,
    customChecklist: input.customChecklist,
    internalLinks: input.internalLinks,
    authorName: input.authorName,
    fixKey: "all",
    siblingCorpus: input.siblingCorpus,
  });

  await input.onProgress?.(100, "Complete");
  return {
    title: fixed.title,
    bodyText: fixed.bodyText,
    wordCount: fixed.wordCount,
    seoBundle: fixed.seoBundle,
    engineUsed: finalEngine,
  };
}

export type SingleSectionMode =
  | "rewrite"
  | "make_unique"
  | "add_seasonality"
  | "expand"
  | "to_table";

export async function runSingleSectionAiPipeline(input: {
  projectName: string;
  projectDomain: string;
  projectNiche?: string | null;
  projectGuidelines?: string | null;
  projectCompetitors?: string | null;
  title: string;
  targetKeyword: string;
  bodyText: string;
  sectionIndex: number;
  mode: SingleSectionMode;
  customNote?: string;
  requirements: ContentRequirements;
  aiConfig?: FreeAiRuntimeConfig;
}): Promise<{
  nextBody: string;
  sectionHeading: string;
  engineUsed: string;
}> {
  const parsed = parseMarkdownH2Sections(input.bodyText);
  const target = parsed.sections[input.sectionIndex];
  if (!target) {
    throw new Error("Target section not found");
  }
  const req = input.requirements;
  const ctx = analyzeTopicContext({
    title: input.title,
    keyword: input.targetKeyword,
    requirements: req,
    projectName: input.projectName,
    projectDomain: input.projectDomain,
    projectNiche: input.projectNiche,
    projectGuidelines: input.projectGuidelines,
    projectCompetitors: input.projectCompetitors,
  });

  const prevH = parsed.sections[input.sectionIndex - 1]?.heading || "Article Opening";
  const nextH = parsed.sections[input.sectionIndex + 1]?.heading || "Closing Next Steps";

  const modeDirective =
    input.mode === "make_unique"
      ? "Completely rewrite phrasing, examples, and sentence rhythm so zero 5-gram phrases match generic templates or duplicate nearby chapters."
      : input.mode === "add_seasonality"
      ? `Weave current local seasonality for ${ctx.geography.displayPlace}: ${ctx.seasonality.angleTitle} (${ctx.seasonality.seasonWindow}) — ${ctx.seasonality.readerImpact}`
      : input.mode === "expand"
      ? "Double practical depth with specific scenario bullets, cost factors, and reader checklists while keeping zero fluff."
      : input.mode === "to_table"
      ? "Convert key facts in this section into a crisp, scannable Markdown table plus concise 2-sentence explanation."
      : "Improve clarity, reader POV utility, local precision, and natural active voice.";

  const sys = [
    `You are rewriting ONLY ONE H2 section of "${input.title}" for ${input.projectName} (${input.projectDomain}).`,
    `Audience: ${ctx.customerPersona} in ${ctx.geography.hierarchyLabel}. Tone: ${req.tone}.`,
    `Return ONLY that single ## H2 section in clean Markdown (start directly with ## ${target.heading}). Do NOT output other sections, preambles, em-dashes, emojis, or --- lines.`,
    ctx.brandRules.bannedTerms.length > 0
      ? `NEVER use these banned words: ${ctx.brandRules.bannedTerms.join(", ")}.`
      : "",
    !ctx.isSeoTopic
      ? `NEVER mention SEO meta terms (${ctx.avoidTerms.join(", ")}).`
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  const usr = `Article Keyword: "${input.targetKeyword}" | Location: ${ctx.geography.displayPlace}
Preceding Section: ## ${prevH}
Following Section: ## ${nextH}
Verified Brief Facts: ${ctx.specialistFacts.normalizedFacts.join(" | ") || "None provided - do not fabricate addresses or phone numbers."}
Task Mode: ${input.mode} — ${modeDirective}
${input.customNote ? `Editor Note: ${input.customNote}` : ""}

Current Section to Rewrite:
${target.markdown}`;

  let nextSectionMd = "";
  let engineUsed = "bms-blueprint-v1";

  if (input.aiConfig?.provider !== "deterministic") {
    const res = await generateWithFreeBestModel({
      system: sys,
      user: usr,
      cfg: input.aiConfig,
      jsonMode: false,
    });
    if (res.ok && res.text.trim().length > 60) {
      nextSectionMd = humanizeContentMarkdown(res.text.trim());
      engineUsed = res.engineUsed;
    }
  }

  if (!nextSectionMd) {
    const baseContent = target.content.trim();
    if (input.mode === "add_seasonality" && ctx.seasonality.enabled) {
      nextSectionMd = humanizeContentMarkdown(
        `## ${target.heading}\n\n${baseContent}\n\n**${ctx.seasonality.angleTitle} (${ctx.seasonality.seasonWindow}):** ${ctx.seasonality.readerImpact} ${ctx.seasonality.actionTip}`
      );
    } else if (input.mode === "to_table") {
      nextSectionMd = humanizeContentMarkdown(
        `## ${target.heading}\n\n| Key Detail | Local Standard in ${ctx.geography.displayPlace} | Action to Confirm |\n| :--- | :--- | :--- |\n| Scope & Timing | Tailored to ${ctx.customerPersona} | Request itemized written scope upfront |\n| Local Verification | ${ctx.authorityReference.publisher} | Verify active standing via [${ctx.authorityReference.title}](${ctx.authorityReference.url || req.targetUrl}) |\n| Pricing & Coverage | ${req.priceRangeNote || "Itemized fee breakdown"} | ${req.acceptedPayments || "Confirm payment / insurance plan"} |`
      );
    } else if (input.mode === "expand") {
      nextSectionMd = humanizeContentMarkdown(
        `## ${target.heading}\n\n${baseContent}\n\n- **Local Context (${ctx.geography.hierarchyLabel}):** Always verify exact office hours, parking access, and written fee estimates on [${input.projectName}](${req.targetUrl || "/"}) before traveling.\n- **Practical Tip:** Ask directly about ${ctx.useCaseSummary} and post-visit follow-up support.`
      );
    } else {
      nextSectionMd = humanizeContentMarkdown(
        `## ${target.heading}\n\nFor ${ctx.customerPersona.toLowerCase()} in **${ctx.geography.displayPlace}**, confirming verified qualifications and upfront fee scope prevents unwelcome surprises.\n\n${baseContent
          .replace(/\bit is important to\b/gi, "you should")
          .replace(/\butilize\b/gi, "use")}\n\n${ctx.specialistFacts.normalizedFacts.length > 0 ? `- **Verified Brief Notes:** ${ctx.specialistFacts.normalizedFacts.join(" · ")}` : ""}`
      );
    }
  }

  const nextBody = humanizeContentMarkdown(
    replaceMarkdownH2Section(input.bodyText, input.sectionIndex, nextSectionMd)
  );

  return {
    nextBody,
    sectionHeading: target.heading,
    engineUsed,
  };
}

export async function discoverFreeKeywordTopics(params: {
  seedQuery: string;
  geoTarget?: string;
  maxResults?: number;
}): Promise<Array<{ keyword: string; suggestedType: "guide" | "comparison" | "service" | "listicle" | "local" }>> {
  const seed = params.seedQuery.trim();
  if (!seed) return [];
  const gl =
    params.geoTarget === "IN"
      ? "in"
      : params.geoTarget === "UK"
      ? "gb"
      : params.geoTarget === "AU"
      ? "au"
      : "us";

  const prefixes = [seed, `best ${seed}`, `${seed} vs`, `how to ${seed}`, `${seed} cost`];
  const collected = new Set<string>();

  await Promise.all(
    prefixes.map(async (q) => {
      try {
        const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=en&gl=${gl}&q=${encodeURIComponent(
          q
        )}`;
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 3500);
        const res = await fetch(url, { signal: ctrl.signal });
        clearTimeout(t);
        if (!res.ok) return;
        const json = (await res.json()) as unknown[];
        if (Array.isArray(json) && Array.isArray(json[1])) {
          for (const item of json[1]) {
            const s = String(item || "").trim();
            if (s.length >= 4 && s.length <= 140) collected.add(s);
          }
        }
      } catch {
        // Non-fatal fallback
      }
    })
  );

  // Fallback synthetic topic variations if external suggest is unreachable
  if (collected.size === 0) {
    collected.add(`${seed} complete guide`);
    collected.add(`best ${seed} tools and checklist`);
    collected.add(`${seed} pricing and ROI comparison`);
    collected.add(`${seed} step by step workflow`);
  }

  return Array.from(collected)
    .slice(0, params.maxResults ?? 20)
    .map((kw) => {
      const l = kw.toLowerCase();
      const suggestedType = /\b(vs|compare|alternative)\b/.test(l)
        ? "comparison"
        : /\b(best|top\s+\d+|tools)\b/.test(l)
        ? "listicle"
        : /\b(near me|in\s+[a-z]{3,}|city|texas|florida|california|new york|london|delhi|mumbai|sydney|agency|company|clinic|dentist|lawyer|plumber)\b/.test(l)
        ? "local"
        : /\b(pricing|cost|quote|buy|hire|service)\b/.test(l)
        ? "service"
        : "guide";
      return { keyword: kw, suggestedType };
    });
}
