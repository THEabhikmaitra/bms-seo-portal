"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, Mic, MicOff, Plus, RotateCcw, Save, X } from "lucide-react";
import {
  DEFAULT_VOICE_SETTINGS,
  normalizeVoiceText,
  sanitizeVoiceSettings,
  VOICE_LANGUAGES,
  type VoiceSettings,
} from "@/lib/voice-commands";
import {
  type BrowserSpeechRecognition,
  extractTranscriptAlternatives,
  getSpeechRecognitionCtor,
} from "@/lib/voice-browser";
import { ModalDialog } from "./ModalDialog";

interface VoiceSettingsModalProps {
  open: boolean;
  initialSettings: VoiceSettings;
  onClose: () => void;
  onSave: (next: VoiceSettings) => Promise<void>;
}

type PhraseBucketKey = "wakeWords" | "paste" | "add" | "pasteAndAdd";

function PhraseChipGroup({
  title,
  hint,
  phrases,
  placeholder,
  disabled,
  onAdd,
  onRemove,
}: {
  title: string;
  hint: string;
  phrases: string[];
  placeholder: string;
  disabled?: boolean;
  onAdd: (phrase: string) => void;
  onRemove: (phrase: string) => void;
}) {
  const [draft, setDraft] = useState("");

  function commitDraft() {
    const clean = normalizeVoiceText(draft);
    if (!clean) return;
    onAdd(clean);
    setDraft("");
  }

  return (
    <div
      className={`rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 ${
        disabled ? "opacity-55" : ""
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-900">{title}</span>
        <span className="text-[11px] text-slate-500">{hint}</span>
      </div>

      <div className="mb-2 flex flex-wrap gap-1">
        {phrases.map((phrase) => (
          <span
            key={phrase}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
          >
            <span>{phrase}</span>
            <button
              type="button"
              onClick={() => onRemove(phrase)}
              aria-label={`Remove ${phrase}`}
              className="text-slate-400 hover:text-rose-600"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </span>
        ))}
        {phrases.length === 0 && (
          <span className="text-[11px] text-slate-400">None</span>
        )}
      </div>

      <div className="flex items-center gap-1">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitDraft();
            }
          }}
          placeholder={placeholder}
          className="h-7 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900 outline-none focus:border-blue-600"
        />
        <button
          type="button"
          onClick={commitDraft}
          aria-label={`Add to ${title}`}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add
        </button>
      </div>
    </div>
  );
}

export function VoiceSettingsModal({
  open,
  initialSettings,
  onClose,
  onSave,
}: VoiceSettingsModalProps) {
  const [draft, setDraft] = useState<VoiceSettings>(() =>
    sanitizeVoiceSettings(initialSettings)
  );
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [heardText, setHeardText] = useState<string>("");
  const [testError, setTestError] = useState<string | null>(null);
  const testRecRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(sanitizeVoiceSettings(initialSettings));
      setHeardText("");
      setTestError(null);
    } else {
      stopTestMic();
    }
  }, [open, initialSettings]);

  useEffect(() => {
    return () => {
      stopTestMic();
    };
  }, []);

  function stopTestMic() {
    try {
      testRecRef.current?.abort();
    } catch {
      // Ignore abort errors
    }
    testRecRef.current = null;
    setTesting(false);
  }

  function startTestMic() {
    if (testing) {
      stopTestMic();
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setTestError("Speech recognition unavailable");
      return;
    }
    setTestError(null);
    setHeardText("");

    try {
      const rec = new Ctor();
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      rec.lang = draft.language;
      rec.onresult = (ev) => {
        const latest = ev.results[ev.results.length - 1];
        if (!latest) return;
        const alts = extractTranscriptAlternatives(latest);
        const norm = normalizeVoiceText(alts[0] || "");
        if (norm) setHeardText(norm);
      };
      rec.onerror = (ev) => {
        setTestError(
          ev.error === "not-allowed"
            ? "Allow mic permission in browser"
            : `Mic: ${ev.error}`
        );
        setTesting(false);
      };
      rec.onend = () => {
        setTesting(false);
        testRecRef.current = null;
      };
      testRecRef.current = rec;
      setTesting(true);
      rec.start();
    } catch {
      setTestError("Could not start microphone test");
      setTesting(false);
    }
  }

  function addPhrase(bucket: PhraseBucketKey, rawPhrase: string) {
    const clean = normalizeVoiceText(rawPhrase);
    if (!clean) return;
    setDraft((prev) => {
      if (bucket === "wakeWords") {
        if (prev.wakeWords.includes(clean)) return prev;
        return { ...prev, wakeWords: [...prev.wakeWords, clean] };
      }
      const list = prev.commands[bucket];
      if (list.includes(clean)) return prev;
      return {
        ...prev,
        commands: {
          ...prev.commands,
          [bucket]: [...list, clean],
        },
      };
    });
  }

  function removePhrase(bucket: PhraseBucketKey, phrase: string) {
    setDraft((prev) => {
      if (bucket === "wakeWords") {
        const next = prev.wakeWords.filter((p) => p !== phrase);
        return {
          ...prev,
          wakeWords: next.length > 0 ? next : prev.wakeWords,
        };
      }
      return {
        ...prev,
        commands: {
          ...prev.commands,
          [bucket]: prev.commands[bucket].filter((p) => p !== phrase),
        },
      };
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    stopTestMic();
    setSaving(true);
    try {
      await onSave(sanitizeVoiceSettings(draft));
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        stopTestMic();
        onClose();
      }}
      title="Voice Commands"
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                }
                className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Voice Active
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={draft.wakeWordEnabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    wakeWordEnabled: e.target.checked,
                  }))
                }
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              Require Wake Word
            </label>
          </div>

          <select
            aria-label="Voice Language"
            value={draft.language}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, language: e.target.value }))
            }
            className="h-7 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-600"
          >
            {VOICE_LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </div>

        {/* Live Hear Test */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={startTestMic}
              className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold ${
                testing
                  ? "bg-rose-600 text-white"
                  : "border border-slate-200 bg-slate-900 text-white hover:bg-slate-800"
              }`}
            >
              {testing ? (
                <>
                  <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                  Stop
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  Test Hear
                </>
              )}
            </button>
            <span className="truncate text-xs text-slate-600">
              {testError ? (
                <span className="text-rose-600">{testError}</span>
              ) : heardText ? (
                <strong className="text-slate-900">{heardText}</strong>
              ) : testing ? (
                "Speak now..."
              ) : (
                "Say a phrase to capture your pronunciation"
              )}
            </span>
          </div>

          {heardText && (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => addPhrase("wakeWords", heardText)}
                className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                + Wake
              </button>
              <button
                type="button"
                onClick={() => addPhrase("paste", heardText)}
                className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 hover:bg-blue-100"
              >
                + Paste
              </button>
              <button
                type="button"
                onClick={() => addPhrase("add", heardText)}
                className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                + Add
              </button>
              <button
                type="button"
                onClick={() => addPhrase("pasteAndAdd", heardText)}
                className="rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 hover:bg-violet-100"
              >
                + Both
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <PhraseChipGroup
            title="Wake Words"
            hint={draft.wakeWordEnabled ? 'Say before command or pause' : "Off"}
            phrases={draft.wakeWords}
            placeholder="bms, hey link..."
            disabled={!draft.wakeWordEnabled}
            onAdd={(p) => addPhrase("wakeWords", p)}
            onRemove={(p) => removePhrase("wakeWords", p)}
          />
          <PhraseChipGroup
            title="Paste"
            hint="Clipboard → URL box"
            phrases={draft.commands.paste}
            placeholder="paste, past, pest..."
            onAdd={(p) => addPhrase("paste", p)}
            onRemove={(p) => removePhrase("paste", p)}
          />
          <PhraseChipGroup
            title="Add"
            hint="Submit URL box"
            phrases={draft.commands.add}
            placeholder="add, enter, submit..."
            onAdd={(p) => addPhrase("add", p)}
            onRemove={(p) => removePhrase("add", p)}
          />
          <PhraseChipGroup
            title="Paste + Add"
            hint="Paste → Auto-Type → Add"
            phrases={draft.commands.pasteAndAdd}
            placeholder="paste and add, past add..."
            onAdd={(p) => addPhrase("pasteAndAdd", p)}
            onRemove={(p) => removePhrase("pasteAndAdd", p)}
          />
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
          <button
            type="button"
            onClick={() =>
              setDraft((prev) => ({
                ...DEFAULT_VOICE_SETTINGS,
                enabled: prev.enabled,
                language: prev.language,
              }))
            }
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                stopTestMic();
                onClose();
              }}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Save
            </button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
