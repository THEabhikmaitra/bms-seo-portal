import test from "node:test";
import assert from "node:assert/strict";
import {
  buildClusterInternalLinks,
  computeCorpusUniqueness,
  detectKeywordCannibalization,
  generateHubAndSpokePlan,
  parseMarkdownH2Sections,
  replaceMarkdownH2Section,
} from "./content-cluster";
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
import { getLocalSeasonalityProfile } from "./content-intent";
import { runSingleSectionAiPipeline } from "./content-llm";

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
  assert.ok(fixed.bodyText.includes("[Client Co](https://client.example.com/service)") || fixed.bodyText.includes("(https://client.example.com/service)"));
  assert.ok((fixed.seoBundle.faqs?.length ?? 0) >= 8);
  assert.ok((fixed.seoBundle.metaTitle?.length ?? 0) >= 35);
  assert.ok((fixed.seoBundle.metaDesc?.length ?? 0) >= 110);
  assert.ok((fixed.seoBundle.auditReport?.pct ?? 0) >= 80);
});

import { analyzeTopicContext } from "./content-intent";
import {
  analyzeOldContentAudit,
  extractCompetitorPageSignals,
  parseBingRssResults,
  synthesizeSerpGapReport,
} from "./content-serp";
import { parseNominatimFeature, parseOverpassElements } from "./free-geo-osm";
import { buildGoogleOAuthUrl, DEFAULT_GOOGLE_GSC_CLIENT_ID } from "./free-seo-apis";
import { signOAuthStateToken, verifyOAuthStateToken } from "./integration-store";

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

test("4-tier geography hierarchy (Country -> State -> City -> Locality) and distinct contentType outputs", () => {
  const localReq = {
    ...DEFAULT_CONTENT_REQUIREMENTS,
    contentType: "local" as const,
    geoTarget: "US" as const,
    geoState: "Texas",
    geoCity: "Texas City",
    geoLocality: "Palmer Hwy / Downtown",
    wordFloor: 650,
    targetUrl: "https://zelmu.com/",
    customInstructions: "dr.name is jhon, 11+ years of exp.",
  };

  const ctx = analyzeTopicContext({
    title: "Dentist Near Palmer Hwy",
    keyword: "dentist in texas city tx 77590",
    requirements: localReq,
    projectName: "ZELMU",
    projectDomain: "zelmu.com",
  });
  assert.equal(ctx.geography.countryName, "United States");
  assert.equal(ctx.geography.stateCode, "TX");
  assert.equal(ctx.geography.city, "Texas City");
  assert.equal(ctx.geography.locality, "Palmer Hwy / Downtown");
  assert.equal(ctx.geography.zipCode, "77590");
  assert.equal(ctx.geography.precisionLevel, "locality");
  assert.ok(ctx.geography.hierarchyLabel.includes("United States -> Texas -> Texas City -> Palmer Hwy / Downtown"));

  for (const ct of ["local", "service", "comparison", "listicle", "guide"] as const) {
    const req = { ...localReq, contentType: ct };
    const draft = buildDeterministicArticleDraft({
      projectName: "ZELMU",
      projectDomain: "zelmu.com",
      title: `Dentist ${ct} Test`,
      keyword: "dentist in texas city tx",
      requirements: req,
      internalLinks: [{ url: "https://zelmu.com/", label: "ZELMU Clinic" }],
      authorName: "Admin",
    });
    const audit = auditContentAgainstChecklist({
      projectName: "ZELMU",
      projectDomain: "zelmu.com",
      title: `Dentist ${ct} Test`,
      targetKeyword: "dentist in texas city tx",
      bodyText: draft.bodyText,
      requirements: req,
      bundle: draft,
    });
    const typeCheck = audit.checks.find((x) => x.fixKey === "content_type");
    assert.equal(typeCheck?.status, "PASS", `contentType=${ct} failed format check: ${typeCheck?.detail}`);
    const geoCheck = audit.checks.find((x) => x.fixKey === "intro_kw" && x.check.startsWith("Local hierarchy"));
    assert.equal(geoCheck?.status, "PASS", `contentType=${ct} failed local hierarchy check: ${geoCheck?.detail}`);
    if (ct === "listicle") {
      assert.ok(draft.bodyText.includes("## 1."), "listicle must emit ## 1. ranked pick");
    }
    if (ct === "comparison") {
      assert.ok(/\bOption A vs Option B\b/i.test(draft.bodyText), "comparison must emit Option A vs Option B");
    }
    if (ct === "service") {
      assert.ok(/\bDeliverables\b/i.test(draft.bodyText), "service must emit Deliverables");
    }
  }
});

