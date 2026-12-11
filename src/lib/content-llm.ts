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
} from "./content-engine";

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
    defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
    models: [
      "meta-llama/llama-3.3-70b-instruct:free",
      "qwen/qwen-2.5-72b-instruct:free",
      "mistralai/mistral-small-3.1-24b-instruct:free",
      "google/gemma-3-27b-it:free",
    ],
    keyUrl: "https://openrouter.ai/keys",
  },
  {
    id: "nvidia_nim",
    label: "NVIDIA NIM Free Credits",
    costNote: "Free Developer API",
    defaultModel: "meta/llama-3.3-70b-instruct",
    models: ["meta/llama-3.3-70b-instruct", "qwen/qwen2.5-72b-instruct"],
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
          entry.timer.unref?.();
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

const ollamaSemaphore = new AsyncConcurrencySemaphore(2, 60, 25_000);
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
  timeoutMs = 75_000
): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.5,
        max_tokens: 4096,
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
  timeoutMs = 45_000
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
        keep_alive: "10m",
        ...(jsonMode ? { format: "json" } : {}),
        options: { temperature: 0.5, num_ctx: 4096, num_predict: jsonMode ? 900 : 2200 },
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

  const order: Array<Exclude<FreeAiProvider, "auto" | "deterministic">> =
    chosen !== "auto"
      ? [chosen]
      : ["gemini", "groq", "openrouter", "nvidia_nim", "ollama"];

  let lastError = "No free model available";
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
          callOllamaLocal(model, params.system, params.user, Boolean(params.jsonMode))
        );
        if (text.length > 40) {
          return { ok: true, engineUsed: `ollama:${model}`, text };
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Ollama failed";
        markCooldown("ollama", 45_000);
      }
      continue;
    }

    const key = getKeyForProvider(p, params.cfg);
    if (!key) continue;
    const cooldownKey = `${p}:${key.slice(-6)}`;
    if (chosen === "auto" && isOnCooldown(cooldownKey)) continue;

    // Force OpenRouter free-only guarantee even if custom model typed
    let model = (chosen === p && params.cfg?.model?.trim()) || getDefaultModelForProvider(p);
    if (p === "openrouter" && !model.endsWith(":free")) {
      model = "meta-llama/llama-3.3-70b-instruct:free";
    }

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
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (/\b429\b|rate|quota|timeout/i.test(lastError)) {
        markCooldown(cooldownKey, 35_000);
      }
    }
  }

  return { ok: false, engineUsed: "bms-blueprint-v1", text: "", error: lastError };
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
  await input.onProgress?.(20, "Building SEO brief & structure");

  const fallback = buildDeterministicArticleDraft({
    projectName: input.projectName,
    projectDomain: input.projectDomain,
    projectNiche: input.projectNiche,
    title: input.title,
    keyword: input.targetKeyword,
    requirements: req,
    internalLinks: input.internalLinks,
    authorName: input.authorName,
  });

  const linksSummary =
    input.internalLinks.length > 0
      ? input.internalLinks
          .slice(0, 6)
          .map((l) => `- ${l.label || "Target"}: ${l.url}`)
          .join("\n")
      : `- Primary Page: ${req.targetUrl}`;

  const systemMetaPrompt = [
    `You are a senior SEO editorial strategist writing exclusively for ${input.projectName} (${input.projectDomain}).`,
    input.projectNiche ? `Industry niche: ${input.projectNiche}.` : "",
    input.projectGuidelines ? `Brand rules: ${input.projectGuidelines}.` : "",
    `Return strict JSON only. Zero preambles.`,
  ]
    .filter(Boolean)
    .join(" ");

  const userMetaPrompt = `Target Keyword: "${input.targetKeyword}"
Working Title: "${input.title}"
Content Format: ${req.contentType} | Geo: ${req.geoTarget} | Tone: ${req.tone} | Word Floor: ${req.wordFloor}
Custom Requirements: ${req.customInstructions || "Standard complete SEO guide"}

Return valid JSON:
{
  "metaTitle": "35-62 char title containing keyword",
  "metaDesc": "120-160 char compelling meta description",
  "tldrAnswer": "45-70 word direct answer snippet",
  "outlineHeadings": ["6 to 9 specific H2 headings without numbers"],
  "faqs": [{"question": "...", "answer": "concise factual 2-sentence answer"}] (8-10 items),
  "keyStats": [{"label": "...", "value": "...", "source": "..."}] (4-6 items),
  "citations": [{"title": "...", "publisher": "...", "url": ""}] (2-3 items)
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
      : [
          `What ${input.targetKeyword} Solves`,
          `Core Criteria & Comparison`,
          `Step-by-Step Implementation`,
          `Mistakes to Avoid`,
          `Checklist & Next Steps`,
        ];

  let bodyRaw = fallback.bodyText;
  let finalEngine = metaRes.ok ? metaRes.engineUsed : "bms-blueprint-v1";

  if (input.aiConfig?.provider !== "deterministic") {
    const bodySystem = [
      `You are an expert ${input.projectNiche || input.projectName} writer.`,
      `Write natural, crisp human prose in ${req.tone} tone targeting ${req.geoTarget}.`,
      `Never use em-dashes, arrows, emojis, HR lines (---), or robotic AI filler.`,
      `Use contractions naturally (don't, it's, you'll) and active voice.`,
    ].join(" ");

    const bodyUser = `Write a complete Markdown article (start directly with the first ## heading, no # title) for ${input.projectName} (${input.projectDomain}).
Keyword: "${input.targetKeyword}"
Title: "${input.title}"
Content Type: ${req.contentType}
Target Length: at least ${req.wordFloor} words.
Required H2 Headings:
${headings.map((h) => `- ## ${h}`).join("\n")}

