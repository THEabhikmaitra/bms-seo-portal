import { z } from "zod";

const backupUserSchema = z.object({
  id: z.number().int().positive(),
  username: z.string().trim().min(1).max(64),
  displayName: z.string().trim().min(1).max(120),
  email: z.string().max(255).nullable().optional(),
  role: z.enum(["admin", "employee"]).default("employee"),
  isPrimaryAdmin: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

const backupTypeSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(1).max(80),
  color: z.string().trim().max(24).default("blue"),
  isActive: z.boolean().default(true),
});

const backupProjectSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(1).max(160),
  domain: z.string().trim().min(1).max(255),
  siteName: z.string().max(160).nullable().optional(),
  faviconUrl: z.string().max(2000).nullable().optional(),
  isActive: z.boolean().default(true),
  createdBy: z.number().int().positive().nullable().optional(),
});

const backupTargetLinkSchema = z.object({
  id: z.number().int().positive(),
  projectId: z.number().int().positive(),
  url: z.string().trim().min(1).max(2048),
  normalizedUrl: z.string().trim().min(1).max(2048),
  urlHash: z.string().trim().min(1).max(64),
  label: z.string().max(160).nullable().optional(),
  isActive: z.boolean().default(true),
  createdBy: z.number().int().positive().nullable().optional(),
});

const backupDomainSchema = z.object({
  domain: z.string().trim().min(1).max(255),
  backlinkTypeId: z.number().int().positive().nullable().optional(),
  siteName: z.string().max(160).nullable().optional(),
  faviconUrl: z.string().max(2000).nullable().optional(),
});

const backupDomainTypeSchema = z.object({
  domain: z.string().trim().min(1).max(255),
  backlinkTypeId: z.number().int().positive(),
});

const backupAssignmentSchema = z.object({
  projectId: z.number().int().positive(),
  userId: z.number().int().positive(),
  assignedBy: z.number().int().positive().nullable().optional(),
});

const backupTargetSchema = z.object({
  employeeId: z.number().int().positive().nullable().optional(),
  projectId: z.number().int().positive().nullable().optional(),
  backlinkTypeId: z.number().int().positive().nullable().optional(),
  backlinkDomain: z.string().max(255).nullable().optional(),
  targetLinkId: z.number().int().positive().nullable().optional(),
  dailyTarget: z.number().int().nonnegative(),
});

const backupBacklinkSchema = z.object({
  id: z.number().int().positive(),
  projectId: z.number().int().positive(),
  employeeId: z.number().int().positive(),
  backlinkTypeId: z.number().int().positive(),
  targetLinkId: z.number().int().positive(),
  publishedUrl: z.string().trim().min(1).max(2048),
  publishedUrlHash: z.string().trim().min(1).max(64),
  backlinkDomain: z.string().trim().min(1).max(255),
  publishDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isVisibleInReport: z.boolean().optional(),
  httpStatus: z.number().int().nullable().optional(),
  httpError: z.string().max(160).nullable().optional(),
  anchorText: z.string().max(300).nullable().optional(),
  linkRel: z.string().max(24).nullable().optional(),
  linkFound: z.boolean().nullable().optional(),
  isNoindex: z.boolean().optional(),
  isCanonicalOk: z.boolean().nullable().optional(),
  canonicalUrl: z.string().max(2048).nullable().optional(),
  isRobotsBlocked: z.boolean().optional(),
  qaStatus: z.string().max(24).optional(),
});

const backupBacklinkTypeMapSchema = z.object({
  backlinkId: z.number().int().positive(),
  backlinkTypeId: z.number().int().positive(),
});

export const backupSnapshotSchema = z.object({
  schemaVersion: z.literal(1),
  data: z.object({
    users: z.array(backupUserSchema).default([]),
    backlinkTypes: z.array(backupTypeSchema).default([]),
    projects: z.array(backupProjectSchema).default([]),
    targetLinks: z.array(backupTargetLinkSchema).default([]),
    domainMetadata: z.array(backupDomainSchema).default([]),
    domainBacklinkTypes: z.array(backupDomainTypeSchema).default([]),
    projectAssignments: z.array(backupAssignmentSchema).default([]),
    targets: z.array(backupTargetSchema).default([]),
    backlinks: z.array(backupBacklinkSchema).default([]),
    backlinkLinkTypes: z.array(backupBacklinkTypeMapSchema).default([]),
  }),
});

export type BackupSnapshot = z.infer<typeof backupSnapshotSchema>;

export const restoreRequestSchema = z.object({
  mode: z.enum(["merge", "replace"]).default("merge"),
  snapshot: backupSnapshotSchema,
});

export function mapBackupId(
  idMap: Map<number, number>,
  oldId: number | null | undefined,
  fallbackId?: number
): number | null {
  if (typeof oldId === "number") {
    const mapped = idMap.get(oldId);
    if (mapped !== undefined) return mapped;
  }
  return fallbackId ?? null;
}
