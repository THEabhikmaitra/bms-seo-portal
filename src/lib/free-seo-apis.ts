import type { ContentCitation } from "./content-engine";
import { safeFetchPublicUrl } from "./url";

export const DEFAULT_GOOGLE_GSC_CLIENT_ID =
  "1084177269089-ibq43mer9qcpvjf9b9s7o006v5m31suq.apps.googleusercontent.com";

export const FREE_GOOGLE_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/webmasters.readonly",
  "https://www.googleapis.com/auth/analytics.readonly",
  "https://www.googleapis.com/auth/indexing",
];

export interface FreePageSpeedReport {
  url: string;
  strategy: "mobile" | "desktop";
  seoScore: number;
  performanceScore: number;
  accessibilityScore: number;
  bestPracticesScore: number;
  lcpMs?: number;
  cls?: number;
  tbtMs?: number;
  fcpMs?: number;
  speedIndexMs?: number;
  error?: string;
}

export interface FreeCruxReport {
  origin: string;
  lcpP75Ms?: number;
  inpP75Ms?: number;
  clsP75?: number;
  formFactor?: string;
  error?: string;
}

export interface FreeDomainSignals {
  domain: string;
  registrar?: string;
  registeredAt?: string;
  expiresAt?: string;
  hasMx: boolean;
  hasSpf: boolean;
  hasDmarc: boolean;
  waybackSnapshots?: number;
  oldestWaybackYear?: string;
}

export function buildGoogleOAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  scopes?: string[];
}): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", params.clientId.trim());
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", (params.scopes ?? FREE_GOOGLE_OAUTH_SCOPES).join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", params.state);
  return url.toString();
}

export async function exchangeGoogleAuthCode(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<{
  accessToken: string;
  refreshToken?: string;
  expiresInSec: number;
  scope?: string;
}> {
  const body = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: "authorization_code",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error_description?: string;
    error?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `OAuth token exchange HTTP ${res.status}`);
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresInSec: data.expires_in ?? 3500,
    scope: data.scope,
  };
}

export async function refreshGoogleAccessToken(params: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}): Promise<{ accessToken: string; expiresInSec: number }> {
  const body = new URLSearchParams({
    refresh_token: params.refreshToken,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Refresh token HTTP ${res.status}`);
  }
  return {
    accessToken: data.access_token,
    expiresInSec: data.expires_in ?? 3500,
  };
}

export async function fetchGoogleAccountEmail(accessToken: string): Promise<string | null> {
  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { email?: string };
  return data.email ?? null;
}

export async function fetchGscSites(
  accessToken: string
): Promise<Array<{ siteUrl: string; permissionLevel: string }>> {
  const res = await fetch("https://searchconsole.googleapis.com/webmasters/v3/sites", {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => "");
    throw new Error(`GSC sites HTTP ${res.status}: ${err.slice(0, 120)}`);
  }
  const data = (await res.json()) as {
    siteEntry?: Array<{ siteUrl?: string; permissionLevel?: string }>;
  };
  return (data.siteEntry ?? [])
    .filter((s) => Boolean(s.siteUrl))
    .map((s) => ({
      siteUrl: String(s.siteUrl),
      permissionLevel: String(s.permissionLevel || "siteRestrictedUser"),
    }));
}

export async function fetchGscSearchAnalytics(params: {
  accessToken: string;
  siteUrl: string;
  days?: number;
  rowLimit?: number;
}): Promise<
  Array<{
    query: string;
    page: string;
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
  }>
> {
  const end = new Date();
  const start = new Date(end.getTime() - (params.days ?? 28) * 86_400_000);
  const endpoint = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(
    params.siteUrl
  )}/searchAnalytics/query`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      startDate: start.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10),
      dimensions: ["query", "page"],
      rowLimit: Math.min(250, params.rowLimit ?? 50),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => "");
    throw new Error(`GSC query HTTP ${res.status}: ${err.slice(0, 120)}`);
  }
  const data = (await res.json()) as {
    rows?: Array<{
      keys?: string[];
      clicks?: number;
      impressions?: number;
      ctr?: number;
      position?: number;
    }>;
  };
  return (data.rows ?? []).map((r) => ({
    query: r.keys?.[0] || "",
    page: r.keys?.[1] || "",
    clicks: Math.round(r.clicks ?? 0),
    impressions: Math.round(r.impressions ?? 0),
    ctr: Math.round((r.ctr ?? 0) * 1000) / 10,
    position: Math.round((r.position ?? 0) * 10) / 10,
  }));
}

