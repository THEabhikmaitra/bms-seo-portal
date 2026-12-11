import test from "node:test";
import assert from "node:assert/strict";
import {
  auditContentAgainstChecklist,
  buildContentJsonLd,
  buildDeterministicArticleDraft,
  buildExportHtml,
  DEFAULT_CONTENT_REQUIREMENTS,
  humanizeContentMarkdown,
  MANUAL_CONTENT_CHECKLIST,
} from "./content-engine";

test("humanizeContentMarkdown strips AI tells while preserving URLs", () => {
  const input = [
    "It is important to note that in order to scale — you do not need bloat.",
    "Check [our SEO guide](https://example.com/my_guide_path?a=1_2) for details → now ✅.",
    "---",
  ].join("\n");

  const out = humanizeContentMarkdown(input);
  assert.ok(!out.includes("important to note"));
  assert.ok(!out.includes("\u2014"));
  assert.ok(!out.includes("✅"));
  assert.ok(!out.includes("\n---\n"));
  assert.ok(out.includes("don't"));
  assert.ok(out.includes("https://example.com/my_guide_path?a=1_2"));
});

test("buildContentJsonLd emits valid Article and FAQPage graph", () => {
  const raw = buildContentJsonLd({
    title: "B2B SaaS Onboarding Guide",
    metaDesc: "How B2B teams cut onboarding time in half.",
    authorName: "Riya Sen",
    faqs: [{ question: "How fast?", answer: "Under 7 days." }],
  });
  const parsed = JSON.parse(raw);
  assert.equal(parsed["@context"], "https://schema.org");
  assert.equal(parsed["@graph"].length, 2);
  assert.equal(parsed["@graph"][0]["@type"], "Article");
  assert.equal(parsed["@graph"][1]["@type"], "FAQPage");
});

test("auditContentAgainstChecklist scores requirement match, humanizer & reviewer gate", () => {
  const draft = buildDeterministicArticleDraft({
    projectName: "Acme Cloud",
    projectDomain: "acmecloud.io",
    projectNiche: "Cloud Cost Governance",
    title: "Kubernetes FinOps Guide",
    keyword: "kubernetes finops",
    requirements: {
      ...DEFAULT_CONTENT_REQUIREMENTS,
      wordFloor: 400,
    },
    internalLinks: [
      { url: "https://acmecloud.io/platform", label: "Platform" },
      { url: "https://acmecloud.io/pricing", label: "Pricing" },
    ],
    authorName: "Arjun Das",
  });
  const jsonLd = buildContentJsonLd({
    title: "Kubernetes FinOps Guide",
    metaDesc: draft.metaDesc,
    authorName: "Arjun Das",
    faqs: draft.faqs,
  });

  const checklist: Record<string, boolean> = {};
  for (const c of MANUAL_CONTENT_CHECKLIST) checklist[c.key] = true;

  const beforeSignoff = auditContentAgainstChecklist({
    title: "Kubernetes FinOps Guide",
    targetKeyword: "kubernetes finops",
    bodyText: draft.bodyText,
    requirements: { ...DEFAULT_CONTENT_REQUIREMENTS, wordFloor: 400 },
    bundle: { ...draft, jsonLd, authorName: "Arjun Das" },
    customChecklist: checklist,
  });
  assert.equal(beforeSignoff.readyToPublish, false);
  assert.ok(beforeSignoff.blockers.some((b) => b.includes("Reviewer")));

  const afterSignoff = auditContentAgainstChecklist({
    title: "Kubernetes FinOps Guide",
    targetKeyword: "kubernetes finops",
    bodyText: draft.bodyText,
    requirements: { ...DEFAULT_CONTENT_REQUIREMENTS, wordFloor: 400 },
    bundle: {
      ...draft,
      jsonLd,
      authorName: "Arjun Das",
      reviewerName: "Lead Editor",
      reviewedAt: new Date().toISOString(),
    },
    customChecklist: checklist,
  });
  assert.equal(afterSignoff.readyToPublish, true);
  assert.ok(afterSignoff.pct >= 75);
});

test("buildExportHtml safely escapes script-breaking tags", () => {
  const html = buildExportHtml({
    title: "Test Title",
    bodyText: "## Heading\n\nBody paragraph.",
    jsonLd: '{"ok":"</script><script>alert(1)</script>"}',
  });
  assert.ok(html.includes("<\\/script>"));
  assert.ok(!html.includes("</script><script>alert(1)</script>"));
});
