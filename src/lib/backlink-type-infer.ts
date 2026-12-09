import type { BacklinkTypeItem, DomainMappingItem } from "./types";

type CanonicalTypeName =
  | "Guest Post"
  | "Profile"
  | "Web 2.0"
  | "Directory"
  | "Forum"
  | "Social Bookmark"
  | "Article"
  | "Comment"
  | "Press Release"
  | "PDF Share"
  | "Q&A"
  | "Classified";

const TYPE_ALIASES: Record<CanonicalTypeName, string[]> = {
  "Guest Post": ["guestpost", "guestblog", "sponsoredpost"],
  Profile: ["profile", "profilecreation", "profilelink", "bio"],
  "Web 2.0": ["web20", "web2", "microblog"],
  Directory: ["directory", "businessdirectory", "citation", "listing"],
  Forum: ["forum", "community", "discussion"],
  "Social Bookmark": ["socialbookmark", "bookmark", "socialmedia", "social"],
  Article: ["article", "articlesubmission", "blogpost"],
  Comment: ["comment", "blogcomment", "commenting"],
  "Press Release": ["pressrelease", "newswire", "pr"],
  "PDF Share": ["pdfshare", "pdf", "docshare", "document"],
  "Q&A": ["qa", "qanda", "questionanswer", "questions"],
  Classified: ["classified", "classifiedad", "ads"],
};

const PDF_DOMAINS = [
  "scribd.com",
  "slideshare.net",
  "issuu.com",
  "calameo.com",
  "yumpu.com",
  "flipsnack.com",
  "docdroid.net",
  "edocr.com",
  "pdfhost.io",
  "academia.edu",
  "researchgate.net",
  "mediafire.com",
  "4shared.com",
];

const PRESS_RELEASE_DOMAINS = [
  "prnewswire.com",
  "businesswire.com",
  "globenewswire.com",
  "prlog.org",
  "einpresswire.com",
  "einnews.com",
  "openpr.com",
  "issuewire.com",
  "24-7pressrelease.com",
  "newswire.com",
  "prweb.com",
  "pr.com",
  "accesswire.com",
  "sbwire.com",
  "onlineprnews.com",
  "prfree.org",
  "1888pressrelease.com",
  "abnewswire.com",
  "marketersmedia.com",
];

const QA_DOMAINS = [
  "quora.com",
  "stackexchange.com",
  "stackoverflow.com",
  "superuser.com",
  "serverfault.com",
  "askubuntu.com",
  "answers.yahoo.com",
  "answers.com",
  "brainly.com",
  "justanswer.com",
  "ask.fm",
];

const FORUM_DOMAINS = [
  "reddit.com",
  "discourse.org",
  "groups.google.com",
  "warriorforum.com",
  "blackhatworld.com",
  "digitalpoint.com",
  "indiehackers.com",
];

const CLASSIFIED_DOMAINS = [
  "craigslist.org",
  "olx.in",
  "olx.com",
  "quikr.com",
  "sulekha.com",
  "gumtree.com",
  "locanto.com",
  "locanto.in",
  "vivastreet.com",
  "oodle.com",
  "adpost.com",
  "classifiedads.com",
  "freeadstime.org",
  "wallclassifieds.com",
  "click.in",
  "hoobly.com",
];

const DIRECTORY_DOMAINS = [
  "yelp.com",
  "justdial.com",
  "indiamart.com",
  "tradeindia.com",
  "yellowpages.com",
  "manta.com",
  "foursquare.com",
  "hotfrog.com",
  "brownbook.net",
  "tuugo.us",
  "ezlocal.com",
  "chamberofcommerce.com",
  "bbb.org",
  "clutch.co",
  "goodfirms.co",
  "g2.com",
  "capterra.com",
  "trustpilot.com",
  "merchantcircle.com",
  "showmelocal.com",
  "storeboard.com",
  "mapquest.com",
  "alignable.com",
  "dmoz-odp.org",
  "botw.org",
  "jasmine-directory.com",
];

const SOCIAL_BOOKMARK_DOMAINS = [
  "pinterest.com",
  "pin.it",
  "scoop.it",
  "diigo.com",
  "flipboard.com",
  "mix.com",
  "pearltrees.com",
  "pocket.com",
  "getpocket.com",
  "instapaper.com",
  "folkd.com",
  "bibsonomy.org",
  "slashdot.org",
  "plurk.com",
  "vk.com",
  "x.com",
  "twitter.com",
  "facebook.com",
  "instagram.com",
  "threads.net",
  "bsky.app",
];

