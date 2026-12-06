import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const certPath = path.join(process.cwd(), ".bms-certs", "bms-root-ca.crt");
  if (!fs.existsSync(certPath)) {
    return NextResponse.json(
      {
        error:
          "Local LAN Root CA certificate has not been generated yet. Run BMS-Setup.cmd on the host PC.",
      },
      { status: 404 }
    );
  }

  const certBody = fs.readFileSync(certPath, "utf8");
  if (!certBody.includes("-----BEGIN CERTIFICATE-----")) {
    return NextResponse.json({ error: "Invalid CA certificate" }, { status: 500 });
  }

  return new NextResponse(certBody, {
    status: 200,
    headers: {
      "Content-Type": "application/x-x509-ca-cert",
      "Content-Disposition": 'attachment; filename="BMS-Local-Root-CA.crt"',
      "Cache-Control": "no-store",
    },
  });
}
