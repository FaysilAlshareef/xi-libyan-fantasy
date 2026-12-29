/**
 * The maths behind the suggestions page: points estimates, the best eleven, free transfers and
 * transfer ideas. Pure functions over public FPL data; loading lives in lib/suggest.ts.
 */
import type { Bootstrap, FplElement, FplFixture, FplHistory } from "./fpl";

/** One match of a player's club, from his side. */
export type Game = { opponent: string; home: boolean; difficulty: number };
export type Projection = {
  id: number; name: string; club: number; clubShort: string; type: number;
  /** Tenths of a million. */
  price: number;
  status: string; news: string;
  /** Chance of playing in the first gameweek, 0–1. */
  available: number;
  games: Game[];
  /** Estimated points in each gameweek looked at, the coming one first. */
  weeks: number[];
};
export type RecentStats = Map<number, { minutes: number; points: number }>;

/*
 * Checked against GW7–17 of 2026/27 (3,730 player-weeks): tuned on GW7–12, it still beat FPL's "form"
 * on GW13–17 (correlation 0.32 against 0.26), and players put at 4–5 points averaged 4.3.
 */
/** Points of an ordinary appearance; a player's own average is pulled towards it by PRIOR_GAMES matches. */
const PRIOR_POINTS = 3;
const PRIOR_GAMES = 20;
const DIFFICULTY: Record<number, number> = { 1: 1.25, 2: 1.17, 3: 1, 4: 0.88, 5: 0.8 };
const HOME = 0.03;

export function availability(e: Pick<FplElement, "status" | "chance_of_playing_next_round">): number {
  if (e.chance_of_playing_next_round !== null) return e.chance_of_playing_next_round / 100;
  return e.status === "a" ? 1 : e.status === "d" ? 0.5 : 0;
}

/** Points estimate of every player for each of `fixtures` (one list per gameweek). `recent` = his last few gameweeks. */
export function project(boot: Pick<Bootstrap, "elements" | "teams">, recent: RecentStats[], fixtures: FplFixture[][]): Map<number, Projection> {
  const short = new Map(boot.teams.map((t) => [t.id, t.short_name]));
  const games = fixtures.map((list) => {
    const by = new Map<number, Game[]>();
    const add = (club: number, g: Game) => by.set(club, [...(by.get(club) ?? []), g]);
    for (const f of list) {
      add(f.team_h, { opponent: short.get(f.team_a) ?? "?", home: true, difficulty: f.team_h_difficulty ?? 3 });
      add(f.team_a, { opponent: short.get(f.team_h) ?? "?", home: false, difficulty: f.team_a_difficulty ?? 3 });
    }
    return by;
  });
  return new Map(boot.elements.map((e) => {
    let points = 0, minutes = 0, played = 0;
    for (const gw of recent) {
      const s = gw.get(e.id);
      if (!s) continue;
      points += s.points;
      minutes += Math.min(90, s.minutes);
      if (s.minutes > 0) played++;
    }
    const ppg = Number(e.points_per_game) || 0;
    const appearances = ppg > 0 ? Math.round(e.total_points / ppg) : Math.ceil(e.minutes / 90);
    // Recent matches count twice: once in the season, once on their own.
    const perGame = (e.total_points + points + PRIOR_GAMES * PRIOR_POINTS) / (appearances + played + PRIOR_GAMES);
    const share = recent.length ? minutes / (90 * recent.length) : 0;
    const base = perGame * share ** 0.8;
    const now = availability(e);
    // Doubts and bans usually clear after a match; long injuries don't.
    const later = e.status === "d" || e.status === "s" ? (now + 1) / 2 : now;
    return [e.id, {
      id: e.id, name: e.web_name, club: e.team, clubShort: short.get(e.team) ?? "", type: e.element_type, price: e.now_cost,
      status: e.status, news: e.news, available: now, games: games[0]?.get(e.team) ?? [],
      weeks: games.map((by, i) => (by.get(e.team) ?? []).reduce(
        (sum, g) => sum + base * (DIFFICULTY[g.difficulty] ?? 1) * (1 + (g.home ? HOME : -HOME)), 0) * (i === 0 ? now : later)),
    }];
  }));
}

export const total = (p: Projection) => p.weeks.reduce((a, b) => a + b, 0);

