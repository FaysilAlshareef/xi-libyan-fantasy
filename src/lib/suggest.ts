import "server-only";
import type { Fixture, Member } from "@/db/schema";
import { memberActive } from "./engine";
import { getBootstrap, getFixtures, getHistory, getLive, type FplHistory, type FplPick } from "./fpl";
import { lineupsFor, type ManagerLineup } from "./lineups";
import { bestXi, freeTransfers, project, transferIdeas, type Projection, type TransferIdea } from "./suggest-core";
import { sortMembers } from "./view";
import type { World } from "./world";

/** Gameweeks a transfer is judged over, and past ones that show who is playing. */
export const HORIZON = 3;
const RECENT = 4;
/** Line-ups looked back at: the last captains, and the squad from before a Free Hit. */
const LOOK_BACK = 3;

/** FPL answers kept for a while: these move a few times a day, not by the minute like live scores. */
function kept<T>(ttlMs: number, max: number) {
  const store = new Map<string, { at: number; value: Promise<T> }>();
  return (key: string, load: () => Promise<T>): Promise<T> => {
    const hit = store.get(key);
    if (hit && Date.now() - hit.at < ttlMs) return hit.value;
    const value = load();
    store.delete(key);
    store.set(key, { at: Date.now(), value });
    value.catch(() => { if (store.get(key)?.value === value) store.delete(key); });
    while (store.size > max) store.delete(store.keys().next().value!);
    return value;
  };
}
const projections = kept<Map<number, Projection>>(10 * 60_000, 3);
const histories = kept<FplHistory>(10 * 60_000, 200);

/** Every player's estimate for the HORIZON gameweeks from `gw`. */
function projectionsFor(gw: number, lastGw: number) {
  return projections(`${gw}:${lastGw}`, async () => {
    const boot = await getBootstrap();
    // Only gameweeks that are over: one still being played would look like minutes missed.
    const past = boot.events.filter((e) => e.finished && e.id <= lastGw).map((e) => e.id).slice(-RECENT);
    const ahead = Array.from({ length: HORIZON }, (_, i) => gw + i).filter((g) => g <= boot.events.length);
    const [recent, fixtures] = await Promise.all([Promise.all(past.map(getLive)), Promise.all(ahead.map(getFixtures))]);
    return project(boot, recent.map((r) => new Map(r.elements.map((e) => [e.id, { minutes: e.stats.minutes, points: e.stats.total_points }]))), fixtures);
  });
}

/** The gameweek line-ups can still be changed for, and the last one whose squads are public. */
export async function planningGameweeks(): Promise<{ next: number; last: number } | null> {
  try {
    const now = Date.now();
    const events = (await getBootstrap()).events;
    const next = events.find((e) => Date.parse(e.deadline_time) > now);
    return next && next.id > 1 ? { next: next.id, last: next.id - 1 } : null;
  } catch {
    return null;
  }
}

/** A team's next matches with a known opponent: every one in the first gameweek it plays from `gw` on. */
export function nextMatches(w: World, teamId: number, gw: number): { f: Fixture; gw: number }[] {
  const list = w.fixtures
    .filter((f) => (f.homeTeamId === teamId || f.awayTeamId === teamId) && f.homeTeamId && f.awayTeamId && f.status === "scheduled")
    .map((f) => ({ f, gw: w.roundById.get(f.roundId)!.gameweek }))
    .filter((x) => x.gw >= gw)
    .sort((a, b) => a.gw - b.gw || a.f.id - b.f.id);
  return list.filter((x) => x.gw === list[0].gw);
}

/** Managers who can plan: in a team that is still playing, now or from `gw`. */
export const planners = (w: World, gw: number) => w.members.filter((m) => memberActive(m, gw) && !w.teamById.get(m.teamId)?.removed);

export type CaptainIdea = { p: Projection; owners: number; captains: number };
export type SquadGap = { p: Projection; mine: number; theirs: number };
export type Suggestions = {
  gw: number;
  /** The gameweek the squads below are from. */
  squadGw: number;
  squad: Projection[];
  xi: Set<number>;
  /** His squad came from the week before, because he played a Free Hit in the last one. */
  beforeFreeHit: boolean;
  free: number | null;
  /** Tenths of a million. */
  bank: number | null;
  captains: CaptainIdea[];
  transfers: TransferIdea[];
  opponents: { member: Member; lineup: ManagerLineup | null; captains: { gw: number; name: string | null; chip: string | null }[] }[];
  /** How many of the opponent's managers we have squads for. */
  known: number;
  /** How many of them own a player. */
  owners: (playerId: number) => number;
  threats: SquadGap[];
  edges: SquadGap[];
  shared: SquadGap[];
};

