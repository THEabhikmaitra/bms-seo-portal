import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationConfigs } from "@/db/schema";
import { decryptSecret, encryptSecret } from "./crypto";
import {
  DEFAULT_GOOGLE_GSC_CLIENT_ID,
  refreshGoogleAccessToken,
} from "./free-seo-apis";
import { ensureModulesReady } from "./modules-db";

export const GOOGLE_PROVIDER_KEY = "google_gsc";

export function getIntegrationStateSecret(): string {
  return (
    process.env.JWT_SECRET?.trim() ||
    "bms-local-dev-secret-change-in-production-min-32-chars"
  );
}

function computeOAuthStateMac(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", Buffer.from(getIntegrationStateSecret(), "utf8"))
    .update(Buffer.from(encodedPayload, "utf8"))
    .digest("base64url");
}

export function signOAuthStateToken(payload: {
  nonce: string;
  userId: number;
  redirectUri: string;
  returnPath?: string;
  exp: number;
}): string {
  const b64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = computeOAuthStateMac(b64);
  return `${b64}.${sig}`;
}

export function verifyOAuthStateToken(raw: string): {
  nonce: string;
  userId: number;
  redirectUri: string;
  returnPath?: string;
  exp: number;
} | null {
  const parts = String(raw || "").split(".");
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const expectedMac = computeOAuthStateMac(b64);
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedMac);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(b64, "base64url").toString("utf8")) as {
      nonce: string;
      userId: number;
      redirectUri: string;
      returnPath?: string;
      exp: number;
    };
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

export async function getGoogleIntegrationRow() {
  await ensureModulesReady();
  const [row] = await db
    .select()
    .from(integrationConfigs)
    .where(eq(integrationConfigs.provider, GOOGLE_PROVIDER_KEY))
    .limit(1);
  return row ?? null;
}

export async function getGoogleSafeSnapshot() {
  const row = await getGoogleIntegrationRow();
  const envClientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const envSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const envApiKey =
    process.env.GOOGLE_FREE_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim();
  const envIndexNow = process.env.BMS_INDEXNOW_KEY?.trim();

  return {
    projectId: "bms-seo-portal-gsc",
    clientId: row?.clientId || envClientId || DEFAULT_GOOGLE_GSC_CLIENT_ID,
    hasClientSecret: Boolean(row?.clientSecretEnc || envSecret),
    hasApiKey: Boolean(row?.apiKeyEnc || envApiKey),
    hasOAuthTokens: Boolean(row?.accessTokenEnc || row?.refreshTokenEnc),
    accountEmail: row?.accountEmail ?? null,
    indexNowKey: row?.indexNowKey || envIndexNow || "",
    envProvisioned: Boolean(envSecret && envApiKey),
  };
}

export async function getStoredGoogleClientCreds(): Promise<{
  clientId: string;
  clientSecret: string;
}> {
  const row = await getGoogleIntegrationRow();
  return {
    clientId:
      row?.clientId ||
      process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ||
      DEFAULT_GOOGLE_GSC_CLIENT_ID,
    clientSecret:
      (row?.clientSecretEnc ? decryptSecret(row.clientSecretEnc) : "") ||
      process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ||
      "",
  };
}

export async function getStoredGoogleApiKey(): Promise<string | null> {
  const row = await getGoogleIntegrationRow();
  if (row?.apiKeyEnc) return decryptSecret(row.apiKeyEnc);
  return process.env.GOOGLE_FREE_API_KEY?.trim() || null;
}

export async function getValidGoogleAccessToken(): Promise<string | null> {
  const row = await getGoogleIntegrationRow();
  if (!row) return null;

  const currentToken = row.accessTokenEnc ? decryptSecret(row.accessTokenEnc) : "";
  const expiresAtMs = row.tokenExpiresAt ? row.tokenExpiresAt.getTime() : 0;
  if (currentToken && expiresAtMs > Date.now() + 60_000) {
    return currentToken;
  }

  const refreshToken = row.refreshTokenEnc ? decryptSecret(row.refreshTokenEnc) : "";
  const { clientId, clientSecret } = await getStoredGoogleClientCreds();
  if (!refreshToken || !clientId || !clientSecret) {
    return currentToken || null;
  }

  try {
    const refreshed = await refreshGoogleAccessToken({
      refreshToken,
      clientId,
      clientSecret,
    });
    await db
      .update(integrationConfigs)
      .set({
        accessTokenEnc: encryptSecret(refreshed.accessToken),
        tokenExpiresAt: new Date(Date.now() + refreshed.expiresInSec * 1000),
        updatedAt: new Date(),
      })
      .where(eq(integrationConfigs.provider, GOOGLE_PROVIDER_KEY));
    return refreshed.accessToken;
  } catch {
    return currentToken || null;
  }
}
