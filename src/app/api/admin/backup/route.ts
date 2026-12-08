import crypto from "node:crypto";
import zlib from "node:zlib";
import { NextResponse } from "next/server";
import { and, asc, desc, eq } from "drizzle-orm";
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
import { ensureSeeded, resetSeededCache } from "@/db/seed";
import { requireAdmin } from "@/lib/auth";
import { mapBackupId, restoreRequestSchema } from "@/lib/backup";
import { getTodayDateString } from "@/lib/dates";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { decodeMsgpack, encodeMsgpack } from "@/lib/wire";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`admin-backup-get:${auth.user.id}`, 20, 5 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl);
  }

  const { searchParams } = new URL(request.url);
  const isDownload = searchParams.get("download") === "1";
  const format = (searchParams.get("format") || "json").toLowerCase();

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
  if (format === "bmsbak" || format === "msgpack") {
    const packed = encodeMsgpack(payload);
    const compressed = zlib.gzipSync(Buffer.from(packed));
    headers["Content-Type"] = "application/octet-stream";
    headers["X-Wire-Format"] = "msgpack+gzip";
    if (isDownload) {
      headers["Content-Disposition"] = `attachment; filename="bms-backup-${today}.bmsbak"`;
    }
    return new NextResponse(compressed, { status: 200, headers });
  }
  if (isDownload) {
    headers["Content-Disposition"] = `attachment; filename="bms-backup-${today}.json"`;
  }

  return NextResponse.json(payload, { status: 200, headers });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  if (!auth.user.isPrimaryAdmin) {
    return NextResponse.json(
      { error: "Forbidden: only the Primary Admin can restore backup snapshots." },
      { status: 403 }
    );
  }

  const rl = consumeRateLimit(`admin-backup-post:${auth.user.id}`, 10, 5 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl);
  }

  let body: unknown;
  try {
    let rawBuf = Buffer.from(await request.arrayBuffer());
    if (rawBuf.length >= 2 && rawBuf[0] === 0x1f && rawBuf[1] === 0x8b) {
      rawBuf = zlib.gunzipSync(rawBuf);
    }
    const firstNonWs = rawBuf.find((b) => b !== 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d);
    if (firstNonWs === 0x7b || firstNonWs === 0x5b) {
      body = JSON.parse(rawBuf.toString("utf8"));
    } else {
      body = decodeMsgpack(new Uint8Array(rawBuf));
    }
  } catch {
    return NextResponse.json({ error: "Invalid backup payload" }, { status: 400 });
  }

  const parsed = restoreRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid snapshot format", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { mode, snapshot } = parsed.data;
  const { data } = snapshot;

  const summary = await db.transaction(async (tx) => {
    if (mode === "replace") {
      await tx.delete(backlinkLinkTypes);
      await tx.delete(backlinks);
      await tx.delete(targets);
      await tx.delete(targetLinks);
      await tx.delete(projectAssignments);
      await tx.delete(domainBacklinkTypes);
      await tx.delete(domainMetadata);
      await tx.delete(projects);
      await tx.delete(backlinkTypes);
    }

    const userIdMap = new Map<number, number>();
    const existingUsers = await tx
      .select({ id: users.id, username: users.username })
      .from(users);
    const byUsername = new Map(
      existingUsers.map((u) => [u.username.toLowerCase(), u.id])
    );

    for (const u of data.users) {
      const normalizedUsername = u.username.toLowerCase();
      const existingId = byUsername.get(normalizedUsername);
      if (existingId) {
        userIdMap.set(u.id, existingId);
        continue;
      }
      // Inserted placeholder accounts remain disabled until an Admin sets a password
      const disabledHash = `!RESTORED_LOCKED:${crypto.randomBytes(24).toString("hex")}`;
      const [inserted] = await tx
        .insert(users)
        .values({
          username: normalizedUsername,
          displayName: u.displayName,
          email: u.email || null,
          passwordHash: disabledHash,
          role: u.role === "admin" ? "admin" : "employee",
          isPrimaryAdmin: false,
          isActive: false,
        })
        .onConflictDoNothing({ target: users.username })
        .returning({ id: users.id });
      if (inserted) {
        byUsername.set(normalizedUsername, inserted.id);
        userIdMap.set(u.id, inserted.id);
      }
    }

    const typeIdMap = new Map<number, number>();
    const existingTypes = await tx
      .select({ id: backlinkTypes.id, name: backlinkTypes.name })
      .from(backlinkTypes);
    const byTypeName = new Map(existingTypes.map((t) => [t.name.toLowerCase(), t.id]));

    let importedTypes = 0;
    for (const bt of data.backlinkTypes) {
      const existingId = byTypeName.get(bt.name.toLowerCase());
      if (existingId) {
        typeIdMap.set(bt.id, existingId);
        continue;
      }
      const [inserted] = await tx
        .insert(backlinkTypes)
        .values({
          name: bt.name,
          color: bt.color || "blue",
          isActive: bt.isActive,
        })
        .onConflictDoNothing({ target: backlinkTypes.name })
        .returning({ id: backlinkTypes.id });
      if (inserted) {
        byTypeName.set(bt.name.toLowerCase(), inserted.id);
        typeIdMap.set(bt.id, inserted.id);
        importedTypes += 1;
      }
    }

    const projectIdMap = new Map<number, number>();
    const existingProjects = await tx
      .select({ id: projects.id, domain: projects.domain })
      .from(projects);
    const byDomain = new Map(
      existingProjects.map((p) => [p.domain.toLowerCase(), p.id])
    );

    let importedProjects = 0;
    for (const p of data.projects) {
      const key = p.domain.toLowerCase();
      const existingId = byDomain.get(key);
      if (existingId) {
        projectIdMap.set(p.id, existingId);
        continue;
      }
      const [inserted] = await tx
        .insert(projects)
        .values({
          name: p.name,
          domain: key,
          siteName: p.siteName || null,
          faviconUrl: p.faviconUrl || null,
          isActive: p.isActive,
          createdBy: mapBackupId(userIdMap, p.createdBy, auth.user.id),
        })
        .onConflictDoNothing({ target: projects.domain })
        .returning({ id: projects.id });
      if (inserted) {
        byDomain.set(key, inserted.id);
        projectIdMap.set(p.id, inserted.id);
        importedProjects += 1;
      }
    }

    const targetLinkIdMap = new Map<number, number>();
    let importedTargetLinks = 0;
    for (const tl of data.targetLinks) {
      const realProjectId = projectIdMap.get(tl.projectId);
      if (!realProjectId) continue;

      const [existing] = await tx
        .select({ id: targetLinks.id })
        .from(targetLinks)
        .where(
          and(
            eq(targetLinks.projectId, realProjectId),
            eq(targetLinks.urlHash, tl.urlHash)
          )
        )
        .limit(1);

      if (existing) {
        targetLinkIdMap.set(tl.id, existing.id);
        continue;
      }

      const [inserted] = await tx
        .insert(targetLinks)
        .values({
          projectId: realProjectId,
          url: tl.url,
          normalizedUrl: tl.normalizedUrl,
          urlHash: tl.urlHash,
          label: tl.label || null,
          isActive: tl.isActive,
          createdBy: mapBackupId(userIdMap, tl.createdBy, auth.user.id),
        })
        .onConflictDoNothing({
          target: [targetLinks.projectId, targetLinks.urlHash],
        })
        .returning({ id: targetLinks.id });

      if (inserted) {
        targetLinkIdMap.set(tl.id, inserted.id);
        importedTargetLinks += 1;
      }
    }

    for (const dm of data.domainMetadata) {
      await tx
        .insert(domainMetadata)
        .values({
          domain: dm.domain.toLowerCase(),
          backlinkTypeId: mapBackupId(typeIdMap, dm.backlinkTypeId),
          siteName: dm.siteName || null,
          faviconUrl: dm.faviconUrl || null,
        })
        .onConflictDoNothing({ target: domainMetadata.domain });
    }

    for (const dbt of data.domainBacklinkTypes) {
      const realTypeId = typeIdMap.get(dbt.backlinkTypeId);
      if (!realTypeId) continue;
      await tx
        .insert(domainBacklinkTypes)
        .values({
          domain: dbt.domain.toLowerCase(),
          backlinkTypeId: realTypeId,
        })
        .onConflictDoNothing();
    }

    for (const pa of data.projectAssignments) {
      const realProjectId = projectIdMap.get(pa.projectId);
      const realUserId = userIdMap.get(pa.userId);
      if (!realProjectId || !realUserId) continue;
      await tx
        .insert(projectAssignments)
        .values({
          projectId: realProjectId,
          userId: realUserId,
          assignedBy: mapBackupId(userIdMap, pa.assignedBy, auth.user.id),
        })
        .onConflictDoNothing();
    }

    const backlinkIdMap = new Map<number, number>();
    let importedBacklinks = 0;
    for (const b of data.backlinks) {
      const realProjectId = projectIdMap.get(b.projectId);
      const realTypeId = typeIdMap.get(b.backlinkTypeId);
      const realTargetId = targetLinkIdMap.get(b.targetLinkId);
      const realEmployeeId = mapBackupId(userIdMap, b.employeeId, auth.user.id);
      if (!realProjectId || !realTypeId || !realTargetId || !realEmployeeId) {
        continue;
      }

      const [existing] = await tx
        .select({ id: backlinks.id })
        .from(backlinks)
        .where(eq(backlinks.publishedUrlHash, b.publishedUrlHash))
        .limit(1);

      if (existing) {
        backlinkIdMap.set(b.id, existing.id);
        continue;
      }

      const [inserted] = await tx
        .insert(backlinks)
        .values({
          projectId: realProjectId,
          employeeId: realEmployeeId,
          backlinkTypeId: realTypeId,
          targetLinkId: realTargetId,
          publishedUrl: b.publishedUrl,
          publishedUrlHash: b.publishedUrlHash,
          backlinkDomain: b.backlinkDomain.toLowerCase(),
          publishDate: b.publishDate,
          isVisibleInReport: b.isVisibleInReport ?? true,
          httpStatus: b.httpStatus ?? null,
          httpError: b.httpError ?? null,
          anchorText: b.anchorText ?? null,
          linkRel: b.linkRel ?? null,
          linkFound: b.linkFound ?? null,
          isNoindex: b.isNoindex ?? false,
          isCanonicalOk: b.isCanonicalOk ?? null,
          canonicalUrl: b.canonicalUrl ?? null,
          isRobotsBlocked: b.isRobotsBlocked ?? false,
          qaStatus: b.qaStatus || "pending",
        })
        .onConflictDoNothing({ target: backlinks.publishedUrlHash })
        .returning({ id: backlinks.id });

      if (inserted) {
        backlinkIdMap.set(b.id, inserted.id);
        importedBacklinks += 1;
      }
    }

    for (const blt of data.backlinkLinkTypes) {
      const realBacklinkId = backlinkIdMap.get(blt.backlinkId);
      const realTypeId = typeIdMap.get(blt.backlinkTypeId);
      if (!realBacklinkId || !realTypeId) continue;
      await tx
        .insert(backlinkLinkTypes)
        .values({
          backlinkId: realBacklinkId,
          backlinkTypeId: realTypeId,
        })
        .onConflictDoNothing();
    }

    let importedTargets = 0;
    if (mode === "replace" || data.targets.length > 0) {
      const existingTargets = await tx
        .select({
          employeeId: targets.employeeId,
          projectId: targets.projectId,
          backlinkTypeId: targets.backlinkTypeId,
          backlinkDomain: targets.backlinkDomain,
          targetLinkId: targets.targetLinkId,
        })
        .from(targets);

      const seenTargetKeys = new Set(
        existingTargets.map(
          (t) =>
            `${t.employeeId ?? ""}|${t.projectId ?? ""}|${t.backlinkTypeId ?? ""}|${t.backlinkDomain ?? ""}|${t.targetLinkId ?? ""}`
        )
      );

      for (const tg of data.targets) {
        const realEmp = mapBackupId(userIdMap, tg.employeeId);
        const realProj = mapBackupId(projectIdMap, tg.projectId);
        const realType = mapBackupId(typeIdMap, tg.backlinkTypeId);
        const realLink = mapBackupId(targetLinkIdMap, tg.targetLinkId);
        const domainVal = tg.backlinkDomain ? tg.backlinkDomain.toLowerCase() : null;
        const key = `${realEmp ?? ""}|${realProj ?? ""}|${realType ?? ""}|${domainVal ?? ""}|${realLink ?? ""}`;
        if (seenTargetKeys.has(key)) continue;
        seenTargetKeys.add(key);

        await tx.insert(targets).values({
          employeeId: realEmp,
          projectId: realProj,
          backlinkTypeId: realType,
          backlinkDomain: domainVal,
          targetLinkId: realLink,
          dailyTarget: tg.dailyTarget,
          createdBy: auth.user.id,
        });
        importedTargets += 1;
      }
    }

    return {
      mode,
      importedTypes,
      importedProjects,
      importedTargetLinks,
      importedBacklinks,
      importedTargets,
    };
  });

  if (mode === "replace" && summary.importedTypes === 0) {
    resetSeededCache();
    await ensureSeeded();
  }

  return NextResponse.json({ ok: true, summary });
}
