/**
 * Minimal Fantasy Premier League API client + live scoring engine.
 * The FPL API is public but blocks browser CORS, so this only runs on the server.
 */

const BASE = "https://fantasy.premierleague.com/api";
const UA = "Mozilla/5.0 (XI Libyan Fantasy league site)";

export class FplError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

export async function fplGet<T>(path: string, retries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${BASE}${path}`, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (res.status === 404) throw new FplError(`FPL 404 for ${path}`, 404);
      if (!res.ok) throw new FplError(`FPL ${res.status} for ${path}`, res.status);
      const text = await res.text();
      // During updates FPL answers 200 with "The game is being updated."
      if (!text.startsWith("{") && !text.startsWith("[")) throw new FplError(`FPL is updating (${path})`, 503);
      return JSON.parse(text) as T;
    } catch (e) {
      lastErr = e;
      if (e instanceof FplError && e.status === 404) throw e;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new FplError(String(lastErr));
}

/** Run `fn` over items with at most `limit` in flight. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return out;
}

/* ----------------------------- types ----------------------------- */

export type FplEvent = {
  id: number;
  name: string;
  deadline_time: string;
  is_current: boolean;
  is_next: boolean;
  finished: boolean;
  data_checked: boolean;
};
export type FplElement = {
  id: number; team: number; element_type: number; web_name: string;
  /** a = available, d = doubtful, i = injured, s = suspended, u = left the league, n = can't play this one. */
  status: string; news: string; chance_of_playing_next_round: number | null;
  /** Price in tenths of a million. */
  now_cost: number; total_points: number; points_per_game: string; minutes: number;
};
export type Bootstrap = { events: FplEvent[]; elements: FplElement[]; teams: { id: number; short_name: string; name: string; code: number }[] };

export type FplPick = {
  element: number;
  position: number;
  multiplier: number;
  is_captain: boolean;
  is_vice_captain: boolean;
  element_type: number;
};
export type FplPicks = {
  active_chip: string | null;
  picks: FplPick[];
  entry_history: { event: number; points: number; event_transfers_cost: number };
};
export type FplHistory = {
  current: {
    event: number; points: number; event_transfers_cost: number;
    total_points?: number; rank?: number | null; overall_rank?: number | null; value?: number; bank?: number;
    event_transfers?: number; points_on_bench?: number;
  }[];
  past?: { season_name: string; total_points: number; rank: number }[];
  chips: { name: string; event: number }[];
};
export type FplLeagueEntry = { id: number; name: string; league_type: string; entry_rank: number | null; rank_count?: number | null; entry_percentile_rank?: number | null };
export type FplEntry = {
  id: number; name: string; player_first_name: string; player_last_name: string;
  joined_time?: string; started_event?: number; favourite_team?: number | null; years_active?: number;
  player_region_name?: string; player_region_iso_code_short?: string;
  summary_overall_points?: number; summary_overall_rank?: number | null; summary_event_rank?: number | null;
  last_deadline_value?: number; last_deadline_bank?: number; last_deadline_total_transfers?: number;
  leagues?: { classic?: FplLeagueEntry[] };
};
export type FplLive = { elements: { id: number; stats: { minutes: number; total_points: number } }[] };
export type FplFixture = {
  id: number;
  event: number | null;
  team_h: number;
  team_a: number;
  started: boolean | null;
  finished: boolean;
  finished_provisional: boolean;
  kickoff_time: string | null;
  /** FPL's difficulty of the match for each side, 1 (easy) to 5 (hard). */
  team_h_difficulty?: number;
  team_a_difficulty?: number;
};

/** Where a gameweek's real matches stand right now. */
export type MatchClock = {
  /** A match is being played: points change by the minute. */
  live: boolean;
  /** A match is over but FPL hasn't confirmed its bonus points yet. */
  settling: boolean;
  /** The next kick-off still to come (ms), or null. */
  nextKickoff: number | null;
};

const HOUR = 3600_000;

export function matchClock(fx: FplFixture[], now = Date.now()): MatchClock {
  const clock: MatchClock = { live: false, settling: false, nextKickoff: null };
  for (const f of fx) {
    if (f.finished) continue;
    const ko = f.kickoff_time ? Date.parse(f.kickoff_time) : null;
    const since = ko === null ? null : now - ko;
    if (f.finished_provisional) {
      // Bonus points land within about an hour of the final whistle; FPL only marks the match
      // "finished" a day or so later, so don't wait for that.
      if (since === null || since < 4 * HOUR) clock.settling = true;
    } else if (since === null ? !!f.started : since >= 0 && since < 3 * HOUR) {
      // Live from the kick-off time (FPL flips "started" a little after); a match not over 3 hours
      // after kick-off was put off or abandoned.
      clock.live = true;
    } else if (ko !== null && ko > now && (clock.nextKickoff === null || ko < clock.nextKickoff)) {
      clock.nextKickoff = ko;
    }
  }
  return clock;
}

/* ---------------------------- cached reads ---------------------------- */

let bootstrapCache: { at: number; data: Bootstrap } | null = null;

export async function getBootstrap(maxAgeMs = 10 * 60_000): Promise<Bootstrap> {
  if (bootstrapCache && Date.now() - bootstrapCache.at < maxAgeMs) return bootstrapCache.data;
  const raw = await fplGet<Bootstrap>("/bootstrap-static/");
  const data: Bootstrap = {
    events: raw.events.map(({ id, name, deadline_time, is_current, is_next, finished, data_checked }) => ({
      id, name, deadline_time, is_current, is_next, finished, data_checked,
    })),
    elements: raw.elements.map(({ id, team, element_type, web_name, status, news, chance_of_playing_next_round, now_cost, total_points, points_per_game, minutes }) => ({
      id, team, element_type, web_name, status, news, chance_of_playing_next_round, now_cost, total_points, points_per_game, minutes,
    })),
    teams: raw.teams.map(({ id, short_name, name, code }) => ({ id, short_name, name, code })),
  };
  bootstrapCache = { at: Date.now(), data };
  return data;
}

export const getEntry = (id: number) => fplGet<FplEntry>(`/entry/${id}/`);
export const getHistory = (id: number) => fplGet<FplHistory>(`/entry/${id}/history/`);
export const getPicks = (id: number, gw: number) => fplGet<FplPicks>(`/entry/${id}/event/${gw}/picks/`);
export const getLive = (gw: number) => fplGet<FplLive>(`/event/${gw}/live/`);
export const getFixtures = (gw: number) => fplGet<FplFixture[]>(`/fixtures/?event=${gw}`);

const fixturesCache = new Map<number, { at: number; data: Promise<FplFixture[]> }>();
/** A gameweek's real matches, re-read at most once a minute (for the site's "is a match on?" check). */
export function getFixturesCached(gw: number): Promise<FplFixture[]> {
  const hit = fixturesCache.get(gw);
  if (hit && Date.now() - hit.at < 60_000) return hit.data;
  const data = getFixtures(gw);
  fixturesCache.set(gw, { at: Date.now(), data });
  data.catch(() => fixturesCache.delete(gw));
  return data;
}

/* --------------------------- scoring engine --------------------------- */

/** Chips the league can switch off per stage. */
export const STRIPPABLE_CHIPS = new Set(["bboost", "3xc"]);

export type LiveContext = {
  stats: Map<number, { minutes: number; points: number }>;
  elementTeam: Map<number, number>;
  /** True when every fixture of that PL team in the gameweek is over (or it has none). */
  teamDone: (plTeam: number) => boolean;
  /** Every fixture of the gameweek is finished with bonus confirmed, so live points won't change any more. */
  allFinished: boolean;
  clock: MatchClock;
};

export async function buildLiveContext(gw: number): Promise<LiveContext> {
  const [boot, live, fx] = await Promise.all([getBootstrap(), getLive(gw), getFixtures(gw)]);
  const stats = new Map(live.elements.map((e) => [e.id, { minutes: e.stats.minutes, points: e.stats.total_points }]));
  const elementTeam = new Map(boot.elements.map((e) => [e.id, e.team]));
  const pending = new Set<number>();
  for (const f of fx) {
    if (!(f.finished || f.finished_provisional)) {
      pending.add(f.team_h);
      pending.add(f.team_a);
    }
  }
  return {
    stats, elementTeam, teamDone: (t) => !pending.has(t), allFinished: fx.length > 0 && fx.every((f) => f.finished),
    clock: matchClock(fx),
  };
}

export type LineupSlot = {
  pick: FplPick;
  /** 0 on the bench, 1 in the XI, 2/3 with the armband. */
  mult: number;
  points: number;
  minutes: number;
  /** All of his PL team's matches this gameweek are over. */
  done: boolean;
  subIn: boolean;
  subOut: boolean;
  /** Wears the armband this week (the captain, or the vice-captain standing in). */
  armband: boolean;
};

/**
 * Resolve a squad the way FPL does: automatic substitutions (formation-safe),
 * vice-captain fallback, and Bench Boost / Triple Captain unless `stripChips`.
 */
export function resolveLineup(picks: FplPick[], chip: string | null, ctx: LiveContext, stripChips = false): LineupSlot[] {
  const effChip = chip && stripChips && STRIPPABLE_CHIPS.has(chip) ? null : chip;
  const sorted = [...picks].sort((a, b) => a.position - b.position);
  const info = (p: FplPick) => {
    const s = ctx.stats.get(p.element) ?? { minutes: 0, points: 0 };
    const team = ctx.elementTeam.get(p.element);
    const done = team === undefined ? true : ctx.teamDone(team);
    return { ...s, done };
  };

  let xi = sorted.filter((p) => p.position <= 11);
  const bench = sorted.filter((p) => p.position > 11);

  if (effChip === "bboost") {
    xi = sorted;
  } else {
    const used = new Set<number>();
    const counts = (squad: FplPick[]) => {
      const c = { 1: 0, 2: 0, 3: 0, 4: 0 } as Record<number, number>;
      for (const p of squad) c[p.element_type] = (c[p.element_type] ?? 0) + 1;
      return c;
    };
    for (const starter of [...xi]) {
      const s = info(starter);
      if (s.minutes > 0 || !s.done) continue;
      const candidates =
        starter.element_type === 1 ? bench.filter((b) => b.element_type === 1) : bench.filter((b) => b.element_type !== 1);
      for (const cand of candidates) {
        if (used.has(cand.element) || info(cand).minutes <= 0) continue;
        const next = xi.map((p) => (p === starter ? cand : p));
        const c = counts(next);
        if (c[1] === 1 && c[2] >= 3 && c[3] >= 2 && c[4] >= 1) {
          xi = next;
          used.add(cand.element);
          break;
        }
      }
    }
  }

  const capMult = effChip === "3xc" ? 3 : 2;
  const captain = sorted.find((p) => p.is_captain);
  const vice = sorted.find((p) => p.is_vice_captain);
  let armband: number | undefined;
  if (captain) {
    const c = info(captain);
    if (c.minutes > 0 || !c.done) armband = captain.element;
    else if (vice && xi.includes(vice) && info(vice).minutes > 0) armband = vice.element;
  }

  return sorted.map((p) => {
    const s = info(p);
    const inXi = xi.includes(p);
    return {
      pick: p, points: s.points, minutes: s.minutes, done: s.done,
      mult: inXi ? (p.element === armband ? capMult : 1) : 0,
      subIn: inXi && p.position > 11 && effChip !== "bboost",
      subOut: !inXi && p.position <= 11,
      armband: p.element === armband,
    };
  });
}

/** Points of a squad: see resolveLineup. */
export function scorePicks(picks: FplPick[], chip: string | null, ctx: LiveContext, stripChips = false): number {
  return resolveLineup(picks, chip, ctx, stripChips).reduce((sum, x) => sum + x.points * x.mult, 0);
}
