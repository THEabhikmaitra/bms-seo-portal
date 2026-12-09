import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ManageRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string }>;
}) {
  const sp = await searchParams;
  const pid = Number(sp?.projectId);
  redirect(Number.isInteger(pid) && pid > 0 ? `/projects?projectId=${pid}` : "/projects");
}
