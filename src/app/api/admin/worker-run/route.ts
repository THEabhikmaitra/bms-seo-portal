import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { runHttpStatusBatch } from "@/lib/http-checker";

export async function POST() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const checkedCount = await runHttpStatusBatch(10);
  return NextResponse.json({ checkedCount });
}
