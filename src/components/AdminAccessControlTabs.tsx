"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  KeyRound,
  Layers,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
} from "lucide-react";
import type { EmployeePermissions, RankingScope } from "@/lib/rbac";
import { ADMIN_ROLE_PRESETS } from "@/lib/agency-workflows";

export interface PermissionGroupRow extends EmployeePermissions {
  id: number;
  name: string;
  description: string | null;
  memberCount?: number;
}

export interface DataAuditLogRow {
  id: number;
  userId: number | null;
  username: string;
  eventType: string;
  detail: string | null;
  ipAddress: string;
  createdAt: string;
}

export interface GroupMemberCandidate {
  id: number;
  username: string;
  displayName: string;
  role: "admin" | "employee";
  groupId?: number | null;
  permissionOverrides?: Partial<EmployeePermissions> | null;
  sessionVersion?: number;
}

type BoolPermKey = keyof Pick<
  EmployeePermissions,
  | "canExport"
  | "canBulkCopy"
  | "canCopyRow"
  | "canBulkImport"
  | "strictProjectIsolation"
  | "scopeDomainHints"
  | "maskUrls"
  | "watermarkEnabled"
  | "disablePrint"
  | "bindSessionToIp"
  | "autoRevokeOnScrape"
  | "canViewManage"
  | "canViewBacklinks"
  | "canViewContent"
  | "canViewProjectSecrets"
  | "canViewOutreach"
  | "canViewAgent"
  | "canViewExchange"
  | "canViewMarket"
  | "canViewAccount"
>;

interface PolicySubPoint {
  key: BoolPermKey;
  label: string;
  hint: string;
}

interface PolicyModuleNode {
  id: string;
  title: string;
  subtitle: string;
  masterKey?: BoolPermKey;
  subPoints: PolicySubPoint[];
}

const POLICY_HIERARCHY: PolicyModuleNode[] = [
  {
    id: "backlinks",
    title: "Backlinks Module",
    subtitle: "Workspace, URL submission, exports, copy & leaderboard",
    masterKey: "canViewBacklinks",
    subPoints: [
      { key: "canBulkImport", label: "Bulk Import", hint: "Bulk paste modal access" },
      { key: "canCopyRow", label: "Single Row Copy", hint: "Per-row copy icon button" },
      { key: "canBulkCopy", label: "Bulk Copy Rows & URLs", hint: "Selection bulk copy toolbar" },
      { key: "canExport", label: "Export (CSV / XLSX / PDF)", hint: "Allows /api/export & rankings export" },
      { key: "maskUrls", label: "Mask URLs (Reveal Quota)", hint: "Hide full published URL until clicked" },
    ],
  },
  {
    id: "manage",
    title: "Manage (Projects, Teams & Rankings)",
    subtitle: "Project roster, visibility scope & client secrets",
    masterKey: "canViewManage",
    subPoints: [
      { key: "strictProjectIsolation", label: "Strict Project Isolation", hint: "Hide unassigned projects" },
      { key: "scopeDomainHints", label: "Scope Domain Hints", hint: "Only show own domains in /api/meta" },
      { key: "canViewProjectSecrets", label: "View CMS Logins & Client Email", hint: "Reveal stored project secrets" },
    ],
  },
  {
    id: "content",
    title: "Content Module",
    subtitle: "Editorial briefs, drafts & live HTML QA",
    masterKey: "canViewContent",
    subPoints: [],
  },
  {
    id: "growth",
    title: "Outreach, Agent, Exchange, Market & Account",
    subtitle: "Additional portal workspaces & account tabs",
    subPoints: [
      { key: "canViewOutreach", label: "Outreach", hint: "AI + HITL email backlink acquisition" },
      { key: "canViewAgent", label: "Agent", hint: "Automated API/MCP/Browser workers" },
      { key: "canViewExchange", label: "Exchange", hint: "B2B reciprocal backlink exchange" },
      { key: "canViewMarket", label: "Market", hint: "Backlink marketplace & listings" },
      { key: "canViewAccount", label: "Account", hint: "Workspace account, seats & billing" },
    ],
  },
  {
    id: "security",
    title: "Security & Anti-Scraping Guard",
    subtitle: "Session IP lock, print block, screen watermark & rate protection",
    subPoints: [
      { key: "watermarkEnabled", label: "Screen Watermark & No-Select", hint: "Diagonal @user watermark + select-none" },
      { key: "disablePrint", label: "Block Print / Save PDF", hint: "Hide workspace when printing" },
      { key: "bindSessionToIp", label: "Lock Cookie to Login IP", hint: "Reject copied session on other IP" },
      { key: "autoRevokeOnScrape", label: "Auto-Logout on Scrape Burst", hint: "Revoke JWT on 429 threshold" },
    ],
  },
];

