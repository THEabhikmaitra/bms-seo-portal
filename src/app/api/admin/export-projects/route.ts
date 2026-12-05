import { NextResponse } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { db } from "@/db";
import {
  backlinks,
  projectAssignments,
  projects,
  targetLinks,
  users,
} from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { getTodayDateString } from "@/lib/dates";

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
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const format = (searchParams.get("format") || "csv").toLowerCase();
  if (format !== "csv" && format !== "xlsx" && format !== "pdf") {
    return NextResponse.json({ error: "Invalid format" }, { status: 400 });
  }

  const [projRows, targetCounts, assignRows, domainAgg] = await Promise.all([
    db.select().from(projects).orderBy(asc(projects.name)),
    db
      .select({
        projectId: targetLinks.projectId,
        cnt: sql<number>`COUNT(*)::int`,
      })
      .from(targetLinks)
      .groupBy(targetLinks.projectId),
    db
      .select({
        projectId: projectAssignments.projectId,
        username: users.username,
      })
      .from(projectAssignments)
      .innerJoin(users, eq(projectAssignments.userId, users.id)),
    db
      .select({
        projectId: backlinks.projectId,
        domain: backlinks.backlinkDomain,
        cnt: sql<number>`COUNT(*)::int`,
        lastAt: sql<string>`MAX(${backlinks.createdAt})`,
      })
      .from(backlinks)
      .groupBy(backlinks.projectId, backlinks.backlinkDomain),
  ]);

  const targetCountMap = new Map<number, number>();
  for (const t of targetCounts) targetCountMap.set(t.projectId, t.cnt);

  const assignMap = new Map<number, string[]>();
  for (const a of assignRows) {
    const list = assignMap.get(a.projectId) ?? [];
    list.push(`@${a.username}`);
    assignMap.set(a.projectId, list);
  }

  const domMap = new Map<
    number,
    { domainsSummary: string; totalLinks: number; lastAt: string }
  >();
  for (const d of domainAgg) {
    const cur = domMap.get(d.projectId) ?? {
      domainsSummary: "",
      totalLinks: 0,
      lastAt: "",
    };
    const part = `${d.domain} (${d.cnt})`;
    cur.domainsSummary = cur.domainsSummary ? `${cur.domainsSummary}, ${part}` : part;
    cur.totalLinks += d.cnt;
    if (!cur.lastAt || new Date(d.lastAt) > new Date(cur.lastAt)) {
      cur.lastAt = d.lastAt;
    }
    domMap.set(d.projectId, cur);
  }

  const rows = projRows.map((p) => {
    const dInfo = domMap.get(p.id);
    return {
      id: p.id,
      name: p.name,
      domain: p.domain,
      targetLinksCount: targetCountMap.get(p.id) ?? 0,
      usersWorkingOn: assignMap.get(p.id)?.join(", ") || "All Users",
      backlinkDomains: dInfo?.domainsSummary || "-",
      totalLinks: dInfo?.totalLinks ?? 0,
      lastBacklinkAt: dInfo?.lastAt
        ? new Date(dInfo.lastAt).toISOString()
        : "-",
    };
  });

  const stamp = getTodayDateString();

  if (format === "csv") {
    const header = [
      "ID",
      "Project",
      "Project Domain",
      "Target Links",
      "Users Working On",
      "Backlink Domains (Count)",
      "Total Backlinks",
      "Last Backlink At",
    ].join(",");
    const lines = rows.map((r) =>
      [
        r.id,
        r.name,
        r.domain,
        r.targetLinksCount,
        r.usersWorkingOn,
        r.backlinkDomains,
        r.totalLinks,
        r.lastBacklinkAt,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
    return new NextResponse("\uFEFF" + [header, ...lines].join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="projects-table-${stamp}.csv"`,
      },
    });
  }

  if (format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Projects Overview");
    sheet.columns = [
      { header: "ID", key: "id", width: 8 },
      { header: "Project", key: "name", width: 22 },
      { header: "Domain", key: "domain", width: 24 },
      { header: "Target Links", key: "targetLinksCount", width: 12 },
      { header: "Users Working On", key: "usersWorkingOn", width: 24 },
      { header: "Backlink Domains (Count)", key: "backlinkDomains", width: 42 },
      { header: "Total Backlinks", key: "totalLinks", width: 14 },
      { header: "Last Backlink At", key: "lastBacklinkAt", width: 22 },
    ];
    sheet.getRow(1).font = { bold: true };
    for (const r of rows) sheet.addRow(r);
    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(buf as ArrayBuffer, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="projects-table-${stamp}.xlsx"`,
      },
    });
  }

  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(`Projects Table (${stamp})`, 28, 28);
  autoTable(doc, {
    startY: 40,
    styles: { font: "helvetica", fontSize: 7.5, cellPadding: 3 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    head: [["Project", "Domain", "Targets", "Users", "Backlink Domains", "Total", "Last Backlink"]],
    body: rows.map((r) => [
      r.name,
      r.domain,
      r.targetLinksCount,
      r.usersWorkingOn,
      r.backlinkDomains,
      r.totalLinks,
      r.lastBacklinkAt,
    ]),
  });
  return new NextResponse(Buffer.from(doc.output("arraybuffer")), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="projects-table-${stamp}.pdf"`,
    },
  });
}
