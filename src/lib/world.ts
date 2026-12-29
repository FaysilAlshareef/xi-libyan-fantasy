import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type {
  Season, Competition, Stage, StageGroup, Round, Tie, Fixture, Team, Member, Penalty, Zone, Transfer, FixtureLineup, TransferWindow, HitViolation,
} from "@/db/schema";
import { buildTable, tieOutcome, type MatchLite, type TableRow, type TieOutcome } from "./standings";
import { lbl, nm, ordinalEn, type Locale, type T } from "./i18n";
import { allSeasons, currentSeason } from "./season";

/**
 * The whole league structure is small (a few hundred teams/fixtures), so every
 * page loads it once and derives tables, ties and qualifiers in memory.
 */
export type World = {
  season: Season;
  seasons: Season[];
  competitions: Competition[];
  stages: Stage[];
  groups: StageGroup[];
  groupTeams: { groupId: number; teamId: number }[];
  rounds: Round[];
  ties: Tie[];
  fixtures: Fixture[];
  teams: Team[];
  members: Member[];
  penalties: Penalty[];
  /** Teams over the transfer-hit limit (lib/hits.ts), cancelled ones included. */
  violations: HitViolation[];
  gwState: (typeof schema.gameweekState.$inferSelect)[];
  transfers: Transfer[];
  windows: TransferWindow[];
  /** Frozen line-ups of finished matches, by `${fixtureId}:${teamId}`. */
  lineups: Map<string, FixtureLineup[]>;
  // indexes
  teamById: Map<number, Team>;
  roundById: Map<number, Round>;
  stageById: Map<number, Stage>;
  groupById: Map<number, StageGroup>;
  compById: Map<number, Competition>;
  tieById: Map<number, Tie>;
};

/** Load one season (default: the current one). Teams are shared across seasons; everything else is per season. */
export async function loadWorld(seasonId?: number): Promise<World> {
  const seasons = await allSeasons();
  const season = (seasonId && seasons.find((s) => s.id === seasonId)) || (await currentSeason());
  const sid = season.id;
  const [allComps, allStages, allGroups, allGroupTeams, allRounds, allTies, allFixtures, teams, members, penalties, gwState, transfers, allLineups, windows, violations] =
    // One round trip to the database for all of them, instead of fourteen.
    await db.batch([
      db.select().from(schema.competitions).where(eq(schema.competitions.seasonId, sid)),
      db.select().from(schema.stages),
      db.select().from(schema.stageGroups),
      db.select().from(schema.groupTeams),
      db.select().from(schema.rounds),
      db.select().from(schema.ties),
      db.select().from(schema.fixtures),
      db.select().from(schema.teams),
      db.select().from(schema.members).where(eq(schema.members.seasonId, sid)),
      db.select().from(schema.penalties).where(eq(schema.penalties.seasonId, sid)),
      db.select().from(schema.gameweekState).where(eq(schema.gameweekState.seasonId, sid)),
      db.select().from(schema.transfers).where(eq(schema.transfers.seasonId, sid)),
      db.select().from(schema.fixtureLineups),
      db.select().from(schema.transferWindows).where(eq(schema.transferWindows.seasonId, sid)),
      db.select().from(schema.hitViolations).where(eq(schema.hitViolations.seasonId, sid)),
    ]);
  const competitions = allComps;
  const compIds = new Set(competitions.map((c) => c.id));
  const stages = allStages.filter((s) => compIds.has(s.competitionId));
  const stageIds = new Set(stages.map((s) => s.id));
  const groups = allGroups.filter((g) => stageIds.has(g.stageId));
  const groupIds = new Set(groups.map((g) => g.id));
  const groupTeams = allGroupTeams.filter((gt) => groupIds.has(gt.groupId));
  const rounds = allRounds.filter((r) => stageIds.has(r.stageId));
  const roundIds = new Set(rounds.map((r) => r.id));
  const ties = allTies.filter((t) => stageIds.has(t.stageId));
  const fixtures = allFixtures.filter((f) => roundIds.has(f.roundId));
  const fixtureIds = new Set(fixtures.map((f) => f.id));
  const lineups = new Map<string, FixtureLineup[]>();
  for (const l of allLineups) {
    if (!fixtureIds.has(l.fixtureId)) continue;
    const k = `${l.fixtureId}:${l.teamId}`;
    if (!lineups.has(k)) lineups.set(k, []);
    lineups.get(k)!.push(l);
  }
  transfers.sort((a, b) => b.gameweek - a.gameweek || b.id - a.id);

  competitions.sort((a, b) => a.sort - b.sort || a.id - b.id);
  stages.sort((a, b) => a.sort - b.sort || a.id - b.id);
  groups.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  rounds.sort((a, b) => a.gameweek - b.gameweek || a.number - b.number);
  ties.sort((a, b) => a.sort - b.sort || a.id - b.id);
  fixtures.sort((a, b) => a.sort - b.sort || a.id - b.id);
  const w: World = {
    season, seasons, competitions, stages, groups, groupTeams, rounds, ties, fixtures, teams, members, penalties, gwState,
    violations: violations.sort((a, b) => a.gameweek - b.gameweek || a.id - b.id),
    transfers, windows: windows.sort((a, b) => b.fromGw - a.fromGw || b.id - a.id), lineups,
    teamById: new Map(teams.map((t) => [t.id, t])),
    roundById: new Map(rounds.map((r) => [r.id, r])),
    stageById: new Map(stages.map((s) => [s.id, s])),
    groupById: new Map(groups.map((g) => [g.id, g])),
    compById: new Map(competitions.map((c) => [c.id, c])),
    tieById: new Map(ties.map((t) => [t.id, t])),
  };
  return w;
}