const DEFAULT_FORM: Omit<PermissionGroupRow, "id" | "memberCount"> = {
  name: "",
  description: "",
  canExport: false,
  canBulkCopy: false,
  canCopyRow: false,
  canBulkImport: true,
  rankingScope: "self_only",
  strictProjectIsolation: false,
  scopeDomainHints: true,
  maskUrls: false,
  maxPageSize: 50,
  historyDaysLimit: 30,
  readRateLimitPerMin: 30,
  revealQuotaPerMin: 15,
  watermarkEnabled: false,
  disablePrint: true,
  bindSessionToIp: false,
  allowedCidrs: "",
  autoRevokeOnScrape: false,
  canViewManage: true,
  canViewBacklinks: true,
  canViewContent: true,
  canViewProjectSecrets: false,
  canViewOutreach: false,
  canViewAgent: false,
  canViewExchange: false,
  canViewMarket: false,
  canViewAccount: true,
};

export function AdminGroupsTab({
  groups,
  users,
  onChanged,
  showBanner,
}: {
  groups: PermissionGroupRow[];
  users: GroupMemberCandidate[];
  onChanged: () => void;
  showBanner: (type: "ok" | "err", text: string) => void;
}) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [assignUserIds, setAssignUserIds] = useState<number[]>([]);
  const [expandedNodes, setExpandedNodes] = useState<string[]>([
    "backlinks",
    "manage",
    "growth",
    "security",
  ]);
  const [saving, setSaving] = useState(false);

  const employees = users.filter((u) => u.role === "employee");

  function toggleNodeExpanded(id: string) {
    setExpandedNodes((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function loadForEdit(g: PermissionGroupRow) {
    setEditingId(g.id);
    setForm({
      name: g.name,
      description: g.description || "",
      canExport: g.canExport,
      canBulkCopy: g.canBulkCopy,
      canCopyRow: g.canCopyRow,
      canBulkImport: g.canBulkImport,
      rankingScope: g.rankingScope,
      strictProjectIsolation: g.strictProjectIsolation,
      scopeDomainHints: g.scopeDomainHints,
      maskUrls: g.maskUrls,
      maxPageSize: g.maxPageSize,
      historyDaysLimit: g.historyDaysLimit,
      readRateLimitPerMin: g.readRateLimitPerMin,
      revealQuotaPerMin: g.revealQuotaPerMin,
      watermarkEnabled: g.watermarkEnabled,
      disablePrint: g.disablePrint,
      bindSessionToIp: g.bindSessionToIp,
      allowedCidrs: g.allowedCidrs || "",
      autoRevokeOnScrape: g.autoRevokeOnScrape,
      canViewManage: g.canViewManage ?? true,
      canViewBacklinks: g.canViewBacklinks ?? true,
      canViewContent: g.canViewContent ?? true,
      canViewProjectSecrets: g.canViewProjectSecrets ?? false,
      canViewOutreach: g.canViewOutreach ?? false,
      canViewAgent: g.canViewAgent ?? false,
      canViewExchange: g.canViewExchange ?? false,
      canViewMarket: g.canViewMarket ?? false,
      canViewAccount: g.canViewAccount ?? true,
    });
    setAssignUserIds(employees.filter((u) => u.groupId === g.id).map((u) => u.id));
  }

  function resetForm() {
    setEditingId(null);
    setForm(DEFAULT_FORM);
    setAssignUserIds([]);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editingId ? `/api/admin/groups/${editingId}` : "/api/admin/groups";
      const method = editingId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          allowedCidrs: form.allowedCidrs?.trim() || null,
          assignUserIds,
        }),
      });
      const d = (await res.json()) as { error?: string };
      if (!res.ok) {
        showBanner("err", d.error || "Failed to save permission group");
        return;
      }
      showBanner("ok", editingId ? "Permission group updated" : "Permission group created");
      resetForm();
      onChanged();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(g: PermissionGroupRow) {
    if (!window.confirm(`Delete permission group "${g.name}"?`)) return;
    const res = await fetch(`/api/admin/groups/${g.id}`, { method: "DELETE" });
    if (!res.ok) {
      showBanner("err", "Failed to delete group");
      return;
    }
    showBanner("ok", `Deleted group ${g.name}`);
    if (editingId === g.id) resetForm();
    onChanged();
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      <form
        onSubmit={handleSave}
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-2"
      >
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
            <Sliders className="h-3.5 w-3.5 text-indigo-600" />
            {editingId ? `Edit Group #${editingId}` : "Create Permission Group"}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            1-Click Preset:
          </span>
          {ADMIN_ROLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={preset.description}
              onClick={() =>
                setForm((prev) => ({
                  ...prev,
                  ...preset.policy,
                  name: prev.name || preset.label,
                  description: prev.description || preset.description,
                }))
              }
              className="rounded-md border border-indigo-200 bg-indigo-50/70 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2">
          <input
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Group name (e.g. Outreach Interns)"
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <input
            value={form.description || ""}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Description (optional)"
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
        </div>

        {/* Hierarchical Module + Sub-Points Policy Tree */}
        <div className="space-y-2">
          {POLICY_HIERARCHY.map((node) => {
            const masterEnabled = node.masterKey ? Boolean(form[node.masterKey]) : true;
            const expanded = expandedNodes.includes(node.id);
            const hasChildren = node.subPoints.length > 0 || node.id === "backlinks" || node.id === "security";

            return (
              <div
                key={node.id}
                className={`rounded-xl border transition ${
                  node.masterKey && !masterEnabled
                    ? "border-slate-200 bg-slate-50/50"
                    : "border-slate-200 bg-white"
                }`}
              >
                {/* Module Parent Header */}
                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {hasChildren ? (
                      <button
                        type="button"
                        onClick={() => toggleNodeExpanded(node.id)}
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        aria-label={expanded ? `Collapse ${node.title}` : `Expand ${node.title}`}
                      >
                        {expanded ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </button>
                    ) : (
                      <span className="w-4" />
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-slate-900">
                        {node.title}
                      </div>
                      <div className="truncate text-[10px] text-slate-500">
                        {node.subtitle}
                      </div>
                    </div>
                  </div>

                  {node.masterKey ? (
                    <label className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                      <input
                        type="checkbox"
                        checked={masterEnabled}
                        onChange={(e) =>
                          setForm({ ...form, [node.masterKey!]: e.target.checked })
                        }
                      />
                      <span>{masterEnabled ? "Module ON" : "Module OFF"}</span>
                    </label>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {node.subPoints.filter((s) => Boolean(form[s.key])).length}/{node.subPoints.length}
                    </span>
                  )}
                </div>

                {/* Indented Sub-Points */}
                {expanded && hasChildren && (
                  <div
                    className={`mx-3 mb-2.5 ml-5 space-y-2 border-l-2 pl-3 ${
                      node.masterKey && !masterEnabled
                        ? "border-slate-200 opacity-50"
                        : "border-indigo-200"
                    }`}
                  >
                    {node.subPoints.length > 0 && (
                      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                        {node.subPoints.map((sp) => (
                          <label
                            key={sp.key}
                            title={sp.hint}
                            className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <input
                              type="checkbox"
                              disabled={Boolean(node.masterKey && !masterEnabled)}
                              checked={Boolean(form[sp.key])}
                              onChange={(e) =>
                                setForm({ ...form, [sp.key]: e.target.checked })
                              }
                            />
                            <span className="truncate">{sp.label}</span>
                          </label>
                        ))}
                      </div>
                    )}

                    {/* Backlinks numerical & scope sub-points */}
                    {node.id === "backlinks" && (
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                        <div>
                          <label className="mb-0.5 block text-[9px] font-semibold uppercase text-slate-500">
                            Ranking View
                          </label>
                          <select
                            disabled={!masterEnabled}
                            value={form.rankingScope}
                            onChange={(e) =>
                              setForm({ ...form, rankingScope: e.target.value as RankingScope })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                          >
                            <option value="off">Off (403)</option>
                            <option value="self_only">Self Only</option>
                            <option value="full">Full Team</option>
                          </select>
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[9px] font-semibold uppercase text-slate-500">
                            Max Rows/Pg
                          </label>
                          <select
                            disabled={!masterEnabled}
                            value={form.maxPageSize}
                            onChange={(e) =>
                              setForm({ ...form, maxPageSize: Number(e.target.value) })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                          >
                            {[25, 50, 100, 200, 500, 1000].map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[9px] font-semibold uppercase text-slate-500">
                            History Days
                          </label>
                          <input
                            type="number"
                            disabled={!masterEnabled}
                            min={0}
                            max={3650}
                            value={form.historyDaysLimit}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                historyDaysLimit: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full rounded border border-slate-300 px-1.5 py-1 text-[11px]"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[9px] font-semibold uppercase text-slate-500">
                            Reveals/Min
                          </label>
                          <input
                            type="number"
                            disabled={!masterEnabled}
                            min={1}
                            max={500}
                            value={form.revealQuotaPerMin}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                revealQuotaPerMin: Number(e.target.value) || 15,
                              })
                            }
                            className="w-full rounded border border-slate-300 px-1.5 py-1 text-[11px]"
                          />
                        </div>
                      </div>
                    )}

                    {/* Security rate & CIDR sub-points */}
                    {node.id === "security" && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label className="mb-0.5 block text-[9px] font-semibold uppercase text-slate-500">
                            Reads / Min (0=Unlim)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            value={form.readRateLimitPerMin}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                readRateLimitPerMin: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full rounded border border-slate-300 px-2 py-1 text-[11px]"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[9px] font-semibold uppercase text-slate-500">
                            Allowed CIDRs
                          </label>
                          <input
                            value={form.allowedCidrs || ""}
                            onChange={(e) => setForm({ ...form, allowedCidrs: e.target.value })}
                            placeholder="192.168.1.0/24"
                            className="w-full rounded border border-slate-300 px-2 py-1 font-mono text-[11px]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {employees.length > 0 && (
          <div className="space-y-1">
            <div className="text-[10px] font-semibold uppercase text-slate-500">
              Assign Employees ({assignUserIds.length})
            </div>
            <div className="grid max-h-28 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-200 p-1.5">
              {employees.map((emp) => (
                <label
                  key={emp.id}
                  className="flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    checked={assignUserIds.includes(emp.id)}
                    onChange={(e) => {
                      setAssignUserIds((prev) =>
                        e.target.checked
                          ? [...prev, emp.id]
                          : prev.filter((id) => id !== emp.id)
                      );
                    }}
                  />
                  <span className="truncate">{emp.displayName}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          {editingId ? "Update Group Policy" : "Create Group Policy"}
        </button>
      </form>

      <div className="space-y-2.5 lg:col-span-3">
        {groups.map((g) => (
          <div
            key={g.id}
            className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-indigo-600" />
                  <h4 className="text-sm font-bold text-slate-900">{g.name}</h4>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    {g.memberCount ?? 0} assigned
                  </span>
                </div>
                {g.description && (
                  <p className="mt-0.5 text-xs text-slate-500">{g.description}</p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => loadForEdit(g)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Edit Policy
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(g)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                  title="Delete group"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1 text-[10px] font-semibold">
              <span className={`rounded-full border px-2 py-0.5 ${g.canViewBacklinks ?? true ? "border-blue-200 bg-blue-50 text-blue-700" : "border-rose-200 bg-rose-50 text-rose-700"}`}>
                Backlinks: {g.canViewBacklinks ?? true ? "ON" : "OFF"}
              </span>
              <span className={`rounded-full border px-2 py-0.5 ${g.canViewManage ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 bg-slate-100 text-slate-500"}`}>
                Manage: {g.canViewManage ? "ON" : "OFF"}
              </span>
              <span className={`rounded-full border px-2 py-0.5 ${g.canViewContent ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 bg-slate-100 text-slate-500"}`}>
                Content: {g.canViewContent ? "ON" : "OFF"}
              </span>
              <span className={`rounded-full border px-2 py-0.5 ${g.canExport ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-rose-200 bg-rose-50 text-rose-700"}`}>
                Export: {g.canExport ? "ON" : "BLOCKED"}
              </span>
              <span className={`rounded-full border px-2 py-0.5 ${g.canBulkCopy ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-100 text-slate-600"}`}>
                BulkCopy: {g.canBulkCopy ? "ON" : "OFF"}
              </span>
              <span className={`rounded-full border px-2 py-0.5 ${g.maskUrls ? "border-indigo-200 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-slate-100 text-slate-600"}`}>
                MaskURLs: {g.maskUrls ? `ON (${g.revealQuotaPerMin}/m)` : "OFF"}
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700">
                PageCap: {g.maxPageSize}
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700">
                History: {g.historyDaysLimit === 0 ? "All" : `${g.historyDaysLimit}d`}
              </span>
              {g.strictProjectIsolation && (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-800">
                  Assigned Projects Only
                </span>
              )}
              {g.allowedCidrs && (
                <span className="rounded-full border border-slate-300 bg-white px-2 py-0.5 font-mono text-slate-700">
                  CIDR: {g.allowedCidrs}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminDlpLogsTab({
  logs,
  eventFilter,
  onChangeFilter,
  onRefresh,
}: {
  logs: DataAuditLogRow[];
  eventFilter: string;
  onChangeFilter: (v: string) => void;
  onRefresh: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <select
          value={eventFilter}
          onChange={(e) => onChangeFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="all">All DLP Security Events</option>
          <option value="export_blocked">Export Blocked (403)</option>
          <option value="export_allowed">Export Allowed</option>
          <option value="scrape_throttle">Scrape Throttle (429)</option>
          <option value="session_revoked">Session Revoked</option>
          <option value="ip_blocked">IP / CIDR Blocked</option>
          <option value="url_reveal">URL Reveal</option>
          <option value="page_cap_clamped">Page Cap Clamped</option>
        </select>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs hover:bg-slate-50"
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
              <th className="px-3 py-2.5">Event</th>
              <th className="px-3 py-2.5">Detail</th>
              <th className="px-3 py-2.5">IP Address</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                  No DLP security events recorded yet.
                </td>
              </tr>
            ) : (
              logs.map((l) => {
                const isAlert =
                  l.eventType.includes("blocked") ||
                  l.eventType.includes("throttle") ||
                  l.eventType === "session_revoked";
                return (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums text-slate-600">
                      {new Date(l.createdAt).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 font-mono font-medium">@{l.username}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          isAlert
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-slate-200 bg-slate-100 text-slate-700"
                        }`}
                      >
                        {isAlert ? (
                          <ShieldAlert className="h-3 w-3" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        )}
                        {l.eventType}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-700">{l.detail || "—"}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                      {l.ipAddress}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminUserOverrideModal({
  user,
  groups,
  onClose,
  onSaved,
  showBanner,
}: {
  user: GroupMemberCandidate | null;
  groups: PermissionGroupRow[];
  onClose: () => void;
  onSaved: () => void;
  showBanner: (type: "ok" | "err", text: string) => void;
}) {
  const [groupId, setGroupId] = useState<string>(
    user?.groupId ? String(user.groupId) : ""
  );
  const [overrides, setOverrides] = useState<Record<string, unknown>>(
    (user?.permissionOverrides as Record<string, unknown>) || {}
  );
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (user) {
      setGroupId(user.groupId ? String(user.groupId) : "");
      setOverrides((user.permissionOverrides as Record<string, unknown>) || {});
    }
  }, [user]);

  if (!user) return null;

  function setTriBool(key: string, val: string) {
    setOverrides((prev) => {
      const next = { ...prev };
      if (val === "inherit") delete next[key];
      else next[key] = val === "true";
      return next;
    });
  }

  function renderTriSelect(key: BoolPermKey, label: string) {
    const cur = overrides[key];
    const val = cur === undefined || cur === null ? "inherit" : cur ? "true" : "false";
    return (
      <div key={key} className="rounded-lg border border-slate-200 p-2">
        <div className="mb-1 text-[11px] font-semibold text-slate-700">{label}</div>
        <select
          value={val}
          onChange={(e) => setTriBool(key, e.target.value)}
          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
        >
          <option value="inherit">Inherit from Group</option>
          <option value="true">Force Allow (ON)</option>
          <option value="false">Force Block (OFF)</option>
        </select>
      </div>
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: groupId ? Number(groupId) : null,
          permissionOverrides: Object.keys(overrides).length > 0 ? overrides : null,
        }),
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        showBanner("err", d.error || "Failed to save user overrides");
        return;
      }
      showBanner("ok", `Updated access controls for @${user.username}`);
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleForceLogout() {
    if (!user) return;
    const res = await fetch(`/api/admin/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revokeSessions: true }),
    });
    if (!res.ok) {
      showBanner("err", "Failed to revoke sessions");
      return;
    }
    showBanner("ok", `Revoked all active sessions for @${user.username}`);
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3">
      <form
        onSubmit={handleSave}
        className="max-h-[90vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-indigo-600" />
              Access Policy — @{user.username}
            </h3>
            <p className="text-[11px] text-slate-500">
              Assign a Permission Group and optional hierarchical module overrides.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleForceLogout()}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
          >
            <LogOut className="h-3 w-3" />
            Force Logout
          </button>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
            Permission Group
          </label>
          <select
            value={groupId}
            onChange={(e) => setGroupId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">Default System Group</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          {POLICY_HIERARCHY.map((node) => (
            <div key={node.id} className="space-y-2 rounded-xl border border-slate-200 p-2.5">
              <div className="text-xs font-bold text-slate-900">{node.title}</div>
              {node.masterKey && renderTriSelect(node.masterKey, `Entire ${node.title}`)}
              {node.subPoints.length > 0 && (
                <div className="ml-3 grid grid-cols-1 gap-1.5 border-l-2 border-indigo-200 pl-3 sm:grid-cols-2">
                  {node.subPoints.map((sp) => renderTriSelect(sp.key, sp.label))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">
              Override History Days (blank = inherit)
            </label>
            <input
              type="number"
              min={0}
              max={3650}
              value={
                typeof overrides.historyDaysLimit === "number"
                  ? overrides.historyDaysLimit
                  : ""
              }
              onChange={(e) =>
                setOverrides((prev) => {
                  const next = { ...prev };
                  if (e.target.value === "") delete next.historyDaysLimit;
                  else next.historyDaysLimit = Math.max(0, Number(e.target.value));
                  return next;
                })
              }
              placeholder="Inherit"
              className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">
              Override Allowed CIDRs
            </label>
            <input
              value={
                typeof overrides.allowedCidrs === "string" ? overrides.allowedCidrs : ""
              }
              onChange={(e) =>
                setOverrides((prev) => {
                  const next = { ...prev };
                  if (!e.target.value.trim()) delete next.allowedCidrs;
                  else next.allowedCidrs = e.target.value;
                  return next;
                })
              }
              placeholder="Inherit or 192.168.1.0/24"
              className="w-full rounded-lg border border-slate-300 px-2 py-1 font-mono text-[11px]"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-2">
          <button
            type="button"
            onClick={() => setOverrides({})}
            className="mr-auto text-[11px] font-medium text-slate-500 hover:text-slate-800"
          >
            <KeyRound className="mr-1 inline h-3 w-3" />
            Clear Overrides
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save Access Controls
          </button>
        </div>
      </form>
    </div>
  );
}
