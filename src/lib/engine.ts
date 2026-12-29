import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Fixture, Member } from "@/db/schema";
import { dataChanged } from "./cache";
import { countedPoints, inheritedChips } from "./chips";
import { applyHitRules, violationKey } from "./hits";
import { fixtureSide, loadWorld, resolveSource, type World } from "./world";

type EntryRow = typeof schema.entryGameweeks.$inferSelect;

export const memberActive = (m: Member, gw: number) => m.fromGw <= gw && (m.toGw === null || gw < m.toGw);

/**
 * Team score in a match: sum of the side's managers' net points (after hits) minus score penalties.
 * `side` is `fixtureSide(...)`: the frozen line-up once the match is final.
 */
export function teamScore(
  w: World,
  entries: Map<string, EntryRow>,
  teamId: number,
  side: Member[],
  gw: number,
  countChips: boolean,
  competitionId: number,
  inherited: Map<string, unknown>,
): number {
  let total = 0;
  for (const m of side) {
    const e = entries.get(`${m.fplEntryId}:${gw}`);
    if (!e) continue;
    total += countedPoints(e, countChips, inherited) - e.transferCost;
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
  const inherited = inheritedChips(w, entryRows);

  const changedFixtures = new Map<number, Fixture>();
  const changedTies = new Set<number>();
  const oldViolations = w.violations;

  for (let pass = 0; pass < 6; pass++) {
    // 1. scores
    for (const f of w.fixtures) {
      const round = w.roundById.get(f.roundId)!;
      const stage = w.stageById.get(round.stageId)!;
      let status = gwStatus(w, round.gameweek);
      let hs: number | null = null, as: number | null = null;
      if (!f.homeTeamId || !f.awayTeamId) status = "scheduled";
      else if (status !== "scheduled") {
        hs = teamScore(w, entries, f.homeTeamId, fixtureSide(w, f, f.homeTeamId), round.gameweek, stage.countChips, stage.competitionId, inherited);
        as = teamScore(w, entries, f.awayTeamId, fixtureSide(w, f, f.awayTeamId), round.gameweek, stage.countChips, stage.competitionId, inherited);
      }
      if (f.status !== status || f.homeScore !== hs || f.awayScore !== as) {
        f.status = status; f.homeScore = hs; f.awayScore = as;
        changedFixtures.set(f.id, f);
      }
    }
    // 2. transfer-hit limits: league points off, matches lost by rule
    w.violations = applyHitRules(w, entries, (f) => changedFixtures.set(f.id, f));
    // 3. knockout slots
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

  // 4. freeze line-ups of finished matches, so later transfers never change them.
  //    A line-up is dropped again if the match stops being final or a knockout slot changes team.
  const newLineups: (typeof schema.fixtureLineups.$inferInsert)[] = [];
  const staleLineups: { fixtureId: number; teamId: number }[] = [];
  for (const f of w.fixtures) {
    const sides = f.status === "final" && f.homeTeamId && f.awayTeamId ? [f.homeTeamId, f.awayTeamId] : [];
    for (const key of [...w.lineups.keys()].filter((k) => k.startsWith(`${f.id}:`))) {
      const teamId = Number(key.split(":")[1]);
      if (!sides.includes(teamId)) { staleLineups.push({ fixtureId: f.id, teamId }); w.lineups.delete(key); }
    }
    for (const teamId of sides) {
      if (w.lineups.has(`${f.id}:${teamId}`)) continue;
      const rows = fixtureSide(w, f, teamId).map((m) => ({
        fixtureId: f.id, teamId, fplEntryId: m.fplEntryId, memberId: m.id > 0 ? m.id : null, playerName: m.playerName, entryName: m.entryName,
      }));
      w.lineups.set(`${f.id}:${teamId}`, rows);
      newLineups.push(...rows);
    }
  }

  const now = new Date();
  const kept = new Set(w.violations.map(violationKey));
  const same = new Map(oldViolations.map((v) => [violationKey(v), v]));
  const newViolations = w.violations.filter((v) => {
    const old = same.get(violationKey(v));
    return !old || old.hits !== v.hits || old.limit !== v.limit || old.effect !== v.effect || old.number !== v.number || old.points !== v.points || old.stageId !== v.stageId;
  });
  const stmts = [
    ...oldViolations.filter((v) => !kept.has(violationKey(v))).map((v) => db.delete(schema.hitViolations).where(eq(schema.hitViolations.id, v.id))),
    ...newViolations.map((v) => {
      // The admin's decision (waived, confirmed) is never written here.
      const set = { hits: v.hits, limit: v.limit, effect: v.effect, number: v.number, points: v.points, stageId: v.stageId };
      return db.insert(schema.hitViolations)
        .values({ ...set, seasonId: v.seasonId, teamId: v.teamId, gameweek: v.gameweek, competitionId: v.competitionId })
        .onConflictDoUpdate({ target: [schema.hitViolations.teamId, schema.hitViolations.gameweek, schema.hitViolations.competitionId], set });
    }),
    ...staleLineups.map((x) => db.delete(schema.fixtureLineups).where(and(eq(schema.fixtureLineups.fixtureId, x.fixtureId), eq(schema.fixtureLineups.teamId, x.teamId)))),
    ...chunk(newLineups, 50).map((rows) => db.insert(schema.fixtureLineups).values(rows).onConflictDoNothing()),
    ...[...changedFixtures.values()].map((f) =>
      db.update(schema.fixtures)
        .set({ homeTeamId: f.homeTeamId, awayTeamId: f.awayTeamId, homeScore: f.homeScore, awayScore: f.awayScore, status: f.status, forfeit: f.forfeit, updatedAt: now })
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

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/** Throw away a match's frozen line-ups so the next recompute takes them from current memberships. */
export async function unfreezeFixtures(fixtureIds: number[]) {
  if (fixtureIds.length) await db.delete(schema.fixtureLineups).where(inArray(schema.fixtureLineups.fixtureId, fixtureIds));
}
