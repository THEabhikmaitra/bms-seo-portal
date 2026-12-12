"use client";

import React from "react";

export function GoogleBrandIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.85-.08-1.68-.22-2.47H12v4.67h6.45a5.51 5.51 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.57-5.15 3.57-8.83Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3.01c-1.07.72-2.45 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.28A12 12 0 0 0 0 12c0 1.93.46 3.76 1.28 5.38l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.1C6.23 6.88 8.88 4.77 12 4.77Z"
      />
    </svg>
  );
}

export function GscBrandIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="2" y="12" width="4" height="9" rx="1" fill="#4285F4" />
      <rect x="9" y="8" width="4" height="13" rx="1" fill="#34A853" />
      <rect x="16" y="4" width="4" height="17" rx="1" fill="#FBBC05" />
    </svg>
  );
}

export function OsmBrandIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#7EBC6F" opacity="0.2" />
      <path
        fill="#2E7D32"
        d="M12 2.5A6.5 6.5 0 0 0 5.5 9c0 4.63 5.54 11.2 6.08 11.83a.55.55 0 0 0 .84 0C12.96 20.2 18.5 13.63 18.5 9A6.5 6.5 0 0 0 12 2.5Zm0 9a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5Z"
      />
    </svg>
  );
}

export function PageSpeedBrandIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="none"
        stroke="#0284C7"
        strokeWidth="2.2"
        strokeLinecap="round"
        d="M4.5 16.5a8.5 8.5 0 1 1 15 0"
      />
      <path
        fill="none"
        stroke="#0F172A"
        strokeWidth="2.2"
        strokeLinecap="round"
        d="M12 13l4-4"
      />
      <circle cx="12" cy="13.5" r="1.6" fill="#0284C7" />
    </svg>
  );
}

export function IndexNowBrandIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#7C3AED" d="M13.5 2 4 14h7l-1.5 8L20 10h-7l.5-8Z" />
    </svg>
  );
}

export function GeminiBrandIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4F46E5"
        d="M12 2c.7 5.1 4.9 9.3 10 10-5.1.7-9.3 4.9-10 10-.7-5.1-4.9-9.3-10-10 5.1-.7 9.3-4.9 10-10Z"
      />
    </svg>
  );
}

export function AiProviderBadge({ id }: { id: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    ollama: { label: "OL", cls: "bg-slate-900 text-white" },
    gemini: { label: "Ge", cls: "bg-blue-600 text-white" },
    groq: { label: "Gq", cls: "bg-orange-600 text-white" },
    openrouter: { label: "OR", cls: "bg-violet-600 text-white" },
    nvidia_nim: { label: "NV", cls: "bg-emerald-600 text-white" },
    deterministic: { label: "BP", cls: "bg-slate-600 text-white" },
  };
  const item = map[id] ?? { label: "AI", cls: "bg-slate-700 text-white" };
  return (
    <span
      className={`inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded text-[9px] font-black tracking-tight ${item.cls}`}
    >
      {item.label}
    </span>
  );
}