test("SERP parser, gap detection, verified proof slots, rich JSON-LD & multi-engine scores (SEO/AEO/GEO/AAO)", () => {
  const rssXml = `<rss><channel><item><title>Texas City Dental</title><link>https://txcitydental.com/services</link><description>Dental clinic</description></item></channel></rss>`;
  const items = parseBingRssResults(rssXml);
  assert.equal(items.length, 1);
  assert.equal(items[0]?.domain, "txcitydental.com");

  const compHtml = `<html><head><title>Texas City Dental | Family Care</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"Dentist"}</script></head><body><main><h1>Dentist in Texas City TX</h1><h2>Family Checkups</h2><h2>Cosmetic Whitening</h2><p>Welcome to our Palmer Hwy practice with evening hours. Call us for an estimate and modern gentle care in Texas City, TX 77590 for families, kids, and seniors looking for checkups and restorative visits every six months.</p></main></body></html>`;
  const snap = extractCompetitorPageSignals("https://txcitydental.com/services", "Texas City Dental", compHtml);
  assert.ok(snap.schemaTypes.includes("Dentist"));
  assert.equal(snap.hasPricingNumbers, false);

  const req = {
    ...DEFAULT_CONTENT_REQUIREMENTS,
    contentType: "local" as const,
    geoTarget: "US" as const,
    geoState: "Texas",
    geoCity: "Texas City",
    geoLocality: "Palmer Hwy",
    businessAddress: "3448 Palmer Hwy, Ste B, Texas City, TX 77590",
    businessPhone: "(409) 419-2222",
    businessHours: "Mon-Sat 8am-6pm, Same-Day Emergency",
    priceRangeNote: "$89-$165 new-patient exam & X-ray",
    acceptedPayments: "Delta Dental, MetLife, CareCredit, Cash",
    wordFloor: 700,
    targetUrl: "https://zelmu.com/book",
    customInstructions: "dr.name is jhon, 11+ years of exp.",
  };

  const serp = synthesizeSerpGapReport({
    keyword: "dentist in texas city tx",
    requirements: req,
    projectName: "ZELMU Dental",
    projectDomain: "zelmu.com",
    pages: [{ ...snap, wordCount: 850 }],
  });
  assert.equal(serp.competitorCount, 1);
  assert.ok(serp.uncontestedGaps.some((g) => g.toLowerCase().includes("pricing gap")));

  const draft = buildDeterministicArticleDraft({
    projectName: "ZELMU Dental",
    projectDomain: "zelmu.com",
    title: "Dentist In Texas City Tx",
    keyword: "dentist in texas city tx",
    requirements: req,
    internalLinks: [{ url: "https://zelmu.com/book", label: "Book Visit" }],
    authorName: "Admin",
  });

  const jsonLd = buildContentJsonLd({
    title: "Dentist In Texas City Tx",
    metaDesc: draft.metaDesc,
    canonicalUrl: "https://zelmu.com/book",
    authorName: "Admin",
    faqs: draft.faqs,
    citations: draft.citations,
    projectName: "ZELMU Dental",
    projectDomain: "zelmu.com",
    targetKeyword: "dentist in texas city tx",
    requirements: req,
  });
  assert.ok(jsonLd.includes('"Dentist"'));
  assert.ok(jsonLd.includes('"SpeakableSpecification"'));
  assert.ok(jsonLd.includes('"ScheduleAction"'));
  assert.ok(jsonLd.includes('"$89-$165 new-patient exam & X-ray"'));
  assert.ok(jsonLd.includes('"3448 Palmer Hwy, Ste B, Texas City, TX 77590"'));

  const audit = auditContentAgainstChecklist({
    projectName: "ZELMU Dental",
    projectDomain: "zelmu.com",
    title: "Dentist In Texas City Tx",
    targetKeyword: "dentist in texas city tx",
    bodyText: draft.bodyText,
    requirements: req,
    bundle: { ...draft, jsonLd, serpReport: serp },
  });
  assert.ok(audit.engineScores);
  assert.ok((audit.engineScores?.seo ?? 0) >= 85);
  assert.ok((audit.engineScores?.aeo ?? 0) >= 85);
  assert.ok((audit.engineScores?.geo ?? 0) >= 85);
  assert.ok((audit.engineScores?.aao ?? 0) >= 90);
  assert.ok((audit.engineScores?.serpMatch ?? 0) >= 80);
});

