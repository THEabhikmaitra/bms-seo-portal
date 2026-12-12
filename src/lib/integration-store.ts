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

export function signOAuthStateToken(payload: {
  nonce: string;
  userId: number;
  redirectUri: string;
  returnPath?: string;
  exp: number;
}): string {
  const b64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getIntegrationStateSecret())
    .update(b64)
    .digest("base64url");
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
  const expected = crypto
    .createHmac("sha256", getIntegrationStateSecret())
    .update(b64)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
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
  return {
    projectId: "bms-seo-portal-gsc",
    clientId: row?.clientId || DEFAULT_GOOGLE_GSC_CLIENT_ID,
    hasClientSecret: Boolean(row?.clientSecretEnc),
    hasApiKey: Boolean(row?.apiKeyEnc || process.env.GEMINI_API_KEY),
    hasOAuthTokens: Boolean(row?.accessTokenEnc || row?.refreshTokenEnc),
    accountEmail: row?.accountEmail ?? null,
    indexNowKey: row?.indexNowKey ?? "",
  };
}

export async function getStoredGoogleApiKey(): Promise<string | null> {
  const row = await getGoogleIntegrationRow();
  if (row?.apiKeyEnc) return decryptSecret(row.apiKeyEnc);
  return null;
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
  const clientId = row.clientId || DEFAULT_GOOGLE_GSC_CLIENT_ID;
  const clientSecret = row.clientSecretEnc ? decryptSecret(row.clientSecretEnc) : "";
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
