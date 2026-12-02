import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Fixture, Member, Team } from "@/db/schema";
import { memo } from "./cache";
import { seasonEntryRows } from "./view";
import { fixtureCompetition, fixtureSide, type World } from "./world";

type EntryRow = Awaited<ReturnType<typeof seasonEntryRows>>[number];

export type PlayerSummary = {
  fplEntryId: number;
  playerName: string;
  entryName: string;
  /** The membership shown as "current": the open one, else the latest. */
  member: Member;
  team: Team | undefined;
  memberships: Member[];
  rows: EntryRow[];
  gws: number;
  total: number;
  avg: number;
  best: { gw: number; net: number } | null;
  worst: { gw: number; net: number } | null;
  /** Average of the last five gameweeks. */
  form: number;
  hits: number;
  chips: number;
};

export type PlayerSort = "total" | "avg" | "form" | "best" | "hits";
export const PLAYER_SORTS: PlayerSort[] = ["total", "avg", "form", "best", "hits"];

const net = (r: EntryRow) => r.points - r.transferCost;

/** Every manager of the viewed season with his FPL season numbers (net of hits, chips counted). */
export async function playerSummaries(w: World): Promise<PlayerSummary[]> {
  const rows = await seasonEntryRows(w.season.id);
  const rowsByEntry = new Map<number, EntryRow[]>();
  for (const r of rows) {
    if (!rowsByEntry.has(r.fplEntryId)) rowsByEntry.set(r.fplEntryId, []);
    rowsByEntry.get(r.fplEntryId)!.push(r);
  }
  const byEntry = new Map<number, Member[]>();
  for (const m of w.members) {
    if (!byEntry.has(m.fplEntryId)) byEntry.set(m.fplEntryId, []);
    byEntry.get(m.fplEntryId)!.push(m);
  }
  return [...byEntry.entries()].map(([id, ms]) => {
    const memberships = [...ms].sort((a, b) => a.fromGw - b.fromGw || a.id - b.id);
    const member = memberships.find((m) => m.toGw === null) ?? memberships[memberships.length - 1];
    const own = (rowsByEntry.get(id) ?? []).sort((a, b) => a.gameweek - b.gameweek);
    let total = 0, hits = 0, chips = 0;
    let best: PlayerSummary["best"] = null, worst: PlayerSummary["worst"] = null;
    for (const r of own) {
      const n = net(r);
      total += n;
      hits += r.transferCost;
      if (r.chip) chips++;
      if (!best || n > best.net) best = { gw: r.gameweek, net: n };
      if (!worst || n < worst.net) worst = { gw: r.gameweek, net: n };
    }
    const last = own.slice(-5);
    return {
      fplEntryId: id, playerName: member.playerName, entryName: member.entryName, member, team: w.teamById.get(member.teamId),
      memberships, rows: own, gws: own.length, total, avg: own.length ? total / own.length : 0, best, worst,
      form: last.length ? last.reduce((s, r) => s + net(r), 0) / last.length : 0, hits, chips,
    };
  });
}

export function sortPlayers(list: PlayerSummary[], sort: PlayerSort) {
  const key = (p: PlayerSummary) =>
    sort === "avg" ? p.avg : sort === "form" ? p.form : sort === "best" ? (p.best?.net ?? 0) : sort === "hits" ? p.hits : p.total;
  return [...list].sort((a, b) => key(b) - key(a) || b.total - a.total || a.playerName.localeCompare(b.playerName));
}

export type Appearance = {
  f: Fixture;
  gw: number;
  competitionId: number;
  teamId: number;
  oppId: number;
  mine: number | null;
  theirs: number | null;
  /** His points in that match: chips stripped where the stage doesn't count them. */
  points: number | null;
};

/** Matches the manager played in this season: frozen line-ups for finished ones, current squads for live ones. */
export async function playerAppearances(w: World, fplEntryId: number): Promise<Appearance[]> {
  const rows = (await seasonEntryRows(w.season.id)).filter((r) => r.fplEntryId === fplEntryId);
  const byGw = new Map(rows.map((r) => [r.gameweek, r]));
  const out: Appearance[] = [];
  for (const f of w.fixtures) {
    if (f.status === "scheduled" || !f.homeTeamId || !f.awayTeamId) continue;
    const round = w.roundById.get(f.roundId)!;
    const stage = w.stageById.get(round.stageId)!;
    for (const [teamId, oppId, mine, theirs] of [
      [f.homeTeamId, f.awayTeamId, f.homeScore, f.awayScore],
      [f.awayTeamId, f.homeTeamId, f.awayScore, f.homeScore],
    ] as const) {
      if (!fixtureSide(w, f, teamId).some((m) => m.fplEntryId === fplEntryId)) continue;
      const r = byGw.get(round.gameweek);
      out.push({
        f, gw: round.gameweek, competitionId: fixtureCompetition(w, f).id, teamId, oppId, mine, theirs,
        points: r ? (stage.countChips ? r.points : (r.noChipPoints ?? r.points)) - r.transferCost : null,
      });
    }
  }
  return out.sort((a, b) => b.gw - a.gw || b.f.id - a.f.id);
}

/** Every season and team the manager has played for, newest first. */
export function playerCareer(fplEntryId: number) {
  return memo(`career:${fplEntryId}`, () =>
    db.select({ member: schema.members, season: schema.seasons })
      .from(schema.members)
      .innerJoin(schema.seasons, eq(schema.seasons.id, schema.members.seasonId))
      .where(eq(schema.members.fplEntryId, fplEntryId)),
  ).then((rows) => [...rows].sort((a, b) => b.season.id - a.season.id || b.member.fromGw - a.member.fromGw));
}
