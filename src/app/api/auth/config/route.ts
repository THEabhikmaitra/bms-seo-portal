import { NextResponse } from "next/server";
import { getSetupState } from "@/lib/setup-state";

export async function GET() {
  const state = await getSetupState();
  return NextResponse.json({
    setupCompleted: state.setupCompleted,
    transportMode: state.transportMode,
    twoFactorPolicy: state.twoFactorPolicy,
    defaultTwoFactorMethod: state.defaultTwoFactorMethod,
    hasSmtp: state.hasSmtp,
  });
}
