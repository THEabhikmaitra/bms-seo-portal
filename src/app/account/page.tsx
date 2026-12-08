import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  backlinks,
  permissionGroups,
  projects,
  systemSettings,
  users,
} from "@/db/schema";
import { requireModuleSession } from "@/lib/module-guard";
import { AccountWorkspace } from "@/components/AccountWorkspace";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const user = await requireModuleSession("canViewAccount");

  const [
    [userStats],
    [groupStats],
    [projectStats],
    [backlinkStats],
    [settings],
  ] = await Promise.all([
    db
      .select({
        totalUsers: sql<number>`COUNT(*)::int`,
        activeUsers: sql<number>`COUNT(*) FILTER (WHERE ${users.isActive})::int`,
        adminUsers: sql<number>`COUNT(*) FILTER (WHERE ${users.role} = 'admin')::int`,
        employeeUsers: sql<number>`COUNT(*) FILTER (WHERE ${users.role} = 'employee')::int`,
        twoFactorUsers: sql<number>`COUNT(*) FILTER (WHERE ${users.twoFactorEnabled})::int`,
      })
      .from(users),
    db
      .select({ cnt: sql<number>`COUNT(*)::int` })
      .from(permissionGroups),
    db
      .select({ cnt: sql<number>`COUNT(*)::int` })
      .from(projects)
      .where(eq(projects.isActive, true)),
    db
      .select({ cnt: sql<number>`COUNT(*)::int` })
      .from(backlinks),
    db
      .select({
        transportMode: systemSettings.transportMode,
        publicOrigin: systemSettings.publicOrigin,
        twoFactorPolicy: systemSettings.twoFactorPolicy,
        smtpHost: systemSettings.smtpHost,
      })
      .from(systemSettings)
      .where(eq(systemSettings.id, 1))
      .limit(1),
  ]);

  return (
    <AccountWorkspace
      user={user}
      telemetry={{
        totalUsers: userStats?.totalUsers ?? 0,
        activeUsers: userStats?.activeUsers ?? 0,
        adminUsers: userStats?.adminUsers ?? 0,
        employeeUsers: userStats?.employeeUsers ?? 0,
        twoFactorUsers: userStats?.twoFactorUsers ?? 0,
        groupsCount: groupStats?.cnt ?? 0,
        projectsCount: projectStats?.cnt ?? 0,
        backlinksCount: backlinkStats?.cnt ?? 0,
        transportMode: settings?.transportMode ?? "http",
        publicOrigin: settings?.publicOrigin ?? null,
        twoFactorPolicy: settings?.twoFactorPolicy ?? "off",
        smtpConfigured: Boolean(settings?.smtpHost),
      }}
    />
  );
}