/** The competition a fixture belongs to. */
export function fixtureCompetition(w: World, f: Fixture): Competition {
  return w.compById.get(w.stageById.get(w.roundById.get(f.roundId)!.stageId)!.competitionId)!;
}

/**
 * The managers who count for `teamId` in match `f`: the frozen line-up once the match is final,
 * otherwise the team's managers that gameweek. Members are returned with
 * `teamId` set to this side, even if they have since moved.
 */
export function fixtureSide(w: World, f: Fixture, teamId: number): Member[] {
  const frozen = w.lineups.get(`${f.id}:${teamId}`);
  if (frozen) {
    const byId = new Map(w.members.map((m) => [m.id, m]));
    return frozen.map((l) => {
      const m = l.memberId ? byId.get(l.memberId) : undefined;
      return m
        ? { ...m, teamId }
        : { id: -l.fplEntryId, seasonId: w.season.id, teamId, fplEntryId: l.fplEntryId, playerName: l.playerName, entryName: l.entryName,
            fromGw: 1, toGw: null, isCaptain: false, sort: 99, createdAt: new Date(0) };
    });
  }
  const gw = w.roundById.get(f.roundId)!.gameweek;
  return w.members.filter((m) => m.teamId === teamId && m.fromGw <= gw && (m.toGw === null || gw < m.toGw));
}

export const zonesOf = (s: Stage): Zone[] => {
  try {
    return JSON.parse(s.zonesJson) as Zone[];
  } catch {
    return [];
  }
};

export function toLite(w: World, f: Fixture): MatchLite {
  return {
    homeTeamId: f.homeTeamId,
    awayTeamId: f.awayTeamId,
    homeScore: f.homeScore,
    awayScore: f.awayScore,
    status: f.status,
    forfeit: f.forfeit,
    gameweek: w.roundById.get(f.roundId)?.gameweek ?? 0,
  };
}

/** Has an effect: not cancelled, and confirmed where that is needed (removing a team). */
export const activeViolation = (v: HitViolation) => !v.waived && (v.effect !== "expel" || v.confirmed);

/** Transfer-hit violations that matter to a match: its competition and gameweek, either side, cancelled ones left out. */
export function fixtureViolations(w: World, f: Fixture): HitViolation[] {
  if (!w.violations.length) return [];
  const round = w.roundById.get(f.roundId)!;
  const compId = w.stageById.get(round.stageId)!.competitionId;
  return w.violations.filter((v) => !v.waived && v.gameweek === round.gameweek && v.competitionId === compId
    && (v.teamId === f.homeTeamId || v.teamId === f.awayTeamId));
}

