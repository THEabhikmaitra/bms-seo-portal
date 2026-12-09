import { z } from "zod";

export type VoiceAction = "paste" | "add" | "paste_and_add";

export interface VoiceCommandMap {
  paste: string[];
  add: string[];
  pasteAndAdd: string[];
}

export interface VoiceSettings {
  enabled: boolean;
  wakeWordEnabled: boolean;
  wakeWords: string[];
  language: string;
  commands: VoiceCommandMap;
}

export const VOICE_LANGUAGES = [
  { value: "en-IN", label: "English (India)" },
  { value: "en-US", label: "English (US)" },
  { value: "en-GB", label: "English (UK)" },
  { value: "en-AU", label: "English (AU)" },
] as const;

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  enabled: false,
  wakeWordEnabled: true,
  wakeWords: ["bms", "hey bms", "ok bms", "hey link"],
  language: "en-IN",
  commands: {
    paste: ["paste", "past", "pest", "paced", "best", "post", "pace", "paste link"],
    add: ["add", "enter", "submit", "insert", "save", "ad", "ed", "done"],
    pasteAndAdd: [
      "paste and add",
      "past and add",
      "pest and add",
      "paste add",
      "past add",
      "pest add",
      "paste enter",
      "past enter",
      "paste submit",
      "paste and submit",
      "past and submit",
      "paste insert",
      "past insert",
      "paste save",
      "pace and add",
      "best and add",
    ],
  },
};

const phraseArraySchema = z
  .array(z.string().trim().min(1).max(60))
  .max(40);

export const voiceSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  wakeWordEnabled: z.boolean().default(true),
  wakeWords: phraseArraySchema.default(DEFAULT_VOICE_SETTINGS.wakeWords),
  language: z.string().trim().min(2).max(16).default("en-IN"),
  commands: z.object({
    paste: phraseArraySchema.default(DEFAULT_VOICE_SETTINGS.commands.paste),
    add: phraseArraySchema.default(DEFAULT_VOICE_SETTINGS.commands.add),
    pasteAndAdd: phraseArraySchema.default(
      DEFAULT_VOICE_SETTINGS.commands.pasteAndAdd
    ),
  }),
});

export function normalizeVoiceText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[+&]/g, " and ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizePhraseList(items: unknown, fallback: string[]): string[] {
  if (!Array.isArray(items)) return [...fallback];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    if (typeof raw !== "string") continue;
    const norm = normalizeVoiceText(raw);
    if (!norm || norm.length > 60 || seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
    if (out.length >= 40) break;
  }
  return out;
}

export function sanitizeVoiceSettings(raw: unknown): VoiceSettings {
  if (!raw || typeof raw !== "object") {
    return structuredClone(DEFAULT_VOICE_SETTINGS);
  }
  const obj = raw as Record<string, unknown>;
  const cmds =
    obj.commands && typeof obj.commands === "object"
      ? (obj.commands as Record<string, unknown>)
      : {};

  const wakeWords = sanitizePhraseList(
    obj.wakeWords,
    DEFAULT_VOICE_SETTINGS.wakeWords
  );
  const paste = sanitizePhraseList(
    cmds.paste,
    DEFAULT_VOICE_SETTINGS.commands.paste
  );
  const add = sanitizePhraseList(cmds.add, DEFAULT_VOICE_SETTINGS.commands.add);
  const pasteAndAdd = sanitizePhraseList(
    cmds.pasteAndAdd,
    DEFAULT_VOICE_SETTINGS.commands.pasteAndAdd
  );

  const lang =
    typeof obj.language === "string" && /^[a-z]{2}(-[A-Z]{2})?$/i.test(obj.language.trim())
      ? obj.language.trim()
      : DEFAULT_VOICE_SETTINGS.language;

  return {
    enabled: Boolean(obj.enabled),
    wakeWordEnabled:
      typeof obj.wakeWordEnabled === "boolean"
        ? obj.wakeWordEnabled
        : DEFAULT_VOICE_SETTINGS.wakeWordEnabled,
    wakeWords:
      wakeWords.length > 0 ? wakeWords : [...DEFAULT_VOICE_SETTINGS.wakeWords],
    language: lang,
    commands: {
      paste,
      add,
      pasteAndAdd,
    },
  };
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;

  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      edits += 1;
      if (edits > 1) return false;
      if (la > lb) i += 1;
      else if (lb > la) j += 1;
      else {
        i += 1;
        j += 1;
      }
    }
  }
  if (i < la || j < lb) edits += 1;
  return edits <= 1;
}

function phraseContains(candidate: string, phrase: string): boolean {
  if (!candidate || !phrase) return false;
  if (candidate === phrase) return true;
  if (candidate.startsWith(`${phrase} `)) return true;
  if (candidate.endsWith(` ${phrase}`)) return true;
  if (candidate.includes(` ${phrase} `)) return true;
  return false;
}

