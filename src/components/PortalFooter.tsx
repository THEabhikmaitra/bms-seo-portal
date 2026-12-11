"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  Bot,
  FileText,
  FolderKanban,
  Info,
  LayoutGrid,
  Link2,
  MailCheck,
  Store,
  TrendingUp,
  UserCog,
  Users,
} from "lucide-react";
import type { EmployeePermissions } from "@/lib/rbac";

interface FooterModuleItem {
  key:
    | "overview"
    | "projects"
    | "teams"
    | "rankings"
    | "content"
    | "backlinks"
    | "outreach"
    | "agent"
    | "exchange"
    | "market"
    | "account";
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  matchPaths: string[];
  permKey?: keyof Pick<
    EmployeePermissions,
    | "canViewManage"
    | "canViewBacklinks"
    | "canViewContent"
    | "canViewOutreach"
    | "canViewAgent"
    | "canViewExchange"
    | "canViewMarket"
    | "canViewAccount"
  >;
}

const FOOTER_MODULES: FooterModuleItem[] = [
  {
    key: "overview",
    label: "Overview",
    href: "/",
    icon: LayoutGrid,
    matchPaths: ["/", "/overview"],
  },
  {
    key: "projects",
    label: "Projects",
    href: "/projects",
    icon: FolderKanban,
    matchPaths: ["/projects", "/manage"],
    permKey: "canViewManage",
  },
  {
    key: "teams",
    label: "Teams",
    href: "/teams",
    icon: Users,
    matchPaths: ["/teams"],
    permKey: "canViewManage",
  },
  {
    key: "rankings",
    label: "Rankings",
    href: "/rankings",
    icon: TrendingUp,
    matchPaths: ["/rankings"],
    permKey: "canViewManage",
  },
  {
    key: "content",
    label: "Content",
    href: "/content",
    icon: FileText,
    matchPaths: ["/content"],
    permKey: "canViewContent",
  },
  {
    key: "backlinks",
    label: "Backlinks",
    href: "/backlinks",
    icon: Link2,
    matchPaths: ["/backlinks", "/ranking", "/admin"],
    permKey: "canViewBacklinks",
  },
  {
    key: "outreach",
    label: "Outreach",
    href: "/outreach",
    icon: MailCheck,
    matchPaths: ["/outreach"],
    permKey: "canViewOutreach",
  },
  {
    key: "agent",
    label: "Agent",
    href: "/agent",
    icon: Bot,
    matchPaths: ["/agent"],
    permKey: "canViewAgent",
  },
  {
    key: "exchange",
    label: "Exchange",
    href: "/exchange",
    icon: ArrowLeftRight,
    matchPaths: ["/exchange"],
    permKey: "canViewExchange",
  },
  {
    key: "market",
    label: "Market",
    href: "/market",
    icon: Store,
    matchPaths: ["/market"],
    permKey: "canViewMarket",
  },
  {
    key: "account",
    label: "Account",
    href: "/account",
    icon: UserCog,
    matchPaths: ["/account"],
    permKey: "canViewAccount",
  },
];

function isPublicOrWhitelabelRoute(pathname: string): boolean {
  return (
    pathname.startsWith("/login") ||
    pathname.startsWith("/setup") ||
    pathname.startsWith("/report/")
  );
}

