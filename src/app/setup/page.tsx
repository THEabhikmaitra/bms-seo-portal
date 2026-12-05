import { redirect } from "next/navigation";
import { getSetupState } from "@/lib/setup-state";
import { SetupWizard } from "@/components/SetupWizard";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const setup = await getSetupState();
  if (setup.setupCompleted) {
    redirect("/login");
  }

  return <SetupWizard />;
}
