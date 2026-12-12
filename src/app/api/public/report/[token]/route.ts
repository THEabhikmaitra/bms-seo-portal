import { NextResponse } from "next/server";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { db } from "@/db";
import {
  backlinkLinkTypes,
  backlinkTypes,
  backlinks,
  domainMetadata,
  projectKeywords,
  projects,
  targetLinks,
} from "@/db/schema";
import { extractClientIp } from "@/lib/auth";
import { getMonthBounds, getTodayDateString } from "@/lib/dates";
import { toDomainIconSrc, toProjectIconSrc } from "@/lib/icon-url";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";

function escapeCsvCell(val: string | number | null | undefined): string {
  let s = val === null || val === undefined ? "" : String(val);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const ipAddress = extractClientIp(request);
  const rl = consumeRateLimit(`public-report:${ipAddress}`, 60, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl, "Too many report requests. Please slow down.");
  }

  const { token } = await context.params;
  if (!token || token.length < 16) {
    return NextResponse.json({ error: "Invalid report token" }, { status: 404 });
  }

  const [project] = await db
    .select({
      id: projects.id,
      name: projects.name,
      domain: projects.domain,
      siteName: projects.siteName,
      faviconData: projects.faviconData,
      isActive: projects.isActive,
    })
    .from(projects)
    .where(eq(projects.reportToken, token))
    .limit(1);

  if (!project || !project.isActive) {
    return NextResponse.json(
      { error: "Report not found or disabled" },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawMonth = searchParams.get("month");
  const format = (searchParams.get("format") || "json").toLowerCase();

  // Available months for this project (visible rows only)
  const availMonthsRows = await db
    .select({
      month: sql<string>`to_char(${backlinks.publishDate}, 'YYYY-MM')`,
      count: sql<number>`COUNT(*)::int`,
    })
    .from(backlinks)
    .where(
      and(
        eq(backlinks.projectId, project.id),
        eq(backlinks.isVisibleInReport, true)
      )
    )
    .groupBy(sql`to_char(${backlinks.publishDate}, 'YYYY-MM')`)
    .orderBy(sql`to_char(${backlinks.publishDate}, 'YYYY-MM') DESC`);

  const activeMonth =
    rawMonth === "all"
      ? "all"
      : rawMonth && /^\d{4}-\d{2}$/.test(rawMonth)
      ? rawMonth
      : availMonthsRows[0]?.month || getTodayDateString().slice(0, 7);

  const conds = [
    eq(backlinks.projectId, project.id),
    eq(backlinks.isVisibleInReport, true),
  ];

  if (activeMonth !== "all") {
    const [yStr, mStr] = activeMonth.split("-");
    const bounds = getMonthBounds(Number(yStr), Number(mStr));
    conds.push(
      gte(backlinks.publishDate, bounds.start),
      lte(backlinks.publishDate, bounds.end)
    );
  }

  const rows = await db
    .select({
      id: backlinks.id,
      publishDate: backlinks.publishDate,
      targetUrl: targetLinks.url,
      publishedUrl: backlinks.publishedUrl,
      backlinkDomain: backlinks.backlinkDomain,
      domainFaviconData: domainMetadata.faviconData,
      backlinkTypeId: backlinks.backlinkTypeId,
      backlinkTypeName: backlinkTypes.name,
      backlinkTypeColor: backlinkTypes.color,
      httpStatus: backlinks.httpStatus,
      qaStatus: backlinks.qaStatus,
      anchorText: backlinks.anchorText,
      linkRel: backlinks.linkRel,
    })
    .from(backlinks)
    .innerJoin(targetLinks, eq(backlinks.targetLinkId, targetLinks.id))
    .innerJoin(backlinkTypes, eq(backlinks.backlinkTypeId, backlinkTypes.id))
    .leftJoin(domainMetadata, eq(backlinks.backlinkDomain, domainMetadata.domain))
    .where(and(...conds))
    .orderBy(desc(backlinks.publishDate), desc(backlinks.id))
    .limit(10_000);

  const rowIds = rows.map((r) => r.id);
  const typesMap = new Map<
    number,
    Array<{ id: number; name: string; color: string }>
  >();

  if (rowIds.length > 0) {
    const ltRows = await db
      .select({
        backlinkId: backlinkLinkTypes.backlinkId,
        id: backlinkTypes.id,
        name: backlinkTypes.name,
        color: backlinkTypes.color,
      })
      .from(backlinkLinkTypes)
      .innerJoin(
        backlinkTypes,
        eq(backlinkLinkTypes.backlinkTypeId, backlinkTypes.id)
      )
      .where(inArray(backlinkLinkTypes.backlinkId, rowIds));

    for (const lt of ltRows) {
      const arr = typesMap.get(lt.backlinkId) ?? [];
      arr.push({ id: lt.id, name: lt.name, color: lt.color });
      typesMap.set(lt.backlinkId, arr);
    }
  }

  const enriched = rows.map((r) => ({
    id: r.id,
    publishDate: r.publishDate,
    targetUrl: r.targetUrl,
    publishedUrl: r.publishedUrl,
    backlinkDomain: r.backlinkDomain,
    domainFaviconData: toDomainIconSrc(r.backlinkDomain, r.domainFaviconData),
    types: typesMap.get(r.id) ?? [
      {
        id: r.backlinkTypeId,
        name: r.backlinkTypeName,
        color: r.backlinkTypeColor,
      },
    ],
    httpStatus: r.httpStatus,
    qaStatus: r.qaStatus,
    anchorText: r.anchorText,
    linkRel: r.linkRel,
  }));

  if (format === "csv") {
    const header = [
      "Date",
      "Target Page",
      "Published URL",
      "Referring Domain",
      "Types",
      "Anchor Text",
      "Rel",
      "HTTP",
      "QA Status",
    ].join(",");
    const lines = enriched.map((r) =>
      [
        r.publishDate,
        r.targetUrl,
        r.publishedUrl,
        r.backlinkDomain,
        r.types.map((t) => t.name).join(", "),
        r.anchorText || "",
        r.linkRel || "",
        r.httpStatus ?? "Pending",
        r.qaStatus,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
    return new NextResponse("\uFEFF" + [header, ...lines].join("\r\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${project.domain}-report-${activeMonth}.csv"`,
      },
    });
  }

  if (format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Backlinks Report");
    sheet.columns = [
      { header: "Date", key: "publishDate", width: 13 },
      { header: "Target Page", key: "targetUrl", width: 38 },
      { header: "Published URL", key: "publishedUrl", width: 48 },
      { header: "Referring Domain", key: "domain", width: 24 },
      { header: "Types", key: "types", width: 20 },
      { header: "Anchor Text", key: "anchorText", width: 26 },
      { header: "Rel", key: "linkRel", width: 12 },
      { header: "HTTP", key: "httpStatus", width: 10 },
      { header: "QA", key: "qaStatus", width: 14 },
    ];
    sheet.getRow(1).font = { bold: true };
    for (const r of enriched) {
      sheet.addRow({
        publishDate: r.publishDate,
        targetUrl: r.targetUrl,
        publishedUrl: r.publishedUrl,
        domain: r.backlinkDomain,
        types: r.types.map((t) => t.name).join(", "),
        anchorText: r.anchorText || "",
        linkRel: r.linkRel || "",
        httpStatus: r.httpStatus ?? "Pending",
        qaStatus: r.qaStatus,
      });
    }
    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(buf as ArrayBuffer, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${project.domain}-report-${activeMonth}.xlsx"`,
      },
    });
  }

  if (format === "pdf") {
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(
      `${project.name} (${project.domain}) — Backlink Report (${activeMonth})`,
      28,
      30
    );
    autoTable(doc, {
      startY: 44,
      margin: { left: 28, right: 28, bottom: 28 },
      styles: { font: "helvetica", fontSize: 7.5, cellPadding: 3, overflow: "linebreak" },
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: "bold" },
      head: [["Date", "Target URL", "Published URL", "Domain", "Types", "Anchor", "Rel", "QA"]],
      body: enriched.slice(0, 5000).map((r) => [
        r.publishDate,
        r.targetUrl,
        r.publishedUrl,
        r.backlinkDomain,
        r.types.map((t) => t.name).join(", "),
        r.anchorText || "-",
        r.linkRel || "-",
        r.qaStatus,
      ]),
    });
    const pdfBuf = doc.output("arraybuffer");
    return new NextResponse(pdfBuf, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${project.domain}-report-${activeMonth}.pdf"`,
      },
    });
  }

  // Compute summary stats cleanly
  const uniqueDomains = new Set<string>();
  const uniqueTargets = new Set<string>();
  const typeCounts = new Map<string, { name: string; color: string; count: number }>();
  let verifiedCount = 0;
  let dofollowCount = 0;

  for (const r of enriched) {
    uniqueDomains.add(r.backlinkDomain);
    uniqueTargets.add(r.targetUrl);
    if (r.qaStatus === "verified" || (r.httpStatus !== null && r.httpStatus >= 200 && r.httpStatus < 300)) {
      verifiedCount += 1;
    }
    if (r.linkRel === "dofollow") dofollowCount += 1;
    for (const t of r.types) {
      const existing = typeCounts.get(t.name) ?? { name: t.name, color: t.color, count: 0 };
      existing.count += 1;
      typeCounts.set(t.name, existing);
    }
  }

  const [kwAgg] = await db
    .select({
      trackedKeywords: sql<number>`COUNT(*)::int`,
      top10Count: sql<number>`COUNT(*) FILTER (WHERE ${projectKeywords.currentPos} IS NOT NULL AND ${projectKeywords.currentPos} <= 10)::int`,
      totalClicks: sql<number>`COALESCE(SUM(${projectKeywords.gscClicks}), 0)::int`,
      totalImpressions: sql<number>`COALESCE(SUM(${projectKeywords.gscImpressions}), 0)::int`,
    })
    .from(projectKeywords)
    .where(eq(projectKeywords.projectId, project.id));

  return NextResponse.json({
    project: {
      name: project.name,
      domain: project.domain,
      siteName: project.siteName,
      faviconData: toProjectIconSrc(project.id, project.faviconData),
    },
    activeMonth,
    availableMonths: availMonthsRows,
    stats: {
      totalLinks: enriched.length,
      uniqueDomains: uniqueDomains.size,
      uniqueTargets: uniqueTargets.size,
      verifiedCount,
      dofollowCount,
    },
    gscSummary: kwAgg ?? {
      trackedKeywords: 0,
      top10Count: 0,
      totalClicks: 0,
      totalImpressions: 0,
    },
    typeBreakdown: Array.from(typeCounts.values()).sort((a, b) => b.count - a.count),
    rows: enriched,
  });
}
