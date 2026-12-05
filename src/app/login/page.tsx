import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { LoginView } from "@/components/LoginView";

export default async function LoginPage() {
  const user = await getServerSession();
  if (user) {
    redirect("/");
  }
  return <LoginView />;
}
