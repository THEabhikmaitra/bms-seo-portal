import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { loadOverviewSites } from "@/lib/overview-data";
import { getSetupState } from "@/lib/setup-state";
import { OverviewWorkspace } from "@/components/OverviewWorkspace";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const setup = await getSetupState();
  if (!setup.setupCompleted) {
    redirect("/setup");
  }

  const user = await getServerSession();
  if (!user) {
    redirect("/login");
  }

  const { sites, today } = await loadOverviewSites(user);
  return <OverviewWorkspace user={user} sites={sites} today={today} />;
}
