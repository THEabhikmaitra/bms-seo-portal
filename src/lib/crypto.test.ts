import assert from "node:assert/strict";
import test from "node:test";
import { decryptSecret, encryptSecret, isEncryptedSecret } from "./crypto";

const TEST_KEY = "test-secret-key-at-least-32-characters-long-99";

test("encryptSecret & decryptSecret round-trip with random IV", () => {
  const secret = "JBSWY3DPEHPK3PXP-smtp-pass!";
  const enc1 = encryptSecret(secret, TEST_KEY);
  const enc2 = encryptSecret(secret, TEST_KEY);

  assert.ok(enc1 && enc2);
  assert.notEqual(enc1, enc2);
  assert.equal(isEncryptedSecret(enc1), true);
  assert.equal(decryptSecret(enc1, TEST_KEY), secret);
  assert.equal(decryptSecret(enc2, TEST_KEY), secret);
});

test("encryptSecret avoids double-encrypting and handles empty values", () => {
  assert.equal(encryptSecret(null, TEST_KEY), null);
  assert.equal(encryptSecret("", TEST_KEY), null);
  assert.equal(decryptSecret(null, TEST_KEY), null);

  const once = encryptSecret("my-pass", TEST_KEY)!;
  const twice = encryptSecret(once, TEST_KEY);
  assert.equal(twice, once);
  assert.equal(decryptSecret(twice, TEST_KEY), "my-pass");
});

test("decryptSecret preserves legacy plaintext rows", () => {
  assert.equal(isEncryptedSecret("legacy-plaintext"), false);
  assert.equal(decryptSecret("legacy-plaintext", TEST_KEY), "legacy-plaintext");
});

test("decryptSecret rejects tampered ciphertext", () => {
  const enc = encryptSecret("sensitive", TEST_KEY)!;
  const parts = enc.split(":");
  parts[parts.length - 1] = "AAAA";
  assert.throws(() => decryptSecret(parts.join(":"), TEST_KEY));
});
