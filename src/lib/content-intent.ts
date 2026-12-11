import type {
  ContentCitation,
  ContentFaqItem,
  ContentGeoTarget,
  ContentKeyStat,
  ContentRequirements,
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
  city?: string;
  stateCode?: string;
  stateName?: string;
  countryName: string;
  displayPlace: string;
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

const GEO_COUNTRY_NAME: Record<ContentGeoTarget, string> = {
  GLOBAL: "International",
  US: "United States",
  UK: "United Kingdom",
  IN: "India",
  AU: "Australia",
  EU: "Europe",
};

export function toTitleCaseSmart(raw: string): string {
  const small = new Set(["in", "on", "at", "of", "for", "and", "or", "the", "to", "a", "an", "with"]);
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

export function extractGeography(keyword: string, geoTarget: ContentGeoTarget): TopicGeography {
  const countryName = GEO_COUNTRY_NAME[geoTarget] || "United States";
  const cleaned = keyword.trim().replace(/\s+/g, " ");

  // Detect "... in <City Name> <ST>" (e.g. "dentist in texas city tx")
  const inMatch = /\bin\s+([a-z\s]{2,40})$/i.exec(cleaned);
  if (inMatch) {
    const tokens = inMatch[1].trim().split(/\s+/);
    const last = tokens[tokens.length - 1]?.toLowerCase();
    if (tokens.length >= 2 && last && US_STATE_CODES[last]) {
      const city = toTitleCaseSmart(tokens.slice(0, -1).join(" "));
      const stateCode = last.toUpperCase();
      return {
        city,
        stateCode,
        stateName: US_STATE_CODES[last],
        countryName: "United States",
        displayPlace: `${city}, ${stateCode}`,
      };
    }
    const cityOnly = toTitleCaseSmart(inMatch[1].trim());
    return {
      city: cityOnly,
      countryName,
      displayPlace: cityOnly,
    };
  }

  return {
    countryName,
    displayPlace: countryName === "International" ? "your area" : countryName,
  };
}

export function parseSpecialistInstructions(raw: string): ParsedSpecialistFacts {
  const txt = String(raw || "").trim();
  const normalizedFacts: string[] = [];
  let providerName: string | undefined;
  let experienceYears: string | undefined;

  if (txt) {
    // Parse patterns like "dr.name is jhon", "doctor: Sarah Patel", "Dr. John Doe"
    const drMatch =
      /(?:dr\.?\s*name\s*(?:is|:|=)\s*|doctor\s*(?:is|:|=)\s*|dr\.?\s+)([a-z][a-z.'\s]{1,35}?)(?=,|;|$|\s+\d|\s+with\b)/i.exec(
        txt
      );
    if (drMatch?.[1]) {
      const cleanName = toTitleCaseSmart(drMatch[1].replace(/^dr\.?\s*/i, "").trim());
      if (cleanName) providerName = `Dr. ${cleanName}`;
    }

    const expMatch = /(\d+\+?\s*(?:years?|yrs?)\s*(?:of)?\s*(?:exp(?:erience)?|practice)?)/i.exec(txt);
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

    // Preserve extra non-redundant clauses cleanly
    const extraParts = txt
      .split(/[;\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 4 && !/dr\.?\s*name\s*(is|:|=)/i.test(s));
    for (const part of extraParts) {
      normalizedFacts.push(part);
    }
  }

  const missingClinicProof: string[] = [];
  if (!/\d{3}[-.\s]?\d{3}[-.\s]?\d{4}/.test(txt)) {
    missingClinicProof.push("Direct clinic phone number & street address");
  }
  if (!/\b(dds|dmd|md|do|jd|cpa|license|#)\b/i.test(txt)) {
    missingClinicProof.push("Verified degree (e.g., DDS/DMD) & state license number");
  }
  if (!/\b(mon|tue|hours|am|pm|ppo|insurance|medicaid|credit)\b/i.test(txt)) {
    missingClinicProof.push("Office hours & accepted insurance / payment plans");
  }

  return {
    providerName,
    experienceYears,
    normalizedFacts,
    missingClinicProof,
  };
}

export function analyzeTopicContext(params: {
  title: string;
  keyword: string;
  requirements: ContentRequirements;
  projectName: string;
  projectDomain: string;
  projectNiche?: string | null;
}): TopicContextProfile {
  const combined = `${params.keyword} ${params.title} ${params.projectNiche || ""}`.toLowerCase();
  const isSeoTopic = /\b(seo|backlink|link building|serp|keyword research|json-ld|meta tag|schema markup)\b/.test(
    combined
  );

  let industryCluster: IndustryCluster = "general";
  if (/\b(dentist|dental|orthodont|braces|invisalign|implant|root canal|tooth|teeth|gum|oral surgery|hygienist)\b/.test(combined)) {
    industryCluster = "healthcare_dental";
  } else if (/\b(doctor|clinic|physician|hospital|medical|dermatolog|cardiolog|pediatric|urgent care|chiropract|therapist|mental health|pharmacy)\b/.test(combined)) {
    industryCluster = "healthcare_medical";
  } else if (/\b(lawyer|attorney|law firm|legal|loan|mortgage|tax|cpa|insurance|credit card|bank|investing|retirement)\b/.test(combined)) {
    industryCluster = "finance_legal";
  } else if (/\b(plumber|plumbing|hvac|ac repair|roofing|electrician|handyman|locksmith|pest control|cleaning service|landscaping|auto repair)\b/.test(combined)) {
    industryCluster = "home_local_trades";
  } else if (isSeoTopic) {
    industryCluster = "seo_marketing";
  } else if (/\b(software|saas|crm|erp|api|cloud|devops|automation|analytics|app|platform|hosting|cybersecurity)\b/.test(combined)) {
    industryCluster = "saas_b2b";
  }

  const ymylLevel: YmylLevel =
    industryCluster === "healthcare_dental" || industryCluster === "healthcare_medical"
      ? "high_health"
      : industryCluster === "finance_legal"
      ? "high_finance_legal"
      : "standard";

  const geo = extractGeography(params.keyword, params.requirements.geoTarget);
  const spec = parseSpecialistInstructions(params.requirements.customInstructions);

  let searchIntent: TopicSearchIntent = "how_to_guide";
  if (params.requirements.contentType === "comparison" || /\b(vs|compare|best|top\s+\d+|alternative)\b/.test(combined)) {
    searchIntent = "comparison_eval";
  } else if (/\b(cost|price|how much|fee|fees|estimate|pricing|affordable)\b/.test(combined)) {
    searchIntent = "pricing_cost";
  } else if (params.requirements.contentType === "local" || Boolean(geo.city) || /\bnear me\b/.test(combined)) {
    searchIntent = "local_provider";
  }

  const place = geo.displayPlace;
  let customerPersona = `Buyers and decision-makers in ${place} researching ${params.keyword}`;
  let demographyNote = `Individuals and teams seeking trustworthy solutions in ${place}`;
  let useCaseSummary = `Comparing practical options, realistic pricing, and reliable providers`;
  let ymylDisclaimer = "";
  let authorityReference: { title: string; publisher: string; url?: string } = {
    title: `${params.projectName} Official Guide`,
    publisher: params.projectDomain,
    url: params.requirements.targetUrl || `https://${params.projectDomain}/`,
  };

  if (industryCluster === "healthcare_dental") {
    customerPersona = `Patients, parents, and local residents in ${place} looking for a reliable dentist`;
    demographyNote = `Adults, families with children, seniors, and patients needing urgent tooth-pain care in ${place}`;
    useCaseSummary = `Preventive dental cleanings and X-rays, tooth-colored fillings, crowns, root canals, emergency pain relief, and clear fee estimates`;
    const isTexas = geo.stateCode === "TX";
    ymylDisclaimer = isTexas
      ? `Medical & Dental Notice: This guide provides general patient education, not personal medical diagnosis. Always confirm current Texas State Board of Dental Examiners (TSBDE) licensing and consult a licensed DDS or DMD directly before starting treatment.`
      : `Medical & Dental Notice: This resource is for patient education only and does not replace an in-person clinical exam by a licensed DDS or DMD.`;
    authorityReference = isTexas
      ? {
          title: "Texas State Board of Dental Examiners (TSBDE) License Lookup",
          publisher: "State of Texas",
          url: "https://tsbde.texas.gov/",
        }
      : {
          title: "American Dental Association (ADA) Patient Care Guidelines",
          publisher: "American Dental Association",
          url: "https://www.mouthhealthy.org/",
        };
  } else if (industryCluster === "healthcare_medical") {
    customerPersona = `Patients and caregivers in ${place} evaluating qualified medical care`;
    demographyNote = `Local patients comparing provider credentials, wait times, insurance acceptance, and emergency triage`;
    useCaseSummary = `Primary evaluation, diagnostic clarity, urgent consultations, and follow-up treatment`;
    ymylDisclaimer = `Medical Notice: Educational information only. Verify board certification and seek immediate emergency care for severe symptoms.`;
    authorityReference = {
      title: "Federation of State Medical Boards License Verification",
      publisher: "FSMB DocInfo",
      url: "https://www.docinfo.org/",
    };
  } else if (industryCluster === "finance_legal") {
    customerPersona = `Individuals and business owners in ${place} evaluating licensed legal or financial guidance`;
    demographyNote = `Consumers and SMB leaders verifying fiduciary standards, fee structures, and regulatory standing`;
    useCaseSummary = `Consultation preparation, transparent retainer or fee estimates, and verified state bar or regulatory lookup`;
    ymylDisclaimer = `Disclosure: Educational guide only; does not constitute formal legal or financial advice. Verify state bar or regulatory registration before signing agreements.`;
  } else if (industryCluster === "home_local_trades") {
    customerPersona = `Homeowners and property managers in ${place} needing fast, licensed repair or installation`;
    demographyNote = `Local residents seeking upfront written estimates, warranty terms, and emergency dispatch`;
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

  return {
    keyword: params.keyword.trim(),
    keywordTitle: toTitleCaseSmart(params.keyword.trim()),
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
  };
}

export function buildReaderFocusedDraft(params: {
  ctx: TopicContextProfile;
  projectName: string;
  projectDomain: string;
  title: string;
  requirements: ContentRequirements;
  internalLinks: Array<{ url: string; label?: string | null }>;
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
  const specialistLine = ctx.specialistFacts.providerName
    ? `${ctx.specialistFacts.providerName}${ctx.specialistFacts.experienceYears ? ` (${ctx.specialistFacts.experienceYears})` : ""}`
    : null;

  if (ctx.industryCluster === "healthcare_dental") {
    const metaTitle = `${toTitleCaseSmart(title)}${specialistLine ? ` | ${ctx.specialistFacts.providerName}` : ` | ${projectName}`}`.slice(
      0,
      64
    );
    const metaDesc = `Looking for a trusted ${ctx.keyword} in ${place}? Review ${specialistLine || "clinician credentials"}, routine & emergency dental services, typical costs, insurance & booking tips.`.slice(
      0,
      160
    );
    const tldrAnswer = `Choosing a dentist in ${place} starts with confirming active state dental licensing, clear itemized pricing before treatment, and same-day availability for urgent tooth pain. ${specialistLine ? `With ${specialistLine}, patients` : "Patients"} should verify exact office hours, PPO insurance or payment plan acceptance, and comfort options for anxious visits prior to booking.`;

    const missingAlert =
      ctx.specialistFacts.missingClinicProof.length > 0
        ? [
            ``,
            `> **Clinic Details Needed Before Publishing Live:** Add exact ${ctx.specialistFacts.missingClinicProof.join(", ")} on [${projectName}](${primaryLink}) so local patients can verify and call immediately.`,
          ]
        : [];

    const bodySections = [
      `## What Patients in ${place} Should Check First`,
      ``,
      `Finding dependable dental care in ${place} comes down to clinical trust, transparent pricing, and predictable follow-up care. Whether you're scheduling a six-month hygiene visit for your family or dealing with sudden tooth sensitivity, knowing what separates a transparent local practice from a high-pressure clinic protects both your health and budget.`,
      ``,
      ...(specialistLine
        ? [
            `This guide outlines care expectations led by **${specialistLine}**, alongside essential verification steps any patient can review through [${projectName}](${primaryLink}) before booking a chair.`,
          ]
        : [
            `Use the practical patient checklist below alongside verified details on [${projectName}](${primaryLink}) before scheduling your exam.`,
          ]),
      ...missingAlert,
      ``,
      `## Clinician Credentials & YMYL Trust Signals`,
      ``,
      `Dental procedures directly impact long-term health, making real clinician accountability non-negotiable. Never settle for vague marketing claims without verifying formal qualifications:`,
      ``,
      ...(ctx.specialistFacts.normalizedFacts.length > 0
        ? ctx.specialistFacts.normalizedFacts.map((f) => `- **Listed Clinician Info:** ${f}`)
        : []),
      `- **Verify Active Dental License:** Check your dentist's DDS or DMD standing through the ${ctx.authorityReference.publisher} (${ctx.authorityReference.title}) before major restorative procedures.`,
      `- **Sterilization & X-Ray Standards:** Ask whether digital low-dose imaging and ADA-aligned infection-control protocols are standard during routine exams.`,
      `- **Direct Clinician Continuity:** Confirm that the licensed dentist who evaluates your X-rays handles your treatment plan discussions directly instead of handing everything off to non-clinical coordinators.`,
      ``,
      ...(requirements.includeTables
        ? [
            `## Common Dental Visits & Realistic Scope Overview`,
            ``,
            `| Service Category | What Happens at the Clinic | Typical Timeframe | Questions to Ask Upfront |`,
            `| :--- | :--- | :--- | :--- |`,
            `| First Exam & Cleaning | Full medical history, digital X-rays, periodontal probe, gentle scaling | 60-75 minutes | Are full-mouth X-rays included in new-patient pricing? |`,
            `| Urgent Toothache / Broken Tooth | Focused exam, single-tooth X-ray, pain stabilization, temporary or permanent repair | Same-day (30-60 min) | Do you reserve daily walk-in emergency slots? |`,
            `| Fillings, Crowns & Root Canals | Decay removal, tooth-colored composite or ceramic lab crown, bite calibration | 1-2 visits | Do you provide a written cost breakdown before starting? |`,
            `| Preventive Family Care | Kids' fluoride varnish, sealants, oral cancer screening, gum maintenance | 45-60 minutes | Does the office see both children and older adults? |`,
            ``,
          ]
        : []),
      `## Pricing Clarity, Dental Insurance & Payment Questions`,
      ``,
      `Surprise bills are one of the biggest frustrations dental patients report. Before sitting down for non-emergency care, call the front desk and ask for an itemized pre-treatment estimate showing insurance coverage versus out-of-pocket patient portions.`,
      ``,
      ...(requirements.includeTables
        ? [
            `## Payment & Coverage Checklist for ${place} Families`,
            ``,
            `| Option to Confirm | Why It Matters to Your Wallet | Best Practice |`,
            `| :--- | :--- | :--- |`,
            `| PPO Dental Insurance | Reduces out-of-pocket costs on cleanings & fillings | Confirm whether the clinic files claims in-network or out-of-network |`,
            `| Uninsured Cash / Membership Plans | Predictable annual hygiene & X-ray pricing | Ask for flat-rate new-patient exam + cleaning bundles |`,
            `| Phased Treatment & Financing | Avoids delaying urgent care due to budget strain | Request written priority tiers (urgent vs elective work) |`,
            ``,
          ]
        : []),
      `## Step-by-Step Prep for Your First Dental Visit`,
      ``,
      `1. Confirm the exact clinic street address, parking access, and direct phone number in ${place} on [${projectName}](${primaryLink}).`,
      `2. Bring your photo ID, current dental insurance card (if covered), and a list of any daily medications or allergies.`,
      `3. Ask recent dental offices to forward panoramic or bitewing X-rays taken within the past 12 months to avoid duplicate imaging charges.`,
      `4. Share dental anxiety or sensitivity upfront so the care team can offer topical numbing gel, breaks, or comfort accommodations.`,
      `5. Request a written copy of recommended care separated into urgent fixes versus optional cosmetic upgrades.`,
      ``,
      `## Red Flags & When to Seek Immediate Emergency Care`,
      ``,
      `Avoid practices that refuse to give written fee ranges until after treatment begins, rush full-mouth cosmetic work during an initial hygiene visit, or hide who actually owns the dental license. If you experience facial swelling spreading near the eye or jaw, fever alongside severe tooth pain, or trauma causing a knocked-out permanent tooth, seek urgent same-day clinical attention immediately.`,
      ``,
      `## Clinical Summary & Scheduling Next Steps`,
      ``,
      `${ctx.ymylDisclaimer}`,
      ``,
      `Ready to book or confirm availability with ${specialistLine || "the dental team"}? Visit [${projectName}](${primaryLink}) to verify office hours, exact ${place} location details, and same-day appointment openings.`,
    ];

    const faqs: ContentFaqItem[] = requirements.includeFaqs
      ? [
          {
            question: `What should I expect at my first dentist visit in ${place}?`,
            answer: `Plan for 60-75 minutes covering medical history review, digital dental X-rays, an exam by the dentist, gum measurements, and a routine cleaning unless active gum disease requires separate care.`,
          },
          {
            question: `How can patients verify a dentist's license in ${ctx.geography.stateName || place}?`,
            answer: `Search the dentist's full name on the ${ctx.authorityReference.publisher} portal to verify active DDS or DMD license status and check for any disciplinary history before booking.`,
          },
          {
            question: `How much do cleanings, exams, and fillings typically cost?`,
            answer: `Preventive exams with X-rays and cleaning generally fall into predictable new-patient packages, while fillings or crowns vary by tooth location and material. Always ask for an itemized written estimate before treatment.`,
          },
          {
            question: `What dental symptoms need same-day emergency care?`,
            answer: `Severe throbbing pain, broken or knocked-out teeth, lost crowns exposing sensitive nerves, bleeding that won't stop, or any facial swelling and fever need prompt same-day evaluation.`,
          },
          {
            question: `Can anxious patients ask for extra comfort or sedation options?`,
            answer: `Yes. Inform the team when scheduling so they can allow extra appointment time, apply strong topical numbing gel before injections, or discuss mild anxiety-relief options suitable for your health history.`,
          },
          {
            question: `Do local dentists accept PPO insurance or cash payment plans?`,
            answer: `Most family practices work with major PPO plans and offer self-pay or phased treatment options for uninsured patients. Confirm in-network status with your policy group number ahead of time.`,
          },
          {
            question: `How do Dr. ${ctx.specialistFacts.providerName ? ctx.specialistFacts.providerName.replace(/^Dr\.\s*/i, "") : "experienced dentists"} handle follow-up care?`,
            answer: `After fillings, extractions, or crowns, trustworthy clinicians check your bite comfort, explain clear home-care instructions, and provide a direct office line if unexpected pain or sensitivity develops.`,
          },
          {
            question: `How often should adults and children in ${place} schedule checkups?`,
            answer: `Most patients with healthy gums visit every six months for cleanings and early cavity screening, while individuals managing gum inflammation or past restorative work may follow a three-to-four-month maintenance schedule.`,
          },
        ]
      : [];

    const keyStats: ContentKeyStat[] = [
      { label: "Location Focus", value: place, source: "Local Patient Guide" },
      {
        label: "Lead Clinician",
        value: ctx.specialistFacts.providerName || "Licensed DDS / DMD",
        source: "Project Brief",
      },
      {
        label: "Experience Noted",
        value: ctx.specialistFacts.experienceYears || "Verify active license",
        source: ctx.authorityReference.publisher,
      },
      { label: "Routine Exam Duration", value: "60-75 min", source: "Clinical Standard" },
    ];

    const citations: ContentCitation[] = [
      ctx.authorityReference,
      { title: `${projectName} Appointment Info`, publisher: projectDomain, url: primaryLink },
    ];

    return { metaTitle, metaDesc, tldrAnswer, bodyText: bodySections.join("\n"), faqs, keyStats, citations };
  }

  // Domain-appropriate fallback for non-dental topics (Finance/Legal, Local Trades, SaaS, General)
  const secondaryLink = internalLinks[1]?.url || `https://${projectDomain}/`;
  const metaTitle = `${toTitleCaseSmart(title)} | ${projectName} Guide`.slice(0, 64);
  const metaDesc = `Practical ${ctx.keyword} guide for ${ctx.geography.displayPlace} from ${projectName}: transparent scope, cost factors, vetted checklist, and FAQs.`.slice(
    0,
    160
  );
  const tldrAnswer = `${ctx.customerPersona} looking into ${ctx.keyword} get the best outcomes by verifying credentials early, comparing itemized pricing rather than headline quotes, and reviewing clear service deliverables through ${projectName}.`;

  const bodyLines = [
    `## What ${ctx.keywordTitle} Solves for ${ctx.geography.displayPlace}`,
    ``,
    `When ${ctx.customerPersona.toLowerCase()}, clear practical information saves time and prevents costly missteps. Whether you are evaluating options for the first time or replacing an underperforming setup, understanding ${ctx.useCaseSummary} helps you separate reliable providers from vague promises.`,
    ``,
    `Most buyers run into three avoidable headaches: opaque pricing with unexpected add-ons, unclear accountability once work begins, and weak follow-up support after launch or delivery. Getting concrete answers upfront on [${projectName}](${primaryLink}) keeps your evaluation grounded in real deliverables rather than guesswork.`,
    ``,
    ...(ctx.specialistFacts.normalizedFacts.length > 0
      ? [
          `## Verified Experience & Key Brief Highlights`,
          ``,
          ...ctx.specialistFacts.normalizedFacts.map((f) => `- ${f}`),
          ``,
        ]
      : []),
    `## Key Criteria Before You Commit`,
    ``,
    `- Confirm real credentials, active standing, and documented track record in ${place}.`,
    `- Review itemized pricing, onboarding deliverables, and support SLAs on [${projectName}](${primaryLink}).`,
    `- Test response clarity early by asking for concrete timelines and written scope via [${projectDomain}](${secondaryLink}).`,
    `- Check whether recurring maintenance, training, or support check-ins cost extra after initial setup.`,
    ``,
    `## Pricing Factors & What Drives Total Cost`,
    ``,
    `Headline numbers rarely tell the full story for ${ctx.keyword}. Total spend depends on four practical variables: baseline scope complexity, seat or usage volume, required integrations or custom compliance rules, and dedicated implementation support.`,
    ``,
    `Before signing any agreement or booking service, ask for a full itemized quote showing setup fees, recurring rates, renewal notice windows, and cancellation terms in plain language. Comparing two providers on net 12-month total cost reveals hidden add-ons immediately.`,
    ``,
    ...(requirements.includeTables
      ? [
          `## Clear Comparison: What Different Scope Tiers Include`,
          ``,
          `| Criteria | Basic Scope | Standard Full Care | Dedicated / Complex Scope |`,
          `| :--- | :--- | :--- | :--- |`,
          `| Audience Fit | Single straightforward need | Most local or team workflows | Multi-site or custom requirements |`,
          `| Cost Clarity | Flat base estimate | Itemized milestone quote | Custom scoped written agreement |`,
          `| Turnaround Speed | Standard queue window | Scheduled priority rollout | Dedicated project lead |`,
          `| Follow-Up Support | Email ticket support | Scheduled check-in reviews | Proactive account guidance |`,
          ``,
          `## Quick Readiness Checklist`,
          ``,
          `| Question to Verify | Ideal Answer |`,
          `| :--- | :--- |`,
          `| Who handles day-to-day execution? | Named accountable specialist or lead |`,
          `| Are all setup and support fees disclosed upfront? | Yes, written itemized breakdown before starting |`,
          `| What happens if priorities shift mid-project? | Clear change-order policy without surprise penalties |`,
          ``,
        ]
      : []),
    `## Implementation, Onboarding & Support Cadence`,
    ``,
    `A smooth rollout for ${ctx.keyword} follows three predictable milestones: discovery and requirements confirmation in week one, structured configuration and team onboarding in week two, and measured performance review at thirty days.`,
    ``,
    `- Confirm one single point of contact from onboarding through post-launch review so open questions never stall between sales and support.`,
    `- Document baseline expectations early so everyone evaluating results works from the same numbers, response standards, and escalation path.`,
    `- Verify written support hours, priority response windows, and handover documentation via [${projectName}](${primaryLink}) before going live.`,
    ``,
    `## Common Mistakes & Red Flags to Avoid`,
    ``,
    `- Choosing purely on the lowest teaser price without checking what essential steps are excluded.`,
    `- Skipping direct questions about response times when urgent troubleshooting is needed.`,
    `- Relying on verbal assurances instead of confirming milestones, ownership, and data access in writing.`,
    `- Overlooking long-term workflow fit for ${ctx.demographyNote.toLowerCase()}.`,
    ``,
    `## Practical Next Steps`,
    ``,
    `Before reaching out, benchmark two or three realistic providers against the same written scenario so quotes stay strictly apples-to-apples rather than marketing estimates.`,
    ``,
    `1. Write down your top three must-have outcomes, target launch date, and comfortable budget ceiling.`,
    `2. Gather background context or technical constraints before speaking with shortlisted providers.`,
    `3. Verify live availability, documented service terms, and direct contact options on [the ${projectName} page](${primaryLink}).`,
    `4. Confirm your first milestone review date, escalation contacts, and written cancellation window before full rollout.`,
    ``,
    ...(ctx.ymylDisclaimer ? [ctx.ymylDisclaimer, ``] : []),
    `## Final Summary`,
    ``,
    `Evaluating ${ctx.keyword} methodically helps ${ctx.demographyNote.toLowerCase()} avoid surprise charges, verify real capability early, and lock in dependable long-term results with [${projectName}](${primaryLink}).`,
  ];

  const faqs: ContentFaqItem[] = requirements.includeFaqs
    ? [
        {
          question: `Who is ${ctx.keyword} best suited for in ${place}?`,
          answer: `This guide helps ${ctx.customerPersona.toLowerCase()} evaluate qualifications, pricing transparency, and real service scope before booking.`,
        },
        {
          question: `What factors influence total ${ctx.keyword} cost most?`,
          answer: `Complexity, timeline urgency, specialist experience, and post-delivery support drive pricing. Always request a written itemized breakdown upfront.`,
        },
        {
          question: `How can buyers verify credentials and trustworthiness?`,
          answer: `Check active licensing or business registration, look for named specialists with verifiable experience, and review independent client feedback.`,
        },
        {
          question: `What questions should I ask during an initial consultation?`,
          answer: `Ask who handles the work directly, what total fees cover, realistic turnaround timelines, and how follow-up concerns get resolved.`,
        },
        {
          question: `How should urgent vs routine requests be prioritized?`,
          answer: `Address safety, active compliance risks, or urgent downtime first, then schedule preventive or optimization improvements calmly.`,
        },
        {
          question: `What hidden fees or red flags should buyers avoid?`,
          answer: `Watch out for unclear cancellation terms, refused written quotes, high-pressure upsells during initial consultations, and vague deliverables.`,
        },
        {
          question: `How long does a typical engagement or visit take?`,
          answer: `Standard evaluations wrap within a single scheduled session, while full execution timelines depend on complexity agreed upfront.`,
        },
        {
          question: `Where can I confirm availability for ${projectName}?`,
          answer: `Check direct contact details, current service scope, and scheduling openings directly at ${primaryLink}.`,
        },
      ]
    : [];

  return {
    metaTitle,
    metaDesc,
    tldrAnswer,
    bodyText: bodyLines.join("\n"),
    faqs,
    keyStats: [
      { label: "Audience Focus", value: place, source: "Topic Context" },
      { label: "Intent", value: ctx.searchIntent.replace("_", " "), source: "Search Query" },
      { label: "Category", value: ctx.industryCluster.replace("_", " "), source: "Domain" },
      { label: "Primary Site", value: projectDomain, source: projectName },
    ],
    citations: [
      ctx.authorityReference,
      { title: `${projectName} Primary Resource`, publisher: projectDomain, url: primaryLink },
    ],
  };
}
