import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Fixture, Member } from "@/db/schema";
import { dataChanged } from "./cache";
import { loadWorld, resolveSource, type World } from "./world";

type EntryRow = typeof schema.entryGameweeks.$inferSelect;

export const memberActive = (m: Member, gw: number) => m.fromGw <= gw && (m.toGw === null || gw < m.toGw);

/** Team score in a gameweek: sum of members' net points (after hits) minus score penalties. */
export function teamScore(
  w: World,
  entries: Map<string, EntryRow>,
  teamId: number,
  gw: number,
  countChips: boolean,
  competitionId: number,
): number {
  let total = 0;
  for (const m of w.members) {
    if (m.teamId !== teamId || !memberActive(m, gw)) continue;
    const e = entries.get(`${m.fplEntryId}:${gw}`);
    if (!e) continue;
    const pts = countChips ? e.points : (e.noChipPoints ?? e.points);
    total += pts - e.transferCost;
  }
  for (const p of w.penalties) {
    if (p.kind === "score" && p.teamId === teamId && p.gameweek === gw && (p.competitionId === null || p.competitionId === competitionId)) {
      total -= p.points;
    }
  }
  return total;
}

function gwStatus(w: World, gw: number): Fixture["status"] {
  const s = w.gwState.find((x) => x.gameweek === gw);
  if (s?.finalSyncedAt || s?.endedAt) return "final";
  if (s?.liveSyncedAt) return "live";
  return "scheduled";
}

/**
 * Recalculate every fixture score and fill knockout slots whose source is decided.
 * Runs after each sync and after any admin change. Idempotent.
 */
export async function recomputeAll(seasonId?: number): Promise<{ fixtures: number; ties: number }> {
  const w = await loadWorld(seasonId);
  const entryRows = await db.select().from(schema.entryGameweeks).where(eq(schema.entryGameweeks.seasonId, w.season.id));
  const entries = new Map(entryRows.map((e) => [`${e.fplEntryId}:${e.gameweek}`, e]));

  const changedFixtures = new Map<number, Fixture>();
  const changedTies = new Set<number>();

  for (let pass = 0; pass < 6; pass++) {
    // 1. scores
    for (const f of w.fixtures) {
      const round = w.roundById.get(f.roundId)!;
      const stage = w.stageById.get(round.stageId)!;
      let status = gwStatus(w, round.gameweek);
      let hs: number | null = null, as: number | null = null;
      if (!f.homeTeamId || !f.awayTeamId) status = "scheduled";
      else if (status !== "scheduled") {
        hs = teamScore(w, entries, f.homeTeamId, round.gameweek, stage.countChips, stage.competitionId);
        as = teamScore(w, entries, f.awayTeamId, round.gameweek, stage.countChips, stage.competitionId);
      }
      if (f.status !== status || f.homeScore !== hs || f.awayScore !== as) {
        f.status = status; f.homeScore = hs; f.awayScore = as;
        changedFixtures.set(f.id, f);
      }
    }
    // 2. knockout slots
    let tieChanged = false;
    for (const t of w.ties) {
      const a = t.sourceA ? resolveSource(w, t.sourceA) : t.teamAId;
      const b = t.sourceB ? resolveSource(w, t.sourceB) : t.teamBId;
      if (a === t.teamAId && b === t.teamBId) continue;
      t.teamAId = a; t.teamBId = b;
      changedTies.add(t.id);
      tieChanged = true;
      for (const f of w.fixtures.filter((x) => x.tieId === t.id)) {
        const leg2 = w.roundById.get(f.roundId)?.leg === 2;
        f.homeTeamId = leg2 ? b : a;
        f.awayTeamId = leg2 ? a : b;
        changedFixtures.set(f.id, f);
      }
    }
    if (!tieChanged) break;
  }

  const now = new Date();
  const stmts = [
    ...[...changedFixtures.values()].map((f) =>
      db.update(schema.fixtures)
        .set({ homeTeamId: f.homeTeamId, awayTeamId: f.awayTeamId, homeScore: f.homeScore, awayScore: f.awayScore, status: f.status, updatedAt: now })
        .where(eq(schema.fixtures.id, f.id)),
    ),
    ...[...changedTies].map((id) => {
      const t = w.tieById.get(id)!;
      return db.update(schema.ties).set({ teamAId: t.teamAId, teamBId: t.teamBId }).where(eq(schema.ties.id, id));
    }),
  ];
  if (stmts.length) await db.batch(stmts as [typeof stmts[number], ...typeof stmts]);
  // Every sync and admin change ends here, after points and scores were written.
  dataChanged();
  return { fixtures: changedFixtures.size, ties: changedTies.size };
}
