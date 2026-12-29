/**
 * The league's limits on a team's transfer hits in one gameweek (rules 5–9, 2026), worked out from
 * the managers' FPL hits after every sync. A penalty starts only above the limit.
 *
 *  - League tables: league points off (9, then 15); the match result stands. The third offence
 *    removes the team, once an admin confirms it.
 *  - Cup groups: the team loses that match.
 *  - Knockouts of any competition: the team loses and is out; the opponent goes through.
 */
import type { schema } from "@/db";
import type { Competition, Fixture, HitViolation, Round, Stage } from "@/db/schema";
import { activeViolation, expulsions, fixtureSide, type World } from "./world";

type EntryRow = typeof schema.entryGameweeks.$inferSelect;

export const HIT_LIMIT = 16;
/** The league group stage's rounds 29 and 30. */
export const LAST_ROUNDS_LIMIT = 12;
const LAST_ROUNDS = new Set([29, 30]);
/** League points off for the first and second offence. */
const TABLE_POINTS = [9, 15];

export function hitLimit(comp: Pick<Competition, "kind">, stage: Pick<Stage, "type">, round: Pick<Round, "number">): number {
  return comp.kind === "league" && stage.type === "groups" && LAST_ROUNDS.has(round.number) ? LAST_ROUNDS_LIMIT : HIT_LIMIT;
}

export const violationKey = (v: Pick<HitViolation, "teamId" | "gameweek" | "competitionId">) => `${v.teamId}:${v.gameweek}:${v.competitionId}`;

/**
 * Finds every violation and marks the matches lost by rule (`fixture.forfeit`), calling `changed`
 * for each match whose mark moved. An admin's earlier decision on a violation is kept.
 */
export function applyHitRules(w: World, entries: Map<string, EntryRow>, changed: (f: Fixture) => void): HitViolation[] {
  const decided = new Map(w.violations.map((v) => [violationKey(v), v]));
  const matches = w.fixtures
    .filter((f) => f.homeTeamId && f.awayTeamId)
    .map((f) => {
      const round = w.roundById.get(f.roundId)!;
      const stage = w.stageById.get(round.stageId)!;
      return { f, round, stage, comp: w.compById.get(stage.competitionId)! };
    })
    .sort((a, b) => a.round.gameweek - b.round.gameweek);

  const found = new Map<string, HitViolation>();
  /** League offences so far, by team. */
  const offences = new Map<number, number>();
  for (const { f, round, stage, comp } of matches) {
    if (f.status === "scheduled") continue;
    for (const teamId of [f.homeTeamId!, f.awayTeamId!]) {
      const hits = fixtureSide(w, f, teamId).reduce((s, m) => s + (entries.get(`${m.fplEntryId}:${round.gameweek}`)?.transferCost ?? 0), 0);
      const limit = hitLimit(comp, stage, round);
      const key = violationKey({ teamId, gameweek: round.gameweek, competitionId: comp.id });
      if (hits <= limit || found.has(key)) continue;
      const before = decided.get(key);
      const waived = before?.waived ?? false;
      const table = stage.type === "groups" && comp.kind === "league";
      let number: number | null = null, points = 0;
      if (table && !waived) {
        number = (offences.get(teamId) ?? 0) + 1;
        offences.set(teamId, number);
        points = TABLE_POINTS[number - 1] ?? 0;
      }
      found.set(key, {
        id: before?.id ?? 0, seasonId: w.season.id, teamId, gameweek: round.gameweek, competitionId: comp.id, stageId: stage.id,
        hits, limit, number, points, waived, confirmed: before?.confirmed ?? false,
        effect: stage.type === "knockout" ? "out" : !table ? "match" : number !== null && number > TABLE_POINTS.length ? "expel" : "table",
        createdAt: before?.createdAt ?? new Date(),
      });
    }
  }
  const violations = [...found.values()];

  const removedFrom = expulsions(violations);
  const active = violations.filter(activeViolation);
  const loses = (teamId: number, gw: number, comp: Competition, stage: Stage) =>
    (removedFrom.get(teamId) ?? Infinity) <= gw
    || active.some((v) => v.teamId === teamId && v.competitionId === comp.id
      && ((v.effect === "match" && v.gameweek === gw) || (v.effect === "out" && stage.type === "knockout" && v.gameweek <= gw)));
  for (const { f, round, stage, comp } of matches) {
    const home = loses(f.homeTeamId!, round.gameweek, comp, stage);
    const away = loses(f.awayTeamId!, round.gameweek, comp, stage);
    const forfeit = home && away ? "both" : home ? "home" : away ? "away" : null;
    if (f.forfeit !== forfeit) { f.forfeit = forfeit; changed(f); }
  }
  return violations;
}
