import type {
  ContentCitation,
  ContentFaqItem,
  ContentGeoTarget,
  ContentKeyStat,
  ContentRequirements,
  ContentType,
  OsmGeoDataSummary,
} from "./content-engine";

export type IndustryCluster =
  | "healthcare_dental"
  | "healthcare_medical"
  | "finance_legal"
  | "home_local_trades"
  | "saas_b2b"
  | "seo_marketing"
  | "general";

export type TopicSearchIntent =
  | "local_provider"
  | "pricing_cost"
  | "comparison_eval"
  | "how_to_guide";

export type YmylLevel = "high_health" | "high_finance_legal" | "standard";

export interface ParsedSpecialistFacts {
  providerName?: string;
  experienceYears?: string;
  normalizedFacts: string[];
  missingClinicProof: string[];
}

export interface TopicGeography {
  countryCode: ContentGeoTarget;
  countryName: string;
  stateCode?: string;
  stateName?: string;
  city?: string;
  locality?: string;
  zipCode?: string;
  hierarchyLabel: string;
  displayPlace: string;
  precisionLevel: "locality" | "city" | "state" | "country";
}

export interface ContentTypeBlueprint {
  contentType: ContentType;
  label: string;
  structuralGoal: string;
  requiredH2Guides: string[];
}

export interface LocalSeasonalityProfile {
  enabled: boolean;
  seasonWindow: string;
  angleTitle: string;
  readerImpact: string;
  actionTip: string;
  faqQuestion: string;
  faqAnswer: string;
}

export interface ParsedBrandRules {
  bannedTerms: string[];
  requiredPhrases: string[];
  guidelinesSummary: string;
}

export interface TopicContextProfile {
  keyword: string;
  keywordTitle: string;
  industryCluster: IndustryCluster;
  ymylLevel: YmylLevel;
  isSeoTopic: boolean;
  searchIntent: TopicSearchIntent;
  geography: TopicGeography;
  customerPersona: string;
  demographyNote: string;
  useCaseSummary: string;
  ymylDisclaimer: string;
  authorityReference: { title: string; publisher: string; url?: string };
  specialistFacts: ParsedSpecialistFacts;
  avoidTerms: string[];
  blueprint: ContentTypeBlueprint;
  seasonality: LocalSeasonalityProfile;
  brandRules: ParsedBrandRules;
}

const US_STATE_CODES: Record<string, string> = {
  al: "Alabama",
  ak: "Alaska",
  az: "Arizona",
  ar: "Arkansas",
  ca: "California",
  co: "Colorado",
  ct: "Connecticut",
  de: "Delaware",
  fl: "Florida",
  ga: "Georgia",
  hi: "Hawaii",
  id: "Idaho",
  il: "Illinois",
  in: "Indiana",
  ia: "Iowa",
  ks: "Kansas",
  ky: "Kentucky",
  la: "Louisiana",
  me: "Maine",
  md: "Maryland",
  ma: "Massachusetts",
  mi: "Michigan",
  mn: "Minnesota",
  ms: "Mississippi",
  mo: "Missouri",
  mt: "Montana",
  ne: "Nebraska",
  nv: "Nevada",
  nh: "New Hampshire",
  nj: "New Jersey",
  nm: "New Mexico",
  ny: "New York",
  nc: "North Carolina",
  nd: "North Dakota",
  oh: "Ohio",
  ok: "Oklahoma",
  or: "Oregon",
  pa: "Pennsylvania",
  ri: "Rhode Island",
  sc: "South Carolina",
  sd: "South Dakota",
  tn: "Tennessee",
  tx: "Texas",
  ut: "Utah",
  vt: "Vermont",
  va: "Virginia",
  wa: "Washington",
  wv: "West Virginia",
  wi: "Wisconsin",
  wy: "Wyoming",
};

const KNOWN_CITY_HINTS: Record<
  string,
  { countryCode: ContentGeoTarget; stateCode?: string; stateName: string }
> = {
  "texas city": { countryCode: "US", stateCode: "TX", stateName: "Texas" },
  houston: { countryCode: "US", stateCode: "TX", stateName: "Texas" },
  austin: { countryCode: "US", stateCode: "TX", stateName: "Texas" },
  dallas: { countryCode: "US", stateCode: "TX", stateName: "Texas" },
  "new york": { countryCode: "US", stateCode: "NY", stateName: "New York" },
  chicago: { countryCode: "US", stateCode: "IL", stateName: "Illinois" },
  miami: { countryCode: "US", stateCode: "FL", stateName: "Florida" },
  losangeles: { countryCode: "US", stateCode: "CA", stateName: "California" },
  "los angeles": { countryCode: "US", stateCode: "CA", stateName: "California" },
  kolkata: { countryCode: "IN", stateCode: "WB", stateName: "West Bengal" },
  howrah: { countryCode: "IN", stateCode: "WB", stateName: "West Bengal" },
  mumbai: { countryCode: "IN", stateCode: "MH", stateName: "Maharashtra" },
  pune: { countryCode: "IN", stateCode: "MH", stateName: "Maharashtra" },
  delhi: { countryCode: "IN", stateCode: "DL", stateName: "Delhi NCR" },
  "new delhi": { countryCode: "IN", stateCode: "DL", stateName: "Delhi NCR" },
  bengaluru: { countryCode: "IN", stateCode: "KA", stateName: "Karnataka" },
  bangalore: { countryCode: "IN", stateCode: "KA", stateName: "Karnataka" },
  hyderabad: { countryCode: "IN", stateCode: "TG", stateName: "Telangana" },
  chennai: { countryCode: "IN", stateCode: "TN", stateName: "Tamil Nadu" },
  london: { countryCode: "UK", stateName: "Greater London" },
  manchester: { countryCode: "UK", stateName: "Greater Manchester" },
  sydney: { countryCode: "AU", stateCode: "NSW", stateName: "New South Wales" },
  melbourne: { countryCode: "AU", stateCode: "VIC", stateName: "Victoria" },
};

const GEO_COUNTRY_NAME: Record<ContentGeoTarget, string> = {
  GLOBAL: "International",
  US: "United States",
  UK: "United Kingdom",
  IN: "India",
  AU: "Australia",
  EU: "Europe",
};

