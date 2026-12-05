import { PublicReportView } from "@/components/PublicReportView";

export const dynamic = "force-dynamic";

export default async function PublicReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const { token } = await params;
  const { month } = await searchParams;
  return <PublicReportView token={token} initialMonth={month} />;
}