export function PortalFooter({
  initialAuthenticated = false,
  initialPermissions = null,
}: {
  initialAuthenticated?: boolean;
  initialPermissions?: EmployeePermissions | null;
}) {
  const pathname = usePathname() || "/";
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [permissions, setPermissions] = useState<EmployeePermissions | null>(
    initialPermissions
  );
  const [infoOpen, setInfoOpen] = useState(false);

  const isPublic = isPublicOrWhitelabelRoute(pathname);

  useEffect(() => {
    setAuthenticated(initialAuthenticated);
    setPermissions(initialPermissions);
  }, [initialAuthenticated, initialPermissions]);

  useEffect(() => {
    if (isPublic) return;
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { user?: { permissions?: EmployeePermissions | null } } | null) => {
        if (cancelled) return;
        if (data?.user) {
          setAuthenticated(true);
          if (data.user.permissions) {
            setPermissions(data.user.permissions);
          }
        } else {
          setAuthenticated(false);
          setPermissions(null);
        }
      })
      .catch(() => {
        // Keep current footer visibility if transient fetch fails
      });
    return () => {
      cancelled = true;
    };
  }, [pathname, isPublic]);

  const visibleModules = useMemo(() => {
    if (isPublic || !authenticated) return [];
    return FOOTER_MODULES.filter((mod) => {
      if (!mod.permKey) return true;
      if (!permissions) {
        return (
          mod.key === "overview" ||
          mod.key === "projects" ||
          mod.key === "teams" ||
          mod.key === "rankings" ||
          mod.key === "content" ||
          mod.key === "backlinks" ||
          mod.key === "account"
        );
      }
      return Boolean(permissions[mod.permKey]);
    });
  }, [isPublic, authenticated, permissions]);

  const leftModules = useMemo(
    () => visibleModules.filter((m) => m.key !== "account"),
    [visibleModules]
  );
  const accountModule = useMemo(
    () => visibleModules.find((m) => m.key === "account") ?? null,
    [visibleModules]
  );

  function renderModuleLink(mod: FooterModuleItem) {
    const Icon = mod.icon;
    const active = mod.matchPaths.some((p) =>
      p === "/"
        ? pathname === "/"
        : pathname === p || pathname.startsWith(`${p}/`)
    );
    return (
      <Link
        key={mod.key}
        href={mod.href}
        aria-current={active ? "page" : undefined}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
          active
            ? "bg-slate-900 text-white shadow-2xs"
            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        }`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
        <span>{mod.label}</span>
      </Link>
    );
  }

  return (
    <footer className="print:hidden relative z-30 shrink-0 border-t border-slate-200 bg-white/95 px-2.5 py-1.5 backdrop-blur-xs">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2">
        {/* Left: Workspace Module Switcher */}
        <nav
          aria-label="Workspace modules"
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar"
        >
          {leftModules.map(renderModuleLink)}
        </nav>

        {/* Right: Account + Compact Info icon + hover/focus popover */}
        <div className="flex shrink-0 items-center gap-1.5">
          {accountModule && renderModuleLink(accountModule)}

          <div
            className="group relative shrink-0"
            onMouseEnter={() => setInfoOpen(true)}
            onMouseLeave={() => setInfoOpen(false)}
          >
          <button
            type="button"
            aria-label="Portal info and license details"
            aria-expanded={infoOpen}
            onClick={() => setInfoOpen((prev) => !prev)}
            onFocus={() => setInfoOpen(true)}
            onBlur={(e) => {
              if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node | null)) {
                setInfoOpen(false);
              }
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300"
          >
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <div
            role="tooltip"
            className={`absolute bottom-full right-0 z-50 mb-2 w-max max-w-[92vw] rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600 shadow-lg transition-all duration-150 ${
              infoOpen
                ? "pointer-events-auto translate-y-0 opacity-100"
                : "pointer-events-none translate-y-1 opacity-0 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100"
            }`}
          >
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 whitespace-nowrap">
              <span className="font-semibold text-slate-900">BMS SEO Portal v1.3.0</span>
              <span className="text-slate-300">·</span>
              <a
                href="https://github.com/THEabhikmaitra/bms-seo-portal/blob/main/LICENSE"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-slate-600 hover:text-slate-900 hover:underline"
              >
                MIT License
              </a>
              <span className="text-slate-300">·</span>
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
              <span className="text-slate-300">·</span>
              <a
                href="https://github.com/THEabhikmaitra/bms-seo-portal"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-slate-600 hover:text-slate-900 hover:underline"
              >
                GitHub
              </a>
            </div>
          </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
