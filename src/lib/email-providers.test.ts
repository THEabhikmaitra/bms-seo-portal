import assert from "node:assert/strict";
import test from "node:test";
import { inferProviderFromEmail, resolveEmailServerConfig } from "./email-providers";

test("inferProviderFromEmail detects common providers cleanly", () => {
  assert.equal(inferProviderFromEmail("User@Gmail.com"), "gmail");
  assert.equal(inferProviderFromEmail("team@outlook.com"), "outlook");
  assert.equal(inferProviderFromEmail("hello@zoho.com"), "zoho");
  assert.equal(inferProviderFromEmail("alex@mybrand.io"), "custom");
});

test("resolveEmailServerConfig applies presets and custom mail.<domain> fallback", () => {
  const gmail = resolveEmailServerConfig("gmail", "me@gmail.com");
  assert.equal(gmail.smtpHost, "smtp.gmail.com");
  assert.equal(gmail.smtpPort, 465);
  assert.equal(gmail.imapHost, "imap.gmail.com");
  assert.equal(gmail.imapPort, 993);

  const custom = resolveEmailServerConfig("custom", "editor@zelmu.com");
  assert.equal(custom.smtpHost, "mail.zelmu.com");
  assert.equal(custom.imapHost, "mail.zelmu.com");

  const customOverride = resolveEmailServerConfig("custom", "editor@zelmu.com", {
    smtpHost: "smtp.fastmail.com",
    smtpPort: 587,
    smtpSecure: false,
    imapHost: "imap.fastmail.com",
  });
  assert.equal(customOverride.smtpHost, "smtp.fastmail.com");
  assert.equal(customOverride.smtpPort, 587);
  assert.equal(customOverride.smtpSecure, false);
  assert.equal(customOverride.imapHost, "imap.fastmail.com");
});
