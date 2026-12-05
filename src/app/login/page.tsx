import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { getSetupState } from "@/lib/setup-state";
import { LoginView } from "@/components/LoginView";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const setup = await getSetupState();
  if (!setup.setupCompleted) {
    redirect("/setup");
  }

  const user = await getServerSession();
  if (user) {
    redirect("/");
  }
  return <LoginView transportMode={setup.transportMode} />;
}
