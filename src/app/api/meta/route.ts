import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  backlinkTypes,
  backlinks,
  projects,
  targetLinks,
  users,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { getTodayDateString } from "@/lib/dates";
import { ensureHttpWorkerStarted } from "@/lib/http-checker";

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  ensureHttpWorkerStarted();

  const [projectRows, typeRows, targetRows, employeeRows, domainRows] =
    await Promise.all([
      db
        .select({
          id: projects.id,
          name: projects.name,
          domain: projects.domain,
          isActive: projects.isActive,
        })
        .from(projects)
        .where(eq(projects.isActive, true))
        .orderBy(asc(projects.name)),
      db
        .select({
          id: backlinkTypes.id,
          name: backlinkTypes.name,
          color: backlinkTypes.color,
          isActive: backlinkTypes.isActive,
        })
        .from(backlinkTypes)
        .where(eq(backlinkTypes.isActive, true))
        .orderBy(asc(backlinkTypes.name)),
      db
        .select({
          id: targetLinks.id,
          projectId: targetLinks.projectId,
          url: targetLinks.url,
          label: targetLinks.label,
        })
        .from(targetLinks)
        .where(eq(targetLinks.isActive, true))
        .orderBy(asc(targetLinks.url)),
      auth.user.role === "admin"
        ? db
            .select({
              id: users.id,
              username: users.username,
              displayName: users.displayName,
              role: users.role,
              isActive: users.isActive,
            })
            .from(users)
            .orderBy(asc(users.displayName))
        : Promise.resolve([
            {
              id: auth.user.id,
              username: auth.user.username,
              displayName: auth.user.displayName,
              role: auth.user.role,
              isActive: true,
            },
          ]),
      db
        .selectDistinct({ domain: backlinks.backlinkDomain })
        .from(backlinks)
        .where(
          auth.user.role === "employee"
            ? eq(backlinks.employeeId, auth.user.id)
            : undefined
        )
        .orderBy(asc(backlinks.backlinkDomain))
        .limit(500),
    ]);

  return NextResponse.json({
    today: getTodayDateString(),
    projects: projectRows,
    backlinkTypes: typeRows,
    targetLinks: targetRows,
    employees: employeeRows,
    domains: domainRows.map((d) => d.domain),
  });
}
