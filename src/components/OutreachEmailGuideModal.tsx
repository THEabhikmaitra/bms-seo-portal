"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink, Info, X } from "lucide-react";
import {
  EMAIL_PROVIDER_PRESETS,
  type EmailProviderId,
} from "@/lib/email-providers";

interface ProviderGuide {
  title: string;
  steps: string[];
  linkLabel?: string;
  linkUrl?: string;
  tip?: string;
}

const PROVIDER_GUIDES: Record<EmailProviderId, ProviderGuide> = {
  gmail: {
    title: "Gmail / Google Workspace",
    steps: [
      "Open your Google Account security page and turn on 2-Step Verification.",
      "Search for 'App passwords' inside Google Account settings.",
      "Enter app name 'BMS', click Create, and copy the 16-letter password.",
      "Paste that 16-letter password (without your regular Gmail password) here and click Test.",
    ],
    linkLabel: "Google App Passwords",
    linkUrl: "https://myaccount.google.com/apppasswords",
    tip: "Server: smtp.gmail.com (465) & imap.gmail.com (993)",
  },
  outlook: {
    title: "Outlook / Hotmail / Live",
    steps: [
      "Sign in to Microsoft Account Security settings.",
      "Turn on Two-Step Verification if enabled for your account.",
      "Under Security → Additional security options, create a new App Password (or use normal password if 2FA is off).",
      "Enter email + password here and click Test.",
    ],
    linkLabel: "Microsoft Security",
    linkUrl: "https://account.live.com/proofs/manage/additional",
    tip: "Server: smtp-mail.outlook.com (587) & outlook.office365.com (993)",
  },
  m365: {
    title: "Microsoft 365 (Work Email)",
    steps: [
      "Ask your workspace admin to allow Authenticated SMTP & IMAP for your mailbox in Microsoft 365 Admin Center.",
      "If MFA/2FA is turned on, create an App Password in My Sign-Ins → Security info.",
      "Enter your work email + password here and click Test.",
    ],
    linkLabel: "Microsoft Security Info",
    linkUrl: "https://mysignins.microsoft.com/security-info",
    tip: "Server: smtp.office365.com (587) & outlook.office365.com (993)",
  },
  zoho: {
    title: "Zoho Mail",
    steps: [
      "Open Zoho Mail → Settings → Mail Accounts → enable IMAP Access.",
      "If Zoho Two-Factor Auth is ON, open Zoho Accounts → Security → App Passwords and generate one for BMS.",
      "Use your full email address + App Password here and click Test.",
    ],
    linkLabel: "Zoho Security",
    linkUrl: "https://accounts.zoho.com/home#security/security_pwd",
    tip: "Server: smtp.zoho.com (465) & imap.zoho.com (993) (.in for India region)",
  },
  yahoo: {
    title: "Yahoo Mail",
    steps: [
      "Go to Yahoo Account Security settings.",
      "Turn on Two-Step Verification if not already active.",
      "Click Generate App Password, pick Other App → 'BMS', and copy the code.",
      "Paste the App Password here and click Test.",
    ],
    linkLabel: "Yahoo Security",
    linkUrl: "https://login.yahoo.com/account/security",
    tip: "Server: smtp.mail.yahoo.com (465) & imap.mail.yahoo.com (993)",
  },
  icloud: {
    title: "iCloud Mail",
    steps: [
      "Sign in at Apple Account settings.",
      "Go to Sign-In and Security → App-Specific Passwords → Generate.",
      "Use your full @icloud.com email and the generated password here.",
    ],
    linkLabel: "Apple Account",
    linkUrl: "https://account.apple.com",
    tip: "Server: smtp.mail.me.com (587) & imap.mail.me.com (993)",
  },
  custom: {
    title: "Custom / cPanel / Hostinger / Business Domain",
    steps: [
      "Open your hosting panel (Hostinger, cPanel, Namecheap, Fastmail, Titan, Plesk) → Email Accounts → Connect Devices / Manual Settings.",
      "Copy Outgoing Server + Port (usually 465 SSL or 587) and Incoming Inbox Server + Port (usually 993 SSL).",
      "Click 'Server' in the Email Accounts form to fill those hosts & ports, then click Test.",
    ],
    tip: "Hostinger: smtp.hostinger.com:465 & imap.hostinger.com:993 · cPanel: mail.yourdomain.com",
  },
};

const TABS: EmailProviderId[] = [
  "gmail",
  "outlook",
  "m365",
  "zoho",
  "yahoo",
  "icloud",
  "custom",
];

export function OutreachEmailGuideModal({
  open,
  initialProvider = "gmail",
  onClose,
}: {
  open: boolean;
  initialProvider?: EmailProviderId;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<EmailProviderId>(initialProvider);

  useEffect(() => {
    if (open) setTab(initialProvider);
  }, [open, initialProvider]);

  if (!open) return null;

  const guide = PROVIDER_GUIDES[tab];

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 p-3">
      <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl space-y-3.5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-bold text-slate-900">How to Get Email Details</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1">
          {TABS.map((pid) => (
            <button
              key={pid}
              type="button"
              onClick={() => setTab(pid)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                tab === pid
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {EMAIL_PROVIDER_PRESETS[pid].label}
            </button>
          ))}
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <div className="text-xs font-bold text-slate-900">{guide.title}</div>

          <ol className="space-y-2 text-xs text-slate-700">
            {guide.steps.map((step, i) => (
              <li key={i} className="flex gap-2">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-bold text-slate-800 border border-slate-200">
                  {i + 1}
                </span>
                <span className="leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>

          {guide.tip && (
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600">
              {guide.tip}
            </div>
          )}

          {guide.linkUrl && guide.linkLabel && (
            <a
              href={guide.linkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 hover:underline"
            >
              <span>Open {guide.linkLabel}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
