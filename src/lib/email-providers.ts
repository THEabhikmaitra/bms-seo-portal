export type EmailProviderId =
  | "gmail"
  | "outlook"
  | "m365"
  | "zoho"
  | "yahoo"
  | "icloud"
  | "custom";

export interface EmailProviderPreset {
  id: EmailProviderId;
  label: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  passwordHint: string;
}

export const EMAIL_PROVIDER_PRESETS: Record<EmailProviderId, EmailProviderPreset> = {
  gmail: {
    id: "gmail",
    label: "Gmail",
    smtpHost: "smtp.gmail.com",
    smtpPort: 465,
    smtpSecure: true,
    imapHost: "imap.gmail.com",
    imapPort: 993,
    imapSecure: true,
    passwordHint: "Use a 16-char Google App Password",
  },
  outlook: {
    id: "outlook",
    label: "Outlook",
    smtpHost: "smtp-mail.outlook.com",
    smtpPort: 587,
    smtpSecure: false,
    imapHost: "outlook.office365.com",
    imapPort: 993,
    imapSecure: true,
    passwordHint: "Email password or App Password",
  },
  m365: {
    id: "m365",
    label: "Microsoft 365",
    smtpHost: "smtp.office365.com",
    smtpPort: 587,
    smtpSecure: false,
    imapHost: "outlook.office365.com",
    imapPort: 993,
    imapSecure: true,
    passwordHint: "Work email password or App Password",
  },
  zoho: {
    id: "zoho",
    label: "Zoho",
    smtpHost: "smtp.zoho.com",
    smtpPort: 465,
    smtpSecure: true,
    imapHost: "imap.zoho.com",
    imapPort: 993,
    imapSecure: true,
    passwordHint: "Zoho password or App-specific password",
  },
  yahoo: {
    id: "yahoo",
    label: "Yahoo",
    smtpHost: "smtp.mail.yahoo.com",
    smtpPort: 465,
    smtpSecure: true,
    imapHost: "imap.mail.yahoo.com",
    imapPort: 993,
    imapSecure: true,
    passwordHint: "Yahoo App Password",
  },
  icloud: {
    id: "icloud",
    label: "iCloud",
    smtpHost: "smtp.mail.me.com",
    smtpPort: 587,
    smtpSecure: false,
    imapHost: "imap.mail.me.com",
    imapPort: 993,
    imapSecure: true,
    passwordHint: "Apple App-Specific Password",
  },
  custom: {
    id: "custom",
    label: "Other / Custom",
    smtpHost: "",
    smtpPort: 465,
    smtpSecure: true,
    imapHost: "",
    imapPort: 993,
    imapSecure: true,
    passwordHint: "Mailbox password",
  },
};

export function inferProviderFromEmail(email: string): EmailProviderId {
  const domain = email.trim().toLowerCase().split("@")[1] || "";
  if (domain === "gmail.com" || domain === "googlemail.com") return "gmail";
  if (
    domain === "outlook.com" ||
    domain === "hotmail.com" ||
    domain === "live.com" ||
    domain === "msn.com"
  ) {
    return "outlook";
  }
  if (domain === "zoho.com" || domain === "zohomail.com" || domain === "zohomail.in") {
    return "zoho";
  }
  if (domain === "yahoo.com" || domain.startsWith("yahoo.")) return "yahoo";
  if (domain === "icloud.com" || domain === "me.com" || domain === "mac.com") {
    return "icloud";
  }
  return "custom";
}

export function resolveEmailServerConfig(
  provider: EmailProviderId,
  email: string,
  overrides?: {
    smtpHost?: string | null;
    smtpPort?: number | null;
    smtpSecure?: boolean | null;
    imapHost?: string | null;
    imapPort?: number | null;
    imapSecure?: boolean | null;
  }
): {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
} {
  const preset = EMAIL_PROVIDER_PRESETS[provider] ?? EMAIL_PROVIDER_PRESETS.custom;
  const domain = email.trim().toLowerCase().split("@")[1] || "";
  const fallbackHost = domain ? `mail.${domain}` : "";

  return {
    smtpHost: overrides?.smtpHost?.trim() || preset.smtpHost || fallbackHost,
    smtpPort: overrides?.smtpPort ?? preset.smtpPort,
    smtpSecure: overrides?.smtpSecure ?? preset.smtpSecure,
    imapHost: overrides?.imapHost?.trim() || preset.imapHost || fallbackHost,
    imapPort: overrides?.imapPort ?? preset.imapPort,
    imapSecure: overrides?.imapSecure ?? preset.imapSecure,
  };
}