export function toTitleCaseSmart(raw: string): string {
  const small = new Set([
    "in",
    "on",
    "at",
    "of",
    "for",
    "and",
    "or",
    "the",
    "to",
    "a",
    "an",
    "with",
    "near",
  ]);
  const words = String(raw || "").trim().split(/\s+/).filter(Boolean);
  return words
    .map((w, idx) => {
      const low = w.toLowerCase();
      if (idx > 0 && idx < words.length - 1 && small.has(low)) return low;
      if (US_STATE_CODES[low] && idx === words.length - 1) return low.toUpperCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ");
}

function resolveStateInput(rawState?: string): { code?: string; name?: string } {
  const s = String(rawState || "").trim();
  if (!s) return {};
  const low = s.toLowerCase();
  if (US_STATE_CODES[low]) {
    return { code: low.toUpperCase(), name: US_STATE_CODES[low] };
  }
  for (const [code, full] of Object.entries(US_STATE_CODES)) {
    if (full.toLowerCase() === low) {
      return { code: code.toUpperCase(), name: full };
    }
  }
  return { name: toTitleCaseSmart(s) };
}

export function extractGeography(
  keyword: string,
  requirementsOrGeo:
    | ContentGeoTarget
    | (Pick<ContentRequirements, "geoTarget" | "geoState" | "geoCity" | "geoLocality"> & {
        customInstructions?: string;
        title?: string;
      })
): TopicGeography {
  const reqObj =
    typeof requirementsOrGeo === "string"
      ? { geoTarget: requirementsOrGeo }
      : requirementsOrGeo;

  let countryCode: ContentGeoTarget = reqObj.geoTarget || "GLOBAL";
  let stateCode: string | undefined;
  let stateName: string | undefined;
  let city: string | undefined;
  let locality: string | undefined;

  const combinedText = [keyword, reqObj.title || "", reqObj.customInstructions || ""]
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  const zipMatch = /\b(\d{5}(?:-\d{4})?|\d{6})\b/.exec(combinedText);
  const zipCode = zipMatch?.[1];

  // Pattern 1: "... in/near <Locality>, <City>, <ST?>" or "... in/near <City>, <ST?>"
  const commaInMatch = /\b(?:in|near|around|at)\s+([a-z0-9\s.'-]{2,35}),\s*([a-z0-9\s.'-]{2,35})(?:,\s*([a-z]{2,20}))?/i.exec(
    keyword.trim()
  );
  if (commaInMatch) {
    const p1 = toTitleCaseSmart(commaInMatch[1].trim());
    const p2 = toTitleCaseSmart(commaInMatch[2].trim());
    const p3 = commaInMatch[3]?.trim();
    if (p3) {
      locality = p1;
      city = p2;
      const st = resolveStateInput(p3);
      stateCode = st.code;
      stateName = st.name;
    } else {
      const p2State = resolveStateInput(p2);
      if (US_STATE_CODES[p2.toLowerCase()] || p2State.code) {
        city = p1;
        stateCode = p2State.code;
        stateName = p2State.name;
      } else {
        locality = p1;
        city = p2;
      }
    }
  } else {
    // Pattern 2: "... in/near <Locality?> <City> <ST>" (e.g. "dentist in texas city tx" or "in downtown texas city tx")
    const inMatch = /\b(?:in|near|around|at)\s+([a-z0-9\s'-]{2,48})$/i.exec(
      keyword.replace(/\b\d{5,6}\b/g, "").trim()
    );
    if (inMatch) {
      const tokens = inMatch[1].trim().split(/\s+/);
      const last = tokens[tokens.length - 1]?.toLowerCase();
      if (tokens.length >= 2 && last && US_STATE_CODES[last]) {
        const rawCityArea = tokens.slice(0, -1).join(" ");
        const matchedCityKey = Object.keys(KNOWN_CITY_HINTS).find((k) =>
          rawCityArea.toLowerCase().endsWith(k)
        );
        if (matchedCityKey && rawCityArea.length > matchedCityKey.length + 1) {
          locality = toTitleCaseSmart(
            rawCityArea.slice(0, rawCityArea.length - matchedCityKey.length).trim()
          );
          city = toTitleCaseSmart(matchedCityKey);
        } else {
          city = toTitleCaseSmart(rawCityArea);
        }
        stateCode = last.toUpperCase();
        stateName = US_STATE_CODES[last];
        if (countryCode === "GLOBAL") countryCode = "US";
      } else {
        const rawArea = inMatch[1].trim();
        const matchedCityKey = Object.keys(KNOWN_CITY_HINTS).find((k) =>
          rawArea.toLowerCase().endsWith(k)
        );
        if (matchedCityKey && rawArea.length > matchedCityKey.length + 1) {
          locality = toTitleCaseSmart(
            rawArea.slice(0, rawArea.length - matchedCityKey.length).trim()
          );
          city = toTitleCaseSmart(matchedCityKey);
        } else {
          city = toTitleCaseSmart(rawArea);
        }
      }
    }
  }

  // Enrich missing state/country from known city table
  if (city && (!stateName || countryCode === "GLOBAL")) {
    const hint = KNOWN_CITY_HINTS[city.toLowerCase()];
    if (hint) {
      if (!stateName) {
        stateName = hint.stateName;
        stateCode = stateCode || hint.stateCode;
      }
      if (countryCode === "GLOBAL") countryCode = hint.countryCode;
    }
  }

  // Apply explicit hierarchical overrides from requirements (Country -> State -> City -> Locality)
  if (reqObj.geoState?.trim()) {
    const resolved = resolveStateInput(reqObj.geoState);
    stateName = resolved.name || stateName;
    stateCode = resolved.code || stateCode;
    if (resolved.code && countryCode === "GLOBAL") countryCode = "US";
  }
  if (reqObj.geoCity?.trim()) {
    city = toTitleCaseSmart(reqObj.geoCity);
    if (!stateName) {
      const hint = KNOWN_CITY_HINTS[city.toLowerCase()];
      if (hint) {
        stateName = hint.stateName;
        stateCode = stateCode || hint.stateCode;
        if (countryCode === "GLOBAL") countryCode = hint.countryCode;
      }
    }
  }
  if (reqObj.geoLocality?.trim()) {
    locality = toTitleCaseSmart(reqObj.geoLocality);
  }

  const countryName = GEO_COUNTRY_NAME[countryCode] || "United States";
  const cityState = city
    ? stateCode
      ? `${city}, ${stateCode}`
      : stateName
      ? `${city}, ${stateName}`
      : city
    : stateName || "";

  let displayPlace =
    countryName === "International" ? "your local area" : countryName;
  if (locality && cityState) {
    displayPlace = `${locality}, ${cityState}`;
  } else if (locality && !cityState) {
    displayPlace =
      countryCode === "GLOBAL" ? locality : `${locality}, ${countryName}`;
  } else if (cityState) {
    displayPlace = cityState;
  }
  if (zipCode && cityState && !displayPlace.includes(zipCode)) {
    displayPlace = `${displayPlace} ${zipCode}`;
  }

  const hierarchyParts = [
    countryName !== "International" ? countryName : undefined,
    stateName,
    city,
    locality ? (zipCode ? `${locality} (${zipCode})` : locality) : zipCode ? `ZIP/PIN ${zipCode}` : undefined,
  ].filter(Boolean) as string[];

  const precisionLevel: TopicGeography["precisionLevel"] = locality
    ? "locality"
    : city
    ? "city"
    : stateName
    ? "state"
    : "country";

  return {
    countryCode,
    countryName,
    stateCode,
    stateName,
    city,
    locality,
    zipCode,
    hierarchyLabel:
      hierarchyParts.length > 0 ? hierarchyParts.join(" -> ") : countryName,
    displayPlace,
    precisionLevel,
  };
}

export function parseSpecialistInstructions(
  raw: string,
  proof?: {
    businessAddress?: string;
    businessPhone?: string;
    businessHours?: string;
    priceRangeNote?: string;
    acceptedPayments?: string;
  }
): ParsedSpecialistFacts {
  const txt = String(raw || "").trim();
  const normalizedFacts: string[] = [];
  let providerName: string | undefined;
  let experienceYears: string | undefined;

  if (txt) {
    const drMatch =
      /(?:dr\.?\s*name\s*(?:is|:|=)\s*|doctor\s*(?:is|:|=)\s*|dr\.?\s+)([a-z][a-z.'\s]{1,35}?)(?=,|;|$|\s+\d|\s+with\b)/i.exec(
        txt
      );
    if (drMatch?.[1]) {
      const cleanName = toTitleCaseSmart(
        drMatch[1].replace(/^dr\.?\s*/i, "").trim()
      );
      if (cleanName) providerName = `Dr. ${cleanName}`;
    }

    const expMatch =
      /(\d+\+?\s*(?:years?|yrs?)\s*(?:of)?\s*(?:exp(?:erience)?|practice)?)/i.exec(
        txt
      );
    if (expMatch?.[1]) {
      const numOnly = /(\d+\+?)/.exec(expMatch[1])?.[1] || "10+";
      experienceYears = `${numOnly} years of clinical/hands-on experience`;
    }

    if (providerName && experienceYears) {
      normalizedFacts.push(`${providerName} brings ${experienceYears}.`);
    } else if (providerName) {
      normalizedFacts.push(`Lead practitioner noted in brief: ${providerName}.`);
    } else if (experienceYears) {
      normalizedFacts.push(`Team experience noted: ${experienceYears}.`);
    }

    const leftover = txt
      .replace(/dr\.?\s*name\s*(?:is|:|=)\s*[^,;]+/gi, "")
      .replace(/\d+\+?\s*(?:years?|yrs?)\s*(?:of)?\s*(?:exp(?:erience)?|practice)?/gi, "")
      .replace(/^[,;\s.-]+|[,;\s.-]+$/g, "")
      .trim();
    if (leftover.length >= 6) {
      normalizedFacts.push(leftover);
    }
  }

  if (proof?.businessAddress) normalizedFacts.push(`Address: ${proof.businessAddress}`);
  if (proof?.businessPhone) normalizedFacts.push(`Phone: ${proof.businessPhone}`);
  if (proof?.businessHours) normalizedFacts.push(`Hours: ${proof.businessHours}`);
  if (proof?.priceRangeNote) normalizedFacts.push(`Fee range: ${proof.priceRangeNote}`);
  if (proof?.acceptedPayments) normalizedFacts.push(`Accepted payments/insurance: ${proof.acceptedPayments}`);

  const combinedProof = [
    txt,
    proof?.businessAddress || "",
    proof?.businessPhone || "",
    proof?.businessHours || "",
  ].join(" ");

  const missingClinicProof: string[] = [];
  if (!proof?.businessAddress && !/\b(address|street|blvd|ave|hwy|road|ste|suite|sector|lane)\b/i.test(combinedProof)) {
    missingClinicProof.push("verified street address & suite");
  }
  if (!proof?.businessPhone && !/\b(\+?\d[\d\s()-]{7,})\b/.test(combinedProof)) {
    missingClinicProof.push("office phone & emergency contact hours");
  }
  if (!/\b(dds|dmd|md|jd|cpa|license\s*#|npi|bds|mds)\b/i.test(txt)) {
    missingClinicProof.push("formal degree/board license number");
  }

  return { providerName, experienceYears, normalizedFacts, missingClinicProof };
}

export function getContentTypeBlueprint(
  contentType: ContentType,
  ctx: Pick<
    TopicContextProfile,
    "keywordTitle" | "geography" | "customerPersona" | "industryCluster"
  >
): ContentTypeBlueprint {
  const place = ctx.geography.displayPlace;
  const localLabel = ctx.geography.locality || ctx.geography.city || place;

  if (contentType === "comparison") {
    return {
      contentType,
      label: "Side-by-Side Comparison / VS Review",
      structuralGoal:
        "Give a clear side-by-side comparison matrix, pros and cons of Option A vs Option B, total cost breakdown, and scenario-based winner recommendations.",
      requiredH2Guides: [
        `Quick Verdict: Which ${ctx.keywordTitle} Option Fits Best`,
        `Side-by-Side Feature, Quality & Pricing Comparison Matrix`,
        `Option A vs Option B: Pros, Cons & Real Trade-Offs`,
        `Total 12-Month Cost & Hidden Add-On Comparison`,
        `How Readers in ${place} Should Decide`,
      ],
    };
  }
  if (contentType === "listicle") {
    return {
      contentType,
      label: "Ranked Top List / Best Picks",
      structuralGoal:
        "Use clearly numbered ## 1., ## 2., ## 3., ## 4., ## 5. ranked picks with Best-For badges, key strengths, watch-outs, and a scoring rubric table.",
      requiredH2Guides: [
        `How We Evaluated Top ${ctx.keywordTitle} Options in ${place}`,
        `## 1. Best Overall Pick for Balanced Quality & Value`,
        `## 2. Best Budget-Friendly Choice Without Hidden Fees`,
        `## 3. Best Local Specialist Option in ${localLabel}`,
        `## 4. Best Fast-Turnaround / Urgent Care Choice`,
        `## 5. Best Long-Term Comprehensive Care Option`,
        `Quick Comparison Summary & Buyer Checklist`,
      ],
    };
  }
  if (contentType === "service") {
    return {
      contentType,
      label: "Service & Consultation Conversion Page",
      structuralGoal:
        "Explain exact deliverables included, who this service fits, pricing packages table, 4-step service workflow, trust proof, and clear consultation CTA.",
      requiredH2Guides: [
        `Who Our ${ctx.keywordTitle} Service Helps in ${place}`,
        `Exact Deliverables & Included Service Scope`,
        `Transparent Service Tiers & What Drives Pricing`,
        `Our 4-Step Delivery Process From Booking to Follow-Up`,
        `Verified Credentials, Standards & Guarantees`,
        `Book Your Consultation or Verify Availability`,
      ],
    };
  }
  if (contentType === "local") {
    return {
      contentType,
      label: "Hyper-Local Area Page (Country -> State -> City -> Locality)",
      structuralGoal:
        "Center the reader in the exact Country -> State -> City -> Locality corridor, covering neighborhood access, nearby landmarks/commute, local licensing/board lookup, transparent pricing, and emergency support.",
      requiredH2Guides: [
        `${ctx.keywordTitle} in ${place}: Local Care & What to Check First`,
        `Local Coverage (${ctx.geography.hierarchyLabel}) & Neighborhood Access`,
        `Verified Credentials, Licensing & Trust Signals`,
        `Local Services, Insurance & Transparent Cost Expectations`,
        `First-Visit Prep & Questions for Nearby Residents in ${localLabel}`,
        `Same-Day Urgent Care, Red Flags & Next Steps`,
      ],
    };
  }
  if (contentType === "custom") {
    return {
      contentType,
      label: "Custom Structured Brief",
      structuralGoal:
        "Follow custom brief rules closely while maintaining crystal-clear reader utility, structured tables, proof, and accurate local geography.",
      requiredH2Guides: [
        `Core Overview: ${ctx.keywordTitle} (${place})`,
        `Essential Decision Criteria & Proof Points`,
        `Scope, Cost & Practical Comparison`,
        `Action Steps & Final Recommendations`,
      ],
    };
  }
  return {
    contentType: "guide",
    label: "Step-by-Step How-To & Authority Guide",
    structuralGoal:
      "Teach the reader step by step: what problem this solves, prerequisites before starting, numbered Step 1..Step 5 execution walkthrough, cost/risks table, and troubleshooting checklist.",
    requiredH2Guides: [
      `Understanding ${ctx.keywordTitle} in ${place}`,
      `Prerequisites & What to Prepare Before Starting`,
      `Step 1 to Step 5: Complete Practical Walkthrough`,
      `Realistic Cost Ranges & Timeline Expectations`,
      `Common Mistakes, Red Flags & How to Avoid Them`,
      `Action Checklist & Summary`,
    ],
  };
}

export function parseBrandAndBriefRules(
  customInstructions?: string | null,
  projectGuidelines?: string | null,
  projectCompetitors?: string | null
): ParsedBrandRules {
  const combined = [projectGuidelines || "", customInstructions || ""].filter(Boolean).join("\n");
  const bannedTerms = new Set<string>();
  const requiredPhrases = new Set<string>();

  for (const m of combined.matchAll(/(?:avoid|never say|do not mention|don't mention|banned)\s*:\s*([^\n.;]+)/gi)) {
    for (const part of m[1].split(",")) {
      const clean = part.trim().toLowerCase();
      if (clean.length >= 2) bannedTerms.add(clean);
    }
  }
  for (const m of combined.matchAll(/(?:must include|always mention|include keyword)\s*:\s*([^\n.;]+)/gi)) {
    for (const part of m[1].split(",")) {
      const clean = part.trim();
      if (clean.length >= 2) requiredPhrases.add(clean);
    }
  }
  if (projectCompetitors?.trim()) {
    for (const comp of projectCompetitors.split(/[\n,;]+/)) {
      const c = comp.trim().toLowerCase().replace(/^https?:\/\/(?:www\.)?/, "").replace(/\/.*$/, "");
      if (c.length >= 3) bannedTerms.add(c);
    }
  }

  return {
    bannedTerms: Array.from(bannedTerms).slice(0, 12),
    requiredPhrases: Array.from(requiredPhrases).slice(0, 8),
    guidelinesSummary: [projectGuidelines, customInstructions].filter(Boolean).join(" | ").slice(0, 320),
  };
}

export function getLocalSeasonalityProfile(params: {
  geo: TopicGeography;
  cluster: IndustryCluster;
  seasonMode?: "off" | "auto_current" | "custom";
  seasonFocus?: string;
  referenceDate?: Date;
}): LocalSeasonalityProfile {
  const mode = params.seasonMode ?? "auto_current";
  const place = params.geo.displayPlace;
  const localArea = params.geo.locality || params.geo.city || place;
  if (mode === "off") {
    return {
      enabled: false,
      seasonWindow: "Evergreen",
      angleTitle: "",
      readerImpact: "",
      actionTip: "",
      faqQuestion: "",
      faqAnswer: "",
    };
  }

  const now = params.referenceDate ?? new Date();
  const month = now.getMonth() + 1; // 1..12
  const monthName = now.toLocaleString("en-US", { month: "long" });
  const year = now.getFullYear();

  if (mode === "custom" && params.seasonFocus?.trim()) {
    const custom = params.seasonFocus.trim();
    return {
      enabled: true,
      seasonWindow: custom,
      angleTitle: `${custom} Impact for ${place}`,
      readerImpact: `Residents in ${localArea} should plan around ${custom}, as demand, clinic hours, and waitlists shift noticeably across ${place}.`,
      actionTip: `Book early ahead of peak ${custom} congestion and confirm holiday or weather contingency hours.`,
      faqQuestion: `How does ${custom} affect scheduling or pricing in ${place}?`,
      faqAnswer: `During ${custom}, peak appointment slots fill quickly across ${localArea}. Confirm priority windows, coverage deadlines, and backup hours ahead of time.`,
    };
  }

  // Country x State x Niche calendar signals
  const isUS = params.geo.countryCode === "US" || params.geo.countryCode === "GLOBAL";
  const isIndia = params.geo.countryCode === "IN";
  const isGulfCoast = params.geo.stateCode === "TX" || params.geo.stateCode === "FL" || params.geo.stateCode === "LA";

  if (params.cluster === "healthcare_dental" || params.cluster === "healthcare_medical") {
    if (month === 11 || month === 12) {
      const windowLbl = isUS ? `Year-End Benefits & Winter Holidays (${monthName} ${year})` : `Winter & Festive Period (${monthName} ${year})`;
      return {
        enabled: true,
        seasonWindow: windowLbl,
        angleTitle: isUS
          ? `Year-End Insurance Reset & Holiday Hours in ${place}`
          : `Holiday Scheduling & Urgent Care Prep in ${place}`,
        readerImpact: isUS
          ? `Many US PPO dental and HSA/FSA plans reset unused annual maximums on December 31. Clinics across ${localArea} experience heavy demand in ${monthName}, while holiday closures make advance booking essential.`
          : `Festive closures and cooler weather can tighten evening appointment slots across ${localArea}.`,
        actionTip: isUS
          ? `Verify remaining ${year} PPO dental benefits now and ask about phased work before December 31 cutoff.`
          : `Confirm holiday emergency numbers and morning urgent walk-in cutoffs around ${place}.`,
        faqQuestion: isUS
          ? `Do unused PPO dental benefits expire at year-end in ${params.geo.stateName || place}?`
          : `Are dental and medical clinics open for urgent visits over seasonal holidays in ${localArea}?`,
        faqAnswer: isUS
          ? `Yes, most calendar-year PPO dental plans reset unused annual benefits on December 31 with zero rollover, so booking checkups or pending fillings in ${monthName} prevents losing covered benefits.`
          : `Trusted practices post adjusted holiday schedules in advance and hold reserved morning urgent-care slots—call ahead to confirm same-day availability.`,
      };
    }
    if (month >= 7 && month <= 9) {
      return {
        enabled: true,
        seasonWindow: `Back-to-School & Late Summer (${monthName} ${year})`,
        angleTitle: isGulfCoast
          ? `Back-to-School Checkups & Gulf Hurricane Contingency in ${place}`
          : `Late-Summer Family & School-Year Prep in ${place}`,
        readerImpact: `Late summer brings school sports physicals, pediatric checkups, and storm-season rescheduling risk across ${localArea}.`,
        actionTip: `Schedule family cleanings or athletic mouthguard fittings two weeks before school terms open.`,
        faqQuestion: `When should families around ${localArea} book school checkups?`,
        faqAnswer: `Late July through early September slots fill fastest right before school starts—booking two weeks ahead secures preferred after-school times.`,
      };
    }
    if (isIndia && month >= 6 && month <= 9) {
      return {
        enabled: true,
        seasonWindow: `Monsoon Care Season (${monthName} ${year})`,
        angleTitle: `Monsoon Commute & Sensitive Care Considerations in ${place}`,
        readerImpact: `Heavy rains and traffic delays around ${localArea} make flexible rescheduling policies and nearby clinic access crucial.`,
        actionTip: `Check rainy-day buffer times, indoor parking, and tele-triage follow-up options.`,
        faqQuestion: `How do local clinics handle monsoon rescheduling around ${localArea}?`,
        faqAnswer: `Most neighborhood clinics in ${place} offer penalty-free weather rescheduling and morning slots to avoid peak evening waterlogging.`,
      };
    }
    return {
      enabled: true,
      seasonWindow: `${monthName} ${year} Local Schedule`,
      angleTitle: `Seasonal Demand & Benefit Timing (${monthName} ${year})`,
      readerImpact: `New-year benefit rollovers, spring allergies, or mid-year deductible tracking change when patients around ${localArea} schedule care.`,
      actionTip: `Confirm new-plan deductible status, morning urgent slots, and Saturday hours early in the month.`,
      faqQuestion: `When is the easiest time to get a quick appointment in ${localArea}?`,
      faqAnswer: `Mid-week mornings (Tuesday through Thursday) usually have the shortest wait times, while Fridays and evenings book earliest.`,
    };
  }

  if (params.cluster === "finance_legal") {
    const windowLbl = isIndia ? `FY Compliance Cycle (${monthName} ${year})` : `Tax & Quarterly Window (${monthName} ${year})`;
    return {
      enabled: true,
      seasonWindow: windowLbl,
      angleTitle: `${windowLbl} Filing & Deadline Readiness in ${place}`,
      readerImpact: isIndia
        ? `FY March 31 closing and July ITR timelines spike advisor demand across ${localArea}.`
        : `Quarterly estimated payments and year-end tax/legal cutoffs tighten turnaround windows in ${place}.`,
      actionTip: `Gather statements 3-4 weeks ahead of statutory deadlines to avoid rush fees.`,
      faqQuestion: `How early should clients in ${place} engage an advisor before filing deadlines?`,
      faqAnswer: `Engage a licensed specialist at least four weeks ahead of federal or state cutoffs so document audits happen calmly without extension surcharges.`,
    };
  }

  if (params.cluster === "home_local_trades") {
    const winterRisk = month === 12 || month <= 2;
    return {
      enabled: true,
      seasonWindow: `${monthName} ${year} Weather Window`,
      angleTitle: winterRisk
        ? `Cold-Snap & Holiday Dispatch Readiness in ${place}`
        : `Peak Weather Load & Storm Prep in ${place}`,
      readerImpact: winterRisk
        ? `Cold snaps trigger sudden pipe, heating, and roof emergencies across ${localArea}, pushing emergency dispatch queues higher.`
        : `High summer temperatures and seasonal storms strain systems across ${place}, making preventive inspections cheaper than peak-heat breakdowns.`,
      actionTip: `Schedule off-peak inspections before extreme heat or freezes hit ${localArea}.`,
      faqQuestion: `Are emergency home service rates higher during extreme weather in ${place}?`,
      faqAnswer: `Peak heatwaves, freezes, and storm surges raise after-hours demand across ${localArea}; always ask for written diagnostic vs dispatch fees upfront.`,
    };
  }

  return {
    enabled: true,
    seasonWindow: `${monthName} ${year} Planning Cycle`,
    angleTitle: `Seasonal Demand & Planning Impact (${monthName} ${year})`,
    readerImpact: `Budget resets, Q4/Q1 procurement windows, and regional demand shifts in ${place} directly impact turnaround times and pricing tiers.`,
    actionTip: `Lock written quotes and onboarding milestones before end-of-quarter surges.`,
    faqQuestion: `Does timing in ${monthName} affect pricing or onboarding speed?`,
    faqAnswer: `Quarter-end and year-end cycles often bring promotional bundles alongside busier implementation queues—confirming milestones in writing protects timelines.`,
  };
}

export function analyzeTopicContext(params: {
  title: string;
  keyword: string;
  requirements: ContentRequirements;
  projectName: string;
  projectDomain: string;
  projectNiche?: string | null;
  projectGuidelines?: string | null;
  projectCompetitors?: string | null;
  referenceDate?: Date;
}): TopicContextProfile {
  const combined =
    `${params.title} ${params.keyword} ${params.projectNiche || ""} ${params.requirements.customInstructions || ""}`.toLowerCase();

  const isSeoTopic =
    /\b(seo|backlink|serp|schema markup|json-ld|keyword research|link building|canonical|robots\.txt|search console|ahrefs|semrush|ranking tracker)\b/i.test(
      `${params.title} ${params.keyword}`
    );

  let industryCluster: IndustryCluster = "general";
  if (
    /\b(dentist|dental|orthodont|braces|invisalign|implant|root canal|tooth|teeth|gum|oral surgery|hygienist)\b/.test(
      combined
    )
  ) {
    industryCluster = "healthcare_dental";
  } else if (
    /\b(doctor|clinic|physician|hospital|medical|dermatolog|cardiolog|pediatric|urgent care|chiropract|therapist|mental health|pharmacy)\b/.test(
      combined
    )
  ) {
    industryCluster = "healthcare_medical";
  } else if (
    /\b(lawyer|attorney|law firm|legal|loan|mortgage|tax|cpa|insurance|credit card|bank|investing|retirement)\b/.test(
      combined
    )
  ) {
    industryCluster = "finance_legal";
  } else if (
    /\b(plumber|plumbing|hvac|ac repair|roofing|electrician|handyman|locksmith|pest control|cleaning service|landscaping|auto repair)\b/.test(
      combined
    )
  ) {
    industryCluster = "home_local_trades";
  } else if (isSeoTopic) {
    industryCluster = "seo_marketing";
  } else if (
    /\b(software|saas|crm|erp|api|cloud|devops|automation|analytics|app|platform|hosting|cybersecurity)\b/.test(
      combined
    )
  ) {
    industryCluster = "saas_b2b";
  }

  const ymylLevel: YmylLevel =
    industryCluster === "healthcare_dental" || industryCluster === "healthcare_medical"
      ? "high_health"
      : industryCluster === "finance_legal"
      ? "high_finance_legal"
      : "standard";

  const geo = extractGeography(params.keyword, {
    ...params.requirements,
    title: params.title,
    customInstructions: params.requirements.customInstructions,
  });
  const spec = parseSpecialistInstructions(params.requirements.customInstructions, {
    businessAddress: params.requirements.businessAddress,
    businessPhone: params.requirements.businessPhone,
    businessHours: params.requirements.businessHours,
    priceRangeNote: params.requirements.priceRangeNote,
    acceptedPayments: params.requirements.acceptedPayments,
  });

  let searchIntent: TopicSearchIntent = "how_to_guide";
  if (
    params.requirements.contentType === "comparison" ||
    params.requirements.contentType === "listicle" ||
    /\b(vs|compare|best|top\s+\d+|alternative)\b/.test(combined)
  ) {
    searchIntent = "comparison_eval";
  } else if (/\b(cost|price|how much|fee|fees|estimate|pricing|affordable)\b/.test(combined)) {
    searchIntent = "pricing_cost";
  } else if (
    params.requirements.contentType === "local" ||
    params.requirements.contentType === "service" ||
    Boolean(geo.city || geo.locality) ||
    /\bnear me\b/.test(combined)
  ) {
    searchIntent = "local_provider";
  }

  const place = geo.displayPlace;
  let customerPersona = `Buyers and residents in ${place} researching ${params.keyword}`;
  let demographyNote = `Individuals, families, and local decision-makers in ${place} (${geo.hierarchyLabel})`;
  let useCaseSummary = `Comparing practical options, realistic pricing, and verified local providers`;
  let ymylDisclaimer = "";
  let authorityReference: { title: string; publisher: string; url?: string } = {
    title: `${params.projectName} Official Resource`,
    publisher: params.projectDomain,
    url: params.requirements.targetUrl || `https://${params.projectDomain}/`,
  };

  if (industryCluster === "healthcare_dental") {
    customerPersona = `Patients, parents, and nearby residents in ${place} looking for a trustworthy dentist`;
    demographyNote = `Adults, families with children, commuters, and patients needing urgent tooth-pain care across ${geo.hierarchyLabel}`;
    useCaseSummary = `Preventive dental cleanings and X-rays, tooth-colored fillings, crowns, root canals, emergency pain relief, and clear fee estimates`;
    const isTexas = geo.stateCode === "TX";
    const isIndia = geo.countryCode === "IN";
    const isUk = geo.countryCode === "UK";
    if (isTexas) {
      ymylDisclaimer = `Medical & Dental Notice: This guide provides general patient education, not personal medical diagnosis. Always confirm current Texas State Board of Dental Examiners (TSBDE) licensing and consult a licensed DDS or DMD directly before starting treatment.`;
      authorityReference = {
        title: "Texas State Board of Dental Examiners (TSBDE) License Lookup",
        publisher: "State of Texas",
        url: "https://tsbde.texas.gov/",
      };
    } else if (isIndia) {
      ymylDisclaimer = `Medical & Dental Notice: General patient guidance only, not a clinical diagnosis. Verify Dental Council of India (DCI) or State Dental Council registration and consult a licensed BDS/MDS dentist in person.`;
      authorityReference = {
        title: "Dental Council of India (DCI) Dentist Registry",
        publisher: "Dental Council of India",
        url: "https://dciindia.gov.in/",
      };
    } else if (isUk) {
      ymylDisclaimer = `Medical & Dental Notice: Patient education only. Verify General Dental Council (GDC) registration before invasive dental treatment.`;
      authorityReference = {
        title: "General Dental Council (GDC) Register",
        publisher: "GDC UK",
        url: "https://olr.gdc-uk.org/",
      };
    } else {
      ymylDisclaimer = `Medical & Dental Notice: This resource is for patient education only and does not replace an in-person clinical exam by a licensed DDS or DMD.`;
      authorityReference = {
        title: "American Dental Association (ADA) Patient Care Guidelines",
        publisher: "American Dental Association",
        url: "https://www.mouthhealthy.org/",
      };
    }
  } else if (industryCluster === "healthcare_medical") {
    customerPersona = `Patients and caregivers in ${place} evaluating qualified medical care`;
    demographyNote = `Residents across ${geo.hierarchyLabel} comparing credentials, wait times, and insurance coverage`;
    useCaseSummary = `Primary evaluation, diagnostic clarity, urgent consultations, and follow-up treatment`;
    ymylDisclaimer = `Medical Notice: Educational information only. Verify board certification and seek immediate emergency care for severe symptoms.`;
    authorityReference = {
      title: "Federation of State Medical Boards License Verification",
      publisher: "FSMB DocInfo",
      url: "https://www.docinfo.org/",
    };
  } else if (industryCluster === "finance_legal") {
    customerPersona = `Individuals and business owners in ${place} evaluating licensed legal or financial guidance`;
    demographyNote = `Consumers and SMB leaders across ${geo.hierarchyLabel} verifying fiduciary standards and fees`;
    useCaseSummary = `Consultation preparation, transparent fee structures, and verified regulatory standing`;
    ymylDisclaimer = `Disclosure: Educational guide only; does not constitute formal legal or financial advice. Verify state bar or regulatory registration before signing agreements.`;
  } else if (industryCluster === "home_local_trades") {
    customerPersona = `Homeowners and property managers in ${place} needing fast, licensed repair or installation`;
    demographyNote = `Local residents across ${geo.hierarchyLabel} seeking written itemized quotes, insured techs, and emergency dispatch`;
    useCaseSummary = `Same-day inspection, itemized labor and parts estimates, insured technicians, and workmanship guarantees`;
  } else if (industryCluster === "saas_b2b") {
    customerPersona = `Operations leads, managers, and technical evaluators comparing software`;
    demographyNote = `Small teams to mid-market buyers reviewing security, onboarding time, integrations, and ROI`;
    useCaseSummary = `Evaluating features side by side, calculating total seat cost, testing onboarding friction, and checking SLA support`;
  }

  const avoidTerms = isSeoTopic
    ? []
    : [
        "internal links",
        "JSON-LD",
        "schema markup",
        "meta tags",
        "anchor text",
        "backlinks",
        "SERP",
        "how long should a ... page be",
        "SEO executive",
        "ranking positions",
      ];

  const keywordTitle = toTitleCaseSmart(params.keyword.trim());
  const blueprint = getContentTypeBlueprint(params.requirements.contentType, {
    keywordTitle,
    geography: geo,
    customerPersona,
    industryCluster,
  });
  const seasonality = getLocalSeasonalityProfile({
    geo,
    cluster: industryCluster,
    seasonMode: params.requirements.seasonMode,
    seasonFocus: params.requirements.seasonFocus,
    referenceDate: params.referenceDate,
  });
  const brandRules = parseBrandAndBriefRules(
    params.requirements.customInstructions,
    params.projectGuidelines ?? params.requirements.projectGuidelinesNote,
    params.projectCompetitors ?? params.requirements.projectCompetitorsNote
  );

  return {
    keyword: params.keyword.trim(),
    keywordTitle,
    industryCluster,
    ymylLevel,
    isSeoTopic,
    searchIntent,
    geography: geo,
    customerPersona,
    demographyNote,
    useCaseSummary,
    ymylDisclaimer,
    authorityReference,
    specialistFacts: spec,
    avoidTerms,
    blueprint,
    seasonality,
    brandRules,
  };
}

function buildContentTypeSpecificSections(params: {
  ctx: TopicContextProfile;
  projectName: string;
  projectDomain: string;
  primaryLink: string;
  secondaryLink: string;
  includeTables: boolean;
  specialistLine: string | null;
  osmData?: OsmGeoDataSummary | null;
}): string[] {
  const { ctx, projectName, projectDomain, primaryLink, secondaryLink, includeTables, specialistLine, osmData } =
    params;
  const ct = ctx.blueprint.contentType;
  const place = ctx.geography.displayPlace;
  const localArea = ctx.geography.locality || ctx.geography.city || place;
  const isDental = ctx.industryCluster === "healthcare_dental";

  const osmBullets = [
    ...(osmData?.nearbyNeighborhoods?.length
      ? [`- **Nearby Neighborhoods Covered (OpenStreetMap):** ${osmData.nearbyNeighborhoods.join(", ")}`]
      : []),
    ...(osmData?.majorRoads?.length
      ? [`- **Primary Road & Highway Access:** ${osmData.majorRoads.join(", ")}`]
      : []),
    ...(osmData?.nearbyLandmarks?.length
      ? [`- **Local Landmarks & Civic Anchors:** Near ${osmData.nearbyLandmarks.join(", ")}`]
      : []),
    ...(osmData?.transitStops?.length
      ? [`- **Nearby Transit & Station Stops:** ${osmData.transitStops.join(", ")}`]
      : []),
  ];

  const localGeoBlock =
    ctx.geography.locality || ctx.geography.city || ctx.geography.stateName || ct === "local" || osmBullets.length > 0
      ? [
          `## Local Coverage & Access (${ctx.geography.hierarchyLabel})`,
          ``,
          `Searching specifically for ${ctx.keyword} around **${localArea}**${ctx.geography.city && ctx.geography.locality ? ` in **${ctx.geography.city}**` : ""}${ctx.geography.stateName ? `, **${ctx.geography.stateName}**` : ""}? Location logistics matter just as much as clinical or service quality when you need timely follow-up visits or same-day support.`,
          ``,
          ...(osmBullets.length > 0 ? [...osmBullets, ``] : []),
          ...(includeTables
            ? [
                `| Location Tier | Target Scope | What to Confirm Before Visiting |`,
                `| :--- | :--- | :--- |`,
                `| Country & Standards | ${ctx.geography.countryName} | Compliance with national billing and safety norms |`,
                ...(ctx.geography.stateName
                  ? [`| State / Regulatory Body | ${ctx.geography.stateName} | Active state licensing via ${ctx.authorityReference.publisher} |`]
                  : []),
                ...(ctx.geography.city
                  ? [`| City Service Footprint | ${ctx.geography.city} | Same-day availability and typical weekday/Saturday hours |`]
                  : []),
                ...(ctx.geography.locality || osmData?.zipCode
                  ? [`| Neighborhood / Locality | ${ctx.geography.locality || osmData?.locality || localArea}${ctx.geography.zipCode || osmData?.zipCode ? ` (${ctx.geography.zipCode || osmData?.zipCode})` : ""} | Exact suite address, parking, transit access & urgent directions |`]
                  : []),
                ``,
              ]
            : []),
        ]
      : [];

  if (ct === "comparison") {
    return [
      `## Quick Verdict: Comparing ${ctx.keywordTitle} Options in ${place}`,
      ``,
      `When ${ctx.customerPersona.toLowerCase()}, headline promises often look identical on the surface. Comparing providers or solutions side by side by verified credentials, upfront fee clarity, turnaround speed, and post-delivery support ensures you choose the best fit for ${ctx.demographyNote.toLowerCase()}.`,
      ``,
      ...(specialistLine
        ? [
            `If an in-house benchmark such as **${specialistLine}** via [${projectName}](${primaryLink}) is on your shortlist, weigh named accountability heavily against unverified directory alternatives.`,
            ``,
          ]
        : []),
      ...localGeoBlock,
      ...(includeTables
        ? [
            `## Side-by-Side Comparison Matrix (${place})`,
            ``,
            `| Evaluation Criteria | Option A: Specialist-Led Clinic / Team | Option B: High-Volume Chain / Discount Provider | Best Choice For |`,
            `| :--- | :--- | :--- | :--- |`,
            `| Named Accountability | ${specialistLine || "Dedicated named lead"} | Rotating staff assignments | Readers valuing continuity of care |`,
            `| Pricing Transparency | Itemized written pre-visit quote | Base teaser rate plus add-ons | Avoiding surprise invoice line items |`,
            `| Local Coverage | Direct ${place} scheduling | Standardized regional call center | Fast local coordination |`,
            `| Urgent Turnaround | Reserved same-day triage window | Next open central queue slot | Time-sensitive cases |`,
            ``,
          ]
        : []),
      `## Option A vs Option B: Real-World Pros and Cons`,
      ``,
      `- **Option A (Dedicated Specialist Practice / Direct Team) Pros:** Consistent oversight, personalized treatment or workflow planning, direct communication with [${projectName}](${primaryLink}).`,
      `- **Option A Watch-Outs:** Check exact availability windows and confirm insurance or payment plans early.`,
      `- **Option B (Large Chain / Marketplace Alternative) Pros:** Extended weekend hours or multi-branch convenience across ${ctx.geography.city || place}.`,
      `- **Option B Watch-Outs:** Less clinician/lead continuity and standardized packages that may exclude follow-up adjustments.`,
      ``,
      `## Total Cost Comparison & Practical Decision Rule`,
      ``,
      `1. Compare total out-of-pocket cost after insurance, membership discounts, or multi-visit follow-ups rather than initial exam fees alone.`,
      `2. Verify active standing via ${ctx.authorityReference.title} and read full terms on [${projectDomain}](${secondaryLink}).`,
      `3. Choose Option A when trust, complex care, or named accountability (${specialistLine || "verified expert"}) is your top priority.`,
    ];
  }

  if (ct === "listicle") {
    return [
      `## How We Evaluated Top ${ctx.keywordTitle} Choices in ${place}`,
      ``,
      `Rather than listing generic directories, this curated ranking evaluates ${ctx.keyword} options for ${ctx.customerPersona.toLowerCase()} across four measurable criteria: verified credentials (${ctx.authorityReference.publisher}), upfront fee transparency, ${localArea} convenience, and real follow-up responsiveness.`,
      ``,
      ...(includeTables
        ? [
            `## Top Picks at a Glance (${place})`,
            ``,
            `| Rank | Best For | Key Advantage | Verify Before Booking |`,
            `| :--- | :--- | :--- | :--- |`,
            `| #1 | ${specialistLine ? `${specialistLine} (Direct Clinic Fit)` : "Best Overall Verified Option"} | Transparent itemized estimates & direct care | Exact ${localArea} hours & opening |`,
            `| #2 | Budget-Conscious Checkups | Clear flat self-pay or starter packages | Whether full diagnostics are bundled |`,
            `| #3 | Fast Urgent / Same-Day Relief | Reserved emergency triage openings | Walk-in cutoffs & after-hours fee |`,
            `| #4 | Comprehensive Multi-Step Plans | End-to-end phased scheduling | Warranty or follow-up adjustment terms |`,
            `| #5 | Neighborhood Convenience (${localArea}) | Minimal commute & easy parking | Accepted PPO plans or local financing |`,
            ``,
          ]
        : []),
      `## 1. Best Overall Verified Option: ${specialistLine || `${projectName} Direct Practice`}`,
      ``,
      `- **Why it ranks #1:** Combines ${specialistLine || "verified clinical leadership"} with clear written pre-treatment estimates on [${projectName}](${primaryLink}).`,
      `- **Best for:** Readers in ${place} who want predictable communication and continuity across initial evaluation and follow-up visits.`,
      ``,
      `## 2. Best Transparent-Pricing Choice for Routine Care`,
      ``,
      `- **Key strength:** Straightforward starter packages covering initial exam, diagnostic review, and clear preventative plan without surprise billing.`,
      `- **Watch-out:** Always confirm in-network insurance or cash bundle exclusions before arriving.`,
      ``,
      `## 3. Best Local Specialist Option Around ${localArea}`,
      ``,
      `- **Key strength:** Convenient neighborhood access in ${place} paired with direct licensing verification through [${ctx.authorityReference.title}](${ctx.authorityReference.url || primaryLink}).`,
      ``,
      `## 4. Best Rapid-Response Option for Urgent Needs`,
      ``,
      `- **Key strength:** Structured daily slots for unexpected emergencies so minor discomfort never turns into a costly hospitalization.`,
      ``,
      `## 5. Best Comprehensive Long-Term Plan Provider`,
      ``,
      `- **Key strength:** Handles phased multi-visit roadmaps under one roof so records stay unified across your entire care timeline.`,
      ``,
      ...localGeoBlock,
      `## Final Selection Checklist`,
      ``,
      `1. Shortlist your top two picks near ${localArea} based on hours and insurance acceptance.`,
      `2. Verify active licensing and confirm the exact scope on [${projectName}](${primaryLink}).`,
      `3. Ask for written itemized pricing prior to your first full commitment.`,
    ];
  }

  if (ct === "service") {
    return [
      `## How Our ${ctx.keywordTitle} Service Helps Clients in ${place}`,
      ``,
      `Delivering dependable ${ctx.keyword} requires clear scope upfront, qualified specialists in charge, and zero billing surprises. Through [${projectName}](${primaryLink}), ${ctx.customerPersona.toLowerCase()} get documented expectations from first consultation through ongoing support.`,
      ``,
      ...(specialistLine
        ? [
            `**Featured Lead Specialist:** ${specialistLine}. Verify current service availability, consultation slots, and credentials directly on [${projectName}](${primaryLink}).`,
            ``,
          ]
        : []),
      `## Exact Deliverables & Included Service Scope`,
      ``,
      `- Comprehensive first-visit assessment and diagnostic baseline (${ctx.useCaseSummary}).`,
      `- Written itemized scope separating essential priorities from optional upgrades.`,
      `- Clear post-service follow-up guidance and direct office point of contact in ${place}.`,
      `- Transparent insurance, payment plan, or milestone billing reviewed before starting.`,
      ``,
      ...localGeoBlock,
      ...(includeTables
        ? [
            `## Service Tiers & Pricing Expectations`,
            ``,
            `| Service Tier | Ideal Situation | Core Included Deliverables | Typical Cadence |`,
            `| :--- | :--- | :--- | :--- |`,
            `| Initial Assessment Package | First-time visit or second opinion | Full evaluation, diagnostic check, written action roadmap | 1 scheduled session |`,
            `| Standard Core Service | Most common local needs in ${place} | Complete execution + post-care comfort / follow-up check | 1-2 visits |`,
            `| Priority / Urgent Support | Time-sensitive pain, repair, or urgent deadline | Same-day triage + immediate stabilization plan | Same-day slot |`,
            ``,
          ]
        : []),
      `## Our 4-Step Service Process`,
      ``,
      `1. **Schedule Your Slot:** Confirm availability in ${localArea} via [${projectName}](${primaryLink}) or phone check-in.`,
      `2. **Direct Evaluation:** Review history, diagnostic imaging or requirements, and ask every question freely.`,
      `3. **Written Scope & Transparent Pricing:** Approve your itemized cost breakdown with zero hidden surcharges.`,
      `4. **Guided Delivery & Follow-Up:** Complete treatment or onboarding cleanly with scheduled check-ins via [${projectDomain}](${secondaryLink}).`,
      ``,
      `## Request Your Consultation or Next Opening`,
      ``,
      `Visit [${projectName}](${primaryLink}) to check today's open consultation windows, confirm neighborhood access around ${place}, and book directly with ${specialistLine || "our qualified team"}.`,
    ];
  }

  if (ct === "guide") {
    return [
      `## Understanding ${ctx.keywordTitle} in ${place}`,
      ``,
      `Navigating ${ctx.keyword} doesn't have to feel overwhelming. This practical step-by-step guide helps ${ctx.customerPersona.toLowerCase()} understand what qualifies a trustworthy provider, what realistic pricing covers, and how to prepare for smooth execution across ${place}.`,
      ``,
      `## Prerequisites & What to Check Before Starting`,
      ``,
      `- Confirm active state or professional licensing via **${ctx.authorityReference.title}** (${ctx.authorityReference.publisher}).`,
      ...(specialistLine ? [`- Verify specialist background: ${specialistLine}.`] : []),
      `- Gather recent records, diagnostic notes, insurance policy info, or priority requirements before reaching out to [${projectName}](${primaryLink}).`,
      ``,
      ...localGeoBlock,
      `## Step 1 to Step 5: Complete Walkthrough`,
      ``,
      `1. **Define Your Primary Goal:** Separate urgent problems (pain, safety risks, compliance gaps) from preventive or elective improvements.`,
      `2. **Verify Local Credentials & Access:** Confirm exact ${localArea} location, office hours, and active license records.`,
      `3. **Request an Itemized Written Estimate:** Check base exam fees, insurance vs out-of-pocket costs, and payment plans before scheduling major work.`,
      `4. **Prepare Questions for Your First Session:** Ask who directly performs each step, realistic recovery or turnaround times, and comfort options.`,
      `5. **Lock In Follow-Up Care:** Confirm check-in dates and direct support lines on [${projectName}](${primaryLink}) or [${projectDomain}](${secondaryLink}).`,
      ``,
      ...(includeTables
        ? [
            `## Realistic Cost, Timeline & Mistakes Reference`,
            ``,
            `| Focus Area | Smart Benchmark | Red Flag to Avoid |`,
            `| :--- | :--- | :--- |`,
            `| Pricing Quote | Written itemized fee estimate before treatment | Refusing estimates until after work starts |`,
            `| Clinician / Lead | Named specialist (${specialistLine || "DDS/DMD or certified lead"}) | Vague clinic ownership with zero named license |`,
            `| Scheduling | Clear routine vs same-day emergency triage | High-pressure upsells during starter hygiene visits |`,
            ``,
          ]
        : []),
    ];
  }

  // "local" or "custom" — hyper-local default flow enriched for domain
  if (isDental) {
    const missingAlert =
      ctx.specialistFacts.missingClinicProof.length > 0
        ? [
            ``,
            `> **Clinic Details Needed Before Publishing Live:** Add exact ${ctx.specialistFacts.missingClinicProof.join(", ")} on [${projectName}](${primaryLink}) so ${localArea} patients can verify and call immediately.`,
          ]
        : [];
    return [
      `## ${ctx.keywordTitle} in ${place}: What Local Patients Should Check First`,
      ``,
      `Finding dependable dental care around **${place}** comes down to verified clinical trust, transparent pricing, and predictable follow-up care. Whether you're scheduling a six-month hygiene visit for your family or dealing with sudden tooth sensitivity, knowing what separates a transparent local practice from a high-pressure chain protects both your health and wallet.`,
      ``,
      ...(specialistLine
        ? [
            `This local guide outlines care expectations led by **${specialistLine}**, alongside essential verification steps any patient can review through [${projectName}](${primaryLink}) before booking a chair.`,
          ]
        : [
            `Use the practical patient checklist below alongside verified details on [${projectName}](${primaryLink}) before scheduling your exam.`,
          ]),
      ...missingAlert,
      ``,
      ...localGeoBlock,
      `## Clinician Credentials & ${ctx.geography.stateName || place} YMYL Trust Signals`,
      ``,
      ...(ctx.specialistFacts.normalizedFacts.length > 0
        ? ctx.specialistFacts.normalizedFacts.map((f) => `- **Listed Clinician Info:** ${f}`)
        : []),
      `- **Verify Active Dental License:** Check your dentist's DDS or DMD standing through the ${ctx.authorityReference.publisher} (${ctx.authorityReference.title}) before major restorative procedures.`,
      `- **Sterilization & X-Ray Standards:** Ask whether digital low-dose imaging and ADA-aligned infection-control protocols are routine during checkups.`,
      `- **Direct Clinician Continuity:** Confirm that the licensed dentist evaluating your X-rays discusses treatment choices directly rather than handing everything off to non-clinical coordinators.`,
      ``,
      ...(includeTables
        ? [
            `## Common Dental Visits & Realistic Scope Overview`,
            ``,
            `| Service Category | What Happens at the Clinic | Typical Timeframe | Questions to Ask Upfront |`,
            `| :--- | :--- | :--- | :--- |`,
            `| First Exam & Cleaning | Medical history, digital X-rays, periodontal check, gentle scaling | 60-75 minutes | Are full-mouth X-rays bundled in new-patient pricing? |`,
            `| Urgent Toothache / Broken Tooth | Focused exam, single-tooth X-ray, pain relief & repair | Same-day (30-60 min) | Do you keep daily emergency walk-in slots in ${localArea}? |`,
            `| Fillings, Crowns & Root Canals | Decay removal, tooth-colored composite or ceramic crown | 1-2 visits | Do you provide a written cost breakdown before starting? |`,
            `| Preventive Family Care | Kids' fluoride varnish, sealants, oral cancer screening | 45-60 minutes | Does the clinic treat both children and seniors? |`,
            ``,
          ]
        : []),
      `## Pricing Clarity, Insurance & Preparation Steps`,
      ``,
      `1. Confirm the exact clinic street address, parking access, and direct office number in **${place}** on [${projectName}](${primaryLink}).`,
      `2. Bring photo ID, current PPO dental insurance card (if covered), and a list of daily medications.`,
      `3. Forward dental X-rays taken within the last 12 months so you aren't billed twice for routine imaging.`,
      `4. Share any dental anxiety upfront so the care team can plan topical numbing or extra comfort time.`,
      `5. Request itemized out-of-pocket costs separating urgent fixes from elective cosmetic options.`,
    ];
  }

  return [
    `## What ${ctx.keywordTitle} Solves Across ${ctx.geography.hierarchyLabel}`,
    ``,
    `When ${ctx.customerPersona.toLowerCase()}, accurate local context saves time and eliminates surprise charges. Understanding ${ctx.useCaseSummary} helps residents and teams in **${place}** separate vetted providers from vague pitches.`,
    ``,
    ...(ctx.specialistFacts.normalizedFacts.length > 0
      ? [
          `## Verified Experience & Key Brief Highlights`,
          ``,
          ...ctx.specialistFacts.normalizedFacts.map((f) => `- ${f}`),
          ``,
        ]
      : []),
    ...localGeoBlock,
    `## Key Criteria & Cost Factors Before You Commit`,
    ``,
    `- Verify active local standing, state registration, and service coverage across ${place}.`,
    `- Review itemized fees, turnaround timelines, and direct support contacts on [${projectName}](${primaryLink}).`,
    `- Compare post-delivery guarantees and real response speed via [${projectDomain}](${secondaryLink}).`,
    ``,
    ...(includeTables
      ? [
          `## Clear Scope Comparison & Local Readiness Check`,
          ``,
          `| Criteria | Basic Scope | Standard Full Service | Priority / Complex Scope |`,
          `| :--- | :--- | :--- | :--- |`,
          `| Coverage Fit | Single focused task | Routine local needs in ${localArea} | Multi-step custom requirements |`,
          `| Cost Clarity | Flat base estimate | Itemized pre-work quote | Custom scoped agreement |`,
          `| Follow-Up Care | Direct support window | Scheduled follow-up check | Priority dedicated support |`,
          ``,
        ]
      : []),
    `## Practical Next Steps in ${place}`,
    ``,
    `1. Confirm exact coverage in **${localArea}** and clarify your target timeline and budget cap.`,
    `2. Gather background documents, specs, or questions before your first call.`,
    `3. Verify live availability and written terms directly on [${projectName}](${primaryLink}).`,
  ];
}

export function buildReaderFocusedDraft(params: {
  ctx: TopicContextProfile;
  projectName: string;
  projectDomain: string;
  title: string;
  requirements: ContentRequirements;
  internalLinks: Array<{ url: string; label?: string | null }>;
  osmData?: OsmGeoDataSummary | null;
}): {
  metaTitle: string;
  metaDesc: string;
  tldrAnswer: string;
  bodyText: string;
  faqs: ContentFaqItem[];
  keyStats: ContentKeyStat[];
  citations: ContentCitation[];
} {
  const { ctx, projectName, projectDomain, title, requirements, internalLinks } = params;
  const place = ctx.geography.displayPlace;
  const primaryLink =
    requirements.targetUrl?.trim() && requirements.targetUrl !== "/"
      ? requirements.targetUrl.trim()
      : internalLinks[0]?.url || `https://${projectDomain}/`;
  const secondaryLink = internalLinks[1]?.url || `https://${projectDomain}/`;
  const specialistLine = ctx.specialistFacts.providerName
    ? `${ctx.specialistFacts.providerName}${ctx.specialistFacts.experienceYears ? ` (${ctx.specialistFacts.experienceYears})` : ""}`
    : null;

  const isDental = ctx.industryCluster === "healthcare_dental";
  const typeTag =
    requirements.contentType === "comparison"
      ? "Comparison"
      : requirements.contentType === "listicle"
      ? "Top Picks"
      : requirements.contentType === "service"
      ? "Services"
      : requirements.contentType === "local"
      ? place
      : "Guide";

  const metaTitle = `${toTitleCaseSmart(title)}${
    specialistLine
      ? ` | ${ctx.specialistFacts.providerName}`
      : ` | ${projectName} ${typeTag}`
  }`.slice(0, 64);

  const metaDesc = (isDental
    ? `Need a trusted ${ctx.keyword} in ${place}? ${requirements.contentType === "comparison" ? "Compare clinics, " : requirements.contentType === "listicle" ? "Review top picks, " : ""}review ${specialistLine || "DDS/DMD credentials"}, emergency care, clear costs & booking on ${projectName}.`
    : `${ctx.blueprint.label} for ${ctx.keyword} in ${place}: compare scope, transparent pricing, local credentials & practical steps via ${projectName}.`
  ).slice(0, 160);

  const tldrAnswer = isDental
    ? `Finding a trusted dentist in ${place} (${ctx.geography.hierarchyLabel}) means verifying active ${ctx.geography.stateName || "state"} dental licensing, requesting itemized pre-treatment fees upfront, and checking same-day emergency hours. ${specialistLine ? `With ${specialistLine}, confirm` : "Confirm"} exact clinic address, PPO insurance acceptance, and comfort options on ${projectName} before booking.`
    : `${ctx.customerPersona} evaluating ${ctx.keyword} in ${place} (${ctx.geography.hierarchyLabel}) get dependable outcomes by confirming local credentials, comparing itemized 12-month costs side by side, and booking directly through ${projectName}.`;

  const coreSections = buildContentTypeSpecificSections({
    ctx,
    projectName,
    projectDomain,
    primaryLink,
    secondaryLink,
    includeTables: requirements.includeTables,
    specialistLine,
    osmData: params.osmData,
  });

  const hasVerifiedProofRows = Boolean(
    requirements.businessAddress ||
      requirements.businessPhone ||
      requirements.businessHours ||
      requirements.priceRangeNote ||
      requirements.acceptedPayments
  );

  const verifiedFactsBlock = hasVerifiedProofRows
    ? [
        `## Verified Location, Hours, Pricing & Booking Summary (${place})`,
        ``,
        ...(requirements.includeTables
          ? [
              `| Quick Fact | Verified Provider Details |`,
              `| :--- | :--- |`,
              `| Service Location | ${requirements.businessAddress ? `${requirements.businessAddress} (${ctx.geography.hierarchyLabel})` : ctx.geography.hierarchyLabel} |`,
              ...(requirements.businessPhone ? [`| Direct Phone / Scheduling | ${requirements.businessPhone} |`] : []),
              ...(requirements.businessHours ? [`| Hours & Urgent Access | ${requirements.businessHours} |`] : []),
              ...(requirements.priceRangeNote ? [`| Published Price / Fee Range | ${requirements.priceRangeNote} |`] : []),
              ...(requirements.acceptedPayments ? [`| Accepted Insurance / Payments | ${requirements.acceptedPayments} |`] : []),
              `| Booking / Official Page | [${projectName}](${primaryLink}) |`,
              ``,
            ]
          : [
              ...(requirements.businessAddress ? [`- **Address:** ${requirements.businessAddress} (${place})`] : []),
              ...(requirements.businessPhone ? [`- **Phone:** ${requirements.businessPhone}`] : []),
              ...(requirements.businessHours ? [`- **Hours:** ${requirements.businessHours}`] : []),
              ...(requirements.priceRangeNote ? [`- **Fee Range:** ${requirements.priceRangeNote}`] : []),
              ...(requirements.acceptedPayments ? [`- **Insurance / Payment:** ${requirements.acceptedPayments}`] : []),
              ``,
            ]),
      ]
    : [];

  const seasonalBlock = ctx.seasonality.enabled
    ? [
        `## Seasonal Timing in ${place} (${ctx.seasonality.seasonWindow})`,
        ``,
        `**${ctx.seasonality.angleTitle}:** ${ctx.seasonality.readerImpact}`,
        ``,
        `- **Smart Seasonal Action:** ${ctx.seasonality.actionTip}`,
        ``,
      ]
    : [];

  const bodyLines = [
    ...coreSections,
    ``,
    ...verifiedFactsBlock,
    ...seasonalBlock,
    `## Pricing Factors, Fee Clarity & Budgeting for ${place}`,
    ``,
    `Headline prices rarely reflect your true net outlay for ${ctx.keyword}. Across ${ctx.geography.hierarchyLabel}, total cost typically moves with four practical inputs: baseline diagnostic or discovery scope, complexity or customization needed, specialist seniority, and whether follow-up adjustments are included or billed separately.`,
    ``,
    `Before committing to a full program or treatment plan, ask the team to itemize base rates, excluded lab or platform charges, insurance or tax deductions, and written cancellation notice windows. Comparing two providers on net 12-month cost prevents frustrating post-signup surprises.`,
    ``,
    ...(requirements.includeTables
      ? [
          `## Quick Decision & Readiness Check Before Booking`,
          ``,
          `| Question to Ask Upfront | Strong Green-Light Answer | What to Watch Out For |`,
          `| :--- | :--- | :--- |`,
          `| Who handles core work directly? | ${specialistLine || "Named qualified specialist"} | Ambiguous rotating handoffs after signup |`,
          `| How are quotes documented? | Itemized written estimate before starting | Verbal teaser ranges with open add-ons |`,
          `| How do urgent updates get handled? | Direct contact window & SLA | Unreturned messages after payment |`,
          ``,
        ]
      : []),
    `## Implementation Timeline & What Happens After You Start`,
    ``,
    `Knowing the realistic cadence removes guesswork after you commit to ${ctx.keyword}. Typically, day one establishes baseline requirements and written pricing confirmation, week one completes core configuration or diagnostic screening, and follow-up review around day thirty confirms everything is delivering measurable value around ${place}. Keep direct support contacts handy throughout onboarding so minor adjustments get fixed early.`,
    ``,
    `## Questions to Ask & Follow-Up Support Expectations`,
    ``,
    `- **Scope boundaries:** What exact items are covered in the quoted tier versus optional upgrades?`,
    `- **Turnaround and scheduling:** What happens during week one, week two, and follow-up review for ${ctx.demographyNote.toLowerCase()}?`,
    `- **Direct contact line:** Who answers questions around ${place} if urgent troubleshooting comes up between scheduled appointments?`,
    `- **Records & portability:** Can you easily access itemized invoices, diagnostic notes, or handover reports directly?`,
    ``,
    `## Common Pitfalls, Red Flags & What to Double-Check`,
    ``,
    `- Never commit to major treatments, retainers, or long-term contracts when a provider refuses itemized written fee ranges upfront.`,
    `- Confirm exact neighborhood directions, parking/transit options, and direct office support hours around ${place} before traveling.`,
    `- Verify active registration via **${ctx.authorityReference.title}** rather than relying purely on unverified star ratings.`,
    ``,
    `## Final Summary & Verified Next Steps (${place})`,
    ``,
    ...(ctx.ymylDisclaimer ? [ctx.ymylDisclaimer, ``] : []),
    `Ready to confirm exact scheduling, pricing, and availability for ${ctx.keyword} in **${place}**? Review verified details directly on [${projectName}](${primaryLink}) or compare follow-up resources at [${projectDomain}](${secondaryLink}).`,
  ];

  const faqs: ContentFaqItem[] = requirements.includeFaqs
    ? isDental
      ? [
          {
            question: `What should patients in ${place} check before booking a dentist?`,
            answer: `Verify active ${ctx.geography.stateName || "state"} dental licensing via ${ctx.authorityReference.publisher}, confirm the exact clinic street address and hours around ${ctx.geography.locality || ctx.geography.city || place}, and ask for itemized pricing upfront.`,
          },
          {
            question: `How can I verify a dentist's license in ${ctx.geography.stateName || place}?`,
            answer: `Look up the clinician's full name (${ctx.specialistFacts.providerName || "DDS/DMD"}) on the ${ctx.authorityReference.title} portal to confirm active standing without unresolved disciplinary actions.`,
          },
          {
            question: `What happens at a routine first exam and cleaning?`,
            answer: `Expect 60-75 minutes for medical history review, digital X-rays, gum health checks, a doctor exam, and gentle scaling unless deep gum therapy is indicated.`,
          },
          {
            question: `Which dental problems need same-day emergency care in ${ctx.geography.city || place}?`,
            answer: `Severe throbbing pain, knocked-out or cracked permanent teeth, lost crowns exposing nerves, facial swelling, or fever alongside tooth pain need urgent same-day evaluation.`,
          },
          {
            question: `How do clinics handle PPO dental insurance and uninsured self-pay patients?`,
            answer: `Most family clinics file PPO claims on your behalf and offer flat-rate new-patient exam bundles or phased financing. Provide your insurance group number before arriving.`,
          },
          {
            question: `Are comfort accommodations available for dental anxiety?`,
            answer: `Yes. Mention needle anxiety or gag sensitivity when calling so the team can schedule extra chair time, apply strong topical numbing gel, and walk through gentle options.`,
          },
          {
            question: `What experience details should patients verify?`,
            answer: `${specialistLine ? `While ${specialistLine} is noted in the clinic brief, patients` : "Patients"} should verify exact DDS/DMD graduation credentials, office phone, and emergency coverage hours on ${projectName}.`,
          },
          {
            question: `How often should families schedule preventative checkups?`,
            answer: `Healthy adults and children typically visit every six months, while patients managing gum sensitivity or past restorative work may follow a 3-to-4-month maintenance plan.`,
          },
        ]
      : [
          {
            question: `Who is ${ctx.keyword} designed for in ${place}?`,
            answer: `This ${ctx.blueprint.label.toLowerCase()} serves ${ctx.customerPersona.toLowerCase()} across ${ctx.geography.hierarchyLabel}, focusing on clear scope, verified credentials, and realistic pricing.`,
          },
          {
            question: `What factors affect ${ctx.keyword} pricing most?`,
            answer: `Total spend depends on core scope complexity, urgency, specialist experience, and post-delivery support. Always insist on a written itemized estimate before starting.`,
          },
          {
            question: `How can buyers verify reliability and local standing?`,
            answer: `Confirm named specialists (${specialistLine || "accountable lead"}), check relevant registries like ${ctx.authorityReference.title}, and verify direct local contact lines on ${projectName}.`,
          },
          {
            question: `What neighborhoods and regions does this guide cover?`,
            answer: `Coverage focuses specifically on ${ctx.geography.hierarchyLabel}, highlighting local expectations, commute/access tips, and verified service boundaries.`,
          },
          {
            question: `What red flags should buyers avoid during initial consultations?`,
            answer: `Avoid providers who withhold written fee breakdowns, pressure immediate multi-year commitments, or obscure who actually owns execution.`,
          },
          {
            question: `How quickly can urgent vs scheduled requests get started?`,
            answer: `Standard consultations book within scheduled weekly slots, while urgent stabilization needs should be confirmed directly by phone for same-day triage.`,
          },
          {
            question: `Where do I check live availability and booking details?`,
            answer: `Confirm current scheduling windows, exact location proof, and written service terms directly on ${primaryLink}.`,
          },
          {
            question: `What should I bring or prepare before a first session?`,
            answer: `Bring clear goals, target timeline, budget ceiling, and any recent reports or policy numbers so evaluation starts with exact facts.`,
          },
        ]
    : [];

  if (requirements.includeFaqs && ctx.seasonality.enabled && ctx.seasonality.faqQuestion) {
    faqs.push({
      question: ctx.seasonality.faqQuestion,
      answer: ctx.seasonality.faqAnswer,
    });
  }

  let bodyText = bodyLines.join("\n");
  if (ctx.brandRules.bannedTerms.length > 0) {
    for (const banned of ctx.brandRules.bannedTerms) {
      const escaped = banned.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      bodyText = bodyText.replace(new RegExp(`\\b${escaped}\\b`, "gi"), "[verified detail]");
    }
  }

  return {
    metaTitle,
    metaDesc,
    tldrAnswer,
    bodyText,
    faqs,
    keyStats: [
      { label: "Target Geography", value: ctx.geography.hierarchyLabel, source: "4-Tier Local Scope" },
      { label: "Article Format", value: ctx.blueprint.label, source: "Brief Setting" },
      ...(requirements.priceRangeNote
        ? [{ label: "Fee Range", value: requirements.priceRangeNote, source: "Verified Brief" }]
        : []),
      ...(requirements.businessHours
        ? [{ label: "Hours / Availability", value: requirements.businessHours, source: "Verified Brief" }]
        : []),
      {
        label: isDental ? "Lead Clinician" : "Accountable Lead",
        value: specialistLine || "Verify named specialist",
        source: "Project Brief",
      },
      {
        label: "Authority Lookup",
        value: ctx.authorityReference.publisher,
        source: ctx.authorityReference.title,
      },
    ].slice(0, 6),
    citations: [
      ctx.authorityReference,
      { title: `${projectName} Verified Page`, publisher: projectDomain, url: primaryLink },
    ],
  };
}