export async function fetchFreePageSpeedInsights(
  targetUrl: string,
  apiKey?: string | null,
  strategy: "mobile" | "desktop" = "mobile"
): Promise<FreePageSpeedReport> {
  try {
    const url = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
    url.searchParams.set("url", targetUrl);
    url.searchParams.set("strategy", strategy);
    for (const cat of ["performance", "seo", "accessibility", "best-practices"]) {
      url.searchParams.append("category", cat);
    }
    if (apiKey?.trim()) url.searchParams.set("key", apiKey.trim());

    const res = await safeFetchPublicUrl(url.toString(), { timeoutMs: 22_000 });
    if (!res.ok) {
      return {
        url: targetUrl,
        strategy,
        seoScore: 0,
        performanceScore: 0,
        accessibilityScore: 0,
        bestPracticesScore: 0,
        error: `PageSpeed HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as {
      lighthouseResult?: {
        categories?: Record<string, { score?: number }>;
        audits?: Record<string, { numericValue?: number }>;
      };
    };
    const cats = data.lighthouseResult?.categories ?? {};
    const audits = data.lighthouseResult?.audits ?? {};
    const pct = (k: string) => Math.round((cats[k]?.score ?? 0) * 100);
    return {
      url: targetUrl,
      strategy,
      seoScore: pct("seo"),
      performanceScore: pct("performance"),
      accessibilityScore: pct("accessibility"),
      bestPracticesScore: pct("best-practices"),
      lcpMs:
        typeof audits["largest-contentful-paint"]?.numericValue === "number"
          ? Math.round(audits["largest-contentful-paint"].numericValue)
          : undefined,
      cls:
        typeof audits["cumulative-layout-shift"]?.numericValue === "number"
          ? Math.round(audits["cumulative-layout-shift"].numericValue * 1000) / 1000
          : undefined,
      tbtMs:
        typeof audits["total-blocking-time"]?.numericValue === "number"
          ? Math.round(audits["total-blocking-time"].numericValue)
          : undefined,
      fcpMs:
        typeof audits["first-contentful-paint"]?.numericValue === "number"
          ? Math.round(audits["first-contentful-paint"].numericValue)
          : undefined,
      speedIndexMs:
        typeof audits["speed-index"]?.numericValue === "number"
          ? Math.round(audits["speed-index"].numericValue)
          : undefined,
    };
  } catch (err) {
    return {
      url: targetUrl,
      strategy,
      seoScore: 0,
      performanceScore: 0,
      accessibilityScore: 0,
      bestPracticesScore: 0,
      error: err instanceof Error ? err.message : "PageSpeed lookup failed",
    };
  }
}

export async function fetchFreeCruxMetrics(
  originUrl: string,
  apiKey?: string | null
): Promise<FreeCruxReport> {
  if (!apiKey?.trim()) {
    return { origin: originUrl, error: "Add free Google API Key for CrUX real-user metrics" };
  }
  try {
    const parsedOrigin = new URL(originUrl).origin;
    const res = await fetch(
      `https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=${encodeURIComponent(
        apiKey.trim()
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ origin: parsedOrigin, formFactor: "PHONE" }),
        signal: AbortSignal.timeout(7000),
      }
    );
    if (!res.ok) {
      return { origin: parsedOrigin, error: `CrUX HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      record?: {
        metrics?: {
          largest_contentful_paint?: { percentiles?: { p75?: number } };
          interaction_to_next_paint?: { percentiles?: { p75?: number } };
          cumulative_layout_shift?: { percentiles?: { p75?: string | number } };
        };
      };
    };
    const m = data.record?.metrics ?? {};
    const clsRaw = Number(m.cumulative_layout_shift?.percentiles?.p75);
    return {
      origin: parsedOrigin,
      formFactor: "PHONE",
      lcpP75Ms: m.largest_contentful_paint?.percentiles?.p75,
      inpP75Ms: m.interaction_to_next_paint?.percentiles?.p75,
      clsP75: Number.isFinite(clsRaw) ? clsRaw : undefined,
    };
  } catch (err) {
    return {
      origin: originUrl,
      error: err instanceof Error ? err.message : "CrUX lookup failed",
    };
  }
}

export async function searchFreeKnowledgeGraph(
  query: string,
  apiKey?: string | null,
  limit = 4
): Promise<Array<{ name: string; description: string; url?: string; kgId?: string }>> {
  if (!apiKey?.trim() || !query.trim()) return [];
  try {
    const url = new URL("https://kgsearch.googleapis.com/v1/entities:search");
    url.searchParams.set("query", query.trim());
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("indent", "false");
    url.searchParams.set("key", apiKey.trim());
    const res = await safeFetchPublicUrl(url.toString(), { timeoutMs: 5000 });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      itemListElement?: Array<{
        result?: {
          "@id"?: string;
          name?: string;
          description?: string;
          detailedDescription?: { url?: string };
        };
      }>;
    };
    return (data.itemListElement ?? [])
      .map((item) => ({
        name: item.result?.name || "",
        description: item.result?.description || "",
        url: item.result?.detailedDescription?.url,
        kgId: item.result?.["@id"],
      }))
      .filter((x) => Boolean(x.name));
  } catch {
    return [];
  }
}

export async function submitFreeIndexNow(params: {
  urls: string[];
  key: string;
  host?: string;
  keyLocation?: string;
}): Promise<{ ok: boolean; status: number; detail: string }> {
  const cleanUrls = params.urls.map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u));
  if (cleanUrls.length === 0 || !params.key.trim()) {
    return { ok: false, status: 400, detail: "Provide valid live URL and IndexNow key" };
  }
  const parsed = new URL(cleanUrls[0]);
  const host = params.host?.trim() || parsed.hostname;
  const payload = {
    host,
    key: params.key.trim(),
    keyLocation: params.keyLocation?.trim() || `https://${host}/${params.key.trim()}.txt`,
    urlList: cleanUrls.slice(0, 100),
  };
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(7000),
  });
  return {
    ok: res.status === 200 || res.status === 202,
    status: res.status,
    detail:
      res.status === 200 || res.status === 202
        ? `Submitted ${cleanUrls.length} URL(s) to IndexNow`
        : `IndexNow HTTP ${res.status}`,
  };
}

