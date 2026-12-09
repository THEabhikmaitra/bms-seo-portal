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
  links: Array<{ label: string; url: string }>;
  tip?: string;
}

const PROVIDER_GUIDES: Record<EmailProviderId, ProviderGuide> = {
  gmail: {
    title: "Gmail / Google Workspace",
    steps: [
      "Open 2-Step Verification and turn it ON.",
      "Open App Passwords → enter name 'BMS' → Create.",
      "Copy the 16-letter password and paste in Email Accounts.",
    ],
    links: [
      {
        label: "2-Step Verification",
        url: "https://myaccount.google.com/signinoptions/two-step-verification",
      },
      {
        label: "App Passwords",
        url: "https://myaccount.google.com/apppasswords",
      },
      {
        label: "IMAP Settings",
        url: "https://mail.google.com/mail/u/0/#settings/fwdandpop",
      },
    ],
    tip: "smtp.gmail.com (465) · imap.gmail.com (993)",
  },
  outlook: {
    title: "Outlook / Hotmail / Live",
    steps: [
      "Open Microsoft Security → turn on Two-Step Verification.",
      "Click 'Create a new app password' under Additional security.",
      "Paste the generated password here and click Test.",
    ],
    links: [
      {
        label: "App Passwords & Security",
        url: "https://account.live.com/proofs/manage/additional",
      },
      {
        label: "Outlook Sync Settings",
        url: "https://outlook.live.com/mail/0/options/mail/accounts",
      },
    ],
    tip: "smtp-mail.outlook.com (587) · outlook.office365.com (993)",
  },
  m365: {
    title: "Microsoft 365 (Work Email)",
    steps: [
      "Admin enables Authenticated SMTP & IMAP in M365 Admin Center.",
      "Open Security Info → Add method → App password.",
      "Paste email + app password and click Test.",
    ],
    links: [
      {
        label: "Security Info (App Password)",
        url: "https://mysignins.microsoft.com/security-info",
      },
      {
        label: "M365 Admin Users",
        url: "https://admin.microsoft.com/Adminportal/Home#/users",
      },
    ],
    tip: "smtp.office365.com (587) · outlook.office365.com (993)",
  },
  zoho: {
    title: "Zoho Mail",
    steps: [
      "Open Zoho Mail Settings → enable IMAP Access.",
      "Open Zoho Security → App Passwords → Generate.",
      "Paste full email + App Password and click Test.",
    ],
    links: [
      {
        label: "Zoho App Passwords",
        url: "https://accounts.zoho.com/home#security/security_pwd",
      },
      {
        label: "Zoho Mail Settings",
        url: "https://mail.zoho.com/zm/#settings/all/mailaccounts",
      },
    ],
    tip: "smtp.zoho.com (465) · imap.zoho.com (993)",
  },
  yahoo: {
    title: "Yahoo Mail",
    steps: [
      "Open Yahoo Security → turn on 2-Step Verification.",
      "Click Generate App Password → select Other ('BMS').",
      "Paste the password here and click Test.",
    ],
    links: [
      {
        label: "Yahoo Security",
        url: "https://login.yahoo.com/account/security",
      },
      {
        label: "Yahoo IMAP/SMTP Help",
        url: "https://help.yahoo.com/kb/SLN4075.html",
      },
    ],
    tip: "smtp.mail.yahoo.com (465) · imap.mail.yahoo.com (993)",
  },
  icloud: {
    title: "iCloud Mail",
    steps: [
      "Open Apple Account → Sign-In and Security.",
      "Click App-Specific Passwords → Generate.",
      "Use full @icloud.com email + generated password.",
    ],
    links: [
      {
        label: "Apple Account Security",
        url: "https://account.apple.com/account/manage",
      },
      {
        label: "iCloud Mail Help",
        url: "https://support.apple.com/en-us/102525",
      },
    ],
    tip: "smtp.mail.me.com (587) · imap.mail.me.com (993)",
  },
  custom: {
    title: "Other / Hostinger / cPanel / PrivateEmail",
    steps: [
      "Open your hosting panel → Email Accounts → Manual / Devices.",
      "Copy Outgoing Server + Port (465/587) and Inbox Server + Port (993).",
      "Click 'Server' in the Email Accounts form, fill details, and click Test.",
    ],
    links: [
      {
        label: "Hostinger Emails",
        url: "https://hpanel.hostinger.com/emails",
      },
      {
        label: "Namecheap PrivateEmail",
        url: "https://privateemail.com/",
      },
      {
        label: "Fastmail App Keys",
        url: "https://app.fastmail.com/settings/security/devicekeys",
      },
    ],
    tip: "Hostinger: smtp.hostinger.com:465 · imap.hostinger.com:993",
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

          {guide.links.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {guide.links.map((item) => (
                <a
                  key={item.url}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-50"
                >
                  <span>{item.label}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              ))}
            </div>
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
