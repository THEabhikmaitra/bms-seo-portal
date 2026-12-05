import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { getTodayDateString } from "@/lib/dates";
import { PortalShell } from "@/components/PortalShell";

export default async function HomePage() {
  const user = await getServerSession();
  if (!user) {
    redirect("/login");
  }

  return <PortalShell user={user} initialToday={getTodayDateString()} />;
}