export async function publishGoogleIndexingPing(params: {
  accessToken: string;
  url: string;
  type?: "URL_UPDATED" | "URL_DELETED";
}): Promise<{ ok: boolean; status: number; detail: string }> {
  const res = await fetch("https://indexing.googleapis.com/v3/urlNotifications:publish", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url: params.url,
      type: params.type || "URL_UPDATED",
    }),
    signal: AbortSignal.timeout(7000),
  });
  return {
    ok: res.ok,
    status: res.status,
    detail: res.ok ? "Google Indexing notification accepted" : `Indexing API HTTP ${res.status}`,
  };
}

export async function fetchFreeOpenAlexAndWikidata(
  topic: string,
  maxResults = 3
): Promise<{
  citations: ContentCitation[];
  wikidataSameAs: string[];
}> {
  const clean = topic.trim();
  if (!clean) return { citations: [], wikidataSameAs: [] };

  const [oaRes, wdRes] = await Promise.allSettled([
    safeFetchPublicUrl(
      `https://api.openalex.org/works?search=${encodeURIComponent(
        clean
      )}&per-page=${Math.min(5, maxResults)}&sort=cited_by_count:desc`,
      {
        timeoutMs: 4500,
        headers: { "User-Agent": "BMS-SEO-Portal/1.3 (mailto:ops@bms-portal.local)" },
      }
    ),
    safeFetchPublicUrl(
      `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
        clean
      )}&language=en&limit=3&format=json`,
      { timeoutMs: 4500 }
    ),
  ]);

  const citations: ContentCitation[] = [];
  if (oaRes.status === "fulfilled" && oaRes.value.ok) {
    const json = (await oaRes.value.json()) as {
      results?: Array<{
        title?: string;
        doi?: string;
        publication_year?: number;
        primary_location?: { source?: { display_name?: string } };
      }>;
    };
    for (const w of json.results ?? []) {
      if (!w.title) continue;
      citations.push({
        title: w.title.slice(0, 140),
        publisher: `${w.primary_location?.source?.display_name || "OpenAlex Indexed Study"}${
          w.publication_year ? ` (${w.publication_year})` : ""
        }`,
        url: w.doi || undefined,
      });
    }
  }

  const wikidataSameAs: string[] = [];
  if (wdRes.status === "fulfilled" && wdRes.value.ok) {
    const wdJson = (await wdRes.value.json()) as {
      search?: Array<{ concepturi?: string; url?: string }>;
    };
    for (const item of wdJson.search ?? []) {
      const uri = item.concepturi || (item.url ? `https:${item.url}` : undefined);
      if (uri) wikidataSameAs.push(uri);
    }
  }

  return {
    citations: citations.slice(0, maxResults),
    wikidataSameAs: wikidataSameAs.slice(0, 4),
  };
}

