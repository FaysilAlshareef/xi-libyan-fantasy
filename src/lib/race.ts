import type { Zone } from "@/db/schema";
import { buildTable } from "./standings";
import { expelledInGroup, tableDeductions, toLite, zonesOf, type World } from "./world";

export type RaceRow = {
  teamId: number;
  pos: number;
  points: number;
  left: number;
  max: number;
  /** Best and worst place he can still finish, whatever the other results (ties counted against him). */
  best: number;
  worst: number;
  /** Points he needs to be sure of the first zone (e.g. the knockout places) on his own; null if he can't. */
  clinch: number | null;
};

/**
 * What's still possible in a group: points from finished matches only, each remaining match worth
 * a win. Bounds treat every other team independently, so they are safe (never claim too much)
 * though a real finish may be decided sooner.
 */
export function groupRace(w: World, groupId: number): { rows: RaceRow[]; zones: Zone[] } {
  const group = w.groupById.get(groupId)!;
  const stage = w.stageById.get(group.stageId)!;
  const comp = w.compById.get(stage.competitionId)!;
  const teamIds = w.groupTeams.filter((g) => g.groupId === groupId).map((g) => g.teamId).filter((id) => !w.teamById.get(id)?.removed);
  // A removed team keeps its results but finishes last.
  const gone = expelledInGroup(w, groupId);
  const fixtures = w.fixtures.filter((f) => f.groupId === groupId);
  const table = buildTable(teamIds, fixtures.filter((f) => f.status === "final").map((f) => toLite(w, f)), {
    win: comp.winPoints, draw: comp.drawPoints, penalties: tableDeductions(w, stage.id), names: new Map(w.teams.map((t) => [t.id, t.short])), last: gone,
  });
  const left = new Map(teamIds.map((id) => [id, gone.has(id) ? 0 : fixtures.filter((f) => f.status !== "final" && (f.homeTeamId === id || f.awayTeamId === id)).length]));
  const base = table.map((r, i) => ({ teamId: r.teamId, pos: i + 1, points: r.points, left: left.get(r.teamId) ?? 0, max: r.points + comp.winPoints * (left.get(r.teamId) ?? 0) }));
  const zones = zonesOf(stage);
  const top = zones.find((z) => z.from === 1);
  const rows = base.map((me) => {
    if (gone.has(me.teamId)) return { ...me, best: me.pos, worst: me.pos, clinch: null };
    const others = base.filter((o) => o.teamId !== me.teamId && !gone.has(o.teamId));
    const best = 1 + others.filter((o) => o.points > me.max).length;
    const worst = 1 + others.filter((o) => o.max >= me.points).length;
    let clinch: number | null = null;
    if (top) {
      const maxes = others.map((o) => o.max).sort((a, b) => b - a);
      const bar = maxes[top.to - 1];
      const need = bar === undefined ? 0 : Math.max(0, bar - me.points + 1);
      clinch = need <= me.max - me.points ? need : null;
    }
    return { ...me, best, worst, clinch };
  });
  return { rows, zones };
}

/** A zone's fate for a team: certain, impossible, or still open. */
export const zoneFate = (r: RaceRow, z: Zone): "in" | "out" | "open" =>
  r.best >= z.from && r.worst <= z.to ? "in" : r.worst < z.from || r.best > z.to ? "out" : "open";
