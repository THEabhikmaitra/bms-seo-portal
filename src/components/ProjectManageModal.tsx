"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Archive,
  Check,
  Globe,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { ProjectItem } from "@/lib/types";
import { ModalDialog } from "./ModalDialog";

export type ProjectLifecycleStatus = "active" | "paused" | "archived";

export function getProjectLifecycleStatus(p: {
  status?: string | null;
  isActive: boolean;
}): ProjectLifecycleStatus {
  if (p.status === "paused" || p.status === "archived" || p.status === "active") {
    return p.status;
  }
  return p.isActive ? "active" : "archived";
}

export const PROJECT_STATUS_BADGE: Record<
  ProjectLifecycleStatus,
  { label: string; cls: string }
> = {
  active: {
    label: "Active",
    cls: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  paused: {
    label: "Paused",
    cls: "border-amber-200 bg-amber-50 text-amber-800",
  },
  archived: {
    label: "Archived",
    cls: "border-slate-200 bg-slate-100 text-slate-600",
  },
};

export function ProjectManageModal({
  open,
  onClose,
  projects,
  onChanged,
  onFilterByProject,
  initialEditProjectId = null,
}: {
  open: boolean;
  onClose: () => void;
  projects: ProjectItem[];
  onChanged: () => void;
  onFilterByProject?: (projectId: string) => void;
  initialEditProjectId?: number | null;
}) {
  const [statusFilter, setStatusFilter] = useState<"all" | ProjectLifecycleStatus>("all");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Quick Add state
  const [newName, setNewName] = useState("");
  const [newDomain, setNewDomain] = useState("");
  const [newGroup, setNewGroup] = useState("");
  const [newTags, setNewTags] = useState("");
  const [creating, setCreating] = useState(false);

  // Edit state
  const [editing, setEditing] = useState<{
    id: number;
    name: string;
    domain: string;
    groupName: string;
    tags: string;
    status: ProjectLifecycleStatus;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      setEditing(null);
      setErrorMsg(null);
      return;
    }
    if (initialEditProjectId) {
      const target = projects.find((p) => p.id === initialEditProjectId);
      if (target) {
        setEditing({
          id: target.id,
          name: target.name,
          domain: target.domain,
          groupName: target.groupName || "",
          tags: (target.tags || []).join(", "),
          status: getProjectLifecycleStatus(target),
        });
      }
    }
  }, [open, initialEditProjectId, projects]);

  const counts = useMemo(() => {
    let active = 0;
    let paused = 0;
    let archived = 0;
    for (const p of projects) {
      const s = getProjectLifecycleStatus(p);
      if (s === "active") active++;
      else if (s === "paused") paused++;
      else archived++;
    }
    return { all: projects.length, active, paused, archived };
  }, [projects]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      const s = getProjectLifecycleStatus(p);
      if (statusFilter !== "all" && s !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.domain.toLowerCase().includes(q) ||
        (p.groupName || "").toLowerCase().includes(q) ||
        (p.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [projects, statusFilter, query]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newDomain.trim() || creating) return;
    setErrorMsg(null);
    setCreating(true);
    try {
      const res = await fetch("/api/admin/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim() || undefined,
          domain: newDomain.trim(),
          groupName: newGroup.trim() || null,
          tags: newTags,
          status: "active",
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to create project");
        return;
      }
      setNewName("");
      setNewDomain("");
      setNewGroup("");
      setNewTags("");
      onChanged();
    } finally {
      setCreating(false);
    }
  }

  async function patchProject(
    id: number,
    payload: Record<string, unknown>
  ): Promise<boolean> {
    setErrorMsg(null);
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to update project");
        return false;
      }
      onChanged();
      return true;
    } finally {
      setBusyId(null);
    }
  }

  async function deleteProject(p: ProjectItem) {
    if (!window.confirm(`Hard delete "${p.name}" (${p.domain}) and all its data?`)) {
      return;
    }
    setErrorMsg(null);
    setBusyId(p.id);
    try {
      const res = await fetch(`/api/admin/projects/${p.id}`, { method: "DELETE" });
      if (!res.ok) {
        setErrorMsg("Failed to delete project");
        return;
      }
      if (editing?.id === p.id) setEditing(null);
      onChanged();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      title={`Manage Backlink Projects (${projects.length})`}
    >
      <div className="space-y-3">
        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* Create Project */}
        <form
          onSubmit={handleCreate}
          className="grid grid-cols-1 gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 sm:grid-cols-12"
        >
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Project name"
            className="h-7.5 rounded border border-slate-200 bg-white px-2 text-xs sm:col-span-3"
          />
          <input
            required
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
            placeholder="domain.com"
            className="h-7.5 rounded border border-slate-200 bg-white px-2 text-xs sm:col-span-3"
          />
          <input
            value={newGroup}
            onChange={(e) => setNewGroup(e.target.value)}
            placeholder="Group"
            className="h-7.5 rounded border border-slate-200 bg-white px-2 text-xs sm:col-span-2"
          />
          <input
            value={newTags}
            onChange={(e) => setNewTags(e.target.value)}
            placeholder="Tags..."
            className="h-7.5 rounded border border-slate-200 bg-white px-2 text-xs sm:col-span-2"
          />
          <button
            type="submit"
            disabled={creating}
            className="inline-flex h-7.5 items-center justify-center gap-1 rounded bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 sm:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </button>
        </form>

        {/* Filter & Status Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
            {(
              [
                ["all", `All (${counts.all})`],
                ["active", `Active (${counts.active})`],
                ["paused", `Paused (${counts.paused})`],
                ["archived", `Archived (${counts.archived})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={`rounded-md px-2.5 py-1 ${
                  statusFilter === k
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="relative min-w-[180px]">
            <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects..."
              className="h-7.5 w-full rounded-lg border border-slate-200 bg-white pl-7 pr-2 text-xs"
            />
          </div>
        </div>

        {/* Projects List */}
        <div className="max-h-[55vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No projects match this filter
            </div>
          ) : (
            filtered.map((p) => {
              const status = getProjectLifecycleStatus(p);
              const badge = PROJECT_STATUS_BADGE[status];
              const isBusy = busyId === p.id;
              const isEditing = editing?.id === p.id;

              return (
                <div key={p.id} className="space-y-2 p-2.5 text-xs hover:bg-slate-50/70">
                  {isEditing ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const ok = await patchProject(editing.id, {
                          name: editing.name,
                          domain: editing.domain,
                          groupName: editing.groupName || null,
                          tags: editing.tags,
                          status: editing.status,
                        });
                        if (ok) setEditing(null);
                      }}
                      className="grid grid-cols-1 gap-1.5 sm:grid-cols-12"
                    >
                      <input
                        required
                        value={editing.name}
                        onChange={(e) =>
                          setEditing((cur) => (cur ? { ...cur, name: e.target.value } : cur))
                        }
                        placeholder="Project Name"
                        title="Project Name"
                        className="h-7 rounded border border-blue-400 bg-white px-2 text-xs sm:col-span-3"
                      />
                      <input
                        required
                        value={editing.domain}
                        onChange={(e) =>
                          setEditing((cur) => (cur ? { ...cur, domain: e.target.value } : cur))
                        }
                        placeholder="Project Link (domain.com)"
                        title="Project Link / Domain"
                        className="h-7 rounded border border-blue-400 bg-white px-2 text-xs sm:col-span-3"
                      />
                      <input
                        value={editing.groupName}
                        onChange={(e) =>
                          setEditing((cur) =>
                            cur ? { ...cur, groupName: e.target.value } : cur
                          )
                        }
                        placeholder="Group"
                        className="h-7 rounded border border-slate-300 bg-white px-2 text-xs sm:col-span-2"
                      />
                      <input
                        value={editing.tags}
                        onChange={(e) =>
                          setEditing((cur) => (cur ? { ...cur, tags: e.target.value } : cur))
                        }
                        placeholder="Tags..."
                        className="h-7 rounded border border-slate-300 bg-white px-2 text-xs sm:col-span-2"
                      />
                      <select
                        value={editing.status}
                        onChange={(e) =>
                          setEditing((cur) =>
                            cur
                              ? { ...cur, status: e.target.value as ProjectLifecycleStatus }
                              : cur
                          )
                        }
                        className="h-7 rounded border border-slate-300 bg-white px-1.5 text-xs sm:col-span-2"
                      >
                        <option value="active">Active</option>
                        <option value="paused">Paused</option>
                        <option value="archived">Archived</option>
                      </select>
                      <div className="flex justify-end gap-1 sm:col-span-12">
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className="inline-flex h-6.5 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600"
                        >
                          <X className="h-3 w-3" /> Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isBusy}
                          className="inline-flex h-6.5 items-center gap-1 rounded bg-blue-600 px-2.5 text-[11px] font-semibold text-white"
                        >
                          <Check className="h-3 w-3" /> Save
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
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
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (onFilterByProject) {
                                  onFilterByProject(String(p.id));
                                  onClose();
                                }
                              }}
                              className="truncate font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                            >
                              {p.name}
                            </button>
                            <span
                              className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                            <span className="font-mono">{p.domain}</span>
                            {p.groupName && (
                              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[9px] font-semibold text-blue-700">
                                {p.groupName}
                              </span>
                            )}
                            {p.tags?.map((t) => (
                              <span
                                key={t}
                                className="rounded-full border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] text-slate-600"
                              >
                                #{t}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          title="Edit project details"
                          onClick={() =>
                            setEditing({
                              id: p.id,
                              name: p.name,
                              domain: p.domain,
                              groupName: p.groupName || "",
                              tags: (p.tags || []).join(", "),
                              status,
                            })
                          }
                          className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          Edit
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          title={status === "paused" ? "Resume project" : "Pause project"}
                          onClick={() =>
                            void patchProject(p.id, {
                              status: status === "paused" ? "active" : "paused",
                            })
                          }
                          className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium ${
                            status === "paused"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                          }`}
                        >
                          {status === "paused" ? (
                            <Play className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <PauseCircle className="h-3 w-3" aria-hidden="true" />
                          )}
                          {status === "paused" ? "Resume" : "Pause"}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          title={status === "archived" ? "Restore project" : "Archive project"}
                          onClick={() =>
                            void patchProject(p.id, {
                              status: status === "archived" ? "active" : "archived",
                            })
                          }
                          className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium ${
                            status === "archived"
                              ? "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                              : "border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200"
                          }`}
                        >
                          {status === "archived" ? (
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Archive className="h-3 w-3" aria-hidden="true" />
                          )}
                          {status === "archived" ? "Restore" : "Archive"}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          title="Delete project"
                          onClick={() => void deleteProject(p)}
                          className="inline-flex h-7 items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
