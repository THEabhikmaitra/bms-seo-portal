import { getTodayDateString } from "@/lib/dates";
import { requireModuleSession } from "@/lib/module-guard";
import { PortalShell } from "@/components/PortalShell";

export const dynamic = "force-dynamic";

export default async function BacklinksPage() {
  const user = await requireModuleSession("canViewBacklinks");

  return <PortalShell user={user} initialToday={getTodayDateString()} />;
}
