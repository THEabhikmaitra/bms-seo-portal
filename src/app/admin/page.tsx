import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { AdminPanel } from "@/components/AdminPanel";

export default async function AdminPage() {
  const user = await getServerSession();
  if (!user) {
    redirect("/login");
  }
  if (user.role !== "admin") {
    redirect("/");
  }

  return <AdminPanel currentUser={user} />;
}
