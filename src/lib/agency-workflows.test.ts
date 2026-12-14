import assert from "node:assert/strict";
import test from "node:test";
import {
  ADMIN_ROLE_PRESETS,
  computeQuotaMeter,
  computeTeamStandupStatus,
  fillOutreachTemplate,
  parseBulkRankPasteGrid,
  scoreContentTrafficLight,
} from "./agency-workflows";

test("computeQuotaMeter and computeTeamStandupStatus evaluate traffic-light tones", () => {
  assert.deepEqual(computeQuotaMeter(20, 20), { pct: 100, tone: "green", remaining: 0 });
  assert.deepEqual(computeQuotaMeter(10, 20), { pct: 50, tone: "amber", remaining: 10 });
  assert.deepEqual(computeQuotaMeter(2, 20), { pct: 10, tone: "red", remaining: 18 });
  assert.equal(computeTeamStandupStatus(10, 10), "green");
  assert.equal(computeTeamStandupStatus(5, 10), "amber");
  assert.equal(computeTeamStandupStatus(2, 10), "red");
});

test("parseBulkRankPasteGrid parses tab and comma pasted spreadsheets with NA values", () => {
  const grid = parseBulkRankPasteGrid("#3\tNA\t12\n5, -, 205");
  assert.deepEqual(grid, [
    [3, null, 12],
    [5, null, null],
  ]);
});

test("scoreContentTrafficLight flags SEO readiness cleanly", () => {
  const ready = scoreContentTrafficLight({
    wordCount: 1200,
    hasDraftOrDoc: true,
    seoCheck: { status: 200, titleOk: true, h1Ok: true, metaOk: true, noindex: false },
  });
  assert.equal(ready.color, "green");
  assert.equal(ready.score, 100);

  const blocked = scoreContentTrafficLight({
    wordCount: 1200,
    hasDraftOrDoc: true,
    seoCheck: { status: 200, titleOk: true, h1Ok: true, metaOk: true, noindex: true },
  });
  assert.equal(blocked.color, "red");
});

test("fillOutreachTemplate replaces tokens and ADMIN_ROLE_PRESETS covers layman roles", () => {
  const filled = fillOutreachTemplate("broken_fix", {
    domain: "example.com",
    contactName: "Sam",
    targetUrl: "https://site.com/guide",
    anchorText: "seo guide",
  });
  assert.equal(filled.subject, "Quick broken link fix on example.com");
  assert.ok(filled.body.includes("Hi Sam"));
  const matchedUrl = /https?:\/\/[^\s)]+/.exec(filled.body)?.[0] || "";
  assert.equal(new URL(matchedUrl).hostname, "site.com");
  assert.equal(new URL(matchedUrl).pathname, "/guide");
  assert.equal(ADMIN_ROLE_PRESETS.length >= 5, true);
});
