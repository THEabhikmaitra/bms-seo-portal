import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { runHttpStatusBatch } from "@/lib/http-checker";

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const rawLimit = Number(searchParams.get("limit") || 25);
  const batchSize = Math.min(200, Math.max(1, Number.isFinite(rawLimit) ? rawLimit : 25));

  const checkedCount = await runHttpStatusBatch(batchSize);
  return NextResponse.json({ checkedCount });
}