Include:
${req.includeTables ? "- At least 2 structured Markdown comparison tables." : "- Prose & lists without tables."}
- Practical bullet lists and numbered action steps.
- At least 2 natural internal links chosen from:\n${linksSummary}
- Exact keyword "${input.targetKeyword}" naturally in the first 120 words.
${input.projectCompetitors ? `Differentiate cleanly without praising competitors: ${input.projectCompetitors}` : ""}
${req.customInstructions ? `Extra instructions: ${req.customInstructions}` : ""}`;

    const bodyRes = await generateWithFreeBestModel({
      system: bodySystem,
      user: bodyUser,
      cfg: input.aiConfig,
      jsonMode: false,
    });
    if (bodyRes.ok && bodyRes.text.trim().length > 400) {
      bodyRaw = bodyRes.text.trim();
      finalEngine = bodyRes.engineUsed;

      // Multi-turn LLM expansion when target wordFloor > initial draft (e.g. 2500w-4000w briefs)
      let passCount = 0;
      while (countWordsClean(bodyRaw) < Math.round(req.wordFloor * 0.85) && passCount < 2) {
        const remaining = req.wordFloor - countWordsClean(bodyRaw);
        const expandRes = await generateWithFreeBestModel({
          system: bodySystem,
          user: `Continue expanding this "${input.title}" article (${input.targetKeyword}) for ${input.projectName}. Write ${Math.min(1800, Math.max(600, remaining))} additional words using NEW non-repeating ## H2 chapters (scenarios, cost breakdown, common pitfalls, regional criteria, Q&A guidance). Do NOT repeat earlier headings or add conclusion filler.`,
          cfg: input.aiConfig,
          jsonMode: false,
        });
        if (!expandRes.ok || expandRes.text.trim().length < 200) break;
        bodyRaw = `${bodyRaw}\n\n${expandRes.text.trim()}`;
        passCount += 1;
      }
    }
  }

  await input.onProgress?.(85, "Running Humanizer & Checklist Alignment");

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
  const citations =
    parsedMeta?.citations && parsedMeta.citations.length >= 1
      ? parsedMeta.citations
      : fallback.citations;

  const partialBundle: ContentSeoBundle = {
    metaTitle,
    metaDesc,
    tldrAnswer,
    faqs,
    keyStats,
    citations,
    engineUsed: finalEngine,
    authorName: input.authorName,
  };

  // Guarantee strict alignment with every brief requirement (wordFloor, tables, links, FAQs, schema, humanizer)
  const fixed = autoFixContentBundle({
    projectName: input.projectName,
    projectDomain: input.projectDomain,
    projectNiche: input.projectNiche,
    title: input.title,
    targetKeyword: input.targetKeyword,
    bodyText: cleanBody,
    requirements: req,
    bundle: partialBundle,
    customChecklist: input.customChecklist,
    internalLinks: input.internalLinks,
    authorName: input.authorName,
    fixKey: "all",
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