test("OpenStreetMap parsers, Google OAuth state signing, and OSM-enriched JSON-LD GeoCoordinates work cleanly", () => {
  const nom = parseNominatimFeature({
    lat: "29.3838",
    lon: "-94.9027",
    display_name: "Palmer Highway, Texas City, Galveston County, Texas, 77590, United States",
    address: {
      country_code: "us",
      country: "United States",
      state: "Texas",
      "ISO3166-2-lvl4": "US-TX",
      county: "Galveston County",
      city: "Texas City",
      neighbourhood: "Palmer Hwy Corridor",
      postcode: "77590",
    },
  });
  assert.equal(nom.countryCode, "US");
  assert.equal(nom.stateCode, "TX");
  assert.equal(nom.city, "Texas City");
  assert.equal(nom.locality, "Palmer Hwy Corridor");
  assert.equal(nom.zipCode, "77590");
  assert.equal(nom.lat, 29.3838);

  const op = parseOverpassElements(
    [
      { tags: { place: "suburb", name: "La Marque" } },
      { tags: { place: "neighbourhood", name: "Palmer Hwy Corridor" } },
      { tags: { highway: "primary", name: "FM 1764" } },
      { tags: { amenity: "college", name: "College of the Mainland" } },
      { tags: { highway: "bus_stop", name: "Palmer & 34th Stop" } },
    ],
    ["Texas City", "Palmer Hwy Corridor"]
  );
  assert.deepEqual(op.nearbyNeighborhoods, ["La Marque"]);
  assert.deepEqual(op.majorRoads, ["FM 1764"]);
  assert.deepEqual(op.nearbyLandmarks, ["College of the Mainland"]);
  assert.deepEqual(op.transitStops, ["Palmer & 34th Stop"]);

  const osmSummary = {
    fetchedAt: new Date().toISOString(),
    query: "Texas City, TX",
    countryCode: "US" as const,
    city: nom.city,
    locality: nom.locality,
    zipCode: nom.zipCode,
    lat: nom.lat,
    lon: nom.lon,
    nearbyNeighborhoods: op.nearbyNeighborhoods,
    nearbyLandmarks: op.nearbyLandmarks,
    majorRoads: op.majorRoads,
    transitStops: op.transitStops,
  };

  const req = {
    ...DEFAULT_CONTENT_REQUIREMENTS,
    contentType: "local" as const,
    geoTarget: "US" as const,
    geoState: "Texas",
    geoCity: "Texas City",
    geoLocality: "Palmer Hwy Corridor",
    wordFloor: 650,
    targetUrl: "https://zelmu.com/",
  };

  const draft = buildDeterministicArticleDraft({
    projectName: "ZELMU Dental",
    projectDomain: "zelmu.com",
    title: "Dentist Near Palmer Hwy",
    keyword: "dentist in texas city tx",
    requirements: req,
    internalLinks: [{ url: "https://zelmu.com/", label: "ZELMU" }],
    authorName: "Admin",
    osmData: osmSummary,
  });
  assert.ok(draft.bodyText.includes("College of the Mainland"));
  assert.ok(draft.bodyText.includes("FM 1764"));
  assert.ok(draft.bodyText.includes("La Marque"));

  const ld = buildContentJsonLd({
    title: "Dentist Near Palmer Hwy",
    requirements: req,
    projectName: "ZELMU Dental",
    projectDomain: "zelmu.com",
    targetKeyword: "dentist in texas city tx",
    osmData: osmSummary,
    wikidataSameAs: ["https://www.wikidata.org/wiki/Q189166"],
  });
  assert.ok(ld.includes('"GeoCoordinates"'));
  assert.ok(ld.includes("29.3838"));
  assert.ok(ld.includes("La Marque"));
  const parsedLd = JSON.parse(ld) as { "@graph"?: Array<{ sameAs?: string[] }> };
  const graphSameAs = parsedLd["@graph"]?.flatMap((node) => node.sameAs ?? []) ?? [];
  assert.ok(graphSameAs.includes("https://www.wikidata.org/wiki/Q189166"));

  const stateToken = signOAuthStateToken({
    nonce: "abc123",
    userId: 1,
    redirectUri: "http://localhost:3000/api/integrations/google/callback",
    exp: Date.now() + 60_000,
  });
  const verified = verifyOAuthStateToken(stateToken);
  assert.equal(verified?.nonce, "abc123");
  assert.equal(verifyOAuthStateToken(`${stateToken}tampered`), null);

  const authUrl = buildGoogleOAuthUrl({
    clientId: DEFAULT_GOOGLE_GSC_CLIENT_ID,
    redirectUri: "http://localhost:3000/api/integrations/google/callback",
    state: stateToken,
  });
  const authUrlObj = new URL(authUrl);
  assert.equal(authUrlObj.hostname, "accounts.google.com");
  assert.equal(authUrlObj.pathname, "/o/oauth2/v2/auth");
  assert.ok(authUrl.includes(DEFAULT_GOOGLE_GSC_CLIENT_ID));
  assert.ok(authUrl.includes("webmasters.readonly"));
});

