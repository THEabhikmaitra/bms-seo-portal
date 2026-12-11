import test from "node:test";
import assert from "node:assert/strict";
import {
  auditContentAgainstChecklist,
  autoFixContentBundle,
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
    bodyText: "## Heading\n\n| A | B |\n| :--- | :--- |\n| 1 | 2 |\n\nBody paragraph.",
    jsonLd: '{"ok":"</script><script>alert(1)</script>"}',
  });
  assert.ok(html.includes("<\\/script>"));
  assert.ok(!html.includes("</script><script>alert(1)</script>"));
  assert.ok(html.includes("<table><thead><tr><th>A</th><th>B</th></tr></thead>"));
});

test("autoFixContentBundle repairs short meta, word count, tables, links and improves score", () => {
  const req = {
    ...DEFAULT_CONTENT_REQUIREMENTS,
    wordFloor: 800,
    targetUrl: "https://client.example.com/service",
    includeTables: true,
    includeFaqs: true,
    includeSchema: true,
  };
  const fixed = autoFixContentBundle({
    projectName: "Client Co",
    projectDomain: "client.example.com",
    projectNiche: "HR Tech",
    title: "Payroll Guide",
    targetKeyword: "cloud payroll software",
    bodyText: "Short rough draft without links or tables.",
    requirements: req,
    bundle: {},
    customChecklist: Object.fromEntries(MANUAL_CONTENT_CHECKLIST.map((c) => [c.key, true])),
    internalLinks: [{ url: "https://client.example.com/pricing", label: "Pricing" }],
    authorName: "Riya",
    fixKey: "all",
  });

  assert.ok(fixed.wordCount >= 650, `Expected expanded word count, got ${fixed.wordCount}`);
  assert.ok(fixed.bodyText.includes("https://client.example.com/service"));
  assert.ok((fixed.seoBundle.faqs?.length ?? 0) >= 8);
  assert.ok((fixed.seoBundle.metaTitle?.length ?? 0) >= 35);
  assert.ok((fixed.seoBundle.metaDesc?.length ?? 0) >= 110);
  assert.ok((fixed.seoBundle.auditReport?.pct ?? 0) >= 80);
});

import { analyzeTopicContext } from "./content-intent";

test("reader-first dental intent: detects Texas City TX geography, Dr. Jhon YMYL, zero SEO jargon & zero duplicate Deep Dives", () => {
  const req = {
    ...DEFAULT_CONTENT_REQUIREMENTS,
    contentType: "local" as const,
    geoTarget: "US" as const,
    wordFloor: 4000,
    targetUrl: "https://zelmu.com/",
    customInstructions: "dr.name is jhon, 11+ years of exp.",
  };

  const ctx = analyzeTopicContext({
    title: "Dentist In Texas City Tx",
    keyword: "dentist in texas city tx",
    requirements: req,
    projectName: "ZELMU",
    projectDomain: "zelmu.com",
  });
  assert.equal(ctx.industryCluster, "healthcare_dental");
  assert.equal(ctx.ymylLevel, "high_health");
  assert.equal(ctx.geography.displayPlace, "Texas City, TX");
  assert.ok(ctx.authorityReference.title.includes("Texas State Board of Dental Examiners"));
  assert.equal(ctx.specialistFacts.providerName, "Dr. Jhon");
  assert.ok(ctx.specialistFacts.experienceYears?.includes("11+"));

  const draft = buildDeterministicArticleDraft({
    projectName: "ZELMU",
    projectDomain: "zelmu.com",
    title: "Dentist In Texas City Tx",
    keyword: "dentist in texas city tx",
    requirements: req,
    internalLinks: [{ url: "https://zelmu.com/", label: "ZELMU Clinic" }],
    authorName: "Admin",
  });

  const lower = draft.bodyText.toLowerCase();
  assert.ok(lower.includes("dr. jhon"));
  assert.ok(lower.includes("11+ years"));
  assert.ok(lower.includes("texas city, tx"));
  assert.ok(lower.includes("texas state board of dental examiners"));
  assert.ok(!lower.includes("deep dive 2"));
  assert.ok(!lower.includes("us buyers need it"));
  assert.ok(!lower.includes("json-ld"));
  assert.ok(!lower.includes("internal link"));
  assert.ok(!lower.includes("dr.name is jhon"));

  const faqText = draft.faqs.map((f) => `${f.question} ${f.answer}`).join(" ").toLowerCase();
  assert.ok(!faqText.includes("how long should"));
  assert.ok(!faqText.includes("lean agency"));
  assert.ok(faqText.includes("emergency") || faqText.includes("insurance") || faqText.includes("texas city"));
});

test("auditContentAgainstChecklist flags SEO jargon leaks & duplicate chapters and autoFixContentBundle strips them", () => {
  const req = {
    ...DEFAULT_CONTENT_REQUIREMENTS,
    contentType: "local" as const,
    geoTarget: "US" as const,
    wordFloor: 1500,
    targetUrl: "https://zelmu.com/",
    customInstructions: "dr.name is jhon, 11+ years of exp.",
  };

  const dirtyBody = [
    "## Finding a dentist in texas city tx",
    "Patients need clear clinic hours and licensing info.",
    "## Choosing a dentist (Deep Dive 2)",
    "Repeated boilerplate filler text.",
    "## Choosing a dentist (Deep Dive 3)",
    "Repeated boilerplate filler text again.",
  ].join("\n\n");

  const badAudit = auditContentAgainstChecklist({
    projectName: "ZELMU",
    projectDomain: "zelmu.com",
    title: "Dentist In Texas City Tx",
    targetKeyword: "dentist in texas city tx",
    bodyText: dirtyBody,
    requirements: req,
    bundle: {
      faqs: [
        {
          question: "How long should a guide page be?",
          answer: "Add JSON-LD schema and internal links for lean agency teams.",
        },
      ],
    },
  });

  const dedupeItem = badAudit.checks.find((x) => x.fixKey === "dedupe");
  const humanItem = badAudit.checks.find((x) => x.fixKey === "humanize" && x.check.includes("Reader-first"));
  const ymylItem = badAudit.checks.find((x) => x.fixKey === "ymyl");
  assert.equal(dedupeItem?.status, "FAIL");
  assert.equal(humanItem?.status, "FAIL");
  assert.equal(ymylItem?.status, "FAIL");

  const fixed = autoFixContentBundle({
    projectName: "ZELMU",
    projectDomain: "zelmu.com",
    title: "Dentist In Texas City Tx",
    targetKeyword: "dentist in texas city tx",
    bodyText: dirtyBody,
    requirements: req,
    bundle: {
      faqs: [
        {
          question: "How long should a guide page be?",
          answer: "Add JSON-LD schema and internal links.",
        },
      ],
    },
    internalLinks: [{ url: "https://zelmu.com/", label: "ZELMU" }],
    authorName: "Admin",
    fixKey: "all",
  });

  const fixedLower = fixed.bodyText.toLowerCase();
  assert.ok(!fixedLower.includes("deep dive 2"));
  assert.ok(!fixedLower.includes("deep dive 3"));
  assert.ok(fixedLower.includes("texas state board of dental examiners"));
  assert.ok(
    !fixed.seoBundle.faqs?.some((f) => /json-ld|internal link|how long should/i.test(`${f.question} ${f.answer}`))
  );
});
