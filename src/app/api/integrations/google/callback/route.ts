import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationConfigs } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import {
  DEFAULT_GOOGLE_GSC_CLIENT_ID,
  exchangeGoogleAuthCode,
  fetchGoogleAccountEmail,
} from "@/lib/free-seo-apis";
import {
  getGoogleIntegrationRow,
  getStoredGoogleClientCreds,
  GOOGLE_PROVIDER_KEY,
  verifyOAuthStateToken,
} from "@/lib/integration-store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const reqUrl = new URL(request.url);
  const code = reqUrl.searchParams.get("code");
  const stateParam = reqUrl.searchParams.get("state") || "";
  const oauthErr = reqUrl.searchParams.get("error");

  if (oauthErr) {
    return NextResponse.redirect(
      new URL(`/content?gsc_error=${encodeURIComponent(oauthErr)}`, request.url)
    );
  }
  if (!code) {
    return NextResponse.redirect(
      new URL("/content?gsc_error=missing_code", request.url)
    );
  }

  const cookieStore = await cookies();
  const expectedNonce = cookieStore.get("bms_google_oauth_state")?.value || "";
  const stateData = verifyOAuthStateToken(stateParam);
  if (
    !stateData ||
    !expectedNonce ||
    stateData.nonce !== expectedNonce ||
    stateData.userId !== auth.user.id
  ) {
    return NextResponse.redirect(
      new URL("/content?gsc_error=invalid_state", request.url)
    );
  }

  const existing = await getGoogleIntegrationRow();
  const { clientId, clientSecret } = await getStoredGoogleClientCreds();

  if (!clientSecret) {
    return NextResponse.redirect(
      new URL("/content?gsc_error=missing_client_secret", request.url)
    );
  }

  try {
    const tokens = await exchangeGoogleAuthCode({
      code,
      clientId,
      clientSecret,
      redirectUri: stateData.redirectUri,
    });
    const accountEmail = await fetchGoogleAccountEmail(tokens.accessToken);
    const expiresAt = new Date(Date.now() + tokens.expiresInSec * 1000);

    const tokenPayload = {
      provider: GOOGLE_PROVIDER_KEY,
      clientId,
      accessTokenEnc: encryptSecret(tokens.accessToken),
      refreshTokenEnc: tokens.refreshToken
        ? encryptSecret(tokens.refreshToken)
        : existing?.refreshTokenEnc ?? null,
      tokenExpiresAt: expiresAt,
      accountEmail: accountEmail || existing?.accountEmail || null,
      updatedAt: new Date(),
    };
    if (existing) {
      await db
        .update(integrationConfigs)
        .set(tokenPayload)
        .where(eq(integrationConfigs.provider, GOOGLE_PROVIDER_KEY));
    } else {
      await db.insert(integrationConfigs).values(tokenPayload);
    }

    const originBase = new URL(stateData.redirectUri).origin;
    const baseReturn =
      stateData.returnPath && /^\/[a-z0-9/?=&_-]*$/i.test(stateData.returnPath)
        ? stateData.returnPath
        : "/content";
    const sep = baseReturn.includes("?") ? "&" : "?";
    const res = NextResponse.redirect(`${originBase}${baseReturn}${sep}gsc=connected`);
    res.cookies.delete("bms_google_oauth_state");
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "oauth_failed";
    const originBase = new URL(stateData.redirectUri).origin;
    const baseReturn =
      stateData.returnPath && /^\/[a-z0-9/?=&_-]*$/i.test(stateData.returnPath)
        ? stateData.returnPath
        : "/content";
    const sep = baseReturn.includes("?") ? "&" : "?";
    const res = NextResponse.redirect(
      `${originBase}${baseReturn}${sep}gsc_error=${encodeURIComponent(msg.slice(0, 120))}`
    );
    res.cookies.delete("bms_google_oauth_state");
    return res;
  }
}
