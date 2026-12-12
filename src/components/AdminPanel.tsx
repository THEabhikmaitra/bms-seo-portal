"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FolderKanban,
  Globe,
  KeyRound,
  Layers,
  Link2,
  Loader2,
  Lock,
  Mail,
  MapPin,
  PauseCircle,
  Pencil,
  Play,
  Plug,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Tag,
  Target,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import {
  getPillClass,
  type MetaPayload,
  PILL_COLOR_OPTIONS,
  type SessionUser,
  type TargetProgressSummary,
} from "@/lib/types";
import {
  AdminBacklinksTableTab,
  type BacklinksTableFilterSeed,
} from "./AdminBacklinksTableTab";
import {
  AdminProjectsTableTab,
  type ProjectJumpSeed,
} from "./AdminProjectsTableTab";
import { AdminMonthlyReportsTab } from "./AdminMonthlyReportsTab";
import { AdminConnectsTab } from "./AdminConnectsTab";
import { ModalDialog } from "./ModalDialog";
import { MultiTypePicker } from "./MultiTypePicker";
import { SearchSelect } from "./SearchSelect";
import { BmsLogo } from "./BmsLogo";
import { TargetsProgressBar } from "./TargetsProgressBar";
import {
  getProjectLifecycleStatus,
  PROJECT_STATUS_BADGE,
  ProjectManageModal,
  type ProjectLifecycleStatus,
} from "./ProjectManageModal";
import { AdminUpdateCard } from "./AdminUpdateCard";
import { buildWindowsOneLineCommand } from "@/lib/launcher";
import {
  AdminDlpLogsTab,
  AdminGroupsTab,
  AdminUserOverrideModal,
  type DataAuditLogRow,
  type PermissionGroupRow,
} from "./AdminAccessControlTabs";

interface AdminUserRow {
  id: number;
  username: string;
  displayName: string;
  email: string | null;
  role: "admin" | "employee";
  isPrimaryAdmin: boolean;
  isActive: boolean;
  twoFactorEnabled: boolean;
  twoFactorMethod: "totp" | "email";
  groupId?: number | null;
  permissionOverrides?: Record<string, unknown> | null;
  sessionVersion?: number;
  createdAt: string;
}

interface LoginLogRow {
  id: number;
  username: string;
  displayName: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  gpsSource: string;
  ipAddress: string;
  userAgent: string | null;
  status: string;
  loggedInAt: string;
}

interface ProjectRow {
  id: number;
  name: string;
  domain: string;
  siteName: string | null;
  faviconData: string | null;
  groupName?: string | null;
  tags?: string[];
  status?: ProjectLifecycleStatus;
  isActive: boolean;
  assignedUsers: Array<{ id: number; username: string; displayName: string }>;
  backlinksCount: number;
}

interface TypeRow {
  id: number;
  name: string;
  color: string;
  isActive: boolean;
}

interface TargetLinkRow {
  id: number;
  projectId: number;
  projectName: string;
  projectDomain?: string;
  url: string;
  label: string | null;
  isActive: boolean;
}

interface DomainMapRow {
  domain: string;
  backlinkTypeId: number | null;
  backlinkTypeName: string | null;
  backlinkTypeColor: string | null;
  types?: Array<{ id: number; name: string; color: string }>;
  siteName: string | null;
  faviconData: string | null;
}

interface TargetRuleRow {
  id: number;
  employeeId: number | null;
  employeeName: string | null;
  projectId: number | null;
  projectName: string | null;
  backlinkTypeId: number | null;
  backlinkTypeName: string | null;
  backlinkDomain: string | null;
  targetLinkId: number | null;
  targetUrl: string | null;
  dailyTarget: number;
}

interface SecurityData {
  settings: {
    transportMode: "http" | "https";
    publicOrigin: string | null;
    twoFactorPolicy: "off" | "admin_only" | "selected" | "all_users";
    defaultTwoFactorMethod: "totp" | "email";
    smtpHost: string | null;
    smtpPort: number | null;
    smtpSecure: boolean;
    smtpUser: string | null;
    smtpPass: string | null;
    hasSmtpPass: boolean;
    smtpFrom: string | null;
  } | null;
  me: {
    id: number;
    username: string;
    displayName: string;
    email: string | null;
    isPrimaryAdmin: boolean;
    twoFactorEnabled: boolean;
    twoFactorMethod: "totp" | "email";
    hasTotpSecret: boolean;
  } | null;
  primaryAdmin: {
    id: number;
    username: string;
    displayName: string;
    twoFactorEnabled: boolean;
  } | null;
  caddyfile: string;
  lanUrls?: { name: string; ip: string; url: string }[];
  lanHttpsUrls?: { name: string; ip: string; url: string }[];
  caCertAvailable?: boolean;
  publicShareOrigin?: string | null;
  recommendedShareOrigin?: string;
}

interface AdminPanelProps {
  currentUser: SessionUser;
}

