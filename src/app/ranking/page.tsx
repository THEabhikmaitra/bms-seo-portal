import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { getSetupState } from "@/lib/setup-state";
import { RankingView } from "@/components/RankingView";

export const dynamic = "force-dynamic";

export default async function RankingPage() {
  const setup = await getSetupState();
  if (!setup.setupCompleted) {
    redirect("/setup");
  }

  const user = await getServerSession();
  if (!user) {
    redirect("/login");
  }

  return <RankingView />;
}