/** The best legal eleven of a squad in one gameweek: 1 goalkeeper, at least 3 defenders, 2 midfielders and 1 forward. */
export function bestXi(squad: Projection[], week = 0): Projection[] {
  const by = (type: number) => squad.filter((p) => p.type === type).sort((a, b) => b.weeks[week] - a.weeks[week]);
  const [gk, def, mid, fwd] = [by(1), by(2), by(3), by(4)];
  const must = [...gk.slice(0, 1), ...def.slice(0, 3), ...mid.slice(0, 2), ...fwd.slice(0, 1)];
  const rest = [...def.slice(3), ...mid.slice(2), ...fwd.slice(1)].sort((a, b) => b.weeks[week] - a.weeks[week]);
  return [...must, ...rest.slice(0, 11 - must.length)];
}

/** What a squad is worth over all its weeks: best eleven, captain twice, and a little for a bench that may come on. */
export function squadValue(squad: Projection[]): number {
  if (!squad.length) return 0;
  return squad[0].weeks.reduce((sum, _, week) => {
    const xi = bestXi(squad, week);
    const points = xi.reduce((s, p) => s + p.weeks[week], 0);
    const all = squad.reduce((s, p) => s + p.weeks[week], 0);
    return sum + points + Math.max(0, ...xi.map((p) => p.weeks[week])) + 0.1 * (all - points);
  }, 0);
}

export const MAX_FREE_TRANSFERS = 5;

/**
 * Free transfers for the gameweek after the last one in his history. FPL doesn't publish the number, but it
 * follows from his moves: one a week, up to five saved, unchanged by a Wildcard or Free Hit week.
 * (Gives every hit of the league's 168 managers in GW2–18 exactly: 2,561 of 2,561.)
 */
export function freeTransfers(h: Pick<FplHistory, "current" | "chips">): number {
  const chips = new Map(h.chips.map((c) => [c.event, c.name]));
  let free = 1;
  h.current.forEach((c, i) => {
    const chip = chips.get(c.event);
    if (i === 0 || chip === "wildcard" || chip === "freehit") return;
    free = Math.min(MAX_FREE_TRANSFERS, Math.max(0, free - (c.event_transfers ?? 0)) + 1);
  });
  return free;
}

export type TransferIdea = { out: Projection; in: Projection; gain: number; kind: "best" | "cover" | "different" };
const CLUB_LIMIT = 3;
/** Below this many points over the weeks looked at, an idea isn't worth showing. */
const MIN_GAIN = 0.5;

/**
 * One-for-one transfers that raise the squad's value, each player at most once: the three best, then the best
 * one most of the opponent's managers own (cover) and the best one none of them owns (different).
 */
export function transferIdeas(squad: Projection[], all: Iterable<Projection>, bank: number, owners: Map<number, number>, opponents: number): TransferIdea[] {
  const mine = new Set(squad.map((p) => p.id));
  const clubs = new Map<number, number>();
  for (const p of squad) clubs.set(p.club, (clubs.get(p.club) ?? 0) + 1);
  const before = squadValue(squad);
  const pool = [...all].filter((p) => !mine.has(p.id) && p.available >= 0.75 && total(p) > 0);
  const found: Omit<TransferIdea, "kind">[] = [];
  for (const out of squad) {
    const rest = squad.filter((p) => p !== out);
    for (const p of pool) {
      if (p.type !== out.type || p.price > out.price + bank || total(p) <= total(out)) continue;
      if ((clubs.get(p.club) ?? 0) - (p.club === out.club ? 1 : 0) >= CLUB_LIMIT) continue;
      const gain = squadValue([...rest, p]) - before;
      if (gain >= MIN_GAIN) found.push({ out, in: p, gain });
    }
  }
  found.sort((a, b) => b.gain - a.gain || a.in.price - b.in.price);
  const ideas: TransferIdea[] = [];
  const take = (kind: TransferIdea["kind"], max: number, ok: (p: Projection) => boolean) => {
    for (const x of found) {
      if (max === 0) return;
      if (!ok(x.in) || ideas.some((y) => y.out.id === x.out.id || y.in.id === x.in.id)) continue;
      ideas.push({ ...x, kind });
      max--;
    }
  };
  take("best", 3, () => true);
  if (opponents) {
    if (!ideas.some((x) => (owners.get(x.in.id) ?? 0) * 2 > opponents)) take("cover", 1, (p) => (owners.get(p.id) ?? 0) * 2 > opponents);
    if (!ideas.some((x) => !owners.get(x.in.id))) take("different", 1, (p) => !owners.get(p.id));
  }
  return ideas;
}
