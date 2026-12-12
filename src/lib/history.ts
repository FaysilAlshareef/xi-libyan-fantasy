import "server-only";
import { and, eq, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { memo } from "./cache";

/** Every finished match between two teams, in every season and competition, newest first. */
export function headToHead(a: number, b: number) {
  const [x, y] = a < b ? [a, b] : [b, a];
  return memo(`h2h:${x}:${y}`, () =>
    db.select({ f: schema.fixtures, round: schema.rounds, stage: schema.stages, comp: schema.competitions, season: schema.seasons })
      .from(schema.fixtures)
      .innerJoin(schema.rounds, eq(schema.rounds.id, schema.fixtures.roundId))
      .innerJoin(schema.stages, eq(schema.stages.id, schema.rounds.stageId))
      .innerJoin(schema.competitions, eq(schema.competitions.id, schema.stages.competitionId))
      .innerJoin(schema.seasons, eq(schema.seasons.id, schema.competitions.seasonId))
      .where(and(
        eq(schema.fixtures.status, "final"),
        or(
          and(eq(schema.fixtures.homeTeamId, x), eq(schema.fixtures.awayTeamId, y)),
          and(eq(schema.fixtures.homeTeamId, y), eq(schema.fixtures.awayTeamId, x)),
        ),
      )),
  ).then((rows) => [...rows].sort((p, q) => q.season.id - p.season.id || q.round.gameweek - p.round.gameweek || q.f.id - p.f.id));
}
