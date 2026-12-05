import assert from "node:assert/strict";
import test from "node:test";
import { clearRateLimitBuckets, consumeRateLimit } from "./rate-limit";

test("consumeRateLimit enforces limit and resets after window", () => {
  clearRateLimitBuckets();
  const base = 1_700_000_000_000;

  const r1 = consumeRateLimit("login:1.2.3.4", 2, 10_000, base);
  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);

  const r2 = consumeRateLimit("login:1.2.3.4", 2, 10_000, base + 1000);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);

  const r3 = consumeRateLimit("login:1.2.3.4", 2, 10_000, base + 2000);
  assert.equal(r3.allowed, false);
  assert.equal(r3.retryAfterSeconds, 8);

  const r4 = consumeRateLimit("login:1.2.3.4", 2, 10_000, base + 10_000);
  assert.equal(r4.allowed, true);
  assert.equal(r4.remaining, 1);
});

test("consumeRateLimit isolates independent keys", () => {
  clearRateLimitBuckets();
  const now = 1_700_000_000_000;
  consumeRateLimit("ip:a", 1, 5000, now);
  const blocked = consumeRateLimit("ip:a", 1, 5000, now + 10);
  const other = consumeRateLimit("ip:b", 1, 5000, now + 10);

  assert.equal(blocked.allowed, false);
  assert.equal(other.allowed, true);
});
