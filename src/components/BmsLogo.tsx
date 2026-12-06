import React from "react";

export function BmsLogo({
  size = 24,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id="bms-ui-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#1e293b" />
        </linearGradient>
        <linearGradient id="bms-ui-accent" x1="12" y1="18" x2="52" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="url(#bms-ui-bg)" />
      <rect x="1.5" y="1.5" width="61" height="61" rx="13.5" stroke="#334155" strokeWidth="1.5" />
      <path
        d="M27.5 39.5L23.5 43.5C19.9 47.1 14.1 47.1 10.5 43.5C6.9 39.9 6.9 34.1 10.5 30.5L17.5 23.5C21.1 19.9 26.9 19.9 30.5 23.5"
        transform="translate(7 -2)"
        stroke="url(#bms-ui-accent)"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path
        d="M28.5 19.5L32.5 15.5C36.1 11.9 41.9 11.9 45.5 15.5C49.1 19.1 49.1 24.9 45.5 28.5L38.5 35.5C34.9 39.1 29.1 39.1 25.5 35.5"
        transform="translate(-1 5)"
        stroke="#ffffff"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <circle cx="48" cy="16" r="4.5" fill="#10b981" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  );
}