export async function inspectFreeDomainSignals(
  rawDomain: string
): Promise<FreeDomainSignals> {
  const domain = rawDomain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0];

  const out: FreeDomainSignals = {
    domain,
    hasMx: false,
    hasSpf: false,
    hasDmarc: false,
  };
  if (!domain || !domain.includes(".")) return out;

  const [rdapRes, mxRes, txtRes, dmarcRes, wbRes] = await Promise.allSettled([
    safeFetchPublicUrl(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      timeoutMs: 4500,
    }),
    safeFetchPublicUrl(
      `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=MX`,
      { timeoutMs: 3500 }
    ),
    safeFetchPublicUrl(
      `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=TXT`,
      { timeoutMs: 3500 }
    ),
    safeFetchPublicUrl(
      `https://dns.google/resolve?name=${encodeURIComponent(`_dmarc.${domain}`)}&type=TXT`,
      { timeoutMs: 3500 }
    ),
    safeFetchPublicUrl(
      `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(
        domain
      )}&output=json&fl=timestamp&limit=50&collapse=timestamp:4`,
      { timeoutMs: 4500 }
    ),
  ]);

  if (rdapRes.status === "fulfilled" && rdapRes.value.ok) {
    const rd = (await rdapRes.value.json()) as {
      events?: Array<{ eventAction?: string; eventDate?: string }>;
      entities?: Array<{ vcardArray?: unknown[] }>;
    };
    out.registeredAt = rd.events?.find((e) => e.eventAction === "registration")?.eventDate?.slice(0, 10);
    out.expiresAt = rd.events?.find((e) => e.eventAction === "expiration")?.eventDate?.slice(0, 10);
  }
  if (mxRes.status === "fulfilled" && mxRes.value.ok) {
    const dns = (await mxRes.value.json()) as { Answer?: Array<{ data?: string }> };
    out.hasMx = (dns.Answer ?? []).length > 0;
  }
  if (txtRes.status === "fulfilled" && txtRes.value.ok) {
    const dns = (await txtRes.value.json()) as { Answer?: Array<{ data?: string }> };
    out.hasSpf = (dns.Answer ?? []).some((a) => /v=spf1/i.test(a.data || ""));
  }
  if (dmarcRes.status === "fulfilled" && dmarcRes.value.ok) {
    const dns = (await dmarcRes.value.json()) as { Answer?: Array<{ data?: string }> };
    out.hasDmarc = (dns.Answer ?? []).some((a) => /v=DMARC1/i.test(a.data || ""));
  }
  if (wbRes.status === "fulfilled" && wbRes.value.ok) {
    const rows = (await wbRes.value.json()) as string[][];
    const dataRows = Array.isArray(rows) ? rows.slice(1) : [];
    out.waybackSnapshots = dataRows.length;
    if (dataRows[0]?.[0]) {
      out.oldestWaybackYear = String(dataRows[0][0]).slice(0, 4);
    }
  }

  return out;
}
