import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Fixture, FplProfile, Member, Team } from "@/db/schema";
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
  /** FPL's own numbers (global rank, value…); missing until the daily sync has run for him. */
  profile: FplProfile | undefined;
  ratings: Ratings;
};

/** Card ratings, 40–99, against the rest of the league (global rank against everyone in FPL). */
export type Ratings = {
  overall: number;
  /** points per gameweek */ pts: number;
  /** last five gameweeks */ frm: number;
  /** steady scores */ con: number;
  /** global rank */ rnk: number;
  /** few hits */ dis: number;
  /** few points left on the bench */ ben: number;
  tier: "icon" | "gold" | "silver" | "bronze";
};
export const RATING_KEYS = ["pts", "frm", "con", "rnk", "dis", "ben"] as const;

/** Share of `values` below `v` (ties count half), 0–1. */
function percentile(values: number[], v: number) {
  if (values.length < 2) return 0.5;
  let below = 0, equal = 0;
  for (const x of values) { if (x < v) below++; else if (x === v) equal++; }
  return (below + (equal - 1) / 2) / (values.length - 1);
}
const scale = (pct: number) => Math.round(45 + 54 * Math.min(1, Math.max(0, pct)));
/** 1k → 99, 10k → 88, 100k → 77, 1M → 66, 10M → 55. */
const rankScore = (rank: number) => Math.max(40, Math.min(99, Math.round(99 - 11 * Math.log10(Math.max(rank, 1000) / 1000))));
const tierOf = (overall: number): Ratings["tier"] => (overall >= 85 ? "icon" : overall >= 75 ? "gold" : overall >= 65 ? "silver" : "bronze");

function rate(list: Omit<PlayerSummary, "ratings">[]): Map<number, Ratings> {
  const played = list.filter((p) => p.gws > 0);
  const stats = new Map(played.map((p) => {
    const nets = p.rows.map(net);
    const sd = Math.sqrt(nets.reduce((s, n) => s + (n - p.avg) ** 2, 0) / nets.length);
    const bench = p.profile?.benchPoints != null && p.gws ? p.profile.benchPoints / p.gws : null;
    return [p.fplEntryId, { avg: p.avg, form: p.form, sd, hits: p.hits / p.gws, bench, rank: p.profile?.overallRank ?? null }];
  }));
  const all = [...stats.values()];
  const col = <K extends keyof (typeof all)[number]>(k: K) => all.map((s) => s[k]).filter((x): x is number => x !== null) as number[];
  const avgs = col("avg"), forms = col("form"), sds = col("sd").map((x) => -x), hits = col("hits").map((x) => -x), benches = col("bench").map((x) => -x);
  const out = new Map<number, Ratings>();
  for (const p of list) {
    const s = stats.get(p.fplEntryId);
    if (!s) { out.set(p.fplEntryId, { overall: 45, pts: 45, frm: 45, con: 45, rnk: 45, dis: 45, ben: 45, tier: "bronze" }); continue; }
    const pts = scale(percentile(avgs, s.avg));
    const r = {
      pts, frm: scale(percentile(forms, s.form)), con: scale(percentile(sds, -s.sd)),
      // Without his FPL profile yet, his league scoring stands in for the global rank.
      rnk: s.rank ? rankScore(s.rank) : pts,
      dis: scale(percentile(hits, -s.hits)), ben: s.bench === null ? 70 : scale(percentile(benches, -s.bench)),
    };
    const overall = Math.round(0.3 * r.rnk + 0.25 * r.pts + 0.15 * r.frm + 0.1 * r.con + 0.1 * r.dis + 0.1 * r.ben);
    out.set(p.fplEntryId, { ...r, overall, tier: tierOf(overall) });
  }
  return out;
}

/** FPL profiles of the season's managers, by FPL id. */
export function seasonProfiles(seasonId: number): Promise<Map<number, FplProfile>> {
  return memo(`profiles:${seasonId}`, () =>
    db.select().from(schema.fplProfiles).where(eq(schema.fplProfiles.seasonId, seasonId)),
  ).then((rows) => new Map(rows.map((r) => [r.fplEntryId, r])));
}

export type PlayerSort = "rating" | "total" | "avg" | "form" | "rank" | "hits";
export const PLAYER_SORTS: PlayerSort[] = ["rating", "total", "avg", "form", "rank", "hits"];

const net = (r: EntryRow) => r.points - r.transferCost;

/** Every manager of the viewed season with his FPL season numbers (net of hits, chips counted). */
export async function playerSummaries(w: World): Promise<PlayerSummary[]> {
  const [rows, profiles] = await Promise.all([seasonEntryRows(w.season.id), seasonProfiles(w.season.id)]);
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
  const list = [...byEntry.entries()].map(([id, ms]) => {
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
      form: last.length ? last.reduce((s, r) => s + net(r), 0) / last.length : 0, hits, chips, profile: profiles.get(id),
    };
  });
  const ratings = rate(list);
  return list.map((p) => ({ ...p, ratings: ratings.get(p.fplEntryId)! }));
}

export function sortPlayers(list: PlayerSummary[], sort: PlayerSort) {
  // Higher is better for every key; a better global rank is a smaller number.
  const key = (p: PlayerSummary) =>
    sort === "rating" ? p.ratings.overall : sort === "avg" ? p.avg : sort === "form" ? p.form
      : sort === "rank" ? -(p.profile?.overallRank ?? Infinity) : sort === "hits" ? p.hits : p.total;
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
