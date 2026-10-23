import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Member, Team } from "@/db/schema";
import { memberActive } from "./engine";
import type { World } from "./world";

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
 * only the gameweeks his team played in this competition (live ones included), chips per stage.
 */
export async function competitionManagerTotals(w: World, competitionId: number): Promise<ManagerTotal[]> {
  // team -> gameweeks it played in this competition, with that stage's chip rule
  const played = new Map<number, Map<number, boolean>>();
  for (const f of w.fixtures) {
    if (f.status === "scheduled" || !f.homeTeamId || !f.awayTeamId) continue;
    const round = w.roundById.get(f.roundId)!;
    const stage = w.stageById.get(round.stageId)!;
    if (stage.competitionId !== competitionId) continue;
    for (const id of [f.homeTeamId, f.awayTeamId]) {
      if (!played.has(id)) played.set(id, new Map());
      played.get(id)!.set(round.gameweek, stage.countChips);
    }
  }
  if (!played.size) return [];

  const rows = await db.select().from(schema.entryGameweeks).where(eq(schema.entryGameweeks.seasonId, w.season.id));
  const entries = new Map(rows.map((e) => [`${e.fplEntryId}:${e.gameweek}`, e]));

  return w.members
    .filter((m) => played.has(m.teamId) && !w.teamById.get(m.teamId)?.removed)
    .map((m) => {
      let gws = 0, total = 0, hits = 0, chips = 0;
      let best: ManagerTotal["best"] = null;
      for (const [gw, countChips] of played.get(m.teamId)!) {
        const e = memberActive(m, gw) ? entries.get(`${m.fplEntryId}:${gw}`) : undefined;
        if (!e) continue;
        const net = (countChips ? e.points : (e.noChipPoints ?? e.points)) - e.transferCost;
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
