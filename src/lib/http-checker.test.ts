import test from "node:test";
import assert from "node:assert/strict";
import {
  computeQaOutcome,
  inspectHtmlForBacklink,
  isUrlBlockedByRobots,
} from "./http-checker";

test("inspectHtmlForBacklink detects dofollow link, extracts anchor text, ignores UTM when target has no query", () => {
  const html = `
    <html>
      <head>
        <meta name="robots" content="index, follow">
        <link rel="canonical" href="https://blog.example.com/post-1/">
      </head>
      <body>
        <p>Read more in our <a href="https://www.client.com/guide/?utm_source=guest">   SEO   Audit Guide </a> today.</p>
      </body>
    </html>
  `;
  const res = inspectHtmlForBacklink(
    html,
    "https://blog.example.com/post-1",
    "https://client.com/guide"
  );
  assert.equal(res.linkFound, true);
  assert.equal(res.anchorText, "SEO Audit Guide");
  assert.equal(res.linkRel, "dofollow");
  assert.equal(res.isNoindex, false);
  assert.equal(res.isCanonicalOk, true);
});

test("inspectHtmlForBacklink detects nofollow/sponsored rel, noindex meta, and canonical mismatch", () => {
  const html = `
    <html>
      <head>
        <meta content="noindex, nofollow" name="robots">
        <link rel="canonical" href="https://pub.example.org/other-page">
      </head>
      <body>
        <a href="/partner" rel="external nofollow sponsored"><img src="/logo.png" alt="Brand Logo"></a>
      </body>
    </html>
  `;
  const res = inspectHtmlForBacklink(
    html,
    "https://pub.example.org/article",
    "https://pub.example.org/partner"
  );
  assert.equal(res.linkFound, true);
  assert.equal(res.anchorText, "[img: Brand Logo]");
  assert.equal(res.linkRel, "sponsored");
  assert.equal(res.isNoindex, true);
  assert.equal(res.isCanonicalOk, false);
  assert.equal(res.canonicalUrl, "https://pub.example.org/other-page");
});

test("isUrlBlockedByRobots evaluates Googlebot overrides and Allow vs Disallow precedence", () => {
  const robots = `
    User-agent: *
    Disallow: /private/
    Allow: /private/public-post

    User-agent: Googlebot
    Disallow: /guest-posts/
  `;
  // Googlebot group exists -> applies specifically to Googlebot per RFC 9309
  assert.equal(isUrlBlockedByRobots(robots, "/guest-posts/post-1"), true);
  assert.equal(isUrlBlockedByRobots(robots, "/blog/post-1"), false);

  const wildcardOnly = `
    User-agent: *
    Disallow: /private/
    Allow: /private/public-post
  `;
  assert.equal(isUrlBlockedByRobots(wildcardOnly, "/private/secret"), true);
  assert.equal(isUrlBlockedByRobots(wildcardOnly, "/private/public-post"), false);
});

test("computeQaOutcome marks previously live link as lost, canonical_mismatch, and robots_blocked", () => {
  const now = new Date("2026-12-05T12:00:00Z");

  const lostBy404 = computeQaOutcome({
    httpStatus: 404,
    linkFound: null,
    isNoindex: false,
    prevHttpStatus: 200,
    prevQaStatus: "verified",
    prevLostDetectedAt: null,
    now,
  });
  assert.equal(lostBy404.qaStatus, "lost");
  assert.equal(lostBy404.lostDetectedAt?.toISOString(), now.toISOString());

  const robotsBlocked = computeQaOutcome({
    httpStatus: 200,
    linkFound: true,
    isNoindex: false,
    isCanonicalOk: true,
    isRobotsBlocked: true,
    prevHttpStatus: null,
    prevQaStatus: "pending",
    prevLostDetectedAt: null,
    now,
  });
  assert.equal(robotsBlocked.qaStatus, "robots_blocked");

  const canonMismatch = computeQaOutcome({
    httpStatus: 200,
    linkFound: true,
    isNoindex: false,
    isCanonicalOk: false,
    isRobotsBlocked: false,
    prevHttpStatus: null,
    prevQaStatus: "pending",
    prevLostDetectedAt: null,
    now,
  });
  assert.equal(canonMismatch.qaStatus, "canonical_mismatch");
});
