import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { z } from "zod";
import { db } from "@/db";
import { backlinks, projects, targets } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import {
  countWorkingDaysMonFri,
  getMonthBounds,
  getTodayDateString,
} from "@/lib/dates";
import { runHttpStatusBatch } from "@/lib/http-checker";
import { toProjectIconSrc } from "@/lib/icon-url";

function parseMonthOrCurrent(raw: string | null): {
  monthStr: string;
  start: string;
  end: string;
  workingDays: number;
} {
  const fallback = getTodayDateString().slice(0, 7);
  const candidate = raw && /^\d{4}-\d{2}$/.test(raw.trim()) ? raw.trim() : fallback;
  const [yStr, mStr] = candidate.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const valid = Number.isInteger(y) && Number.isInteger(m) && m >= 1 && m <= 12;
  const bounds = valid
    ? getMonthBounds(y, m)
    : getMonthBounds(Number(fallback.slice(0, 4)), Number(fallback.slice(5, 7)));
  return {
    monthStr: valid ? candidate : fallback,
    start: bounds.start,
    end: bounds.end,
    workingDays: countWorkingDaysMonFri(bounds.start, bounds.end),
  };
}

function escapeCsvCell(val: string | number | null | undefined): string {
  let s = val === null || val === undefined ? "" : String(val);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const { monthStr, start, end, workingDays } = parseMonthOrCurrent(
    searchParams.get("month")
  );
  const q = searchParams.get("q")?.trim().toLowerCase() || "";
  const status = searchParams.get("status") || "all";
  const sort = searchParams.get("sort") || "links_desc";
  const format = (searchParams.get("format") || "json").toLowerCase();
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const rawSize = Number(searchParams.get("pageSize")) || 100;
  const pageSize = [50, 100, 200, 500, 1000].includes(rawSize) ? rawSize : 100;

  const [allProjects, monthAggRows, targetAggRows] = await Promise.all([
    db
      .select({
        id: projects.id,
        name: projects.name,
        domain: projects.domain,
        siteName: projects.siteName,
        faviconData: projects.faviconData,
        isActive: projects.isActive,
        reportToken: projects.reportToken,
      })
      .from(projects),
    db
      .select({
        projectId: backlinks.projectId,
        totalLinks: sql<number>`COUNT(*)::int`,
        visibleLinks: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.isVisibleInReport} = true)::int`,
        verifiedLinks: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} = 'verified')::int`,
        dofollowLinks: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.linkRel} = 'dofollow')::int`,
        alertLinks: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} IN ('lost', 'broken', 'link_missing', 'noindex', 'robots_blocked', 'canonical_mismatch') AND ${backlinks.alertDismissed} = false)::int`,
        lostLinks: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} = 'lost')::int`,
        pendingLinks: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} = 'pending' OR ${backlinks.httpStatus} IS NULL)::int`,
        uniqueDomains: sql<number>`COUNT(DISTINCT ${backlinks.backlinkDomain})::int`,
        lastBuiltAt: sql<string | null>`MAX(${backlinks.createdAt})`,
      })
      .from(backlinks)
      .where(
        and(gte(backlinks.publishDate, start), lte(backlinks.publishDate, end))
      )
      .groupBy(backlinks.projectId),
    db
      .select({
        projectId: targets.projectId,
        dailyQuota: sql<number>`COALESCE(SUM(${targets.dailyTarget}), 0)::int`,
      })
      .from(targets)
      .groupBy(targets.projectId),
  ]);

  const monthMap = new Map(monthAggRows.map((r) => [r.projectId, r]));
  let globalDailyQuota = 0;
  const projDailyMap = new Map<number, number>();
  for (const t of targetAggRows) {
    if (t.projectId === null) {
      globalDailyQuota += t.dailyQuota;
    } else {
      projDailyMap.set(t.projectId, t.dailyQuota);
    }
  }

  let items = allProjects.map((p) => {
    const agg = monthMap.get(p.id);
    const dailyTarget = projDailyMap.get(p.id) ?? 0;
    const monthlyQuota = dailyTarget > 0 ? dailyTarget * workingDays : 0;
    const totalLinks = agg?.totalLinks ?? 0;
    const visibleLinks = agg?.visibleLinks ?? 0;
    const verifiedLinks = agg?.verifiedLinks ?? 0;
    const dofollowLinks = agg?.dofollowLinks ?? 0;
    const alertLinks = agg?.alertLinks ?? 0;
    const lostLinks = agg?.lostLinks ?? 0;
    const pendingLinks = agg?.pendingLinks ?? 0;
    const uniqueDomains = agg?.uniqueDomains ?? 0;
    const quotaPercent =
      monthlyQuota > 0 ? Math.round((totalLinks / monthlyQuota) * 100) : null;

    return {
      ...p,
      faviconData: toProjectIconSrc(p.id, p.faviconData),
      month: monthStr,
      totalLinks,
      visibleLinks,
      verifiedLinks,
      dofollowLinks,
      alertLinks,
      lostLinks,
      pendingLinks,
      uniqueDomains,
      lastBuiltAt: agg?.lastBuiltAt ?? null,
      dailyTarget,
      monthlyQuota,
      quotaPercent,
    };
  });

  // Summary counters across ALL active projects before text/status filtering
  const activeItems = items.filter((i) => i.isActive);
  const summary = {
    month: monthStr,
    workingDays,
    globalDailyQuota,
    activeProjects: activeItems.length,
    projectsWithLinks: activeItems.filter((i) => i.totalLinks > 0).length,
    projectsZeroLinks: activeItems.filter((i) => i.totalLinks === 0).length,
    projectsWithAlerts: activeItems.filter((i) => i.alertLinks > 0).length,
    projectsWithToken: activeItems.filter((i) => Boolean(i.reportToken)).length,
    totalMonthLinks: items.reduce((s, i) => s + i.totalLinks, 0),
    totalVisibleLinks: items.reduce((s, i) => s + i.visibleLinks, 0),
    totalAlerts: items.reduce((s, i) => s + i.alertLinks, 0),
  };

  // Apply search & status filters
  if (q) {
    items = items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.domain.toLowerCase().includes(q) ||
        (i.siteName || "").toLowerCase().includes(q)
    );
  }

  if (status === "has_links") {
    items = items.filter((i) => i.totalLinks > 0);
  } else if (status === "missing_links") {
    items = items.filter((i) => i.isActive && i.totalLinks === 0);
  } else if (status === "has_alerts") {
    items = items.filter((i) => i.alertLinks > 0);
  } else if (status === "ready") {
    items = items.filter((i) => i.visibleLinks > 0 && i.alertLinks === 0);
  } else if (status === "has_token") {
    items = items.filter((i) => Boolean(i.reportToken));
  } else if (status === "no_token") {
    items = items.filter((i) => i.isActive && !i.reportToken);
  }

  // Sort
  items.sort((a, b) => {
    if (sort === "links_asc") return a.totalLinks - b.totalLinks || a.name.localeCompare(b.name);
    if (sort === "alerts_desc") return b.alertLinks - a.alertLinks || b.totalLinks - a.totalLinks;
    if (sort === "quota_pct") {
      const pa = a.quotaPercent ?? -1;
      const pb = b.quotaPercent ?? -1;
      return pb - pa || b.totalLinks - a.totalLinks;
    }
    if (sort === "az") return a.name.localeCompare(b.name);
    return b.totalLinks - a.totalLinks || a.name.localeCompare(b.name);
  });

  if (format === "csv" || format === "xlsx" || format === "pdf") {
    const reqOrigin = new URL(request.url).origin;

    if (format === "csv") {
      const header = [
        "Project",
        "Domain",
        "Month",
        "Built Links",
        "Monthly Quota",
        "Quota %",
        "Report Visible",
        "Verified OK",
        "Dofollow",
        "Lost / Alerts",
        "Unique Domains",
        "Share Report URL",
      ].join(",");
      const lines = items.map((r) =>
        [
          r.name,
          r.domain,
          monthStr,
          r.totalLinks,
          r.monthlyQuota,
          r.quotaPercent !== null ? `${r.quotaPercent}%` : "N/A",
          r.visibleLinks,
          r.verifiedLinks,
          r.dofollowLinks,
          r.alertLinks,
          r.uniqueDomains,
          r.reportToken
            ? `${reqOrigin}/report/${r.reportToken}?month=${monthStr}`
            : "",
        ]
          .map(escapeCsvCell)
          .join(",")
      );
      return new NextResponse("\uFEFF" + [header, ...lines].join("\r\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="monthly-dispatch-${monthStr}.csv"`,
        },
      });
    }

    if (format === "xlsx") {
      const wb = new ExcelJS.Workbook();
      const sheet = wb.addWorksheet(`Monthly ${monthStr}`);
      sheet.columns = [
        { header: "Project", key: "name", width: 24 },
        { header: "Domain", key: "domain", width: 24 },
        { header: "Month", key: "month", width: 10 },
        { header: "Built", key: "totalLinks", width: 10 },
        { header: "Quota", key: "monthlyQuota", width: 10 },
        { header: "Quota %", key: "quotaPercent", width: 10 },
        { header: "Visible", key: "visibleLinks", width: 10 },
        { header: "Verified", key: "verifiedLinks", width: 10 },
        { header: "Dofollow", key: "dofollowLinks", width: 10 },
        { header: "Alerts", key: "alertLinks", width: 10 },
        { header: "Domains", key: "uniqueDomains", width: 10 },
        { header: "Share URL", key: "shareUrl", width: 46 },
      ];
      sheet.getRow(1).font = { bold: true };
      for (const r of items) {
        sheet.addRow({
          name: r.name,
          domain: r.domain,
          month: monthStr,
          totalLinks: r.totalLinks,
          monthlyQuota: r.monthlyQuota,
          quotaPercent: r.quotaPercent !== null ? `${r.quotaPercent}%` : "N/A",
          visibleLinks: r.visibleLinks,
          verifiedLinks: r.verifiedLinks,
          dofollowLinks: r.dofollowLinks,
          alertLinks: r.alertLinks,
          uniqueDomains: r.uniqueDomains,
          shareUrl: r.reportToken
            ? `${reqOrigin}/report/${r.reportToken}?month=${monthStr}`
            : "",
        });
      }
      const buf = await wb.xlsx.writeBuffer();
      return new NextResponse(buf as ArrayBuffer, {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="monthly-dispatch-${monthStr}.xlsx"`,
        },
      });
    }

    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(`Monthly Reports Rollup (${monthStr}) - ${items.length} Projects`, 28, 30);
    autoTable(doc, {
      startY: 44,
      margin: { left: 28, right: 28, bottom: 28 },
      styles: { font: "helvetica", fontSize: 7.5, cellPadding: 3 },
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: "bold" },
      head: [
        [
          "Project",
          "Domain",
          "Built",
          "Quota",
          "Visible",
          "Verified",
          "DF",
          "Alerts",
          "Domains",
        ],
      ],
      body: items.slice(0, 5000).map((r) => [
        r.name,
        r.domain,
        String(r.totalLinks),
        r.monthlyQuota > 0 ? String(r.monthlyQuota) : "-",
        String(r.visibleLinks),
        String(r.verifiedLinks),
        String(r.dofollowLinks),
        String(r.alertLinks),
        String(r.uniqueDomains),
      ]),
    });
    const pdfBuf = doc.output("arraybuffer");
    return new NextResponse(pdfBuf, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="monthly-dispatch-${monthStr}.pdf"`,
      },
    });
  }

  const totalFiltered = items.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;

  return NextResponse.json({
    summary,
    pagination: {
      page: safePage,
      pageSize,
      totalFiltered,
      totalPages,
    },
    projects: items.slice(startIdx, startIdx + pageSize),
  });
}

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("generate_tokens"),
    projectIds: z.array(z.number().int().positive()).optional(),
  }),
  z.object({
    action: z.literal("verify_month_qa"),
    month: z.string().regex(/^\d{4}-\d{2}$/),
    projectIds: z.array(z.number().int().positive()).optional(),
    limit: z.number().int().min(1).max(200).optional(),
  }),
]);

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid action", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  if (parsed.data.action === "generate_tokens") {
    const targetIds =
      parsed.data.projectIds && parsed.data.projectIds.length > 0
        ? parsed.data.projectIds
        : (
            await db
              .select({ id: projects.id })
              .from(projects)
              .where(and(eq(projects.isActive, true), isNull(projects.reportToken)))
          ).map((r) => r.id);

    if (targetIds.length === 0) {
      return NextResponse.json({ updated: 0 });
    }

    let updated = 0;
    await db.transaction(async (tx) => {
      for (const pid of targetIds) {
        const token = crypto.randomBytes(18).toString("hex");
        const res = await tx
          .update(projects)
          .set({ reportToken: token })
          .where(eq(projects.id, pid))
          .returning({ id: projects.id });
        updated += res.length;
      }
    });

    return NextResponse.json({ updated });
  }

  // verify_month_qa
  const checkedCount = await runHttpStatusBatch(parsed.data.limit ?? 50, {
    projectIds: parsed.data.projectIds,
    publishDatePrefix: parsed.data.month,
    forcePendingOnly: false,
  });

  return NextResponse.json({ checkedCount });
}