test("always-follow settings, 5-gram corpus uniqueness, Hub-Spoke cluster, single-section rewrite, old-content decay & local seasonality", async () => {
  // 1. Settings & Banned Words + Strict includeTables=false
  const strictReq = {
    ...DEFAULT_CONTENT_REQUIREMENTS,
    contentType: "local" as const,
    geoTarget: "US" as const,
    geoState: "Texas",
    geoCity: "Texas City",
    includeTables: false,
    seasonMode: "auto_current" as const,
    customInstructions: "Avoid: cheap discount. Focus on trusted dental exams.",
  };
  const ruleAudit = auditContentAgainstChecklist({
    projectName: "ZELMU Dental",
    projectDomain: "zelmu.com",
    projectGuidelines: "Never say: walk-in special",
    projectCompetitors: "Brident",
    title: "Dentist in Texas City TX",
    targetKeyword: "dentist in texas city tx",
    bodyText: "## Dental Visits\n\nWe beat Brident with cheap discount cleanings.\n\n| A | B |\n| :--- | :--- |\n| 1 | 2 |",
    requirements: strictReq,
    bundle: {},
    siblingCorpus: [
      {
        id: 99,
        title: "Cloned Page",
        bodyText: "We beat Brident with cheap discount cleanings across Texas City TX.",
      },
    ],
  });
  assert.equal(ruleAudit.checks.find((x) => x.fixKey === "settings_rules")?.status, "FAIL");
  assert.equal(ruleAudit.checks.find((x) => x.fixKey === "tables")?.status, "FAIL");

  const ruleFixed = autoFixContentBundle({
    projectName: "ZELMU Dental",
    projectDomain: "zelmu.com",
    projectGuidelines: "Never say: walk-in special",
    projectCompetitors: "Brident",
    title: "Dentist in Texas City TX",
    targetKeyword: "dentist in texas city tx",
    bodyText: "## Dental Visits\n\nWe beat Brident with cheap discount cleanings.\n\n| A | B |\n| :--- | :--- |\n| 1 | 2 |",
    requirements: strictReq,
    bundle: {},
    authorName: "Admin",
    fixKey: "all",
  });
  assert.ok(!ruleFixed.bodyText.toLowerCase().includes("cheap discount"));
  assert.ok(!ruleFixed.bodyText.toLowerCase().includes("brident"));
  assert.ok(!ruleFixed.bodyText.includes("| A | B |"));

  // 2. 5-gram Corpus Uniqueness
  const repeatedPara =
    "Routine dental cleanings in Texas City TX include comprehensive digital imaging exams, gentle ultrasonic scaling, gum health checks, and personalized care guidance.";
  const uniqIdentical = computeCorpusUniqueness(repeatedPara, [
    { id: 2, title: "Sibling", bodyText: repeatedPara },
  ]);
  assert.ok(uniqIdentical.uniquenessPct < 50);

  // 3. Hub-Spoke Plan + Links + Cannibalization
  const plan = generateHubAndSpokePlan({
    seedKeyword: "dentist in texas city tx",
    placeLabel: "Texas City, TX",
  });
  assert.equal(plan.length, 10);
  assert.equal(plan[0]?.clusterRole, "pillar_hub");
  assert.equal(plan.filter((x) => x.clusterRole === "sub_pillar").length, 3);
  assert.equal(plan.filter((x) => x.clusterRole === "spoke").length, 6);

  const linkPlan = buildClusterInternalLinks(
    { id: 2, projectId: 1, title: "Dental Cost", targetKeyword: "dentist cost texas city tx", clusterRole: "sub_pillar", hubItemId: 1, pillarTag: "dental" },
    [
      { id: 1, projectId: 1, title: "Dentist Hub", targetKeyword: "dentist in texas city tx", liveUrl: "https://zelmu.com/dentist", clusterRole: "pillar_hub", pillarTag: "dental" },
      { id: 3, projectId: 1, title: "Emergency Care", targetKeyword: "emergency dentist texas city tx", clusterRole: "spoke", hubItemId: 1, pillarTag: "dental" },
    ],
    "zelmu.com"
  );
  assert.equal(linkPlan.parentHub?.id, 1);
  assert.ok(linkPlan.recommendedLinksMarkdown.includes("[Dentist Hub](https://zelmu.com/dentist)"));

  const cannibals = detectKeywordCannibalization(
    { id: 1, projectId: 1, title: "Dentist TX", targetKeyword: "dentist in texas city tx" },
    [{ id: 2, projectId: 1, title: "Dentist TX Copy", targetKeyword: "dentist texas city tx" }]
  );
  assert.ok(cannibals.length >= 1);

  // 4. Single-Section AST Rewrite
  const sampleDoc = "## First Chapter\n\nUntouched intro text stays safe.\n\n## Second Chapter\n\nThis paragraph needs refresh.\n\n## Third Chapter\n\nUntouched footer text stays safe.";
  const secs = parseMarkdownH2Sections(sampleDoc);
  assert.equal(secs.sections.length, 3);
  const replacedDoc = replaceMarkdownH2Section(sampleDoc, 1, "## Second Chapter\n\nFreshly updated section prose.");
  assert.ok(replacedDoc.includes("Untouched intro text stays safe."));
  assert.ok(replacedDoc.includes("Freshly updated section prose."));
  assert.ok(replacedDoc.includes("Untouched footer text stays safe."));

  const singleOut = await runSingleSectionAiPipeline({
    projectName: "ZELMU Dental",
    projectDomain: "zelmu.com",
    title: "Dentist in Texas City TX",
    targetKeyword: "dentist in texas city tx",
    bodyText: sampleDoc,
    sectionIndex: 1,
    mode: "add_seasonality",
    requirements: strictReq,
    aiConfig: { provider: "deterministic" },
  });
  assert.ok(singleOut.nextBody.includes("Untouched intro text stays safe."));
  assert.ok(singleOut.nextBody.includes("Untouched footer text stays safe."));
  assert.notEqual(singleOut.nextBody, sampleDoc);

  // 5. Old Content Decay & Local Seasonality
  const decSeason = getLocalSeasonalityProfile({
    geo: { countryCode: "US", countryName: "United States", stateCode: "TX", stateName: "Texas", city: "Texas City", hierarchyLabel: "United States -> Texas -> Texas City", displayPlace: "Texas City, TX", precisionLevel: "city" },
    cluster: "healthcare_dental",
    seasonMode: "auto_current",
    referenceDate: new Date("2026-12-05T10:00:00Z"),
  });
  assert.ok(decSeason.angleTitle.includes("Insurance Reset") || decSeason.readerImpact.includes("December 31"));

  const oldAudit = analyzeOldContentAudit({
    sourceUrl: "https://zelmu.com/old-dentist",
    title: "Dentist 2022 Guide",
    keyword: "dentist in texas city tx",
    bodyTextOrCleanText: "## Old Pricing 2022\n\nPrices in 2022 were low.",
    hasTable: false,
    hasSchema: false,
    requirements: { ...strictReq, includeTables: true },
    projectName: "ZELMU Dental",
    projectDomain: "zelmu.com",
    rankingDropInfo: [{ keyword: "dentist in texas city tx", previousPos: 3, currentPos: 14 }],
  });
  assert.ok(oldAudit.staleYearsFound.includes("2022"));
  assert.ok(oldAudit.decaySignals.some((d) => d.includes("#3 -> #14")));
  assert.equal(oldAudit.sectionPlan.find((s) => s.heading.includes("2022"))?.status, "PATCH");
});

