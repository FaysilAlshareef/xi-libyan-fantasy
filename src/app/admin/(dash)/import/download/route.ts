import { currentAdmin } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { FIXTURE_COLUMNS, TEAM_COLUMNS } from "@/lib/importer";
import { fixturesTemplateRows, teamsTemplateRows } from "@/lib/import-templates";
import { loadWorld } from "@/lib/world";

/** CSV downloads for the import page: ?kind=teams|fixtures&source=template|current */
export async function GET(req: Request) {
  if (!(await currentAdmin())) return new Response("Unauthorized", { status: 401 });
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind") === "fixtures" ? "fixtures" : "teams";
  const current = url.searchParams.get("source") === "current";

  let body: string;
  if (kind === "teams") {
    let rows = teamsTemplateRows();
    if (current) {
      const w = await loadWorld();
      rows = w.teams.map((team) => {
        const placement = w.groupTeams
          .map((gt) => ({ g: w.groupById.get(gt.groupId)!, teamId: gt.teamId }))
          .find((x) => x.teamId === team.id && x.g && w.compById.get(w.stageById.get(x.g.stageId)!.competitionId)?.kind === "league");
        const comp = placement ? w.compById.get(w.stageById.get(placement.g.stageId)!.competitionId) : undefined;
        const members = w.members
          .filter((m) => m.teamId === team.id && m.toGw === null)
          .sort((a, b) => Number(b.isCaptain) - Number(a.isCaptain) || a.sort - b.sort)
          .map((m) => String(m.fplEntryId));
        return [team.short, team.name, team.nameAr, team.logoUrl, comp?.slug ?? "", placement?.g.name ?? "", members[0] ?? "", members[1] ?? "", members[2] ?? ""];
      });
    }
    body = toCsv(TEAM_COLUMNS, rows);
  } else {
    let rows: (string | number)[][] = fixturesTemplateRows();
    if (current) {
      const w = await loadWorld();
      rows = w.fixtures
        .filter((f) => f.groupId && f.homeTeamId && f.awayTeamId)
        .map((f) => {
          const r = w.roundById.get(f.roundId)!;
          const st = w.stageById.get(r.stageId)!;
          return [w.compById.get(st.competitionId)!.slug, st.name, r.number, r.gameweek, w.groupById.get(f.groupId!)!.name,
            w.teamById.get(f.homeTeamId!)!.short, w.teamById.get(f.awayTeamId!)!.short];
        })
        .sort((a, b) => String(a[0]).localeCompare(String(b[0])) || Number(a[2]) - Number(b[2]));
    }
    body = toCsv(FIXTURE_COLUMNS, rows);
  }
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${kind}-${current ? "current" : "template"}.csv"`,
    },
  });
}
