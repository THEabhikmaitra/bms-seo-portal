import { eq } from "drizzle-orm";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";

export type TransportMode = "http" | "https";
export type TwoFactorPolicy = "off" | "admin_only" | "selected" | "all_users";
export type TwoFactorMethod = "totp" | "email";

export interface SystemSettingsRecord {
  id: number;
  setupCompleted: boolean;
  transportMode: TransportMode;
  publicOrigin: string | null;
  twoFactorPolicy: TwoFactorPolicy;
  defaultTwoFactorMethod: TwoFactorMethod;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpSecure: boolean;
  smtpUser: string | null;
  smtpPass: string | null;
  smtpFrom: string | null;
}

export interface SetupStateSummary {
  setupCompleted: boolean;
  dbConnected: boolean;
  transportMode: TransportMode;
  publicOrigin: string | null;
  twoFactorPolicy: TwoFactorPolicy;
  defaultTwoFactorMethod: TwoFactorMethod;
  hasSmtp: boolean;
}

export async function getSystemSettings(): Promise<{
  dbConnected: boolean;
  settings: SystemSettingsRecord | null;
}> {
  try {
    const [row] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.id, 1))
      .limit(1);

    if (!row) {
      return { dbConnected: true, settings: null };
    }

    return {
      dbConnected: true,
      settings: {
        id: row.id,
        setupCompleted: row.setupCompleted,
        transportMode: row.transportMode === "https" ? "https" : "http",
        publicOrigin: row.publicOrigin,
        twoFactorPolicy:
          (row.twoFactorPolicy as TwoFactorPolicy) || "off",
        defaultTwoFactorMethod:
          row.defaultTwoFactorMethod === "email" ? "email" : "totp",
        smtpHost: row.smtpHost,
        smtpPort: row.smtpPort,
        smtpSecure: row.smtpSecure,
        smtpUser: row.smtpUser,
        smtpPass: row.smtpPass,
        smtpFrom: row.smtpFrom,
      },
    };
  } catch {
    return { dbConnected: false, settings: null };
  }
}

export async function getSetupState(): Promise<SetupStateSummary> {
  const { dbConnected, settings } = await getSystemSettings();
  if (!dbConnected || !settings) {
    return {
      setupCompleted: false,
      dbConnected,
      transportMode:
        process.env.BMS_TRANSPORT_MODE === "https" ? "https" : "http",
      publicOrigin: null,
      twoFactorPolicy: "off",
      defaultTwoFactorMethod: "totp",
      hasSmtp: false,
    };
  }

  return {
    setupCompleted: settings.setupCompleted,
    dbConnected: true,
    transportMode: settings.transportMode,
    publicOrigin: settings.publicOrigin,
    twoFactorPolicy: settings.twoFactorPolicy,
    defaultTwoFactorMethod: settings.defaultTwoFactorMethod,
    hasSmtp: Boolean(settings.smtpHost && settings.smtpFrom),
  };
}
