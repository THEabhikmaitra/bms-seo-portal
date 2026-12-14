import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyBacklinkBlocker,
  detectCmsSignature,
  extractContactAndFormsFromHtml,
  normalizeErrorSignature,
  pickBestSiteAccount,
  rankPlaybookLessons,
  resolveSessionProfileKey,
  shouldCommitRagLesson,
} from "./agent-rag";

test("detectCmsSignature identifies wordpress, discourse, phpbb and generic pages", () => {
  assert.equal(
    detectCmsSignature('<link rel="stylesheet" href="/wp-content/themes/x.css"><form id="commentform">', "https://site.com/post"),
    "wordpress"
  );
  assert.equal(
    detectCmsSignature('<meta name="generator" content="Discourse 3.2.0">', "https://forum.example.com"),
    "discourse"
  );
  assert.equal(
    detectCmsSignature('<a href="/ucp.php?mode=register">Register</a>', "https://boards.example.com"),
    "phpbb"
  );
  assert.equal(detectCmsSignature("<html><body><h1>Submit Listing</h1></body></html>", "https://dir.example.com"), "directory");
});

test("classifyBacklinkBlocker escalates CAPTCHA and WAF strictly to HITL without RAG retry", () => {
  const captcha = classifyBacklinkBlocker({
    status: 200,
    html: '<div class="g-recaptcha" data-sitekey="abc"></div>',
  });
  assert.equal(captcha.kind, "captcha_hitl");
  assert.equal(captcha.requiresHitl, true);
  assert.equal(captcha.canRetryWithRag, false);

  const waf = classifyBacklinkBlocker({
    status: 403,
    html: "Cloudflare Access Denied cf-chl-",
  });
  assert.equal(waf.kind, "waf_rate_limit");
  assert.equal(waf.requiresHitl, true);
  assert.equal(waf.canRetryWithRag, false);

  const selectorErr = classifyBacklinkBlocker({
    status: 200,
    error: "Timeout waiting for selector input[name=website]",
  });
  assert.equal(selectorErr.kind, "selector_broken");
  assert.equal(selectorErr.canRetryWithRag, true);
  assert.equal(selectorErr.requiresHitl, false);
});

test("shouldCommitRagLesson blocks poisoned unverified or blocked lessons", () => {
  assert.equal(shouldCommitRagLesson({ verifiedLive200: true, blockerKind: "ok" }), true);
  assert.equal(shouldCommitRagLesson({ verifiedLive200: false, blockerKind: "ok" }), false);
  assert.equal(shouldCommitRagLesson({ verifiedLive200: true, blockerKind: "captcha_hitl" }), false);
  assert.equal(shouldCommitRagLesson({ verifiedLive200: true, blockerKind: "waf_rate_limit" }), false);
});

test("rankPlaybookLessons prioritizes exact domain, matching CMS, and matching errorSignature", () => {
  const lessons = [
    {
      id: 1,
      domainPattern: "default",
      cmsSignature: "wordpress",
      moduleScope: "agent",
      backlinkType: "comment",
      errorSignature: "none",
      title: "Generic WP",
      stepsJson: [],
      fixPatch: "Default comment steps",
      successCount: 3,
      failCount: 0,
      verifiedLive200: true,
    },
    {
      id: 2,
      domainPattern: "blog.example.com",
      cmsSignature: "wordpress",
      moduleScope: "agent",
      backlinkType: "comment",
      errorSignature: normalizeErrorSignature("selector missing input[name=url]"),
      title: "Exact Domain Selector Patch",
      stepsJson: [],
      fixPatch: "Wait for iframe wrapper before filling website input",
      successCount: 5,
      failCount: 0,
      verifiedLive200: true,
    },
  ];
  const ranked = rankPlaybookLessons(lessons, {
    domain: "blog.example.com",
    cmsSignature: "wordpress",
    moduleScope: "agent",
    backlinkType: "comment",
    errorSignature: normalizeErrorSignature("Timeout waiting for selector input[name=url]"),
  });
  assert.equal(ranked[0]?.id, 2);
  assert.ok(ranked[0].relevanceScore > ranked[1].relevanceScore);
});

test("extractContactAndFormsFromHtml extracts clean emails, write-for-us links, and form fields", () => {
  const html = `
    <html>
      <body>
        <a href="mailto:editor@techsite.io">Email Editor</a>
        <a href="mailto:noreply@techsite.io">Ignore</a>
        <a href="/write-for-us">Write For Us</a>
        <form action="/submit-pitch" method="post">
          <input type="text" name="your_name" required placeholder="Your Name" />
          <input type="email" name="email" required />
          <textarea name="message" aria-label="Pitch Body"></textarea>
          <input type="hidden" name="token" value="123" />
        </form>
      </body>
    </html>
  `;
  const parsed = extractContactAndFormsFromHtml(html, "https://techsite.io/");
  assert.deepEqual(parsed.emails, ["editor@techsite.io"]);
  assert.ok(parsed.contactPages.some((u) => new URL(u).hostname === "techsite.io" && new URL(u).pathname === "/write-for-us"));
  assert.equal(parsed.forms.length, 1);
  assert.equal(parsed.forms[0].actionUrl, "https://techsite.io/submit-pitch");
  assert.equal(parsed.forms[0].fields.length, 3);
});

test("pickBestSiteAccount enforces strict per-project credential isolation without cross-project leak", () => {
  const accounts = [
    {
      id: 1,
      projectId: 10,
      domain: "plurk.com",
      loginUrl: null,
      label: "Zelmu Plurk",
      username: "zelmu@example.com",
      sessionKey: "acct_1",
    },
    {
      id: 2,
      projectId: 20,
      domain: "plurk.com",
      loginUrl: null,
      label: "Client B Plurk",
      username: "clientb@example.com",
      sessionKey: "acct_2",
    },
    {
      id: 3,
      projectId: null,
      domain: "medium.com",
      loginUrl: null,
      label: "Shared Medium",
      username: "shared@agency.com",
      sessionKey: "acct_3",
    },
  ];

  const projA = pickBestSiteAccount(accounts, { domain: "www.plurk.com", projectId: 10 });
  assert.equal(projA.account?.id, 1);
  assert.equal(projA.sessionKey, "acct_1");

  const projB = pickBestSiteAccount(accounts, { domain: "plurk.com", projectId: 20 });
  assert.equal(projB.account?.id, 2);
  assert.equal(projB.sessionKey, "acct_2");

  // Project 30 has NO plurk login -> MUST NOT leak Project 10/20 credentials!
  const projC = pickBestSiteAccount(accounts, { domain: "plurk.com", projectId: 30 });
  assert.equal(projC.account, null);
  assert.equal(projC.sessionKey, "proj_30");

  // Project 30 falls back to global shared Medium account cleanly
  const projCMedium = pickBestSiteAccount(accounts, { domain: "medium.com", projectId: 30 });
  assert.equal(projCMedium.account?.id, 3);
  assert.equal(projCMedium.sessionKey, "acct_3");
  assert.equal(resolveSessionProfileKey({ projectId: 99 }), "proj_99");
});