/** Teams removed for a third offence and the gameweek it counts from: earlier results stay, later matches are lost. */
export function expulsions(violations: HitViolation[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const v of violations) {
    if (v.effect === "expel" && activeViolation(v)) out.set(v.teamId, Math.min(v.gameweek, out.get(v.teamId) ?? Infinity));
  }
  return out;
}

/** League points off in a stage's table: the admins' own deductions plus the automatic ones for transfer hits. */
export function tableDeductions(w: World, stageId: number, upToGameweek = Infinity): Map<number, number> {
  const out = new Map<number, number>();
  const add = (teamId: number, n: number) => out.set(teamId, (out.get(teamId) ?? 0) + n);
  for (const p of w.penalties) if (p.kind === "table" && p.stageId === stageId) add(p.teamId, p.points);
  for (const v of w.violations) {
    if (v.effect === "table" && v.stageId === stageId && v.gameweek <= upToGameweek && activeViolation(v)) add(v.teamId, v.points);
  }
  return out;
}

/** Teams removed before a group ended (they rank last in it). */
export function expelledInGroup(w: World, groupId: number, upToGameweek = Infinity): Set<number> {
  const end = Math.max(...w.fixtures.filter((f) => f.groupId === groupId).map((f) => w.roundById.get(f.roundId)?.gameweek ?? 0));
  return new Set([...expulsions(w.violations)].filter(([, gw]) => gw <= Math.min(end, upToGameweek)).map(([id]) => id));
}

/** Table (optionally as it stood after a gameweek) plus each team's movement since the previous round (positive = moved up). */
export function groupTableWithMovement(w: World, groupId: number, upToGameweek?: number): { rows: TableRow[]; moves: Map<number, number> } {
  const rows = groupTable(w, groupId, upToGameweek);
  const played = w.fixtures
    .filter((f) => f.groupId === groupId && f.status !== "scheduled")
    .map((f) => w.roundById.get(f.roundId)?.gameweek ?? 0)
    .filter((gw) => upToGameweek === undefined || gw <= upToGameweek);
  const moves = new Map<number, number>();
  if (!played.length) return { rows, moves };
  const latest = Math.max(...played);
  const before = groupTable(w, groupId, latest - 1);
  const prevPos = new Map(before.map((r, i) => [r.teamId, i]));
  rows.forEach((r, i) => moves.set(r.teamId, before.some((x) => x.played > 0) ? (prevPos.get(r.teamId) ?? i) - i : 0));
  return { rows, moves };
}

export function groupTable(w: World, groupId: number, upToGameweek?: number): TableRow[] {
  const group = w.groupById.get(groupId)!;
  const stage = w.stageById.get(group.stageId)!;
  const comp = w.compById.get(stage.competitionId)!;
  const teamIds = w.groupTeams
    .filter((gt) => gt.groupId === groupId)
    .map((gt) => gt.teamId)
    .filter((id) => !w.teamById.get(id)?.removed);
  const matches = w.fixtures
    .filter((f) => f.groupId === groupId)
    .map((f) => toLite(w, f))
    .filter((m) => upToGameweek === undefined || m.gameweek <= upToGameweek);
  return buildTable(teamIds, matches, {
    win: comp.winPoints,
    draw: comp.drawPoints,
    penalties: tableDeductions(w, stage.id, upToGameweek),
    names: new Map(w.teams.map((t) => [t.id, t.short])),
    last: expelledInGroup(w, groupId, upToGameweek),
  });
}

/** A group is finished only when every pair of its teams has met and every match is final,
 *  so a partly-loaded schedule never fills knockout slots early. */
export function groupComplete(w: World, groupId: number): boolean {
  const fx = w.fixtures.filter((f) => f.groupId === groupId);
  if (!fx.length || fx.some((f) => f.status !== "final")) return false;
  const teamIds = w.groupTeams.filter((gt) => gt.groupId === groupId).map((gt) => gt.teamId);
  const met = new Set(fx.map((f) => [f.homeTeamId, f.awayTeamId].sort().join("-")));
  for (let i = 0; i < teamIds.length; i++) {
    for (let j = i + 1; j < teamIds.length; j++) {
      if (!met.has([teamIds[i], teamIds[j]].sort().join("-"))) return false;
    }
  }
  return true;
}

