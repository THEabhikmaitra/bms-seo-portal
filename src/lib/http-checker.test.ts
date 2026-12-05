import test from "node:test";
import assert from "node:assert/strict";
import { computeQaOutcome, inspectHtmlForBacklink } from "./http-checker";

test("inspectHtmlForBacklink detects dofollow link, extracts anchor text, ignores UTM when target has no query", () => {
  const html = `
    <html>
      <head><meta name="robots" content="index, follow"></head>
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
});

test("inspectHtmlForBacklink detects nofollow/sponsored rel and noindex meta", () => {
  const html = `
    <html>
      <head><meta content="noindex, nofollow" name="robots"></head>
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
});

test("computeQaOutcome marks previously live link as lost when 404 or target link removed", () => {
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
  assert.equal(lostBy404.clearAlertDismissed, true);

  const lostByMissing = computeQaOutcome({
    httpStatus: 200,
    linkFound: false,
    isNoindex: false,
    prevHttpStatus: 200,
    prevQaStatus: "verified",
    prevLostDetectedAt: null,
    now,
  });
  assert.equal(lostByMissing.qaStatus, "lost");

  const recovered = computeQaOutcome({
    httpStatus: 200,
    linkFound: true,
    isNoindex: false,
    prevHttpStatus: 404,
    prevQaStatus: "lost",
    prevLostDetectedAt: now,
    now: new Date("2026-12-06T12:00:00Z"),
  });
  assert.equal(recovered.qaStatus, "verified");
  assert.equal(recovered.lostDetectedAt, null);
});
