import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOtpAuthUri,
  computeTotpCode,
  consumeBackupCode,
  generateBackupCodes,
  generateTotpSecret,
  verifyTotpCode,
} from "./two-factor";

test("TOTP secret, otpauth URI, and RFC 6238 verification round-trip", () => {
  const secret = generateTotpSecret();
  assert.ok(secret.length >= 32);

  const uri = buildOtpAuthUri("admin", secret);
  assert.ok(uri.startsWith("otpauth://totp/"));

  const now = 1_765_000_000_000;
  const code = computeTotpCode(secret, now, 0);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotpCode(secret, code, 1, now), true);
  assert.equal(verifyTotpCode(secret, "000000", 0, now), code === "000000");
});

test("Backup codes are single-use and consumed cleanly", () => {
  const { plainCodes, hashedCodes } = generateBackupCodes(8);
  assert.equal(plainCodes.length, 8);
  assert.equal(hashedCodes.length, 8);

  const firstUse = consumeBackupCode(hashedCodes, plainCodes[0]);
  assert.equal(firstUse.valid, true);
  assert.equal(firstUse.remainingHashes.length, 7);

  const reuse = consumeBackupCode(firstUse.remainingHashes, plainCodes[0]);
  assert.equal(reuse.valid, false);
  assert.equal(reuse.remainingHashes.length, 7);
});
