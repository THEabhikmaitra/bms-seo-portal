import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { getSetupState } from "@/lib/setup-state";
import { AdminPanel } from "@/components/AdminPanel";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const setup = await getSetupState();
  if (!setup.setupCompleted) {
    redirect("/setup");
  }

  const user = await getServerSession();
  if (!user) {
    redirect("/login");
  }
  if (user.role !== "admin") {
    redirect("/");
  }

  return <AdminPanel currentUser={user} />;
}
