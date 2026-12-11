import { requireModuleSession } from "@/lib/module-guard";
import { loadRankingsWorkspaceData } from "@/lib/rankings-data";
import { RankingsWorkspace } from "@/components/RankingsWorkspace";

export const dynamic = "force-dynamic";

export default async function RankingsPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string }>;
}) {
  const user = await requireModuleSession("canViewManage");
  const sp = await searchParams;
  const reqPid = Number(sp?.projectId);

  const data = await loadRankingsWorkspaceData(user);
  const validInitialPid =
    Number.isInteger(reqPid) &&
    reqPid > 0 &&
    data.projects.some((p) => p.id === reqPid)
      ? reqPid
      : 0;

  return (
    <RankingsWorkspace
      user={user}
      initialProjects={data.projects}
      initialLocations={data.locations}
      initialKeywords={data.keywords}
      initialRankings={data.rankings}
      initialRankDates={data.rankDates}
      initialHistory={data.history}
      initialProjectId={validInitialPid}
    />
  );
}
