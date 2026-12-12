import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { integrationConfigs } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { resolveOsmLocationContext } from "@/lib/free-geo-osm";
import {
  buildGoogleOAuthUrl,
  DEFAULT_GOOGLE_GSC_CLIENT_ID,
  fetchFreeCruxMetrics,
  fetchFreePageSpeedInsights,
  fetchGscSearchAnalytics,
  fetchGscSites,
  inspectFreeDomainSignals,
  publishGoogleIndexingPing,
  searchFreeKnowledgeGraph,
  submitFreeIndexNow,
} from "@/lib/free-seo-apis";
import {
  getGoogleIntegrationRow,
  getGoogleSafeSnapshot,
  getStoredGoogleApiKey,
  getValidGoogleAccessToken,
  GOOGLE_PROVIDER_KEY,
  signOAuthStateToken,
} from "@/lib/integration-store";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";

export const dynamic = "force-dynamic";

const saveConfigSchema = z.object({
  clientId: z.string().trim().max(240).optional(),
  clientSecret: z.string().trim().max(300).optional(),
  apiKey: z.string().trim().max(300).optional(),
  indexNowKey: z.string().trim().max(120).optional(),
  generateIndexNowKey: z.boolean().optional(),
  disconnectOAuth: z.boolean().optional(),
});

const actionSchema = z.object({
  action: z.enum([
    "start_oauth",
    "gsc_sites",
    "gsc_query",
    "pagespeed",
    "crux",
    "kg_search",
    "indexnow",
    "google_index",
    "domain_intel",
    "osm_enrich",
  ]),
  origin: z.string().trim().max(200).optional(),
  returnPath: z.string().trim().max(120).optional(),
  siteUrl: z.string().trim().max(400).optional(),
  targetUrl: z.string().trim().max(500).optional(),
  query: z.string().trim().max(200).optional(),
  strategy: z.enum(["mobile", "desktop"]).optional(),
});

