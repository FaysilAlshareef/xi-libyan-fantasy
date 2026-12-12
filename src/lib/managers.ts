import "server-only";
import type { Member, Team } from "@/db/schema";
import { countedPoints, inheritedChips } from "./chips";
import { seasonEntryRows } from "./view";
import { fixtureSide, type World } from "./world";

export type ManagerTotal = {
  member: Member;
  team: Team;
  gws: number;
  total: number;
  avg: number;
  best: { gw: number; net: number } | null;
  hits: number;
  chips: number;
};

export type ManagerSort = "total" | "avg" | "best" | "hits";

/**
 * Every manager's net points (after hits) in one competition, counted the way team scores are:
 * the line-ups of the matches played in this competition (live ones included), chips per stage.
 * A manager who changed teams gets one row per team.
 */
export async function competitionManagerTotals(w: World, competitionId: number): Promise<ManagerTotal[]> {
  // `${teamId}:${fplEntryId}` -> the member and the gameweeks he played, with that stage's chip rule
  const played = new Map<string, { member: Member; gws: Map<number, boolean> }>();
  for (const f of w.fixtures) {
    if (f.status === "scheduled" || !f.homeTeamId || !f.awayTeamId) continue;
    const round = w.roundById.get(f.roundId)!;
    const stage = w.stageById.get(round.stageId)!;
    if (stage.competitionId !== competitionId) continue;
    for (const id of [f.homeTeamId, f.awayTeamId]) {
      for (const m of fixtureSide(w, f, id)) {
        const k = `${id}:${m.fplEntryId}`;
        if (!played.has(k)) played.set(k, { member: m, gws: new Map() });
        played.get(k)!.gws.set(round.gameweek, stage.countChips);
      }
    }
  }
  if (!played.size) return [];

  const rows = await seasonEntryRows(w.season.id);
  const entries = new Map(rows.map((e) => [`${e.fplEntryId}:${e.gameweek}`, e]));
  const inherited = inheritedChips(w, rows);

  return [...played.values()]
    .filter(({ member: m }) => !w.teamById.get(m.teamId)?.removed)
    .map(({ member: m, gws: played }) => {
      let gws = 0, total = 0, hits = 0, chips = 0;
      let best: ManagerTotal["best"] = null;
      for (const [gw, countChips] of played) {
        const e = entries.get(`${m.fplEntryId}:${gw}`);
        if (!e) continue;
        const net = countedPoints(e, countChips, inherited) - e.transferCost;
        gws++;
        total += net;
        hits += e.transferCost;
        if (e.chip) chips++;
        if (!best || net > best.net) best = { gw, net };
      }
      return { member: m, team: w.teamById.get(m.teamId)!, gws, total, avg: gws ? total / gws : 0, best, hits, chips };
    })
    .filter((x) => x.gws > 0);
}

export function sortTotals(rows: ManagerTotal[], sort: ManagerSort): ManagerTotal[] {
  const key = (r: ManagerTotal) => (sort === "avg" ? r.avg : sort === "best" ? (r.best?.net ?? 0) : sort === "hits" ? r.hits : r.total);
  return [...rows].sort((a, b) => key(b) - key(a) || b.total - a.total || a.member.playerName.localeCompare(b.member.playerName));
}
