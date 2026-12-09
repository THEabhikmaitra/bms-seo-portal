import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_VOICE_SETTINGS,
  matchVoiceTranscript,
  normalizeVoiceText,
  sanitizeVoiceSettings,
} from "./voice-commands";

test("normalizeVoiceText normalizes punctuation, symbols, and case", () => {
  assert.equal(normalizeVoiceText("BMS, Paste + Add!"), "bms paste and add");
  assert.equal(normalizeVoiceText("Hey Link: past & submit"), "hey link past and submit");
});

test("matchVoiceTranscript executes wake-word + command in one phrase and handles variants", () => {
  const r1 = matchVoiceTranscript("BMS past", DEFAULT_VOICE_SETTINGS);
  assert.equal(r1.kind, "action");
  if (r1.kind === "action") assert.equal(r1.action, "paste");

  const r2 = matchVoiceTranscript("Hey link paste + add", DEFAULT_VOICE_SETTINGS);
  assert.equal(r2.kind, "action");
  if (r2.kind === "action") assert.equal(r2.action, "paste_and_add");

  const r3 = matchVoiceTranscript("OK BMS insert", DEFAULT_VOICE_SETTINGS);
  assert.equal(r3.kind, "action");
  if (r3.kind === "action") assert.equal(r3.action, "add");
});

test("matchVoiceTranscript arms on wake word alone and accepts follow-up within window", () => {
  const armedRes = matchVoiceTranscript("BMS", DEFAULT_VOICE_SETTINGS);
  assert.equal(armedRes.kind, "armed");

  const follow = matchVoiceTranscript("pest and add", DEFAULT_VOICE_SETTINGS, {
    armed: true,
  });
  assert.equal(follow.kind, "action");
  if (follow.kind === "action") assert.equal(follow.action, "paste_and_add");
});

test("matchVoiceTranscript ignores background chatter without wake word when enabled", () => {
  const res = matchVoiceTranscript("please paste and add this on doc", DEFAULT_VOICE_SETTINGS);
  assert.equal(res.kind, "none");
});

test("matchVoiceTranscript works directly without wake word when wakeWordEnabled=false", () => {
  const direct = { ...DEFAULT_VOICE_SETTINGS, wakeWordEnabled: false };
  const r1 = matchVoiceTranscript("pest", direct);
  assert.equal(r1.kind, "action");
  if (r1.kind === "action") assert.equal(r1.action, "paste");

  const r2 = matchVoiceTranscript("past add", direct);
  assert.equal(r2.kind, "action");
  if (r2.kind === "action") assert.equal(r2.action, "paste_and_add");
});

test("matchVoiceTranscript inspects SpeechRecognition alternatives and custom phrases", () => {
  const custom = sanitizeVoiceSettings({
    enabled: true,
    wakeWordEnabled: true,
    wakeWords: ["yo link"],
    language: "en-IN",
    commands: {
      paste: ["paste", "copy in"],
      add: ["add", "dal do"],
      pasteAndAdd: ["paste and add", "both"],
    },
  });

  const altHit = matchVoiceTranscript(
    ["you link cup in", "yo link copy in"],
    custom
  );
  assert.equal(altHit.kind, "action");
  if (altHit.kind === "action") assert.equal(altHit.action, "paste");

  const customAdd = matchVoiceTranscript("yo link dal do", custom);
  assert.equal(customAdd.kind, "action");
  if (customAdd.kind === "action") assert.equal(customAdd.action, "add");
});
