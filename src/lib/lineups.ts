import "server-only";
import type { Member } from "@/db/schema";
import { buildLiveContext, getBootstrap, resolveLineup, type FplPick, type LineupSlot, type LiveContext } from "./fpl";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { forget, memo } from "./cache";
import { picksFor } from "./sync";
import type { World } from "./world";

/** `teamCode` is the Premier League club code, for its badge. */
export type LineupPlayer = LineupSlot & { name: string; club: string; teamCode: number | null };
export type ManagerLineup = { member: Member; chip: string | null; players: LineupPlayer[] };

type Picks = { picks: FplPick[]; chip: string | null };

/**
 * Every saved squad of a gameweek, read once and parsed once for all match and live pages
 * (a squad doesn't change after the deadline). Squads not saved yet are fetched from FPL, saved,
 * and the gameweek re-read.
 */
async function squads(seasonId: number, entryIds: number[], gw: number): Promise<Map<number, Picks>> {
  const key = `picks:${seasonId}:${gw}`;
  const load = () => memo(key, async () => {
    const rows = await db.select().from(schema.entryPicks).where(and(eq(schema.entryPicks.seasonId, seasonId), eq(schema.entryPicks.gameweek, gw)));
    return new Map(rows.map((r) => [r.fplEntryId, { picks: JSON.parse(r.picksJson) as FplPick[], chip: r.chip }]));
  });
  let all = await load();
  // Another page may be fetching one of these squads right now: wait for it instead of showing it as missing.
  const busy = entryIds.flatMap((id) => (all.has(id) ? [] : (fetching.get(`${gw}:${id}`) ?? [])));
  // Ask FPL at most every 2 minutes for a squad it didn't have (it opens them a while after the
  // deadline; a manager may also have no team that week).
  const missing = entryIds.filter((id) => !all.has(id) && Date.now() - (asked.get(`${gw}:${id}`) ?? 0) > 2 * 60_000);
  if (missing.length) {
    for (const id of missing) asked.set(`${gw}:${id}`, Date.now());
    const run = picksFor(missing, gw).then((x) => { if (x.size) forget(key); });
    for (const id of missing) fetching.set(`${gw}:${id}`, run);
    const done = () => { for (const id of missing) fetching.delete(`${gw}:${id}`); };
    run.then(done, done);
    busy.push(run);
  }
  if (busy.length) { await Promise.all(busy); all = await load(); }
  return all;
}
const asked = new Map<string, number>();
const fetching = new Map<string, Promise<void>>();

/** Player stats per gameweek, shared by every match page; re-read every minute until all its matches are over. */
const ctxCache = new Map<number, { at: number; ttl: number; ctx: Promise<LiveContext> }>();
function liveContext(gw: number): Promise<LiveContext> {
  const hit = ctxCache.get(gw);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.ctx;
  const ctx = buildLiveContext(gw);
  const entry = { at: Date.now(), ttl: 60_000, ctx };
  ctxCache.set(gw, entry);
  ctx.then((c) => { if (c.allFinished) entry.ttl = 60 * 60_000; }, () => ctxCache.delete(gw));
  return ctx;
}

/**
 * Each manager's squad for a gameweek with auto-subs and the armband resolved like the scores are.
 * FPL only serves the season being played, so archived seasons return null, as does any FPL failure.
 */
export async function lineupsFor(w: World, members: Member[], gw: number, opts: { stripChips: boolean; stripFor?: Set<number> }): Promise<ManagerLineup[] | null> {
  if (!w.season.isCurrent || !members.length) return null;
  try {
    const [picks, ctx, boot] = await Promise.all([
      squads(w.season.id, members.map((m) => m.fplEntryId), gw),
      liveContext(gw),
      getBootstrap(),
    ]);
    const element = new Map(boot.elements.map((e) => [e.id, e]));
    const club = new Map(boot.teams.map((t) => [t.id, t.short_name]));
    const code = new Map(boot.teams.map((t) => [t.id, t.code]));
    return members.flatMap((m) => {
      const p = picks.get(m.fplEntryId);
      if (!p) return [];
      const slots = resolveLineup(p.picks, p.chip, ctx, opts.stripChips || !!opts.stripFor?.has(m.fplEntryId));
      return [{
        member: m,
        chip: p.chip,
        players: slots.map((s) => {
          const e = element.get(s.pick.element);
          return { ...s, name: e?.web_name ?? `#${s.pick.element}`, club: (e && club.get(e.team)) ?? "", teamCode: (e && code.get(e.team)) ?? null };
        }),
      }];
    });
  } catch {
    return null;
  }
}

/** Still to come on: no minutes yet and his club has a match left. A player who played for 0 points isn't waiting. */
export const isWaiting = (p: LineupSlot) => !p.done && p.minutes === 0 && p.points === 0;

export type DiffRow = { element: number; name: string; club: string; type: number; points: number; waiting: boolean; home: number; away: number; diff: number; impact: number };

/**
 * Player difference between two teams, counted per side: a player's count is the sum of his multipliers
 * across that side's managers (captain ×2, Triple Captain ×3, bench 0 unless Bench Boost). Equal counts cancel;
 * impact = (home count − away count) × his points, so the impacts add up to the gap in raw points.
 */
export function playerDiff(home: ManagerLineup[], away: ManagerLineup[]): { rows: DiffRow[]; shared: DiffRow[] } {
  const all = new Map<number, DiffRow>();
  const add = (side: "home" | "away", lineups: ManagerLineup[]) => {
    for (const l of lineups) {
      for (const p of l.players) {
        const row = all.get(p.pick.element) ?? {
          element: p.pick.element, name: p.name, club: p.club, type: p.pick.element_type, points: p.points, waiting: isWaiting(p), home: 0, away: 0, diff: 0, impact: 0,
        };
        row[side] += p.mult;
        all.set(p.pick.element, row);
      }
    }
  };
  add("home", home);
  add("away", away);
  const rows: DiffRow[] = [], shared: DiffRow[] = [];
  for (const r of all.values()) {
    r.diff = r.home - r.away;
    r.impact = r.diff * r.points;
    if (r.diff !== 0) rows.push(r);
    else if (r.home > 0) shared.push(r);
  }
  rows.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact) || Math.abs(b.diff) - Math.abs(a.diff) || b.points - a.points);
  shared.sort((a, b) => b.home - a.home || b.points - a.points);
  return { rows, shared };
}