export function tieLegs(w: World, tieId: number): Fixture[] {
  return w.fixtures
    .filter((f) => f.tieId === tieId)
    .sort((a, b) => (w.roundById.get(a.roundId)?.gameweek ?? 0) - (w.roundById.get(b.roundId)?.gameweek ?? 0));
}

export function tieResult(w: World, tieId: number): TieOutcome {
  const tie = w.tieById.get(tieId)!;
  return tieOutcome(tie, tieLegs(w, tieId).map((f) => toLite(w, f)));
}

/** Resolve a qualifier source to a team id, or null if not decided yet. */
export function resolveSource(w: World, source: string | null): number | null {
  if (!source) return null;
  const [kind, a, b] = source.split(":");
  if (kind === "group") {
    const gid = Number(a);
    if (!w.groupById.has(gid) || !groupComplete(w, gid)) return null;
    return groupTable(w, gid)[Number(b) - 1]?.teamId ?? null;
  }
  if (kind === "champion") {
    const g = w.groups.find((x) => x.stageId === Number(a));
    if (!g || !groupComplete(w, g.id)) return null;
    return groupTable(w, g.id)[0]?.teamId ?? null;
  }
  if (kind === "tie") {
    if (!w.tieById.has(Number(a))) return null;
    const r = tieResult(w, Number(a));
    if (!r.decided) return null;
    return b === "loser" ? r.loserId : r.winnerId;
  }
  return null;
}

/** Human label for a qualifier source, e.g. "Primary League · Group A · 12th". */
export function sourceLabel(w: World, source: string | null, t: T, locale: Locale): string {
  if (!source) return t("c.tbd");
  const [kind, a, b] = source.split(":");
  if (kind === "group") {
    const g = w.groupById.get(Number(a));
    const st = g && w.stageById.get(g.stageId);
    const comp = st && w.compById.get(st.competitionId);
    if (!g) return t("src.unknown");
    const n = Number(b);
    return t("src.group", { comp: nm(locale, comp), group: nm(locale, g), pos: locale === "en" ? ordinalEn(n) : t("src.pos", { n }) });
  }
  if (kind === "champion") {
    const st = w.stageById.get(Number(a));
    return st ? t("src.champion", { comp: nm(locale, w.compById.get(st.competitionId)) || nm(locale, st) }) : t("src.unknown");
  }
  if (kind === "tie") {
    const tie = w.tieById.get(Number(a));
    const st = tie && w.stageById.get(tie.stageId);
    const comp = st && w.compById.get(st.competitionId);
    if (!tie) return t("src.unknown");
    return t(b === "loser" ? "src.loser" : "src.winner", { comp: nm(locale, comp), tie: lbl(locale, tie) });
  }
  return source;
}

/** Every source option the admin can pick for a knockout slot. */
export function sourceOptions(w: World, t: T, locale: Locale): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  for (const st of w.stages) {
    if (st.type === "groups") {
      const gs = w.groups.filter((g) => g.stageId === st.id);
      if (gs.length === 1) out.push({ value: `champion:${st.id}`, label: `${sourceLabel(w, `champion:${st.id}`, t, locale)} (${nm(locale, st)})` });
      for (const g of gs) {
        const size = Math.max(w.groupTeams.filter((gt) => gt.groupId === g.id).length, 1);
        for (let p = 1; p <= size; p++) out.push({ value: `group:${g.id}:${p}`, label: sourceLabel(w, `group:${g.id}:${p}`, t, locale) });
      }
    } else {
      for (const tie of w.ties.filter((x) => x.stageId === st.id)) {
        out.push({ value: `tie:${tie.id}:winner`, label: sourceLabel(w, `tie:${tie.id}:winner`, t, locale) });
        out.push({ value: `tie:${tie.id}:loser`, label: sourceLabel(w, `tie:${tie.id}:loser`, t, locale) });
      }
    }
  }
  return out;
}

export function currentGameweekFromState(w: World): number | null {
  const live = w.gwState.filter((s) => s.liveSyncedAt && !s.endedAt && !s.finalSyncedAt).map((s) => s.gameweek);
  if (live.length) return Math.max(...live);
  const fin = w.gwState.filter((s) => s.endedAt || s.finalSyncedAt).map((s) => s.gameweek);
  return fin.length ? Math.max(...fin) : null;
}
