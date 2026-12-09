export type RankingChannelId = "map" | "seo" | "aeo" | "geo" | "aao";

export interface RankingEngineDef {
  id: string;
  label: string;
  shortLabel: string;
  supportsCited: boolean;
}

export interface RankingChannelDef {
  id: RankingChannelId;
  label: string;
  badgeClass: string;
  engines: RankingEngineDef[];
}

export const RANKING_CHANNELS: RankingChannelDef[] = [
  {
    id: "map",
    label: "Map",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
    engines: [
      { id: "google_maps", label: "Google Maps", shortLabel: "Google Maps", supportsCited: false },
      { id: "apple_maps", label: "Apple Maps", shortLabel: "Apple Maps", supportsCited: false },
    ],
  },
  {
    id: "seo",
    label: "SEO",
    badgeClass: "border-blue-200 bg-blue-50 text-blue-700",
    engines: [
      { id: "google", label: "Google", shortLabel: "Google", supportsCited: false },
      { id: "bing", label: "Bing", shortLabel: "Bing", supportsCited: false },
      { id: "duckduckgo", label: "DuckDuckGo", shortLabel: "DDG", supportsCited: false },
      { id: "yahoo", label: "Yahoo", shortLabel: "Yahoo", supportsCited: false },
    ],
  },
  {
    id: "aeo",
    label: "AEO",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
    engines: [
      { id: "google_aio", label: "AI Overview", shortLabel: "AI Overview", supportsCited: true },
      { id: "featured_snippet", label: "Featured Snippet", shortLabel: "Snippet", supportsCited: true },
      { id: "bing_copilot", label: "Bing Copilot", shortLabel: "Copilot", supportsCited: true },
      { id: "voice_assistant", label: "Voice (Siri/Alexa)", shortLabel: "Voice", supportsCited: true },
    ],
  },
  {
    id: "geo",
    label: "GEO",
    badgeClass: "border-violet-200 bg-violet-50 text-violet-700",
    engines: [
      { id: "chatgpt", label: "ChatGPT", shortLabel: "ChatGPT", supportsCited: true },
      { id: "perplexity", label: "Perplexity", shortLabel: "Perplexity", supportsCited: true },
      { id: "gemini", label: "Gemini", shortLabel: "Gemini", supportsCited: true },
      { id: "claude", label: "Claude", shortLabel: "Claude", supportsCited: true },
      { id: "grok", label: "Grok", shortLabel: "Grok", supportsCited: true },
      { id: "meta_ai", label: "Meta AI", shortLabel: "Meta AI", supportsCited: true },
    ],
  },
  {
    id: "aao",
    label: "AAO",
    badgeClass: "border-rose-200 bg-rose-50 text-rose-700",
    engines: [
      { id: "chatgpt_operator", label: "ChatGPT Operator", shortLabel: "Operator", supportsCited: true },
      { id: "perplexity_action", label: "Perplexity Action", shortLabel: "PPLX Act", supportsCited: true },
      { id: "gemini_action", label: "Gemini Action", shortLabel: "Gemini Act", supportsCited: true },
      { id: "claude_agent", label: "Claude Agent", shortLabel: "Claude Act", supportsCited: true },
      { id: "siri_apple", label: "Apple Intelligence", shortLabel: "Apple AI", supportsCited: true },
      { id: "alexa_plus", label: "Alexa+", shortLabel: "Alexa+", supportsCited: true },
    ],
  },
];

export const CHANNEL_MAP = new Map<RankingChannelId, RankingChannelDef>(
  RANKING_CHANNELS.map((c) => [c.id, c])
);

export function isValidChannelEngine(channel: string, engine: string): boolean {
  const def = CHANNEL_MAP.get(channel as RankingChannelId);
  if (!def) return false;
  return def.engines.some((e) => e.id === engine);
}

export function getEngineLabel(channel: RankingChannelId, engineId: string): string {
  const def = CHANNEL_MAP.get(channel);
  const found = def?.engines.find((e) => e.id === engineId);
  return found ? found.label : engineId;
}

export interface RankSlotLike {
  channel: string;
  engine: string;
  currentPos: number | null;
  previousPos: number | null;
  bestPos: number | null;
  cited: boolean;
}

export interface ChannelRollup {
  bestPos: number | null;
  citedCount: number;
  trackedCount: number;
  droppedCount: number;
}

export function computeChannelRollups(
  slots: RankSlotLike[]
): Record<RankingChannelId, ChannelRollup> {
  const out: Record<RankingChannelId, ChannelRollup> = {
    map: { bestPos: null, citedCount: 0, trackedCount: 0, droppedCount: 0 },
    seo: { bestPos: null, citedCount: 0, trackedCount: 0, droppedCount: 0 },
    aeo: { bestPos: null, citedCount: 0, trackedCount: 0, droppedCount: 0 },
    geo: { bestPos: null, citedCount: 0, trackedCount: 0, droppedCount: 0 },
    aao: { bestPos: null, citedCount: 0, trackedCount: 0, droppedCount: 0 },
  };

  for (const s of slots) {
    const ch = s.channel as RankingChannelId;
    const bucket = out[ch];
    if (!bucket) continue;
    if (s.currentPos !== null || s.cited) {
      bucket.trackedCount += 1;
    }
    if (s.currentPos !== null) {
      bucket.bestPos =
        bucket.bestPos === null ? s.currentPos : Math.min(bucket.bestPos, s.currentPos);
    }
    if (s.cited) {
      bucket.citedCount += 1;
    }
    if (
      s.currentPos !== null &&
      s.previousPos !== null &&
      s.currentPos > s.previousPos
    ) {
      bucket.droppedCount += 1;
    }
  }

  return out;
}

export function computeNextRankTransition(
  existing: {
    currentPos: number | null;
    previousPos: number | null;
    bestPos: number | null;
    cited: boolean;
  } | null,
  input: {
    currentPos?: number | null;
    cited?: boolean;
  }
): {
  currentPos: number | null;
  previousPos: number | null;
  bestPos: number | null;
  cited: boolean;
} {
  const curPos = existing?.currentPos ?? null;
  const nextPos = input.currentPos !== undefined ? input.currentPos : curPos;
  const nextPrev =
    input.currentPos !== undefined && curPos !== null && nextPos !== curPos
      ? curPos
      : existing?.previousPos ?? null;
  const nextBest =
    nextPos !== null
      ? existing?.bestPos !== null && existing?.bestPos !== undefined
        ? Math.min(existing.bestPos, nextPos)
        : nextPos
      : existing?.bestPos ?? null;
  const nextCited =
    input.cited !== undefined ? input.cited : existing?.cited ?? false;

  return {
    currentPos: nextPos,
    previousPos: nextPrev,
    bestPos: nextBest,
    cited: nextCited,
  };
}