test("autoFixContentBundle scales wordCount to full 2400w floor and fixes lists, tables & humanize checks", () => {
  const highReq = {
    ...DEFAULT_CONTENT_REQUIREMENTS,
    contentType: "guide" as const,
    geoTarget: "US" as const,
    geoState: "Texas",
    geoCity: "Texas City",
    wordFloor: 2400,
    targetUrl: "https://zelmu.com/",
    includeTables: true,
    includeFaqs: true,
    includeSchema: true,
  };
  const fixed = autoFixContentBundle({
    projectName: "ZELMU",
    projectDomain: "zelmu.com",
    projectNiche: "Dental Clinics",
    title: "Dentist: Complete Pillar Guide",
    targetKeyword: "dentist",
    bodyText: "## Intro\n\nFinding a dentist requires checking licensing, transparency, and fees—in order to avoid delays.",
    requirements: highReq,
    bundle: {},
    customChecklist: Object.fromEntries(MANUAL_CONTENT_CHECKLIST.map((c) => [c.key, true])),
    internalLinks: [{ url: "https://zelmu.com/docs", label: "Docs" }],
    authorName: "Administrator",
    fixKey: "all",
  });

  assert.ok(fixed.wordCount >= 2400, `Expected >= 2400 words, got ${fixed.wordCount}`);
  const failedAuto = fixed.seoBundle.auditReport?.checks.filter(
    (c) => c.autoFixable && c.status !== "PASS"
  );
  assert.deepEqual(
    failedAuto?.map((c) => `${c.fixKey}:${c.check}:${c.detail}`),
    [],
    "All autoFixable checks should PASS after Auto-Fix All"
  );
});
