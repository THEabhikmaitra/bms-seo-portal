import React from "react";

export function PortalFooter() {
  return (
    <footer className="print:hidden border-t border-slate-200 bg-white/80 px-4 py-2 text-center text-[11px] text-slate-500">
      <span>BMS SEO Portal v1.1.1</span>
      <span className="mx-1.5 text-slate-300">·</span>
      <a
        href="https://github.com/THEabhikmaitra/bms-seo-portal/blob/main/LICENSE"
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-slate-600 hover:text-slate-900 hover:underline"
      >
        MIT License
      </a>
      <span className="mx-1.5 text-slate-300">·</span>
      <span>
        Published by{" "}
        <a
          href="https://theabhikmaitra.com"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-slate-700 hover:text-blue-700 hover:underline"
        >
          Abhik Maitra
        </a>
      </span>
      <span className="mx-1.5 text-slate-300">·</span>
      <a
        href="https://github.com/THEabhikmaitra/bms-seo-portal"
        target="_blank"
        rel="noopener noreferrer"
        className="text-slate-600 hover:text-slate-900 hover:underline"
      >
        GitHub
      </a>
    </footer>
  );
}
