import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { db } from "@/db";
import {
  backlinkLinkTypes,
  backlinkTypes,
  backlinks,
  projects,
  targetLinks,
  users,
} from "@/db/schema";
import { extractClientIp } from "@/lib/auth";
import { requireModuleApi } from "@/lib/module-guard";
import {
  BacklinkFilterParams,
  buildBacklinkConditions,
  getSortOrderSql,
  SortColumn,
  SortMode,
} from "@/lib/backlinks-query";
import { getTodayDateString } from "@/lib/dates";
import { ADMIN_FULL_PERMISSIONS, computeHistoryMinDate } from "@/lib/rbac";
import {
  getAssignedProjectIdsForUser,
  logDataAuditEvent,
} from "@/lib/rbac-server";

function parseIntOrNull(val: string | null): number | null {
  if (!val) return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function escapeCsvCell(val: string | number | null | undefined): string {
  let s = val === null || val === undefined ? "" : String(val);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(request: Request) {
  const auth = await requireModuleApi("canViewBacklinks");
  if (auth.error) return auth.error;

  const ipAddress = extractClientIp(request);
  const perms = auth.user.permissions ?? ADMIN_FULL_PERMISSIONS;
  if (!perms.canExport) {
    await logDataAuditEvent({
      userId: auth.user.id,
      username: auth.user.username,
      eventType: "export_blocked",
      detail: "Attempted /api/export without export permission",
      ipAddress,
    });
    return NextResponse.json(
      { error: "Data export is disabled for your account by the Administrator." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const format = (searchParams.get("format") || "csv").toLowerCase();
  if (format !== "csv" && format !== "xlsx" && format !== "pdf") {
    return NextResponse.json(
      { error: "Invalid format. Supported: csv, xlsx, pdf" },
      { status: 400 }
    );
  }

  const assignedProjectIds =
    auth.user.role === "employee" && perms.strictProjectIsolation
      ? await getAssignedProjectIdsForUser(auth.user.id)
      : null;

  const filters: BacklinkFilterParams = {
    projectId: parseIntOrNull(searchParams.get("projectId")),
    employeeId: parseIntOrNull(searchParams.get("employeeId")),
    backlinkTypeId: parseIntOrNull(searchParams.get("backlinkTypeId")),
    targetLinkId: parseIntOrNull(searchParams.get("targetLinkId")),
    domain: searchParams.get("domain"),
    q: searchParams.get("q"),
    httpStatusGroup:
      (searchParams.get("httpStatusGroup") as BacklinkFilterParams["httpStatusGroup"]) ||
      "all",
    qaStatus: searchParams.get("qaStatus") || "all",
    preset: searchParams.get("preset") || "all",
    day: searchParams.get("day"),
    week: searchParams.get("week"),
    month: searchParams.get("month"),
    lastDays: parseIntOrNull(searchParams.get("lastDays")),
    startDate: searchParams.get("startDate"),
    endDate: searchParams.get("endDate"),
    visibleOnly: true, // Strictly export rows marked visible in report
    allowedProjectIds: assignedProjectIds,
    minHistoryDate: computeHistoryMinDate(
      getTodayDateString(),
      perms.historyDaysLimit
    ),
  };

  await logDataAuditEvent({
    userId: auth.user.id,
    username: auth.user.username,
    eventType: "export_allowed",
    detail: `Exported ${format.toUpperCase()} report`,
    ipAddress,
  });

  const sortMode = (searchParams.get("sortMode") || "newest") as SortMode;
  const sortCol = (searchParams.get("sortCol") || "publish_date") as SortColumn;
  const { conditions } = buildBacklinkConditions(auth.user, filters);
  const orderSql = getSortOrderSql(sortMode, sortCol);

  const rows = await db
    .select({
      id: backlinks.id,
      publishDate: backlinks.publishDate,
      projectName: projects.name,
      projectDomain: projects.domain,
      backlinkTypeName: backlinkTypes.name,
      targetUrl: targetLinks.url,
      publishedUrl: backlinks.publishedUrl,
      backlinkDomain: backlinks.backlinkDomain,
      employeeName: users.displayName,
      httpStatus: backlinks.httpStatus,
      qaStatus: backlinks.qaStatus,
      anchorText: backlinks.anchorText,
      linkRel: backlinks.linkRel,
      versionCount: backlinks.versionCount,
    })
    .from(backlinks)
    .innerJoin(projects, eq(backlinks.projectId, projects.id))
    .innerJoin(users, eq(backlinks.employeeId, users.id))
    .innerJoin(backlinkTypes, eq(backlinks.backlinkTypeId, backlinkTypes.id))
    .innerJoin(targetLinks, eq(backlinks.targetLinkId, targetLinks.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(orderSql)
    .limit(25_000);

  const rowIds = rows.map((r) => r.id);
  const typeNamesMap = new Map<number, string[]>();
  if (rowIds.length > 0) {
    const ltRows = await db
      .select({
        backlinkId: backlinkLinkTypes.backlinkId,
        name: backlinkTypes.name,
      })
      .from(backlinkLinkTypes)
      .innerJoin(
        backlinkTypes,
        eq(backlinkLinkTypes.backlinkTypeId, backlinkTypes.id)
      )
      .where(inArray(backlinkLinkTypes.backlinkId, rowIds));

    for (const lt of ltRows) {
      const list = typeNamesMap.get(lt.backlinkId) ?? [];
      list.push(lt.name);
      typeNamesMap.set(lt.backlinkId, list);
    }
  }

  const enrichedRows = rows.map((r) => ({
    ...r,
    backlinkTypeName:
      typeNamesMap.get(r.id)?.join(", ") || r.backlinkTypeName,
  }));

  const stamp = getTodayDateString();

  if (format === "csv") {
    const header = [
      "ID",
      "Publish Date",
      "Project",
      "Project Domain",
      "Backlink Type",
      "Target Link",
      "Published URL",
      "Backlink Domain",
      "Employee",
      "HTTP Status",
      "QA Status",
      "Anchor Text",
      "Link Rel",
      "Versions",
    ].join(",");

    const lines = enrichedRows.map((r) =>
      [
        r.id,
        r.publishDate,
        r.projectName,
        r.projectDomain,
        r.backlinkTypeName,
        r.targetUrl,
        r.publishedUrl,
        r.backlinkDomain,
        r.employeeName,
        r.httpStatus === null ? "Pending" : r.httpStatus === 0 ? "Error" : r.httpStatus,
        r.qaStatus,
        r.anchorText || "",
        r.linkRel || "",
        r.versionCount,
      ]
        .map(escapeCsvCell)
        .join(",")
    );

    const csvContent = "\uFEFF" + [header, ...lines].join("\r\n");
    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="backlinks-report-${stamp}.csv"`,
      },
    });
  }

  if (format === "xlsx") {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "BMS Off-Page SEO Portal";
    const sheet = workbook.addWorksheet("Backlinks Report");

    sheet.columns = [
      { header: "ID", key: "id", width: 10 },
      { header: "Publish Date", key: "publishDate", width: 14 },
      { header: "Project", key: "projectName", width: 22 },
      { header: "Backlink Type", key: "backlinkTypeName", width: 18 },
      { header: "Target Link", key: "targetUrl", width: 38 },
      { header: "Published URL", key: "publishedUrl", width: 48 },
      { header: "Backlink Domain", key: "backlinkDomain", width: 24 },
      { header: "Employee", key: "employeeName", width: 20 },
      { header: "HTTP Status", key: "httpStatus", width: 14 },
      { header: "QA Status", key: "qaStatus", width: 14 },
      { header: "Anchor Text", key: "anchorText", width: 26 },
      { header: "Link Rel", key: "linkRel", width: 12 },
      { header: "Versions", key: "versionCount", width: 10 },
    ];

    sheet.getRow(1).font = { bold: true };

    for (const r of enrichedRows) {
      sheet.addRow({
        id: r.id,
        publishDate: r.publishDate,
        projectName: r.projectName,
        backlinkTypeName: r.backlinkTypeName,
        targetUrl: r.targetUrl,
        publishedUrl: r.publishedUrl,
        backlinkDomain: r.backlinkDomain,
        employeeName: r.employeeName,
        httpStatus:
          r.httpStatus === null ? "Pending" : r.httpStatus === 0 ? "Error" : r.httpStatus,
        qaStatus: r.qaStatus,
        anchorText: r.anchorText || "",
        linkRel: r.linkRel || "",
        versionCount: r.versionCount,
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return new NextResponse(buffer as ArrayBuffer, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="backlinks-report-${stamp}.xlsx"`,
      },
    });
  }

  // format === "pdf"
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(`Backlink Report (${stamp}) - ${enrichedRows.length} Visible Rows`, 28, 30);

  autoTable(doc, {
    startY: 44,
    margin: { left: 28, right: 28, bottom: 28 },
    styles: {
      font: "helvetica",
      fontSize: 7.5,
      cellPadding: 3,
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: 255,
      fontStyle: "bold",
    },
    head: [
      [
        "Date",
        "Project",
        "Type",
        "Target Link",
        "Published URL",
        "Domain",
        "Employee",
        "HTTP",
        "QA / Rel",
        "Anchor",
      ],
    ],
    body: enrichedRows.slice(0, 5000).map((r) => [
      r.publishDate,
      r.projectName,
      r.backlinkTypeName,
      r.targetUrl,
      r.publishedUrl,
      r.backlinkDomain,
      r.employeeName,
      r.httpStatus === null ? "-" : r.httpStatus === 0 ? "ERR" : String(r.httpStatus),
      `${r.qaStatus}${r.linkRel ? ` (${r.linkRel})` : ""}`,
      r.anchorText || "-",
    ]),
  });

  const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
  return new NextResponse(pdfBuffer, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="backlinks-report-${stamp}.pdf"`,
    },
  });
}