/** What one starting place counts for, whatever chip was on: captain 2, eleven 1, bench 0. */
const weight = (p: FplPick) => (p.position > 11 ? 0 : p.is_captain ? 2 : 1);

export async function suggestionsFor(w: World, member: Member, opponentId: number, gw: number, last: number): Promise<Suggestions | null> {
  const active = (teamId: number) => sortMembers(w.members.filter((m) => m.teamId === teamId && memberActive(m, gw)));
  const us = active(member.teamId), them = active(opponentId);
  const gws = Array.from({ length: LOOK_BACK }, (_, i) => last - i).filter((g) => g >= 1);
  try {
    const [byGw, history, all] = await Promise.all([
      Promise.all(gws.map((g) => lineupsFor(w, [...us, ...them], g, { stripChips: false }))),
      histories(String(member.fplEntryId), () => getHistory(member.fplEntryId)).catch(() => null),
      projectionsFor(gw, last),
    ]);
    const lineup = (m: Member, i: number) => byGw[i]?.find((l) => l.member.id === m.id) ?? null;
    /** The squad he goes into the next gameweek with: a Free Hit one goes back to the week before. */
    const base = (m: Member) => {
      const i = gws.findIndex((_, k) => { const l = lineup(m, k); return l && l.chip !== "freehit"; });
      return i < 0 ? null : { gw: gws[i], picks: lineup(m, i)!.players.map((x) => x.pick) };
    };
    const mine = base(member);
    if (!mine) return null;
    const squad = mine.picks.flatMap((x) => all.get(x.element) ?? []);

    const theirs = them.flatMap((m) => base(m) ?? []);
    const owners = new Map<number, number>(), captained = new Map<number, number>();
    for (const s of theirs) for (const x of s.picks) {
      owners.set(x.element, (owners.get(x.element) ?? 0) + 1);
      if (x.is_captain) captained.set(x.element, (captained.get(x.element) ?? 0) + 1);
    }
    const gaps = new Map<number, SquadGap>();
    const count = (picks: FplPick[], side: "mine" | "theirs") => {
      for (const x of picks) {
        const p = all.get(x.element);
        if (!p || !weight(x)) continue;
        const g = gaps.get(p.id) ?? { p, mine: 0, theirs: 0 };
        g[side] += weight(x);
        gaps.set(p.id, g);
      }
    };
    for (const m of us) count(base(m)?.picks ?? [], "mine");
    for (const s of theirs) count(s.picks, "theirs");
    const swing = (g: SquadGap) => (g.theirs - g.mine) * g.p.weeks[0];
    const list = [...gaps.values()];

    // His money when that squad was locked: a Free Hit week's bank belongs to the other squad.
    const bank = history?.current.find((c) => c.event === mine.gw)?.bank ?? null;
    return {
      gw, squadGw: last, squad, xi: new Set(bestXi(squad).map((p) => p.id)), beforeFreeHit: mine.gw !== last,
      free: history ? freeTransfers(history) : null, bank,
      captains: [...squad].sort((a, b) => b.weeks[0] - a.weeks[0]).filter((p) => p.weeks[0] > 0).slice(0, 5)
        .map((p) => ({ p, owners: owners.get(p.id) ?? 0, captains: captained.get(p.id) ?? 0 })),
      transfers: transferIdeas(squad, all.values(), bank ?? 0, owners, theirs.length),
      opponents: them.map((m) => ({
        member: m, lineup: lineup(m, 0),
        captains: gws.map((g, i) => {
          const l = lineup(m, i);
          return { gw: g, name: l?.players.find((x) => x.pick.is_captain)?.name ?? null, chip: l?.chip ?? null };
        }),
      })),
      known: theirs.length, owners: (id) => owners.get(id) ?? 0,
      threats: list.filter((g) => g.theirs > g.mine).sort((a, b) => swing(b) - swing(a)).slice(0, 8),
      edges: list.filter((g) => g.mine > g.theirs).sort((a, b) => swing(a) - swing(b)).slice(0, 8),
      shared: list.filter((g) => g.mine === g.theirs).sort((a, b) => b.mine - a.mine || b.p.weeks[0] - a.p.weeks[0]),
    };
  } catch {
    return null;
  }
}