const ARTICLE_DOMAINS = [
  "medium.com",
  "dev.to",
  "hashnode.dev",
  "hashnode.com",
  "hackernoon.com",
  "ezinearticles.com",
  "articlesfactory.com",
  "sooperarticles.com",
  "amazines.com",
  "articlebiz.com",
  "articlecube.com",
  "selfgrowth.com",
  "vocal.media",
  "apsense.com",
  "mirror.xyz",
  "paragraph.xyz",
  "hubpages.com",
];

const WEB20_DOMAINS = [
  "wordpress.com",
  "blogspot.com",
  "blogger.com",
  "wixsite.com",
  "wix.com",
  "weebly.com",
  "tumblr.com",
  "sites.google.com",
  "livejournal.com",
  "jimdofree.com",
  "jimdo.com",
  "strikingly.com",
  "carrd.co",
  "notion.site",
  "webflow.io",
  "github.io",
  "gitlab.io",
  "netlify.app",
  "vercel.app",
  "webnode.page",
  "webnode.com",
  "yolasite.com",
  "over-blog.com",
  "hatenablog.com",
  "typepad.com",
  "ghost.io",
  "substack.com",
  "beehiiv.com",
  "telegra.ph",
  "justpaste.it",
  "write.as",
  "penzu.com",
  "rentry.co",
];

const PROFILE_DOMAINS = [
  "linkedin.com",
  "github.com",
  "gitlab.com",
  "bitbucket.org",
  "behance.net",
  "dribbble.com",
  "gravatar.com",
  "about.me",
  "linktr.ee",
  "linktree.com",
  "crunchbase.com",
  "f6s.com",
  "wellfound.com",
  "angel.co",
  "soundcloud.com",
  "codepen.io",
  "replit.com",
  "kaggle.com",
  "huggingface.co",
  "profiles.wordpress.org",
  "twitch.tv",
  "vimeo.com",
];

function normalizeKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function hostMatches(host: string, candidates: string[]): boolean {
  for (const d of candidates) {
    if (host === d || host.endsWith(`.${d}`)) return true;
  }
  return false;
}

function parseUrlForInference(rawUrl: string): URL | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const candidate = trimmed.includes("://") ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (!host || !host.includes(".")) return null;
    const tld = host.slice(host.lastIndexOf(".") + 1);
    if (tld.length < 2) return null;
    return parsed;
  } catch {
    return null;
  }
}

function inferStructuralType(url: URL, host: string): CanonicalTypeName | null {
  const path = url.pathname.toLowerCase();
  const query = url.search.toLowerCase();
  const hash = url.hash.toLowerCase();
  const segments = path.split("/").filter(Boolean);

  if (
    /#comment[-_]|#comments$|#respond$|comment-page-/.test(hash + path) ||
    /[?&](?:replytocom|comment_id)=/.test(query) ||
    (!hostMatches(host, FORUM_DOMAINS) && /\/comments?(?:\/|$)/.test(path))
  ) {
    return "Comment";
  }

  if (path.endsWith(".pdf")) {
    return "PDF Share";
  }

  // Single-segment @handle (e.g. medium.com/@brand, youtube.com/@brand) -> Profile
  if (segments.length === 1 && segments[0].startsWith("@") && segments[0].length > 1) {
    return "Profile";
  }

  if (
    /^\/(?:profiles?|users?|members?|u|author|people)\/[^/]+/.test(path) ||
    (hostMatches(host, ["linkedin.com"]) && /^\/(?:in|company)\/[^/]+/.test(path))
  ) {
    return "Profile";
  }

  if (/\/(?:guest-post|guest_post|guest-blog|sponsored-post|contributor)(?:\/|$)/.test(path)) {
    return "Guest Post";
  }

  if (/\/(?:press-release|press_release|press-releases|pressreleases|news-release)(?:\/|$)/.test(path)) {
    return "Press Release";
  }

  if (/\/(?:classified|classifieds|free-ads|post-ad)(?:\/|$)/.test(path)) {
    return "Classified";
  }

  return null;
}

