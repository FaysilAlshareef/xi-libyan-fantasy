import "server-only";
import type { schema } from "@/db";
import type { Fixture, Member } from "@/db/schema";
import { memberActive } from "./engine";
import { matchResult } from "./standings";
import { seasonEntryRows } from "./view";
import type { World } from "./world";

type EntryRow = typeof schema.entryGameweeks.$inferSelect;
export type Week = { gw: number; value: number; live: boolean; chip: string | null; hit: number };
export type SideStats = { weeks: Week[]; total: number; avg: number; best: Week | null; worst: Week | null; hits: number; chips: { gw: number; chip: string }[] };

export async function seasonEntries(w: World): Promise<Map<string, EntryRow>> {
  const rows = await seasonEntryRows(w.season.id);
  return new Map(rows.map((r) => [`${r.fplEntryId}:${r.gameweek}`, r]));
}

const gameweeksOf = (entries: Map<string, EntryRow>) => [...new Set([...entries.values()].map((r) => r.gameweek))].sort((a, b) => a - b);

/** Net points (after hits, chips counted) per gameweek of a set of managers: one manager, or a team's active managers. */
function weekly(entries: Map<string, EntryRow>, members: Member[]): Week[] {
  return gameweeksOf(entries).flatMap((gw) => {
    let value = 0, hit = 0, live = false, any = false;
    let chip: string | null = null;
    for (const m of members) {
      const r = memberActive(m, gw) ? entries.get(`${m.fplEntryId}:${gw}`) : undefined;
      if (!r) continue;
      any = true;
      value += r.points - r.transferCost;
      hit += r.transferCost;
      live ||= !r.isFinal;
      chip ??= r.chip;
    }
    return any ? [{ gw, value, live, chip: members.length === 1 ? chip : null, hit }] : [];
  });
}

function stats(weeks: Week[], chips: { gw: number; chip: string }[]): SideStats {
  const total = weeks.reduce((s, x) => s + x.value, 0);
  const done = weeks.filter((x) => !x.live);
  return {
    weeks, total, chips,
    avg: weeks.length ? total / weeks.length : 0,
    best: done.reduce<Week | null>((a, b) => (!a || b.value > a.value ? b : a), null),
    worst: done.reduce<Week | null>((a, b) => (!a || b.value < a.value ? b : a), null),
    hits: weeks.reduce((s, x) => s + x.hit, 0),
  };
}

const chipsOf = (entries: Map<string, EntryRow>, members: Member[]) =>
  [...entries.values()]
    .filter((r) => r.chip && members.some((m) => m.fplEntryId === r.fplEntryId && memberActive(m, r.gameweek)))
    .map((r) => ({ gw: r.gameweek, chip: r.chip! }))
    .sort((a, b) => a.gw - b.gw);

export function teamStats(w: World, entries: Map<string, EntryRow>, teamId: number): SideStats {
  const members = w.members.filter((m) => m.teamId === teamId);
  return stats(weekly(entries, members), chipsOf(entries, members));
}

export function managerStats(entries: Map<string, EntryRow>, member: Member): SideStats {
  return stats(weekly(entries, [member]), chipsOf(entries, [member]));
}

/** Matches between two teams this season, any competition, oldest first. */
export function headToHead(w: World, a: number, b: number): Fixture[] {
  return w.fixtures
    .filter((f) => (f.homeTeamId === a && f.awayTeamId === b) || (f.homeTeamId === b && f.awayTeamId === a))
    .sort((x, y) => (w.roundById.get(x.roundId)?.gameweek ?? 0) - (w.roundById.get(y.roundId)?.gameweek ?? 0));
}

/** Won / drawn / lost from `teamId`'s point of view over finished matches. */
export function record(fixtures: Fixture[], teamId: number) {
  let won = 0, drawn = 0, lost = 0, gf = 0, ga = 0;
  for (const f of fixtures) {
    if (f.status !== "final" || f.homeScore === null || f.awayScore === null) continue;
    const mine = f.homeTeamId === teamId ? f.homeScore : f.awayScore;
    const theirs = f.homeTeamId === teamId ? f.awayScore : f.homeScore;
    gf += mine; ga += theirs;
    const res = matchResult(f, teamId);
    if (res === "W") won++; else if (res === "L") lost++; else drawn++;
  }
  return { played: won + drawn + lost, won, drawn, lost, gf, ga };
}

/** Gameweeks both sides have points for: who scored more each week. */
export function weeksWon(a: Week[], b: Week[]) {
  const bBy = new Map(b.map((x) => [x.gw, x.value]));
  let aWins = 0, bWins = 0, level = 0;
  for (const x of a) {
    const y = bBy.get(x.gw);
    if (y === undefined) continue;
    if (x.value > y) aWins++; else if (x.value < y) bWins++; else level++;
  }
  return { aWins, bWins, level };
}
