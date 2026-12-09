import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { getTodayDateString } from "@/lib/dates";
import { getSetupState } from "@/lib/setup-state";
import { PortalShell } from "@/components/PortalShell";

export const dynamic = "force-dynamic";

export default async function BacklinksPage() {
  const setup = await getSetupState();
  if (!setup.setupCompleted) {
    redirect("/setup");
  }

  const user = await getServerSession();
  if (!user) {
    redirect("/login");
  }

  return <PortalShell user={user} initialToday={getTodayDateString()} />;
}