function inferPlatformOrPathType(url: URL, host: string): CanonicalTypeName | null {
  const path = url.pathname.toLowerCase();
  const segments = path.split("/").filter(Boolean);

  if (hostMatches(host, PDF_DOMAINS)) return "PDF Share";
  if (hostMatches(host, PRESS_RELEASE_DOMAINS)) return "Press Release";

  if (
    hostMatches(host, QA_DOMAINS) ||
    /\/(?:q-a|qa|questions?|ask|answers?)(?:\/|$)/.test(path)
  ) {
    return "Q&A";
  }

  if (
    hostMatches(host, FORUM_DOMAINS) ||
    /^(?:forums?|community|discuss|board)\./.test(host) ||
    /\/(?:forums?|threads?|topics?|discussions?|viewtopic|showthread)(?:\/|$)/.test(path)
  ) {
    return "Forum";
  }

  if (
    hostMatches(host, CLASSIFIED_DOMAINS) ||
    /^classifieds?\./.test(host)
  ) {
    return "Classified";
  }

  if (
    hostMatches(host, DIRECTORY_DOMAINS) ||
    /^(?:dir|directory|listings?)\./.test(host) ||
    /\/(?:directory|business-directory|company-directory|listings?|biz)(?:\/|$)/.test(path)
  ) {
    return "Directory";
  }

  if (hostMatches(host, SOCIAL_BOOKMARK_DOMAINS)) return "Social Bookmark";

  if (
    (hostMatches(host, ["youtube.com"]) && /^\/(?:channel|c)\//.test(path)) ||
    (hostMatches(host, ["dev.to"]) && segments.length === 1)
  ) {
    return "Profile";
  }

  if (hostMatches(host, ARTICLE_DOMAINS)) return "Article";
  if (hostMatches(host, WEB20_DOMAINS)) return "Web 2.0";
  if (hostMatches(host, PROFILE_DOMAINS)) return "Profile";

  if (/\/(?:articles?|blog|posts?|stories|story)(?:\/|$)/.test(path)) {
    return "Article";
  }

  return null;
}

function resolveTypeIdByCanonical(
  canonical: CanonicalTypeName,
  backlinkTypes: BacklinkTypeItem[]
): number[] {
  const active = backlinkTypes.filter((t) => t.isActive !== false);
  const pool = active.length > 0 ? active : backlinkTypes;
  const targetExact = normalizeKey(canonical);

  const exact = pool.find((t) => normalizeKey(t.name) === targetExact);
  if (exact) return [exact.id];

  const aliases = TYPE_ALIASES[canonical] ?? [];
  const aliasMatch = pool.find((t) => {
    const k = normalizeKey(t.name);
    return aliases.some((a) => k === a || k.includes(a));
  });
  return aliasMatch ? [aliasMatch.id] : [];
}

function resolveDomainMappingIds(
  host: string,
  domainMappings: DomainMappingItem[] | undefined,
  validIds: Set<number>
): number[] | null {
  if (!domainMappings || domainMappings.length === 0) return null;

  const exact = domainMappings.find((m) => m.domain === host);
  if (exact && exact.typeIds.length > 0) {
    const ids = exact.typeIds.filter((id) => validIds.has(id));
    if (ids.length > 0) return ids;
  }

  // Subdomain -> longest parent domain mapping (e.g. foo.wordpress.com -> wordpress.com)
  const suffixMatches = domainMappings
    .filter((m) => m.domain && host.endsWith(`.${m.domain}`) && m.typeIds.length > 0)
    .sort((a, b) => b.domain.length - a.domain.length);

  for (const m of suffixMatches) {
    const ids = m.typeIds.filter((id) => validIds.has(id));
    if (ids.length > 0) return ids;
  }

  return null;
}

/**
 * Infers matching backlink type IDs from a pasted/typed Published URL.
 * Priority: unmistakable URL structure > BMS domainMappings > platform/path heuristics.
 * Returns null if URL is incomplete or unrecognized so existing user choice stays intact.
 */
export function inferBacklinkTypeIds(
  rawUrl: string,
  backlinkTypes: BacklinkTypeItem[],
  domainMappings?: DomainMappingItem[]
): number[] | null {
  if (backlinkTypes.length === 0) return null;
  const url = parseUrlForInference(rawUrl);
  if (!url) return null;

  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const validIds = new Set(backlinkTypes.map((t) => t.id));

  const structural = inferStructuralType(url, host);
  if (structural) {
    const ids = resolveTypeIdByCanonical(structural, backlinkTypes);
    if (ids.length > 0) return ids;
  }

  const mapped = resolveDomainMappingIds(host, domainMappings, validIds);
  if (mapped && mapped.length > 0) return mapped;

  const heuristic = inferPlatformOrPathType(url, host);
  if (heuristic) {
    const ids = resolveTypeIdByCanonical(heuristic, backlinkTypes);
    if (ids.length > 0) return ids;
  }

  return null;
}
