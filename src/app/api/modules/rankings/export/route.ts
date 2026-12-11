import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { dataAuditLogs } from "@/db/schema";
import { requireModuleApi } from "@/lib/module-guard";
import { escapeCsvCell } from "@/lib/ranking-channels";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const exportSchema = z.object({
  format: z.enum(["csv", "xlsx"]).default("xlsx"),
  dates: z.array(z.string().max(16)).max(60),
  rows: z
    .array(
      z.object({
        site: z.string().max(150),
        keyword: z.string().max(250),
        targetUrl: z.string().max(500),
        channels: z.string().max(60),
        location: z.string().max(140),
        engine: z.string().max(60),
        priority: z.string().max(24),
        latestStatus: z.string().max(32),
        positions: z.array(z.string().max(24)).max(60),
      })
    )
    .max(5000),
});

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewManage");
  if (auth.error) return auth.error;

  if (auth.user.role !== "admin" && !auth.user.permissions?.canExport) {
    return NextResponse.json(
      { error: "Export permission is restricted by your admin" },
      { status: 403 }
    );
  }

  const rl = consumeRateLimit(`rankings-export:${auth.user.id}`, 15, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid export payload" }, { status: 400 });
  }

  const parsed = exportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid export input" }, { status: 400 });
  }

  const { format, dates, rows } = parsed.data;
  const headers = [
    "Site",
    "Keyword / Prompt",
    "Target URL",
    "Channels",
    "Location",
    "Engine",
    "Priority",
    "Status vs Next",
    ...dates,
  ];

  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ipAddress =
    forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";

  await db
    .insert(dataAuditLogs)
    .values({
      userId: auth.user.id,
      username: auth.user.username,
      eventType: `export_rankings_${format}`,
      detail: `Exported ${rows.length} ranking rows across ${dates.length} dates`,
      ipAddress: ipAddress.slice(0, 64),
    })
    .catch(() => {});

  const stamp = new Date().toISOString().slice(0, 10);

  if (format === "csv") {
    const csvLines = [
      headers.map(escapeCsvCell).join(","),
      ...rows.map((r) =>
        [
          r.site,
          r.keyword,
          r.targetUrl,
          r.channels,
          r.location,
          r.engine,
          r.priority,
          r.latestStatus,
          ...dates.map((_, idx) => r.positions[idx] ?? "NA"),
        ]
          .map(escapeCsvCell)
          .join(",")
      ),
    ];

    return new NextResponse("\uFEFF" + csvLines.join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="bms-rankings-${stamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = "BMS SEO Portal";
  const ws = wb.addWorksheet("Rankings", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  ws.addRow(headers);
  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true, size: 11 };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF1F5F9" },
  };

  for (const r of rows) {
    ws.addRow([
      r.site,
      r.keyword,
      r.targetUrl,
      r.channels,
      r.location,
      r.engine,
      r.priority,
      r.latestStatus,
      ...dates.map((_, idx) => r.positions[idx] ?? "NA"),
    ]);
  }

  ws.columns.forEach((col, i) => {
    col.width = i === 1 || i === 2 ? 30 : i >= 8 ? 13 : 16;
  });

  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buf), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="bms-rankings-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
