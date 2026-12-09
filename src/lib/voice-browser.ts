import type { VoiceAction } from "./voice-commands";

export interface BrowserSpeechAlternative {
  transcript: string;
  confidence: number;
}

export interface BrowserSpeechResult {
  readonly isFinal: boolean;
  readonly length: number;
  item(index: number): BrowserSpeechAlternative;
  [index: number]: BrowserSpeechAlternative;
}

export interface BrowserSpeechResultList {
  readonly length: number;
  item(index: number): BrowserSpeechResult;
  [index: number]: BrowserSpeechResult;
}

export interface BrowserSpeechEvent extends Event {
  readonly resultIndex: number;
  readonly results: BrowserSpeechResultList;
}

export interface BrowserSpeechErrorEvent extends Event {
  readonly error: string;
  readonly message?: string;
}

export interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: ((ev: Event) => void) | null;
  onresult: ((ev: BrowserSpeechEvent) => void) | null;
  onerror: ((ev: BrowserSpeechErrorEvent) => void) | null;
  onend: ((ev: Event) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognition;

export const VOICE_ACTION_EVENT = "bms:voice-action";

export interface VoiceActionDetail {
  action: VoiceAction;
}

export function dispatchVoiceAction(action: VoiceAction): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<VoiceActionDetail>(VOICE_ACTION_EVENT, {
      detail: { action },
    })
  );
}

export function getSpeechRecognitionCtor(): BrowserSpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: BrowserSpeechRecognitionCtor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export type MicAvailabilityState =
  | "ready"
  | "needs_https"
  | "no_mic"
  | "unsupported";

export async function detectMicrophoneState(): Promise<MicAvailabilityState> {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return "unsupported";
  }
  if (!window.isSecureContext) {
    return "needs_https";
  }
  if (!getSpeechRecognitionCtor()) {
    return "unsupported";
  }
  if (!navigator.mediaDevices?.enumerateDevices) {
    return "ready";
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    if (devices.some((d) => d.kind === "audioinput")) return "ready";
    // Before permission grant some browsers return empty device list even when a mic exists
    if (devices.length === 0) return "ready";
    return "no_mic";
  } catch {
    return "ready";
  }
}

export async function detectDeviceHasMicrophone(): Promise<boolean> {
  return (await detectMicrophoneState()) === "ready";
}

export function extractTranscriptAlternatives(
  result: BrowserSpeechResult
): string[] {
  const out: string[] = [];
  for (let i = 0; i < result.length; i += 1) {
    const alt = result[i] ?? result.item?.(i);
    if (alt?.transcript) out.push(alt.transcript);
  }
  return out;
}