export async function GET() {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  const snap = await getGoogleSafeSnapshot();
  return NextResponse.json({
    google: snap,
    isAdmin: auth.user.role === "admin",
    redirectUris: [
      "http://localhost:3000/api/integrations/google/callback",
      "https://localhost:3443/api/integrations/google/callback",
      "http://127.0.0.1:3000/api/integrations/google/callback",
    ],
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  await ensureModulesReady();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = saveConfigSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid integration payload" }, { status: 400 });
  }

  const d = parsed.data;
  const existing = await getGoogleIntegrationRow();

  const nextIndexNowKey = d.generateIndexNowKey
    ? crypto.randomBytes(16).toString("hex")
    : d.indexNowKey !== undefined
    ? d.indexNowKey
    : existing?.indexNowKey ?? null;

  const payload = {
    provider: GOOGLE_PROVIDER_KEY,
    clientId:
      d.clientId !== undefined
        ? d.clientId || DEFAULT_GOOGLE_GSC_CLIENT_ID
        : existing?.clientId || DEFAULT_GOOGLE_GSC_CLIENT_ID,
    clientSecretEnc:
      d.clientSecret === undefined
        ? existing?.clientSecretEnc ?? null
        : d.clientSecret === ""
        ? null
        : encryptSecret(d.clientSecret),
    apiKeyEnc:
      d.apiKey === undefined
        ? existing?.apiKeyEnc ?? null
        : d.apiKey === ""
        ? null
        : encryptSecret(d.apiKey),
    accessTokenEnc: d.disconnectOAuth ? null : existing?.accessTokenEnc ?? null,
    refreshTokenEnc: d.disconnectOAuth ? null : existing?.refreshTokenEnc ?? null,
    tokenExpiresAt: d.disconnectOAuth ? null : existing?.tokenExpiresAt ?? null,
    accountEmail: d.disconnectOAuth ? null : existing?.accountEmail ?? null,
    indexNowKey: nextIndexNowKey,
    updatedAt: new Date(),
  };

  if (existing) {
    await db
      .update(integrationConfigs)
      .set(payload)
      .where(eq(integrationConfigs.provider, GOOGLE_PROVIDER_KEY));
  } else {
    await db.insert(integrationConfigs).values(payload);
  }

  const snap = await getGoogleSafeSnapshot();
  return NextResponse.json({ saved: true, google: snap });
}

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewContent");
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid action parameters" }, { status: 400 });
  }

  const d = parsed.data;
  const snap = await getGoogleSafeSnapshot();
  const apiKey = await getStoredGoogleApiKey();

  if (d.action === "start_oauth") {
    if (auth.user.role !== "admin") {
      return NextResponse.json({ error: "Admin only" }, { status: 403 });
    }
    if (!snap.hasClientSecret) {
      return NextResponse.json(
        { error: "Paste OAuth Client Secret from Google Cloud Console before connecting." },
        { status: 400 }
      );
    }
    const reqUrl = new URL(request.url);
    const origin =
      d.origin && /^https?:\/\/(localhost|127\.0\.0\.1|bms\.local)(:\d+)?$/i.test(d.origin)
        ? d.origin
        : `${reqUrl.protocol}//${reqUrl.host}`;
    const redirectUri = `${origin}/api/integrations/google/callback`;
    const safeReturnPath =
      d.returnPath && /^\/[a-z0-9/?=&_-]*$/i.test(d.returnPath) && !d.returnPath.startsWith("//")
        ? d.returnPath
        : "/content";
    const nonce = crypto.randomBytes(16).toString("hex");
    const state = signOAuthStateToken({
      nonce,
      userId: auth.user.id,
      redirectUri,
      returnPath: safeReturnPath,
      exp: Date.now() + 10 * 60_000,
    });
    const authUrl = buildGoogleOAuthUrl({
      clientId: snap.clientId,
      redirectUri,
      state,
    });
    const res = NextResponse.json({ authUrl, redirectUri });
    res.cookies.set("bms_google_oauth_state", nonce, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    return res;
  }

  if (d.action === "gsc_sites") {
    const token = await getValidGoogleAccessToken();
    if (!token) {
      return NextResponse.json({ error: "Connect Google OAuth first." }, { status: 400 });
    }
    const sites = await fetchGscSites(token);
    return NextResponse.json({ sites });
  }

  if (d.action === "gsc_query") {
    const token = await getValidGoogleAccessToken();
    if (!token || !d.siteUrl) {
      return NextResponse.json(
        { error: "Google OAuth token and siteUrl required." },
        { status: 400 }
      );
    }
    const rows = await fetchGscSearchAnalytics({
      accessToken: token,
      siteUrl: d.siteUrl,
      days: 28,
      rowLimit: 50,
    });
    return NextResponse.json({ rows });
  }

  if (d.action === "pagespeed") {
    if (!d.targetUrl) {
      return NextResponse.json({ error: "targetUrl required" }, { status: 400 });
    }
    const report = await fetchFreePageSpeedInsights(
      d.targetUrl,
      apiKey,
      d.strategy ?? "mobile"
    );
    return NextResponse.json({ report });
  }

  if (d.action === "crux") {
    if (!d.targetUrl) {
      return NextResponse.json({ error: "targetUrl required" }, { status: 400 });
    }
    const report = await fetchFreeCruxMetrics(d.targetUrl, apiKey);
    return NextResponse.json({ report });
  }

  if (d.action === "kg_search") {
    if (!d.query) {
      return NextResponse.json({ error: "query required" }, { status: 400 });
    }
    const entities = await searchFreeKnowledgeGraph(d.query, apiKey, 5);
    return NextResponse.json({ entities });
  }

  if (d.action === "indexnow") {
    if (!d.targetUrl || !snap.indexNowKey) {
      return NextResponse.json(
        { error: "Provide live URL and generate an IndexNow key first." },
        { status: 400 }
      );
    }
    const res = await submitFreeIndexNow({
      urls: [d.targetUrl],
      key: snap.indexNowKey,
    });
    return NextResponse.json({ result: res });
  }

  if (d.action === "google_index") {
    const token = await getValidGoogleAccessToken();
    if (!token || !d.targetUrl) {
      return NextResponse.json(
        { error: "Google OAuth connection and targetUrl required." },
        { status: 400 }
      );
    }
    const result = await publishGoogleIndexingPing({
      accessToken: token,
      url: d.targetUrl,
    });
    return NextResponse.json({ result });
  }

  if (d.action === "domain_intel") {
    if (!d.query && !d.targetUrl) {
      return NextResponse.json({ error: "domain or URL required" }, { status: 400 });
    }
    const intel = await inspectFreeDomainSignals(d.targetUrl || d.query || "");
    return NextResponse.json({ intel });
  }

  if (d.action === "osm_enrich") {
    const osm = await resolveOsmLocationContext({
      keyword: d.query || "",
      forceRefresh: true,
    });
    return NextResponse.json({ osm });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