function matchCandidateCommand(
  candidate: string,
  commands: VoiceCommandMap
): { action: VoiceAction; matchedPhrase: string } | null {
  const orderedGroups: Array<{ action: VoiceAction; phrases: string[] }> = [
    { action: "paste_and_add", phrases: commands.pasteAndAdd },
    { action: "paste", phrases: commands.paste },
    { action: "add", phrases: commands.add },
  ];

  // Pass 1: exact normalized match across groups (paste_and_add first)
  for (const grp of orderedGroups) {
    const sorted = [...grp.phrases]
      .map(normalizeVoiceText)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    for (const phrase of sorted) {
      if (candidate === phrase) {
        return { action: grp.action, matchedPhrase: phrase };
      }
    }
  }

  // Pass 2: word-boundary containment (longest phrase first so "paste and add" beats "paste")
  const allContainMatches: Array<{
    action: VoiceAction;
    phrase: string;
    priority: number;
  }> = [];
  orderedGroups.forEach((grp, idx) => {
    for (const rawPhrase of grp.phrases) {
      const phrase = normalizeVoiceText(rawPhrase);
      if (!phrase) continue;
      if (phraseContains(candidate, phrase)) {
        allContainMatches.push({
          action: grp.action,
          phrase,
          priority: idx,
        });
      }
    }
  });
  if (allContainMatches.length > 0) {
    allContainMatches.sort((a, b) => {
      if (b.phrase.length !== a.phrase.length) {
        return b.phrase.length - a.phrase.length;
      }
      return a.priority - b.priority;
    });
    return {
      action: allContainMatches[0].action,
      matchedPhrase: allContainMatches[0].phrase,
    };
  }

  // Pass 3: single-character accent tolerance for >= 4-char single-word commands
  const words = candidate.split(" ").filter(Boolean);
  if (words.length <= 2) {
    for (const grp of orderedGroups) {
      for (const rawPhrase of grp.phrases) {
        const phrase = normalizeVoiceText(rawPhrase);
        if (!phrase || phrase.includes(" ") || phrase.length < 4) continue;
        for (const w of words) {
          if (w.length >= 4 && editDistanceAtMostOne(w, phrase)) {
            return { action: grp.action, matchedPhrase: phrase };
          }
        }
      }
    }
  }

  return null;
}

function stripWakePrefix(
  normalized: string,
  wakeWords: string[]
): { wakeWord: string; remainder: string } | null {
  const sorted = [...wakeWords]
    .map(normalizeVoiceText)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  for (const w of sorted) {
    if (normalized === w) {
      return { wakeWord: w, remainder: "" };
    }
    if (normalized.startsWith(`${w} `)) {
      return {
        wakeWord: w,
        remainder: normalized.slice(w.length).trim(),
      };
    }
    const idx = normalized.indexOf(` ${w} `);
    if (idx !== -1) {
      return {
        wakeWord: w,
        remainder: normalized.slice(idx + w.length + 2).trim(),
      };
    }
    if (normalized.endsWith(` ${w}`)) {
      return { wakeWord: w, remainder: "" };
    }
  }
  return null;
}

export type VoiceMatchResult =
  | {
      kind: "action";
      action: VoiceAction;
      matchedPhrase: string;
      wakeWordUsed: string | null;
      raw: string;
    }
  | {
      kind: "armed";
      wakeWord: string;
      raw: string;
    }
  | {
      kind: "none";
      normalized: string;
    };

export function matchVoiceTranscript(
  transcripts: string | string[],
  settings: VoiceSettings,
  options?: { armed?: boolean }
): VoiceMatchResult {
  const list = Array.isArray(transcripts) ? transcripts : [transcripts];
  let firstNormalized = "";
  let pendingArm: { wakeWord: string; raw: string } | null = null;

  for (const raw of list) {
    const norm = normalizeVoiceText(raw);
    if (!firstNormalized) firstNormalized = norm;
    if (!norm) continue;

    if (!settings.wakeWordEnabled) {
      const hit = matchCandidateCommand(norm, settings.commands);
      if (hit) {
        return {
          kind: "action",
          action: hit.action,
          matchedPhrase: hit.matchedPhrase,
          wakeWordUsed: null,
          raw,
        };
      }
      continue;
    }

    const wake = stripWakePrefix(norm, settings.wakeWords);
    if (wake) {
      if (wake.remainder) {
        const hit = matchCandidateCommand(wake.remainder, settings.commands);
        if (hit) {
          return {
            kind: "action",
            action: hit.action,
            matchedPhrase: hit.matchedPhrase,
            wakeWordUsed: wake.wakeWord,
            raw,
          };
        }
      } else if (!pendingArm) {
        pendingArm = { wakeWord: wake.wakeWord, raw };
      }
    } else if (options?.armed) {
      const hit = matchCandidateCommand(norm, settings.commands);
      if (hit) {
        return {
          kind: "action",
          action: hit.action,
          matchedPhrase: hit.matchedPhrase,
          wakeWordUsed: null,
          raw,
        };
      }
    }
  }

  if (pendingArm) {
    return {
      kind: "armed",
      wakeWord: pendingArm.wakeWord,
      raw: pendingArm.raw,
    };
  }

  return { kind: "none", normalized: firstNormalized };
}