export function AdminPanel({ currentUser }: AdminPanelProps) {
  const [tab, setTab] = useState<
    "backlinks" | "projects" | "monthly" | "team" | "connects" | "security"
  >("backlinks");
  const [teamSubTab, setTeamSubTab] = useState<
    "users" | "groups" | "targets" | "gps" | "dlp"
  >("users");
  const [loading, setLoading] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [metaData, setMetaData] = useState<MetaPayload | null>(null);
  const [backlinksFilterSeed, setBacklinksFilterSeed] =
    useState<BacklinksTableFilterSeed | null>(null);
  const [projectJumpSeed, setProjectJumpSeed] =
    useState<ProjectJumpSeed | null>(null);
  const [typesDomainsModalOpen, setTypesDomainsModalOpen] = useState(false);
  const [projTargetsModalOpen, setProjTargetsModalOpen] = useState(false);

  // Users
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [newUsername, setNewUsername] = useState("");
  const [newDisplayName, setNewDisplayName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"employee" | "admin">("employee");
  const [resetTargetUser, setResetTargetUser] = useState<AdminUserRow | null>(
    null
  );
  const [resetPasswordVal, setResetPasswordVal] = useState("");

  // GPS Logs & RBAC / DLP
  const [logs, setLogs] = useState<LoginLogRow[]>([]);
  const [logStatusFilter, setLogStatusFilter] = useState("all");
  const [groupsList, setGroupsList] = useState<PermissionGroupRow[]>([]);
  const [dlpLogs, setDlpLogs] = useState<DataAuditLogRow[]>([]);
  const [dlpFilter, setDlpFilter] = useState("all");
  const [overrideTargetUser, setOverrideTargetUser] =
    useState<AdminUserRow | null>(null);
  const [updateAvailableBadge, setUpdateAvailableBadge] = useState(false);

  // Master Data
  const [projectsList, setProjectsList] = useState<ProjectRow[]>([]);
  const [typesList, setTypesList] = useState<TypeRow[]>([]);
  const [targetLinksList, setTargetLinksList] = useState<TargetLinkRow[]>([]);

  const [projName, setProjName] = useState("");
  const [projDomain, setProjDomain] = useState("");
  const [projGroup, setProjGroup] = useState("");
  const [projTags, setProjTags] = useState("");
  const [projStatusFilter, setProjStatusFilter] = useState<"all" | ProjectLifecycleStatus>("all");
  const [projManageOpen, setProjManageOpen] = useState(false);
  const [projEditId, setProjEditId] = useState<number | null>(null);
  const [transferProject, setTransferProject] = useState<ProjectRow | null>(null);
  const [transferUserIds, setTransferUserIds] = useState<number[]>([]);
  const [moveBacklinks, setMoveBacklinks] = useState(false);
  const [moveFromUserId, setMoveFromUserId] = useState<string>("all");
  const [moveToUserId, setMoveToUserId] = useState<string>("");
  const [refreshingProjId, setRefreshingProjId] = useState<number | null>(null);
  const [typeName, setTypeName] = useState("");
  const [typeColor, setTypeColor] = useState("blue");
  const [tlProjectId, setTlProjectId] = useState<number>(0);
  const [tlBulkMode, setTlBulkMode] = useState(false);
  const [tlBulkText, setTlBulkText] = useState("");
  const [tlUrl, setTlUrl] = useState("");
  const [tlLabel, setTlLabel] = useState("");
  const [tlAllowExternal, setTlAllowExternal] = useState(false);

  const [domainMaps, setDomainMaps] = useState<DomainMapRow[]>([]);
  const [dmBulkMode, setDmBulkMode] = useState(false);
  const [dmBulkText, setDmBulkText] = useState("");
  const [dmDomain, setDmDomain] = useState("");
  const [dmTypeIds, setDmTypeIds] = useState<number[]>([]);

  // Targets Engine
  const [targetRules, setTargetRules] = useState<TargetRuleRow[]>([]);
  const [targetProgress, setTargetProgress] =
    useState<TargetProgressSummary | null>(null);
  const [tEmpId, setTEmpId] = useState<string>("");
  const [tProjId, setTProjId] = useState<string>("");
  const [tTypeId, setTTypeId] = useState<string>("");
  const [tDomain, setTDomain] = useState<string>("");
  const [tLinkId, setTLinkId] = useState<string>("");
  const [tDaily, setTDaily] = useState<string>("25");

  // Security & 2FA Settings
  const [securityData, setSecurityData] = useState<SecurityData | null>(null);
  const [secTransport, setSecTransport] = useState<"http" | "https">("http");
  const [secOrigin, setSecOrigin] = useState("");
  const [sec2faPolicy, setSec2faPolicy] = useState<
    "off" | "admin_only" | "selected" | "all_users"
  >("off");
  const [sec2faMethod, setSec2faMethod] = useState<"totp" | "email">("totp");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpFrom, setSmtpFrom] = useState("");

  const [ownCurrentPw, setOwnCurrentPw] = useState("");
  const [ownNewPw, setOwnNewPw] = useState("");

  const [totpSetup, setTotpSetup] = useState<{
    qrSvg: string;
    secret: string;
  } | null>(null);
  const [totpConfirmCode, setTotpConfirmCode] = useState("");
  const [shownBackupCodes, setShownBackupCodes] = useState<string[] | null>(
    null
  );
  const [restoreMode, setRestoreMode] = useState<"merge" | "replace">("merge");
  const [restoring, setRestoring] = useState(false);

  const showBanner = (type: "ok" | "err", text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [
        uRes,
        pRes,
        tyRes,
        tlRes,
        trRes,
        logRes,
        secRes,
        dmRes,
        metaRes,
        grpRes,
        dlpRes,
      ] = await Promise.all([
        fetch("/api/admin/users"),
        fetch("/api/admin/projects"),
        fetch("/api/admin/types"),
        fetch("/api/admin/target-links"),
        fetch("/api/targets?list=true"),
        fetch(`/api/admin/login-logs?status=${logStatusFilter}&limit=150`),
        fetch("/api/admin/security"),
        fetch("/api/admin/domains"),
        fetch("/api/meta"),
        fetch("/api/admin/groups"),
        fetch(`/api/admin/data-audit?eventType=${dlpFilter}&limit=150`),
      ]);

      if (grpRes.ok) {
        const d = (await grpRes.json()) as { groups: PermissionGroupRow[] };
        setGroupsList(d.groups);
      }
      if (dlpRes.ok) {
        const d = (await dlpRes.json()) as { logs: DataAuditLogRow[] };
        setDlpLogs(d.logs);
      }

      if (metaRes.ok) {
        setMetaData((await metaRes.json()) as MetaPayload);
      }

      if (uRes.ok) {
        const d = (await uRes.json()) as { users: AdminUserRow[] };
        setUsersList(d.users);
      }
      if (pRes.ok) {
        const d = (await pRes.json()) as { projects: ProjectRow[] };
        setProjectsList(d.projects);
        if (d.projects.length > 0 && !tlProjectId) {
          setTlProjectId(d.projects[0].id);
        }
      }
      if (tyRes.ok) {
        const d = (await tyRes.json()) as { types: TypeRow[] };
        setTypesList(d.types);
        if (d.types.length > 0 && dmTypeIds.length === 0) {
          setDmTypeIds([d.types[0].id]);
        }
      }
      if (dmRes.ok) {
        const d = (await dmRes.json()) as { domains: DomainMapRow[] };
        setDomainMaps(d.domains);
      }
      if (tlRes.ok) {
        const d = (await tlRes.json()) as { targetLinks: TargetLinkRow[] };
        setTargetLinksList(d.targetLinks);
      }
      if (trRes.ok) {
        const d = (await trRes.json()) as {
          rules?: TargetRuleRow[];
          progress: TargetProgressSummary;
        };
        setTargetRules(d.rules || []);
        setTargetProgress(d.progress);
      }
      if (logRes.ok) {
        const d = (await logRes.json()) as { logs: LoginLogRow[] };
        setLogs(d.logs);
      }
      if (secRes.ok) {
        const d = (await secRes.json()) as SecurityData;
        setSecurityData(d);
        if (d.settings) {
          setSecTransport(d.settings.transportMode);
          setSecOrigin(d.settings.publicOrigin || "");
          setSec2faPolicy(d.settings.twoFactorPolicy);
          setSec2faMethod(d.settings.defaultTwoFactorMethod);
          setSmtpHost(d.settings.smtpHost || "");
          setSmtpPort(String(d.settings.smtpPort || 587));
          setSmtpSecure(d.settings.smtpSecure);
          setSmtpUser(d.settings.smtpUser || "");
          setSmtpPass(d.settings.smtpPass || "");
          setSmtpFrom(d.settings.smtpFrom || "");
        }
      }
    } finally {
      setLoading(false);
      setSyncVersion((v) => v + 1);
    }
  }, [logStatusFilter, dlpFilter, tlProjectId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const reqTab = sp.get("tab");
    if (
      reqTab === "backlinks" ||
      reqTab === "projects" ||
      reqTab === "monthly" ||
      reqTab === "team" ||
      reqTab === "connects" ||
      reqTab === "security"
    ) {
      setTab(reqTab);
    }
    if (sp.get("gsc") === "connected") {
      setTab("connects");
      setBanner({ type: "ok", text: "Google Search Console & GA4 OAuth connected ✓" });
    } else if (sp.get("gsc_error")) {
      setTab("connects");
      setBanner({ type: "err", text: `Google OAuth error: ${sp.get("gsc_error")}` });
    }
  }, []);

  const filteredTargetLinksForRule = useMemo(() => {
    if (!tProjId) return targetLinksList;
    return targetLinksList.filter((tl) => tl.projectId === Number(tProjId));
  }, [targetLinksList, tProjId]);

  const [copiedShareUrl, setCopiedShareUrl] = useState<string | null>(null);

  function copyShareUrl(url: string) {
    if (!url) return;
    void navigator.clipboard.writeText(url);
    setCopiedShareUrl(url);
    showBanner("ok", `Copied share link: ${url}`);
    setTimeout(() => setCopiedShareUrl((prev) => (prev === url ? null : prev)), 1800);
  }

  // Handlers
  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: newUsername,
        displayName: newDisplayName,
        email: newEmail,
        password: newPassword,
        role: newRole,
      }),
    });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "Failed to create user");
      return;
    }
    setNewUsername("");
    setNewDisplayName("");
    setNewEmail("");
    setNewPassword("");
    showBanner("ok", "User created");
    void loadAll();
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTargetUser) return;
    const res = await fetch(`/api/admin/users/${resetTargetUser.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newPassword: resetPasswordVal }),
    });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "Reset failed");
      return;
    }
    setResetTargetUser(null);
    setResetPasswordVal("");
    showBanner("ok", "Password reset successfully");
  }

  async function handleToggleUserActive(u: AdminUserRow) {
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "Cannot modify user");
      return;
    }
    void loadAll();
  }

  async function handleToggleUser2fa(u: AdminUserRow) {
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ twoFactorEnabled: !u.twoFactorEnabled }),
    });
    if (res.ok) void loadAll();
  }

  async function handleResetUser2fa(u: AdminUserRow) {
    if (!window.confirm(`Reset 2FA secret & backup codes for @${u.username}?`)) return;
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resetTwoFactor: true }),
    });
    if (res.ok) {
      showBanner("ok", `2FA reset for @${u.username}`);
      void loadAll();
    }
  }

  async function handleDeleteUser(u: AdminUserRow) {
    if (!window.confirm(`Delete user @${u.username}?`)) return;
    const res = await fetch(`/api/admin/users/${u.id}`, { method: "DELETE" });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "Delete failed");
      return;
    }
    showBanner("ok", "User deleted");
    void loadAll();
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: projName.trim() || undefined,
        domain: projDomain,
        groupName: projGroup.trim() || null,
        tags: projTags,
      }),
    });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "Failed to create project");
      return;
    }
    setProjName("");
    setProjDomain("");
    setProjGroup("");
    setProjTags("");
    showBanner("ok", "Project added (metadata pulled)");
    void loadAll();
  }

  function openTransferModal(p: ProjectRow) {
    setTransferProject(p);
    setTransferUserIds(p.assignedUsers.map((u) => u.id));
    setMoveBacklinks(false);
    setMoveFromUserId("all");
    setMoveToUserId(
      p.assignedUsers[0]?.id
        ? String(p.assignedUsers[0].id)
        : usersList[0]?.id
        ? String(usersList[0].id)
        : ""
    );
  }

  async function handleSaveTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!transferProject) return;
    const res = await fetch(`/api/admin/projects/${transferProject.id}/transfer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        assignedUserIds: transferUserIds,
        transferBacklinksFromUserId: moveBacklinks
          ? moveFromUserId === "all"
            ? "all"
            : Number(moveFromUserId)
          : null,
        transferBacklinksToUserId:
          moveBacklinks && moveToUserId ? Number(moveToUserId) : null,
      }),
    });
    const d = (await res.json()) as {
      error?: string;
      assignedCount?: number;
      transferredBacklinksCount?: number;
    };
    if (!res.ok) {
      showBanner("err", d.error || "Transfer failed");
      return;
    }
    setTransferProject(null);
    showBanner(
      "ok",
      `Assigned to ${d.assignedCount ?? 0} user(s)${
        d.transferredBacklinksCount
          ? ` · Moved ${d.transferredBacklinksCount} backlinks`
          : ""
      }`
    );
    void loadAll();
  }

  async function handleCreateType(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/types", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: typeName, color: typeColor }),
    });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "Failed to add type");
      return;
    }
    setTypeName("");
    showBanner("ok", "Backlink type added");
    void loadAll();
  }

  async function handleCreateTargetLink(e: React.FormEvent) {
    e.preventDefault();
    if (tlBulkMode) {
      const res = await fetch("/api/backlinks/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "target_links",
          projectId: tlProjectId,
          allowExternal: tlAllowExternal,
          rawText: tlBulkText,
        }),
      });
      const d = (await res.json()) as {
        error?: string;
        insertedCount?: number;
        duplicateSkippedCount?: number;
        errorCount?: number;
      };
      if (!res.ok) {
        showBanner("err", d.error || "Bulk target links failed");
        return;
      }
      setTlBulkText("");
      showBanner(
        "ok",
        `Target links: ${d.insertedCount ?? 0} added, ${
          d.duplicateSkippedCount ?? 0
        } dup, ${d.errorCount ?? 0} err`
      );
      void loadAll();
      return;
    }

    const res = await fetch("/api/admin/target-links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: tlProjectId,
        url: tlUrl,
        label: tlLabel || null,
        allowExternal: tlAllowExternal,
      }),
    });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "Failed to add target link");
      return;
    }
    setTlUrl("");
    setTlLabel("");
    showBanner("ok", "Target link added");
    void loadAll();
  }

  async function handleSaveDomainMap(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/domains", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        dmBulkMode
          ? {
              rawText: dmBulkText,
              backlinkTypeIds: dmTypeIds,
            }
          : {
              domain: dmDomain,
              backlinkTypeIds: dmTypeIds,
            }
      ),
    });
    const d = (await res.json()) as {
      error?: string;
      savedCount?: number;
      errorCount?: number;
    };
    if (!res.ok) {
      showBanner("err", d.error || "Failed to map domain");
      return;
    }
    if (dmBulkMode) {
      setDmBulkText("");
      showBanner(
        "ok",
        `Domains: ${d.savedCount ?? 0} mapped, ${d.errorCount ?? 0} err`
      );
    } else {
      setDmDomain("");
      showBanner("ok", "Backlink domain connected to type(s)");
    }
    void loadAll();
  }

  async function handleCreateTargetRule(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/targets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employeeId: tEmpId ? Number(tEmpId) : null,
        projectId: tProjId ? Number(tProjId) : null,
        backlinkTypeId: tTypeId ? Number(tTypeId) : null,
        backlinkDomain: tDomain.trim() || null,
        targetLinkId: tLinkId ? Number(tLinkId) : null,
        dailyTarget: Number(tDaily),
      }),
    });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "Failed to add target rule");
      return;
    }
    showBanner("ok", "Daily target rule saved");
    void loadAll();
  }

  async function handleRunHttpWorker() {
    const res = await fetch("/api/admin/worker-run?limit=25", {
      method: "POST",
    });
    if (res.ok) {
      const d = (await res.json()) as { checkedCount: number };
      showBanner("ok", `QA Worker verified ${d.checkedCount} URL(s)`);
      void loadAll();
    }
  }

  async function handleSaveSecuritySettings(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/security", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        transportMode: secTransport,
        publicOrigin: secOrigin.trim() || null,
        twoFactorPolicy: sec2faPolicy,
        defaultTwoFactorMethod: sec2faMethod,
        smtpHost: smtpHost.trim() || null,
        smtpPort: smtpPort ? Number(smtpPort) : null,
        smtpSecure,
        smtpUser: smtpUser.trim() || null,
        smtpPass: smtpPass || null,
        smtpFrom: smtpFrom.trim() || null,
      }),
    });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "Failed to save security settings");
      return;
    }
    showBanner("ok", "Security & 2FA settings updated");
    void loadAll();
  }

  async function handleRestoreBackupFile(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (
      restoreMode === "replace" &&
      !window.confirm(
        "REPLACE MODE clears current projects, target links, backlinks, and KPI targets before loading the snapshot. Continue?"
      )
    ) {
      return;
    }

    setRestoring(true);
    try {
      const text = await file.text();
      const snapshot = JSON.parse(text) as unknown;
      const res = await fetch("/api/admin/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: restoreMode, snapshot }),
      });
      const d = (await res.json()) as {
        error?: string;
        summary?: {
          mode: string;
          importedProjects: number;
          importedTargetLinks: number;
          importedBacklinks: number;
        };
      };
      if (!res.ok) {
        showBanner("err", d.error || "Failed to restore JSON snapshot");
        return;
      }
      const s = d.summary;
      showBanner(
        "ok",
        `Restore (${s?.mode ?? restoreMode}): +${s?.importedProjects ?? 0} projects, +${s?.importedTargetLinks ?? 0} targets, +${s?.importedBacklinks ?? 0} backlinks`
      );
      void loadAll();
    } catch {
      showBanner("err", "Invalid JSON backup file");
    } finally {
      setRestoring(false);
    }
  }

  async function handleTestSmtp() {
    const res = await fetch("/api/admin/security", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "test_smtp",
        smtpHost,
        smtpPort: Number(smtpPort) || 587,
        smtpSecure,
        smtpUser: smtpUser || null,
        smtpPass: smtpPass || null,
        smtpFrom,
      }),
    });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "SMTP test failed");
      return;
    }
    showBanner("ok", "SMTP connection verified!");
  }

  async function handleChangeOwnPassword(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/security", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "change_own_password",
        currentPassword: ownCurrentPw,
        newPassword: ownNewPw,
      }),
    });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "Password change failed");
      return;
    }
    setOwnCurrentPw("");
    setOwnNewPw("");
    showBanner("ok", "Admin password updated!");
  }

  async function handleBeginTotp() {
    const res = await fetch("/api/admin/security", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "begin_totp_enroll" }),
    });
    const d = (await res.json()) as {
      qrSvg?: string;
      secret?: string;
      error?: string;
    };
    if (res.ok && d.qrSvg && d.secret) {
      setTotpSetup({ qrSvg: d.qrSvg, secret: d.secret });
      setTotpConfirmCode("");
    }
  }

  async function handleConfirmTotp(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/security", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "confirm_totp_enroll",
        code: totpConfirmCode,
      }),
    });
    const d = (await res.json()) as { backupCodes?: string[]; error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "Invalid TOTP code");
      return;
    }
    setTotpSetup(null);
    setTotpConfirmCode("");
    if (d.backupCodes) setShownBackupCodes(d.backupCodes);
    showBanner("ok", "2FA activated on your Admin account!");
    void loadAll();
  }

  async function handleDisableSelf2fa() {
    const res = await fetch("/api/admin/security", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "disable_self_2fa" }),
    });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      showBanner("err", d.error || "Could not disable 2FA");
      return;
    }
    showBanner("ok", "Self 2FA disabled");
    void loadAll();
  }

  const monthDays = targetProgress?.periods.monthly.workingDays ?? 22;
  const threeMonthDays = targetProgress?.periods.threeMonth.workingDays ?? 65;
  const sixMonthDays = targetProgress?.periods.sixMonth.workingDays ?? 130;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Portal
            </Link>
            <div className="flex items-center gap-2">
              <BmsLogo size={24} className="rounded-md" />
              <h1 className="text-sm font-bold text-slate-900">
                Admin E2E Control Panel
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRunHttpWorker}
              title="Run background HTML/HTTP QA batch (25 URLs)"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Check 25 QA
            </button>
            <span className="text-xs text-slate-500">
              @{currentUser.username}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-4 p-4">
        {banner && (
          <div
            role="status"
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${
              banner.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {banner.text}
          </div>
        )}

        {/* Admin Tabs (5 Unified Synced Workspaces) */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
          <button
            type="button"
            onClick={() => setTab("backlinks")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === "backlinks"
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Backlink Table
            {(metaData?.alertsCount ?? 0) > 0 && (
              <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {metaData?.alertsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab("projects")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === "projects"
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            <FolderKanban className="h-3.5 w-3.5" />
            Project Table ({projectsList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("monthly")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === "monthly"
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Monthly Reports
          </button>
          <button
            type="button"
            onClick={() => setTab("team")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === "team"
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Team, Targets &amp; GPS ({usersList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("connects")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === "connects"
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            <Plug className="h-3.5 w-3.5" />
            Connects
          </button>
          <button
            type="button"
            onClick={() => setTab("security")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === "security"
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            Security &amp; 2FA
            {updateAvailableBadge && (
              <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-900">
                Update
              </span>
            )}
          </button>
          {loading && (
            <Loader2 className="ml-2 h-4 w-4 animate-spin text-slate-400" />
          )}
        </div>

        {(securityData?.publicShareOrigin || (securityData?.lanUrls?.length ?? 0) > 0) && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-indigo-100 bg-indigo-50/70 px-3 py-1.5 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-indigo-900">
              <Globe className="h-3.5 w-3.5 text-indigo-600" />
              Share Portal Links:
            </span>
            {securityData?.publicShareOrigin && (
              <button
                type="button"
                onClick={() => copyShareUrl(securityData.publicShareOrigin!)}
                title="Copy configured Public Origin / IP share link"
                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-800 hover:bg-emerald-50"
              >
                <span className="font-sans text-[10px] font-bold uppercase text-emerald-600">
                  Public
                </span>
                {securityData.publicShareOrigin}
                {copiedShareUrl === securityData.publicShareOrigin ? (
                  <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3 text-slate-400" />
                )}
              </button>
            )}
            {securityData?.lanUrls?.slice(0, 2).map((ep) => (
              <button
                key={ep.ip}
                type="button"
                onClick={() => copyShareUrl(ep.url)}
                title={`Copy ${ep.name} LAN IP share link`}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-indigo-900 hover:bg-indigo-100/60"
              >
                <span className="font-sans text-[10px] font-semibold uppercase text-indigo-600">
                  {ep.name}
                </span>
                {ep.url}
                {copiedShareUrl === ep.url ? (
                  <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3 text-slate-400" />
                )}
              </button>
            ))}
            {!securityData?.publicShareOrigin && (
              <button
                type="button"
                onClick={() => setTab("security")}
                className="ml-auto text-[11px] font-medium text-indigo-700 underline-offset-2 hover:underline"
              >
                + Set Public IP / Domain
              </button>
            )}
          </div>
        )}

        {/* TAB 1: BACKLINK TABLE (E2E ANALYTICS + ALL LINKS + TYPES/DOMAIN MAP) */}
        {(tab === "backlinks" || tab === "projects") && !metaData && (
          <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-12 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading workspace metadata...
          </div>
        )}
        {tab === "backlinks" && metaData && (
          <AdminBacklinksTableTab
            currentUser={currentUser}
            meta={metaData}
            syncVersion={syncVersion}
            initialFilter={backlinksFilterSeed}
            onRefreshAll={() => void loadAll()}
            onJumpToProject={(projId) => {
              setProjectJumpSeed({
                projectId: String(projId),
                nonce: Date.now(),
              });
              setTab("projects");
            }}
            onOpenManageTypes={() => setTypesDomainsModalOpen(true)}
            onNotify={(msg, isErr) => showBanner(isErr ? "err" : "ok", msg)}
          />
        )}

        {/* TAB 2: PROJECT TABLE (EXPANDABLE HIERARCHY + BULK E2E + TARGETS) */}
        {tab === "projects" && metaData && (
          <AdminProjectsTableTab
            currentUser={currentUser}
            meta={metaData}
            usersList={usersList}
            syncVersion={syncVersion}
            initialProjectSeed={projectJumpSeed}
            onRefreshAll={() => void loadAll()}
            onOpenTransfer={(projId) => {
              const found = projectsList.find((p) => p.id === projId);
              if (found) openTransferModal(found);
            }}
            onOpenManageProjects={(pid) => {
              if (pid) setTlProjectId(pid);
              setProjTargetsModalOpen(true);
            }}
            onJumpToBacklinks={(filter) => {
              setBacklinksFilterSeed({ ...filter, nonce: Date.now() });
              setTab("backlinks");
            }}
            onNotify={(msg, isErr) => showBanner(isErr ? "err" : "ok", msg)}
          />
        )}

        {/* TAB 3: MONTHLY REPORTS (1000+ PROJECTS DISPATCH & SHARE LINKS) */}
        {tab === "monthly" && (
          <AdminMonthlyReportsTab
            defaultMonth={metaData?.today?.slice(0, 7) || new Date().toISOString().slice(0, 7)}
            syncVersion={syncVersion}
            shareBaseOrigin={
              securityData?.recommendedShareOrigin ||
              securityData?.publicShareOrigin ||
              securityData?.lanUrls?.[0]?.url ||
              null
            }
            onRefreshAll={() => void loadAll()}
            onJumpToBacklinks={(filter) => {
              setBacklinksFilterSeed({ ...filter, nonce: Date.now() });
              setTab("backlinks");
            }}
            onNotify={(msg, isErr) => showBanner(isErr ? "err" : "ok", msg)}
          />
        )}

        {/* TAB 5: CONNECTS (UNIFIED ACCOUNTS, GOOGLE OAUTH, FREE AI, EMAILS & APIS) */}
        {tab === "connects" && (
          <AdminConnectsTab
            syncVersion={syncVersion}
            onOpenSecuritySmtp={() => setTab("security")}
            onNotify={(msg, isErr) => showBanner(isErr ? "err" : "ok", msg)}
          />
        )}

        {/* TAB 4: TEAM, TARGETS & GPS HUB */}
        {tab === "team" && (
          <div className="space-y-3">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 text-xs shadow-2xs">
              <button
                type="button"
                onClick={() => setTeamSubTab("users")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold transition ${
                  teamSubTab === "users"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Users &amp; Passwords
              </button>
              <button
                type="button"
                onClick={() => setTeamSubTab("groups")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold transition ${
                  teamSubTab === "groups"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Sliders className="h-3.5 w-3.5" />
                Groups &amp; Policies ({groupsList.length})
              </button>
              <button
                type="button"
                onClick={() => setTeamSubTab("targets")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold transition ${
                  teamSubTab === "targets"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Target className="h-3.5 w-3.5" />
                Working-Day Targets ({targetRules.length})
              </button>
              <button
                type="button"
                onClick={() => setTeamSubTab("gps")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold transition ${
                  teamSubTab === "gps"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                GPS &amp; Login Audit ({logs.length})
              </button>
              <button
                type="button"
                onClick={() => setTeamSubTab("dlp")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold transition ${
                  teamSubTab === "dlp"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                DLP Security Audit ({dlpLogs.length})
              </button>
            </div>
          </div>
        )}

        {/* SUB-TAB: USERS */}
        {tab === "team" && teamSubTab === "users" && (
          <div className="space-y-4">
            <form
              onSubmit={handleCreateUser}
              className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-6 sm:items-end"
            >
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  User ID (Immutable)
                </label>
                <input
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="john.doe"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Display Name
                </label>
                <input
                  required
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="John Doe"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Email (for Email 2FA)
                </label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="optional@company.com"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Initial Password
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 4 chars"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Role
                </label>
                <select
                  value={newRole}
                  onChange={(e) =>
                    setNewRole(e.target.value as "admin" | "employee")
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="employee">Employee</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Create User
              </button>
            </form>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">User ID</th>
                    <th className="px-3 py-2.5">Display Name</th>
                    <th className="px-3 py-2.5">Email</th>
                    <th className="px-3 py-2.5">Role</th>
                    <th className="px-3 py-2.5">2FA</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td className="px-3 py-2 font-mono font-medium">
                        @{u.username}
                        {u.isPrimaryAdmin && (
                          <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 font-sans text-[10px] font-bold text-amber-800">
                            PRIMARY
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">{u.displayName}</td>
                      <td className="px-3 py-2 text-slate-500">
                        {u.email || "—"}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase ${
                            u.role === "admin"
                              ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                              : "border-slate-200 bg-slate-100 text-slate-700"
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleToggleUser2fa(u)}
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              u.twoFactorEnabled
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-slate-200 bg-slate-100 text-slate-500"
                            }`}
                          >
                            {u.twoFactorEnabled
                              ? `On (${u.twoFactorMethod})`
                              : "Off"}
                          </button>
                          {u.twoFactorEnabled && (
                            <button
                              type="button"
                              onClick={() => handleResetUser2fa(u)}
                              title="Clear TOTP secret & backup codes"
                              className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100"
                            >
                              Reset 2FA
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        {u.isPrimaryAdmin ? (
                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Active (Locked)
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleUserActive(u)}
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              u.isActive
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-rose-200 bg-rose-50 text-rose-700"
                            }`}
                          >
                            {u.isActive ? "Active" : "Disabled"}
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {u.role === "employee" && (
                            <button
                              type="button"
                              onClick={() => setOverrideTargetUser(u)}
                              title="Permission Group & Access Overrides"
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                            >
                              <Sliders className="h-3 w-3" />
                              Policy
                              {u.permissionOverrides && Object.keys(u.permissionOverrides).length > 0
                                ? "*"
                                : ""}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setResetTargetUser(u);
                              setResetPasswordVal("");
                            }}
                            title="Reset Password"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <KeyRound className="h-3 w-3" />
                            Reset PW
                          </button>
                          {!u.isPrimaryAdmin && u.id !== currentUser.id && (
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u)}
                              title="Delete User"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: SECURITY, HTTPS & 2FA */}
        {tab === "security" && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Left Column: Transport + 2FA Policy + SMTP */}
            <form
              onSubmit={handleSaveSecuritySettings}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-4"
            >
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                <Shield className="h-4 w-4 text-indigo-600" />
                Transport Security & Org 2FA Policy
              </h2>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    Transport Mode
                  </label>
                  <select
                    value={secTransport}
                    onChange={(e) =>
                      setSecTransport(e.target.value as "http" | "https")
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="http">HTTP (LAN / Localhost)</option>
                    <option value="https">HTTPS (TLS Reverse Proxy)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    Public Origin / Domain
                  </label>
                  <input
                    value={secOrigin}
                    onChange={(e) => setSecOrigin(e.target.value)}
                    placeholder="https://seo.internal or http://<PUBLIC-IP>:3000"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/50 p-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-950">
                    <Link2 className="h-3.5 w-3.5 text-indigo-600" />
                    Direct Share Links (LAN &amp; Public Origin)
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Used by team &amp; Client Report URL copy
                  </span>
                </div>
                <div className="space-y-1.5">
                  {securityData?.publicShareOrigin ? (
                    <div className="flex items-center justify-between gap-2 rounded border border-emerald-200 bg-white px-2.5 py-1.5 text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                          Public
                        </span>
                        <span className="truncate font-mono text-[11px] text-slate-800">
                          {securityData.publicShareOrigin}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyShareUrl(securityData.publicShareOrigin!)}
                        className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Copy className="h-3 w-3" />
                        {copiedShareUrl === securityData.publicShareOrigin ? "Copied" : "Copy"}
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-600">
                      For internet sharing outside office Wi-Fi, enter your router public IP (e.g.{" "}
                      <code className="rounded bg-white px-1 py-0.5 font-mono text-[10px]">
                        http://YOUR-PUBLIC-IP:3000
                      </code>
                      ) or domain above and save.
                    </p>
                  )}

                  {securityData?.lanUrls?.map((ep) => (
                    <div
                      key={ep.ip}
                      className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-700">
                          LAN · {ep.name}
                        </span>
                        <span className="truncate font-mono text-[11px] text-slate-800">
                          {ep.url}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyShareUrl(ep.url)}
                        className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Copy className="h-3 w-3" />
                        {copiedShareUrl === ep.url ? "Copied" : "Copy"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    2FA Enforcement Policy
                  </label>
                  <select
                    value={sec2faPolicy}
                    onChange={(e) =>
                      setSec2faPolicy(
                        e.target.value as
                          | "off"
                          | "admin_only"
                          | "selected"
                          | "all_users"
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="off">Off</option>
                    <option value="admin_only">Admins Only</option>
                    <option value="selected">Selected Users (Per-User Toggle)</option>
                    <option value="all_users">All Users (Org-Wide)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    Default 2FA Method
                  </label>
                  <select
                    value={sec2faMethod}
                    onChange={(e) =>
                      setSec2faMethod(e.target.value as "totp" | "email")
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="totp">TOTP Authenticator (Offline)</option>
                    <option value="email">Email OTP (Requires SMTP)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                    <Mail className="h-3.5 w-3.5" />
                    SMTP Config (Optional for Email OTP)
                  </span>
                  <button
                    type="button"
                    onClick={handleTestSmtp}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Test SMTP
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    placeholder="smtp.host.com"
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                  <input
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(e.target.value)}
                    placeholder="587"
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                  <input
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    placeholder="SMTP Username"
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                  <input
                    type="password"
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    placeholder="SMTP Password"
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                  <input
                    value={smtpFrom}
                    onChange={(e) => setSmtpFrom(e.target.value)}
                    placeholder="From: bms@company.com"
                    className="col-span-2 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={smtpSecure}
                    onChange={(e) => setSmtpSecure(e.target.checked)}
                  />
                  Use TLS/SSL (Port 465)
                </label>
              </div>

              {securityData?.caddyfile && secTransport === "https" && (
                <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">
                      Caddyfile (HTTPS Reverse Proxy)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([securityData.caddyfile], {
                          type: "text/plain",
                        });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = "Caddyfile";
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px]"
                    >
                      <Download className="h-3 w-3" />
                      Download
                    </button>
                  </div>
                  <pre className="overflow-x-auto rounded bg-slate-900 p-2 font-mono text-[10px] text-emerald-300">
                    {securityData.caddyfile}
                  </pre>
                </div>
              )}

              <button
                type="submit"
                className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Save Security & 2FA Settings
              </button>
            </form>

            {/* Right Column: Primary Admin Password + Self 2FA Setup */}
            <div className="space-y-4">
              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                    <Lock className="h-4 w-4 text-amber-600" />
                    Admin Password (ID Never Changeable)
                  </h2>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    ID: @{securityData?.me?.username ?? currentUser.username} (Immutable)
                  </span>
                </div>

                <form onSubmit={handleChangeOwnPassword} className="space-y-2">
                  <input
                    type="password"
                    required
                    value={ownCurrentPw}
                    onChange={(e) => setOwnCurrentPw(e.target.value)}
                    placeholder="Current Password"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={ownNewPw}
                    onChange={(e) => setOwnNewPw(e.target.value)}
                    placeholder="New Password (min 6 chars)"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Update Admin Password
                  </button>
                </form>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                    <KeyRound className="h-4 w-4 text-emerald-600" />
                    My Admin 2FA (Offline TOTP Authenticator)
                  </h2>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      securityData?.me?.twoFactorEnabled
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 bg-slate-100 text-slate-600"
                    }`}
                  >
                    {securityData?.me?.twoFactorEnabled ? "Enabled" : "Disabled"}
                  </span>
                </div>

                {!totpSetup && !securityData?.me?.twoFactorEnabled && (
                  <button
                    type="button"
                    onClick={handleBeginTotp}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Setup 2FA Authenticator QR
                  </button>
                )}

                {securityData?.me?.twoFactorEnabled && !totpSetup && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await fetch("/api/admin/security", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            action: "regenerate_backup_codes",
                          }),
                        });
                        const d = (await r.json()) as { backupCodes?: string[] };
                        if (d.backupCodes) setShownBackupCodes(d.backupCodes);
                      }}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Regenerate Backup Codes
                    </button>
                    <button
                      type="button"
                      onClick={handleDisableSelf2fa}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                    >
                      Disable My 2FA
                    </button>
                  </div>
                )}

                {totpSetup && (
                  <form onSubmit={handleConfirmTotp} className="space-y-3">
                    <div className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <img
                        src={`data:image/svg+xml;utf8,${encodeURIComponent(totpSetup.qrSvg)}`}
                        alt="Admin 2FA QR Code"
                        width={180}
                        height={180}
                        className="rounded border border-slate-200 bg-white p-2"
                      />
                      <span className="font-mono text-[11px] text-slate-600 select-all">
                        Secret: {totpSetup.secret}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <input
                        required
                        value={totpConfirmCode}
                        onChange={(e) => setTotpConfirmCode(e.target.value)}
                        placeholder="Enter 6-digit code"
                        className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Activate 2FA
                      </button>
                    </div>
                  </form>
                )}

                {shownBackupCodes && (
                  <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                    <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Save Backup Codes
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void navigator.clipboard.writeText(
                            shownBackupCodes.join("\n")
                          )
                        }
                        className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[11px]"
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1 font-mono text-[11px]">
                      {shownBackupCodes.map((c) => (
                        <div
                          key={c}
                          className="rounded bg-white px-2 py-0.5 text-center border border-emerald-200"
                        >
                          {c}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Database Backup, Restore &amp; Offsite Upload
                  </h3>
                  <p className="text-xs text-slate-500">
                    Download or restore JSON snapshots directly here, or run{" "}
                    <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
                      scripts/upload-backup.ps1
                    </code>{" "}
                    for encrypted PostgreSQL dumps to NAS, USB, S3/R2, or Google Drive/OneDrive (rclone).
                  </p>
                </div>
                <a
                  href="/api/admin/backup?download=1"
                  download
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download JSON Snapshot
                </a>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-700">
                    Restore JSON Snapshot:
                  </span>
                  <select
                    value={restoreMode}
                    disabled={!securityData?.me?.isPrimaryAdmin || restoring}
                    onChange={(e) =>
                      setRestoreMode(e.target.value as "merge" | "replace")
                    }
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                  >
                    <option value="merge">Merge (Keep Existing Data)</option>
                    <option value="replace">
                      Replace All Operational Data
                    </option>
                  </select>
                  {!securityData?.me?.isPrimaryAdmin && (
                    <span className="text-[11px] text-amber-700">
                      (Primary Admin required to upload/restore)
                    </span>
                  )}
                </div>
                <label
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    !securityData?.me?.isPrimaryAdmin || restoring
                      ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
                      : "cursor-pointer border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                  }`}
                >
                  {restoring ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  {restoring ? "Restoring..." : "Upload & Restore JSON"}
                  <input
                    type="file"
                    accept=".json,application/json"
                    disabled={!securityData?.me?.isPrimaryAdmin || restoring}
                    onChange={handleRestoreBackupFile}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <div className="lg:col-span-2">
              <AdminUpdateCard
                isPrimaryAdmin={Boolean(securityData?.me?.isPrimaryAdmin)}
                showBanner={showBanner}
                onUpdateAvailableChange={setUpdateAvailableBadge}
              />
            </div>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-2">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <Globe className="h-4 w-4 text-emerald-600" />
                    All-in-One Windows Host Auto-Start, System Tray &amp; Network Access
                  </h3>
                  <p className="text-xs text-slate-500">
                    Starts PostgreSQL 17 + BMS Server silently before Windows sign-in, opens a System Tray controller (Start/Stop/Restart/LAN URLs), opens Windows Firewall TCP 3000 for everyone on LAN (plus optional router port-forward / domain via Public Origin), and turns the Desktop App into a zero-IDE 1-click launcher.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const cmd = buildWindowsOneLineCommand(
                        window.location.origin,
                        "host"
                      );
                      void navigator.clipboard.writeText(cmd);
                      showBanner(
                        "ok",
                        "Copied zero-warning Host setup! Press Win + R → Paste → Enter on the Windows host PC."
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy Host Setup (Zero Warning)
                  </button>
                  <a
                    href="/api/app-launcher?os=windows"
                    download
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Unified Installer (.cmd)
                  </a>
                </div>
              </div>

              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <strong>No Browser/OS Warning Tip:</strong> Browsers block/warn on{" "}
                <code className="font-mono">.cmd</code> downloads from plain{" "}
                <code className="font-mono">http://192.168.x.x</code>. For zero warnings: press{" "}
                <kbd className="rounded border bg-white px-1">Win+R</kbd> after clicking Copy Setup, double-click{" "}
                <code className="font-mono">C:\BMS\BMS-Setup.cmd</code> directly, or open{" "}
                <code className="font-mono">http://localhost:3000</code> / HTTPS domain for native 1-click PWA install.
              </p>

              <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-2">
                <div className="space-y-2">
                  <div>
                    <div className="font-semibold text-slate-700">
                      Office LAN HTTPS + mDNS (1-Click PWA, Zero Browser Warnings):
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {(securityData?.lanHttpsUrls?.length
                        ? securityData.lanHttpsUrls
                        : [{ name: "mDNS", ip: "bms.local", url: "https://bms.local:3443" }]
                      ).map((ep) => (
                        <button
                          key={ep.url}
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(ep.url);
                            showBanner("ok", `Copied HTTPS URL ${ep.url}`);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          <Copy className="h-3 w-3 text-emerald-600" />
                          {ep.url}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700">
                      Team LAN HTTP Fallback:
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {(securityData?.lanUrls?.length
                        ? securityData.lanUrls
                        : [{ name: "Local", ip: "127.0.0.1", url: "http://127.0.0.1:3000" }]
                      ).map((ep) => (
                        <button
                          key={ep.url}
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(ep.url);
                            showBanner("ok", `Copied ${ep.url}`);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:bg-slate-100"
                        >
                          <Copy className="h-3 w-3 text-slate-400" />
                          {ep.url}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  <div>
                    <div className="font-semibold text-slate-700">
                      LAN Root CA Trust Certificate (1x per Team Device):
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      {securityData?.caCertAvailable ? (
                        <a
                          href="/api/ca-cert"
                          download
                          className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          <Download className="h-3 w-3" />
                          Download BMS-Local-Root-CA.crt
                        </a>
                      ) : (
                        <span className="text-[11px] text-slate-500">
                          Generated automatically on running BMS-Setup.cmd
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700">
                      Single Setup / Native Windows EXE:
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5 font-mono text-[11px] text-slate-700">
                      <code className="rounded border border-slate-200 bg-white px-2 py-0.5 select-all">
                        C:\BMS\BMS-Setup.cmd
                      </code>
                      <code className="rounded border border-slate-200 bg-white px-2 py-0.5 select-all">
                        dist-desktop\BMS-SEO-Portal.exe
                      </code>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB: PERMISSION GROUPS & POLICIES */}
        {tab === "team" && teamSubTab === "groups" && (
          <AdminGroupsTab
            groups={groupsList}
            users={usersList}
            onChanged={() => void loadAll()}
            showBanner={showBanner}
          />
        )}

        {/* SUB-TAB: DLP SECURITY AUDIT */}
        {tab === "team" && teamSubTab === "dlp" && (
          <AdminDlpLogsTab
            logs={dlpLogs}
            eventFilter={dlpFilter}
            onChangeFilter={setDlpFilter}
            onRefresh={() => void loadAll()}
          />
        )}

        {/* SUB-TAB: GPS & LOGIN AUDIT */}
        {tab === "team" && teamSubTab === "gps" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <select
                value={logStatusFilter}
                onChange={(e) => setLogStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Login Attempts</option>
                <option value="success">Success</option>
                <option value="rejected_no_gps">Rejected (No GPS)</option>
                <option value="invalid_credentials">Invalid Credentials</option>
                <option value="invalid_2fa">Invalid 2FA</option>
              </select>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Timestamp</th>
                    <th className="px-3 py-2.5">User</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Source</th>
                    <th className="px-3 py-2.5">GPS Coordinates</th>
                    <th className="px-3 py-2.5">IP Address</th>
                    <th className="px-3 py-2.5">User Agent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums text-slate-600">
                        {new Date(l.loggedInAt).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 font-medium">
                        {l.displayName
                          ? `${l.displayName} (@${l.username})`
                          : `@${l.username}`}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                            l.status === "success"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-rose-200 bg-rose-50 text-rose-700"
                          }`}
                        >
                          {l.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-600">
                        {l.gpsSource}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px]">
                        {l.latitude !== null && l.longitude !== null ? (
                          <a
                            href={`https://maps.google.com/?q=${l.latitude},${l.longitude}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                          >
                            <MapPin className="h-3 w-3" />
                            {l.latitude.toFixed(5)}, {l.longitude.toFixed(5)} (±
                            {Math.round(l.accuracy ?? 0)}m)
                          </a>
                        ) : l.gpsSource === "http_lan_fallback" ? (
                          <span className="text-blue-700">LAN HTTP IP Audit</span>
                        ) : (
                          <span className="text-rose-600">Missing GPS</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-700">
                        {l.ipAddress}
                      </td>
                      <td
                        className="max-w-[240px] truncate px-3 py-2 text-[11px] text-slate-400"
                        title={l.userAgent || ""}
                      >
                        {l.userAgent}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SUB-TAB: WORKING-DAY TARGET ENGINE */}
        {tab === "team" && teamSubTab === "targets" && (
          <div className="space-y-4">
            <TargetsProgressBar summary={targetProgress} />

            <form
              onSubmit={handleCreateTargetRule}
              className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-7 sm:items-end"
            >
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Employee
                </label>
                <select
                  value={tEmpId}
                  onChange={(e) => setTEmpId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="">Any Employee</option>
                  {usersList.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Project
                </label>
                <select
                  value={tProjId}
                  onChange={(e) => {
                    setTProjId(e.target.value);
                    setTLinkId("");
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="">Any Project</option>
                  {projectsList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Backlink Type
                </label>
                <select
                  value={tTypeId}
                  onChange={(e) => setTTypeId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="">Any Type</option>
                  {typesList.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Domain (optional)
                </label>
                <input
                  value={tDomain}
                  onChange={(e) => setTDomain(e.target.value)}
                  placeholder="zbc.com"
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Target Link
                </label>
                <select
                  value={tLinkId}
                  onChange={(e) => setTLinkId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="">Any Target Link</option>
                  {filteredTargetLinksForRule.map((tl) => (
                    <option key={tl.id} value={tl.id}>
                      {tl.url}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Daily Target
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={tDaily}
                  onChange={(e) => setTDaily(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Set Target
              </button>
            </form>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Employee</th>
                    <th className="px-3 py-2.5">Project</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Domain</th>
                    <th className="px-3 py-2.5">Target Link</th>
                    <th className="px-3 py-2.5 text-right">Daily</th>
                    <th className="px-3 py-2.5 text-right">Weekly (5d)</th>
                    <th className="px-3 py-2.5 text-right">
                      Month ({monthDays}d)
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      3-Mo ({threeMonthDays}d)
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      6-Mo ({sixMonthDays}d)
                    </th>
                    <th className="px-3 py-2.5 text-right">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {targetRules.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2">
                        {r.employeeName || (
                          <span className="text-slate-400">All</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {r.projectName || (
                          <span className="text-slate-400">All</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {r.backlinkTypeName || (
                          <span className="text-slate-400">All</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {r.backlinkDomain || (
                          <span className="text-slate-400">All</span>
                        )}
                      </td>
                      <td className="max-w-[180px] truncate px-3 py-2">
                        {r.targetUrl || (
                          <span className="text-slate-400">All</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-bold">
                        {r.dailyTarget}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {r.dailyTarget * 5}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {r.dailyTarget * monthDays}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {r.dailyTarget * threeMonthDays}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {r.dailyTarget * sixMonthDays}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch(`/api/targets/${r.id}`, {
                              method: "DELETE",
                            });
                            void loadAll();
                          }}
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Projects & Target Links Modal (synced inside Project Table) */}
      <ModalDialog
        open={projTargetsModalOpen}
        onClose={() => setProjTargetsModalOpen(false)}
        title={`Projects (${projectsList.length}) & Target Links`}
        maxWidthClass="max-w-5xl"
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Projects */}
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                <FolderKanban className="h-4 w-4 text-blue-600" />
                Projects ({projectsList.length})
              </h2>
              <div className="flex items-center gap-1">
                {(["all", "active", "paused", "archived"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setProjStatusFilter(st)}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold capitalize ${
                      projStatusFilter === st
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {st}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setProjEditId(null);
                    setProjManageOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="h-2.5 w-2.5" /> Edit All
                </button>
              </div>
            </div>
            <form onSubmit={handleCreateProject} className="space-y-2">
              <input
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
                placeholder="Project Name (auto-pulls site title if blank)"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <div className="flex gap-1.5">
                <input
                  value={projGroup}
                  onChange={(e) => setProjGroup(e.target.value)}
                  placeholder="Group (optional)"
                  className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  value={projTags}
                  onChange={(e) => setProjTags(e.target.value)}
                  placeholder="Tags: local, saas..."
                  className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="flex gap-1.5">
                <input
                  required
                  value={projDomain}
                  onChange={(e) => setProjDomain(e.target.value)}
                  placeholder="domain.com"
                  className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Add
                </button>
              </div>
            </form>
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-xs">
              {projectsList
                .filter((p) => projStatusFilter === "all" || getProjectLifecycleStatus(p) === projStatusFilter)
                .map((p) => {
                  const pStatus = getProjectLifecycleStatus(p);
                  const badge = PROJECT_STATUS_BADGE[pStatus];
                  return (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {p.faviconData ? (
                      <img
                        src={p.faviconData}
                        alt=""
                        width={16}
                        height={16}
                        className="h-4 w-4 shrink-0 rounded-xs object-contain"
                      />
                    ) : (
                      <Globe className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 truncate font-medium">
                        <span className="truncate">{p.name}</span>
                        <span className="text-[10px] text-slate-400">
                          ({p.backlinksCount})
                        </span>
                        {pStatus !== "active" && (
                          <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        )}
                      </div>
                      <div className="truncate font-mono text-[10px] text-slate-400">
                        {p.domain}
                        {p.siteName && p.siteName !== p.name
                          ? ` · ${p.siteName}`
                          : ""}
                      </div>
                      {(p.groupName || (p.tags && p.tags.length > 0)) && (
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {p.groupName && (
                            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[9px] font-semibold text-blue-700">
                              {p.groupName}
                            </span>
                          )}
                          {p.tags?.map((t) => (
                            <span
                              key={t}
                              className="rounded-full border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9px] text-slate-600"
                            >
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      title="Edit project name, link, group, status"
                      onClick={() => {
                        setProjEditId(p.id);
                        setProjManageOpen(true);
                      }}
                      className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-50"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title={pStatus === "paused" ? "Resume project" : "Pause project"}
                      onClick={async () => {
                        await fetch(`/api/admin/projects/${p.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            status: pStatus === "paused" ? "active" : "paused",
                          }),
                        });
                        void loadAll();
                      }}
                      className={`rounded border p-1 ${
                        pStatus === "paused"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"
                      }`}
                    >
                      {pStatus === "paused" ? <Play className="h-3 w-3" /> : <PauseCircle className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      title={pStatus === "archived" ? "Restore project" : "Archive project"}
                      onClick={async () => {
                        await fetch(`/api/admin/projects/${p.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            status: pStatus === "archived" ? "active" : "archived",
                          }),
                        });
                        void loadAll();
                      }}
                      className={`rounded border p-1 ${
                        pStatus === "archived"
                          ? "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                          : "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {pStatus === "archived" ? <RotateCcw className="h-3 w-3" /> : <Archive className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      disabled={refreshingProjId === p.id}
                      title="Refresh favicon & site name"
                      onClick={async () => {
                        setRefreshingProjId(p.id);
                        try {
                          await fetch(`/api/admin/projects/${p.id}/refresh-meta`, {
                            method: "POST",
                          });
                          void loadAll();
                        } finally {
                          setRefreshingProjId(null);
                        }
                      }}
                      className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-50"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${
                          refreshingProjId === p.id ? "animate-spin" : ""
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      title="Assign / Transfer Project"
                      onClick={() => openTransferModal(p)}
                      className="rounded border border-indigo-200 bg-indigo-50 p-1 text-indigo-700 hover:bg-indigo-100"
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Hard delete project"
                      onClick={async () => {
                        if (!window.confirm(`Hard delete project ${p.name}?`))
                          return;
                        await fetch(`/api/admin/projects/${p.id}`, {
                          method: "DELETE",
                        });
                        void loadAll();
                      }}
                      className="rounded border border-rose-200 bg-rose-50 p-1 text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </li>
                  );
                })}
            </ul>
            <ProjectManageModal
              open={projManageOpen}
              onClose={() => {
                setProjManageOpen(false);
                setProjEditId(null);
              }}
              projects={projectsList}
              initialEditProjectId={projEditId}
              onChanged={() => void loadAll()}
            />
          </section>

          {/* Target Links (connected with Project link) */}
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                <Link2 className="h-4 w-4 text-violet-600" />
                Target Links ({targetLinksList.filter((tl) => !tlProjectId || tl.projectId === tlProjectId).length})
              </h2>
              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded border border-slate-200 bg-slate-100 p-0.5 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setTlBulkMode(false)}
                    className={`rounded px-1.5 py-0.5 ${!tlBulkMode ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"}`}
                  >
                    Single
                  </button>
                  <button
                    type="button"
                    onClick={() => setTlBulkMode(true)}
                    className={`rounded px-1.5 py-0.5 ${tlBulkMode ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"}`}
                  >
                    Bulk
                  </button>
                </div>
              </div>
            </div>
            <form onSubmit={handleCreateTargetLink} className="space-y-2">
              <SearchSelect
                ariaLabel="Target Project"
                placeholder="Select project..."
                searchPlaceholder="Search projects..."
                options={projectsList.map((p) => ({
                  value: String(p.id),
                  label: p.name,
                  subLabel: p.domain,
                  iconUrl: p.faviconData,
                  keywords: `${p.name} ${p.domain}`,
                }))}
                value={String(tlProjectId)}
                onChange={(val) => setTlProjectId(Number(val))}
              />
              {tlBulkMode ? (
                <textarea
                  required
                  rows={4}
                  value={tlBulkText}
                  onChange={(e) => setTlBulkText(e.target.value)}
                  spellCheck={false}
                  placeholder={`/pricing | Pricing\nhttps://${projectsList.find((p) => p.id === tlProjectId)?.domain ?? "domain.com"}/blog`}
                  className="w-full rounded-lg border border-slate-300 p-2 font-mono text-xs"
                />
              ) : (
                <input
                  required
                  value={tlUrl}
                  onChange={(e) => setTlUrl(e.target.value)}
                  placeholder={`/page or https://${projectsList.find((p) => p.id === tlProjectId)?.domain ?? "domain.com"}/page`}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={tlAllowExternal}
                    onChange={(e) => setTlAllowExternal(e.target.checked)}
                  />
                  Allow external domain
                </label>
                {tlBulkMode && (
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Bulk Add
                  </button>
                )}
              </div>
              {!tlBulkMode && (
                <div className="flex gap-1.5">
                  <input
                    value={tlLabel}
                    onChange={(e) => setTlLabel(e.target.value)}
                    placeholder="Optional label"
                    className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Add
                  </button>
                </div>
              )}
            </form>
            <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto text-xs">
              {targetLinksList
                .filter((tl) => !tlProjectId || tl.projectId === tlProjectId)
                .map((tl) => (
                <li
                  key={tl.id}
                  className="flex items-center justify-between gap-2 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-800">
                      {tl.label ? `${tl.label} · ${tl.projectName}` : tl.projectName}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {tl.url}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/admin/target-links/${tl.id}`, {
                        method: "DELETE",
                      });
                      void loadAll();
                    }}
                    className="rounded border border-rose-200 bg-rose-50 p-1 text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </ModalDialog>

      {/* Backlink Types & Domain Mapping Modal (synced inside Backlink Table) */}
      <ModalDialog
        open={typesDomainsModalOpen}
        onClose={() => setTypesDomainsModalOpen(false)}
        title="Backlink Types & Domain Auto-Mappings"
        maxWidthClass="max-w-5xl"
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Backlink Types */}
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
              <Tag className="h-4 w-4 text-emerald-600" />
              Backlink Types ({typesList.length})
            </h2>
            <form onSubmit={handleCreateType} className="flex gap-1.5">
              <input
                required
                value={typeName}
                onChange={(e) => setTypeName(e.target.value)}
                placeholder="Type name"
                className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <select
                value={typeColor}
                onChange={(e) => setTypeColor(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                {PILL_COLOR_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Add
              </button>
            </form>
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-xs">
              {typesList.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center justify-between gap-2 py-1.5"
                >
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${getPillClass(
                      t.color
                    )}`}
                  >
                    {t.name}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await fetch(`/api/admin/types/${t.id}`, {
                        method: "DELETE",
                      });
                      if (!r.ok) {
                        const d = (await r.json()) as { error?: string };
                        showBanner("err", d.error || "Cannot delete type");
                      }
                      void loadAll();
                    }}
                    className="rounded border border-rose-200 bg-rose-50 p-1 text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {/* Backlink Domains <-> Backlink Types */}
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                <Globe className="h-4 w-4 text-cyan-600" />
                Backlink Domains ↔ Types ({domainMaps.length})
              </h2>
              <div className="inline-flex rounded border border-slate-200 bg-slate-100 p-0.5 text-[10px] font-semibold">
                <button
                  type="button"
                  onClick={() => setDmBulkMode(false)}
                  className={`rounded px-1.5 py-0.5 ${!dmBulkMode ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"}`}
                >
                  Single
                </button>
                <button
                  type="button"
                  onClick={() => setDmBulkMode(true)}
                  className={`rounded px-1.5 py-0.5 ${dmBulkMode ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"}`}
                >
                  Bulk
                </button>
              </div>
            </div>
            <form onSubmit={handleSaveDomainMap} className="space-y-2">
              {dmBulkMode ? (
                <textarea
                  required
                  rows={4}
                  value={dmBulkText}
                  onChange={(e) => setDmBulkText(e.target.value)}
                  spellCheck={false}
                  placeholder={"medium.com\nquora.com | Q&A, Forum\nreddit.com | Social Bookmark, Profile"}
                  className="w-full rounded-lg border border-slate-300 p-2 font-mono text-xs"
                />
              ) : (
                <input
                  required
                  value={dmDomain}
                  onChange={(e) => setDmDomain(e.target.value)}
                  placeholder="medium.com"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              )}
              <div className="flex items-center gap-1.5">
                <div className="flex-1">
                  <MultiTypePicker
                    allowEmpty
                    placeholder="Select default type(s)..."
                    types={typesList}
                    selectedIds={dmTypeIds}
                    onChange={setDmTypeIds}
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {dmBulkMode ? "Bulk Map" : "Map"}
                </button>
              </div>
            </form>
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-xs">
              {domainMaps.map((dm) => (
                <li
                  key={dm.domain}
                  className="flex items-center justify-between gap-2 py-1.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {dm.faviconData ? (
                      <img
                        src={dm.faviconData}
                        alt=""
                        width={14}
                        height={14}
                        className="h-3.5 w-3.5 shrink-0 rounded-xs object-contain"
                      />
                    ) : (
                      <Globe className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    )}
                    <div className="min-w-0">
                      <div className="truncate font-mono text-[11px] font-medium text-slate-800">
                        {dm.domain}
                      </div>
                      {dm.siteName && (
                        <div className="truncate text-[10px] text-slate-400">
                          {dm.siteName}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <div className="w-36">
                      <MultiTypePicker
                        compact
                        allowEmpty
                        placeholder="None"
                        types={typesList}
                        selectedIds={(dm.types ?? []).map((t) => t.id)}
                        onChange={async (nextIds) => {
                          await fetch("/api/admin/domains", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              domain: dm.domain,
                              backlinkTypeIds: nextIds,
                            }),
                          });
                          void loadAll();
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch(
                          `/api/admin/domains?domain=${encodeURIComponent(dm.domain)}`,
                          { method: "DELETE" }
                        );
                        void loadAll();
                      }}
                      className="rounded border border-rose-200 bg-rose-50 p-1 text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </ModalDialog>

      {/* Transfer / Assign Project Modal */}
      <ModalDialog
        open={Boolean(transferProject)}
        onClose={() => setTransferProject(null)}
        title={`Assign / Transfer — ${transferProject?.name ?? ""}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveTransfer} className="space-y-4 text-xs">
          <div>
            <div className="mb-1.5 font-semibold text-slate-700">
              Assigned Users (select 1 or multiple; none = open to all)
            </div>
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
              {usersList.map((u) => {
                const checked = transferUserIds.includes(u.id);
                return (
                  <label
                    key={u.id}
                    className="flex cursor-pointer items-center justify-between rounded px-2 py-1 hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setTransferUserIds((prev) =>
                            e.target.checked
                              ? [...prev, u.id]
                              : prev.filter((id) => id !== u.id)
                          );
                        }}
                      />
                      <span className="font-medium text-slate-800">
                        {u.displayName}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        @{u.username}
                      </span>
                    </span>
                    <span className="text-[10px] uppercase text-slate-400">
                      {u.role}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <label className="flex items-center gap-2 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={moveBacklinks}
                onChange={(e) => setMoveBacklinks(e.target.checked)}
              />
              Also transfer existing backlinks ({transferProject?.backlinksCount ?? 0} total)
            </label>

            {moveBacklinks && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-600">
                    From User
                  </label>
                  <select
                    value={moveFromUserId}
                    onChange={(e) => setMoveFromUserId(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  >
                    <option value="all">All Users</option>
                    {usersList.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.displayName} (@{u.username})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-600">
                    To User
                  </label>
                  <select
                    required
                    value={moveToUserId}
                    onChange={(e) => setMoveToUserId(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  >
                    {usersList.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.displayName} (@{u.username})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTransferProject(null)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Apply Assignment / Transfer
            </button>
          </div>
        </form>
      </ModalDialog>

      <AdminUserOverrideModal
        user={overrideTargetUser}
        groups={groupsList}
        onClose={() => setOverrideTargetUser(null)}
        onSaved={() => void loadAll()}
        showBanner={showBanner}
      />

      {/* Reset Password Modal */}
      <ModalDialog
        open={Boolean(resetTargetUser)}
        onClose={() => setResetTargetUser(null)}
        title={`Reset Password — @${resetTargetUser?.username ?? ""}`}
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleResetPassword} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              New Password
            </label>
            <input
              type="password"
              required
              minLength={4}
              value={resetPasswordVal}
              onChange={(e) => setResetPasswordVal(e.target.value)}
              placeholder="Minimum 4 characters"
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetTargetUser(null)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Save Password
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
