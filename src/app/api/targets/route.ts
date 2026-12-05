import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  backlinkTypes,
  projects,
  targetLinks,
  targets,
  users,
} from "@/db/schema";
import { requireAdmin, requireAuth } from "@/lib/auth";
import { computeTargetProgress } from "@/lib/targets-engine";
import { normalizeProjectDomain } from "@/lib/url";

const targetSchema = z.object({
  employeeId: z.number().int().positive().nullable().optional(),
  projectId: z.number().int().positive().nullable().optional(),
  backlinkTypeId: z.number().int().positive().nullable().optional(),
  backlinkDomain: z.string().trim().max(255).nullable().optional(),
  targetLinkId: z.number().int().positive().nullable().optional(),
  dailyTarget: z.number().int().min(1).max(100_000),
});

function parseIntOrNull(val: string | null): number | null {
  if (!val) return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(request: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const progress = await computeTargetProgress(auth.user, {
    employeeId: parseIntOrNull(searchParams.get("employeeId")),
    projectId: parseIntOrNull(searchParams.get("projectId")),
    backlinkTypeId: parseIntOrNull(searchParams.get("backlinkTypeId")),
    targetLinkId: parseIntOrNull(searchParams.get("targetLinkId")),
    domain: searchParams.get("domain"),
  });

  if (auth.user.role === "admin" && searchParams.get("list") === "true") {
    const rules = await db
      .select({
        id: targets.id,
        employeeId: targets.employeeId,
        employeeName: users.displayName,
        projectId: targets.projectId,
        projectName: projects.name,
        backlinkTypeId: targets.backlinkTypeId,
        backlinkTypeName: backlinkTypes.name,
        backlinkDomain: targets.backlinkDomain,
        targetLinkId: targets.targetLinkId,
        targetUrl: targetLinks.url,
        dailyTarget: targets.dailyTarget,
        updatedAt: targets.updatedAt,
      })
      .from(targets)
      .leftJoin(users, eq(targets.employeeId, users.id))
      .leftJoin(projects, eq(targets.projectId, projects.id))
      .leftJoin(backlinkTypes, eq(targets.backlinkTypeId, backlinkTypes.id))
      .leftJoin(targetLinks, eq(targets.targetLinkId, targetLinks.id))
      .orderBy(desc(targets.id));

    return NextResponse.json({ progress, rules });
  }

  return NextResponse.json({ progress });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = targetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid target rule", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  let domain: string | null = null;
  if (data.backlinkDomain && data.backlinkDomain.trim()) {
    try {
      domain = normalizeProjectDomain(data.backlinkDomain);
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Invalid domain" },
        { status: 400 }
      );
    }
  }

  const [created] = await db
    .insert(targets)
    .values({
      employeeId: data.employeeId ?? null,
      projectId: data.projectId ?? null,
      backlinkTypeId: data.backlinkTypeId ?? null,
      backlinkDomain: domain,
      targetLinkId: data.targetLinkId ?? null,
      dailyTarget: data.dailyTarget,
      createdBy: auth.user.id,
    })
    .returning();

  return NextResponse.json({ rule: created }, { status: 201 });
}
