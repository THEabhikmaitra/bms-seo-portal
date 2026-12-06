import { NextResponse } from "next/server";
import { asc, desc } from "drizzle-orm";
import { db } from "@/db";
import {
  backlinkLinkTypes,
  backlinkTypes,
  backlinks,
  domainBacklinkTypes,
  domainMetadata,
  projectAssignments,
  projects,
  systemSettings,
  targetLinks,
  targets,
  users,
} from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { getTodayDateString } from "@/lib/dates";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const isDownload = searchParams.get("download") === "1";

  const [
    settingsRows,
    userRows,
    projectRows,
    targetLinkRows,
    backlinkTypeRows,
    domainRows,
    domainTypeRows,
    assignmentRows,
    targetRows,
    backlinkRows,
    backlinkTypeMapRows,
  ] = await Promise.all([
    db
      .select({
        setupCompleted: systemSettings.setupCompleted,
        transportMode: systemSettings.transportMode,
        publicOrigin: systemSettings.publicOrigin,
        twoFactorPolicy: systemSettings.twoFactorPolicy,
        defaultTwoFactorMethod: systemSettings.defaultTwoFactorMethod,
        updatedAt: systemSettings.updatedAt,
      })
      .from(systemSettings),
    db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        email: users.email,
        role: users.role,
        isPrimaryAdmin: users.isPrimaryAdmin,
        isActive: users.isActive,
        twoFactorEnabled: users.twoFactorEnabled,
        twoFactorMethod: users.twoFactorMethod,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.id)),
    db
      .select({
        id: projects.id,
        name: projects.name,
        domain: projects.domain,
        siteName: projects.siteName,
        faviconUrl: projects.faviconUrl,
        isActive: projects.isActive,
        createdBy: projects.createdBy,
        createdAt: projects.createdAt,
      })
      .from(projects)
      .orderBy(asc(projects.id)),
    db.select().from(targetLinks).orderBy(asc(targetLinks.id)),
    db.select().from(backlinkTypes).orderBy(asc(backlinkTypes.id)),
    db
      .select({
        domain: domainMetadata.domain,
        backlinkTypeId: domainMetadata.backlinkTypeId,
        siteName: domainMetadata.siteName,
        faviconUrl: domainMetadata.faviconUrl,
        fetchedAt: domainMetadata.fetchedAt,
      })
      .from(domainMetadata)
      .orderBy(asc(domainMetadata.domain)),
    db.select().from(domainBacklinkTypes),
    db.select().from(projectAssignments).orderBy(asc(projectAssignments.id)),
    db.select().from(targets).orderBy(asc(targets.id)),
    db.select().from(backlinks).orderBy(desc(backlinks.publishDate), desc(backlinks.id)),
    db.select().from(backlinkLinkTypes),
  ]);

  const payload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    exportedBy: auth.user.username,
    application: {
      name: "BMS SEO Portal",
      license: "MIT",
      author: "Abhik Maitra",
      website: "https://theabhikmaitra.com",
    },
    counts: {
      users: userRows.length,
      projects: projectRows.length,
      targetLinks: targetLinkRows.length,
      backlinkTypes: backlinkTypeRows.length,
      domains: domainRows.length,
      backlinks: backlinkRows.length,
      targets: targetRows.length,
    },
    data: {
      settings: settingsRows[0] ?? null,
      users: userRows,
      projects: projectRows,
      targetLinks: targetLinkRows,
      backlinkTypes: backlinkTypeRows,
      domainMetadata: domainRows,
      domainBacklinkTypes: domainTypeRows,
      projectAssignments: assignmentRows,
      targets: targetRows,
      backlinks: backlinkRows,
      backlinkLinkTypes: backlinkTypeMapRows,
    },
  };

  const today = getTodayDateString();
  const headers: Record<string, string> = {
    "Cache-Control": "no-store",
  };
  if (isDownload) {
    headers["Content-Disposition"] = `attachment; filename="bms-backup-${today}.json"`;
  }

  return NextResponse.json(payload, { status: 200, headers });
}
