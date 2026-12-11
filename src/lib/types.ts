import type { EmployeePermissions } from "./rbac";

export interface SessionUser {
  id: number;
  username: string;
  displayName: string;
  role: "admin" | "employee";
  isPrimaryAdmin?: boolean;
  loginAt?: string;
  groupName?: string | null;
  permissions?: EmployeePermissions;
}

export interface ProjectItem {
  id: number;
  name: string;
  domain: string;
  siteName?: string | null;
  faviconData?: string | null;
  groupName?: string | null;
  tags?: string[];
  status?: "active" | "paused" | "archived";
  isActive: boolean;
}

export interface BacklinkTypeItem {
  id: number;
  name: string;
  color: string;
  isActive: boolean;
}

export interface TargetLinkItem {
  id: number;
  projectId: number;
  url: string;
  label: string | null;
}

export interface EmployeeItem {
  id: number;
  username: string;
  displayName: string;
  role: "admin" | "employee";
  isActive: boolean;
}

export interface DomainMappingItem {
  domain: string;
  backlinkTypeId: number | null;
  typeIds: number[];
  siteName: string | null;
  faviconData: string | null;
}

export interface MetaPayload {
  today: string;
  projects: ProjectItem[];
  managedProjects?: ProjectItem[];
  backlinkTypes: BacklinkTypeItem[];
  targetLinks: TargetLinkItem[];
  employees: EmployeeItem[];
  domains: string[];
  domainMappings?: DomainMappingItem[];
  nextQuotaProjectId?: number | null;
  domainCooldowns?: Array<{ projectId: number; domain: string }>;
  alertsCount?: number;
  permissions?: EmployeePermissions;
  maintenanceMessage?: string | null;
}

export interface BacklinkRow {
  id: number;
  projectId: number;
  projectName: string;
  projectDomain: string;
  projectFaviconData?: string | null;
  employeeId: number;
  employeeName: string;
  employeeUsername: string;
  backlinkTypeId: number;
  backlinkTypeName: string;
  backlinkTypeColor: string;
  types?: Array<{ id: number; name: string; color: string }>;
  targetLinkId: number;
  targetUrl: string;
  publishedUrl: string;
  urlMasked?: boolean;
  backlinkDomain: string;
  domainFaviconData?: string | null;
  domainSiteName?: string | null;
  publishDate: string;
  isVisibleInReport: boolean;
  httpStatus: number | null;
  httpStatusCheckedAt: string | null;
  httpError: string | null;
  anchorText?: string | null;
  linkRel?: string | null;
  linkFound?: boolean | null;
  isNoindex?: boolean;
  isCanonicalOk?: boolean | null;
  canonicalUrl?: string | null;
  isRobotsBlocked?: boolean;
  qaStatus?: string;
  lostDetectedAt?: string | null;
  alertDismissed?: boolean;
  versionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PeriodProgressItem {
  label: string;
  startDate: string;
  endDate: string;
  workingDays: number;
  target: number;
  actual: number;
  percent: number;
}

export interface UserTargetPeriodCell {
  target: number;
  actual: number;
  percent: number;
}

export interface UserTargetProgressItem {
  userId: number;
  displayName: string;
  username: string;
  dailyTarget: number;
  periods: {
    daily: UserTargetPeriodCell;
    weekly: UserTargetPeriodCell;
    monthly: UserTargetPeriodCell;
    threeMonth: UserTargetPeriodCell;
    sixMonth: UserTargetPeriodCell;
  };
}

export interface TargetProgressSummary {
  referenceDate: string;
  dailyTarget: number;
  rulesCount: number;
  periods: {
    daily: PeriodProgressItem;
    weekly: PeriodProgressItem;
    monthly: PeriodProgressItem;
    threeMonth: PeriodProgressItem;
    sixMonth: PeriodProgressItem;
  };
  byUser?: UserTargetProgressItem[];
}

const COLOR_PILL_CLASSES: Record<string, string> = {
  blue: "bg-blue-50 text-blue-700 border-blue-200",
  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
  violet: "bg-violet-50 text-violet-700 border-violet-200",
  amber: "bg-amber-50 text-amber-800 border-amber-200",
  rose: "bg-rose-50 text-rose-700 border-rose-200",
  cyan: "bg-cyan-50 text-cyan-700 border-cyan-200",
  indigo: "bg-indigo-50 text-indigo-700 border-indigo-200",
  teal: "bg-teal-50 text-teal-700 border-teal-200",
  orange: "bg-orange-50 text-orange-800 border-orange-200",
  pink: "bg-pink-50 text-pink-700 border-pink-200",
  lime: "bg-lime-50 text-lime-800 border-lime-200",
  slate: "bg-slate-100 text-slate-700 border-slate-300",
};

export function getPillClass(color?: string | null): string {
  return COLOR_PILL_CLASSES[color || "slate"] || COLOR_PILL_CLASSES.slate;
}

export const PILL_COLOR_OPTIONS = Object.keys(COLOR_PILL_CLASSES);

export function getHttpStatusBadge(status: number | null): {
  label: string;
  className: string;
} {
  if (status === null) {
    return {
      label: "...",
      className: "bg-slate-100 text-slate-600 border-slate-200",
    };
  }
  if (status === 0) {
    return {
      label: "ERR",
      className: "bg-amber-50 text-amber-800 border-amber-300",
    };
  }
  if (status >= 200 && status < 300) {
    return {
      label: String(status),
      className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }
  if (status >= 300 && status < 400) {
    return {
      label: String(status),
      className: "bg-blue-50 text-blue-700 border-blue-200",
    };
  }
  return {
    label: String(status),
    className: "bg-rose-50 text-rose-700 border-rose-200",
  };
}

export function getQaStatusBadge(qaStatus?: string | null): {
  label: string;
  className: string;
} {
  switch (qaStatus) {
    case "verified":
      return {
        label: "OK",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "lost":
      return {
        label: "LOST",
        className: "bg-rose-100 text-rose-800 border-rose-300 font-bold",
      };
    case "broken":
      return {
        label: "BRK",
        className: "bg-rose-50 text-rose-700 border-rose-200",
      };
    case "link_missing":
      return {
        label: "NOLNK",
        className: "bg-amber-50 text-amber-800 border-amber-300",
      };
    case "noindex":
      return {
        label: "NOIDX",
        className: "bg-orange-50 text-orange-800 border-orange-300",
      };
    case "robots_blocked":
      return {
        label: "ROBO",
        className: "bg-orange-50 text-orange-800 border-orange-300",
      };
    case "canonical_mismatch":
      return {
        label: "CANON",
        className: "bg-amber-50 text-amber-800 border-amber-300",
      };
    default:
      return {
        label: "...",
        className: "bg-slate-100 text-slate-600 border-slate-200",
      };
  }
}

export function getRelBadge(linkRel?: string | null): {
  label: string;
  className: string;
} | null {
  if (!linkRel) return null;
  const r = linkRel.toLowerCase();
  if (r === "dofollow") {
    return {
      label: "DF",
      className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }
  if (r === "nofollow") {
    return {
      label: "NF",
      className: "bg-slate-100 text-slate-600 border-slate-300",
    };
  }
  if (r === "sponsored") {
    return {
      label: "SPON",
      className: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  if (r === "ugc") {
    return {
      label: "UGC",
      className: "bg-violet-50 text-violet-700 border-violet-200",
    };
  }
  return {
    label: r.toUpperCase().slice(0, 5),
    className: "bg-slate-100 text-slate-600 border-slate-200",
  };
}
