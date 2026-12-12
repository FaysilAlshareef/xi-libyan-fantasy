import { STRIPPABLE_CHIPS } from "./fpl";
import type { World } from "./world";

type ChipRow = { fplEntryId: number; gameweek: number; chip: string | null; points: number; noChipPoints: number | null };

/** FPL gives one of each chip per half season: GW1–19 and GW20–38. */
export const CHIP_PERIODS: [number, number][] = [[1, 19], [20, 38]];
const periodOf = (gw: number) => CHIP_PERIODS.findIndex(([a, b]) => gw >= a && gw <= b);

/**
 * Bench Boosts and Triple Captains that don't count for the team, keyed `${fplEntryId}:${gw}`.
 *
 * A manager who joins in the mercato takes the place of the one who left. Each place has one
 * Bench Boost and one Triple Captain per chip period, like an FPL team: if the manager he replaced
 * already played that chip for the team in the same period, his own one counts without the chip.
 * Otherwise a team that changes managers could play more chips than the others.
 */
export function inheritedChips(w: Pick<World, "members" | "transfers">, rows: ChipRow[]): Map<string, { by: number }> {
  const out = new Map<string, { by: number }>();
  const previous = predecessors(w);
  if (!previous.size) return out;
  const memberById = new Map(w.members.map((m) => [m.id, m]));

  const chipsOf = new Map<number, ChipRow[]>();
  for (const r of rows) {
    if (!r.chip || !STRIPPABLE_CHIPS.has(r.chip)) continue;
    if (!chipsOf.has(r.fplEntryId)) chipsOf.set(r.fplEntryId, []);
    chipsOf.get(r.fplEntryId)!.push(r);
  }
  const playedFor = (memberId: number) => {
    const m = memberById.get(memberId);
    if (!m) return [];
    return (chipsOf.get(m.fplEntryId) ?? []).filter((r) => r.gameweek >= m.fromGw && (m.toGw === null || r.gameweek < m.toGw));
  };

  for (const [memberId] of previous) {
    const m = memberById.get(memberId);
    if (!m) continue;
    // Everyone who held this place before him, newest first.
    const before: number[] = [];
    for (let p = previous.get(memberId); p !== undefined && !before.includes(p); p = previous.get(p)) before.push(p);
    for (const r of playedFor(memberId)) {
      const period = periodOf(r.gameweek);
      for (const p of before) {
        const hit = playedFor(p).find((x) => x.chip === r.chip && periodOf(x.gameweek) === period && x.gameweek < r.gameweek);
        if (hit) { out.set(`${r.fplEntryId}:${r.gameweek}`, { by: memberById.get(p)!.fplEntryId }); break; }
      }
    }
  }
  return out;
}

/**
 * Who each mercato arrival replaced (new membership id → the departed one): a departure from the same
 * team in the same batch (a swap), else the earliest departure from that team not yet replaced,
 * on or before his first gameweek.
 */
function predecessors(w: Pick<World, "transfers">): Map<number, number> {
  const previous = new Map<number, number>();
  const used = new Set<number>();
  const chronological = [...w.transfers].sort((a, b) => a.gameweek - b.gameweek || a.id - b.id);
  for (const a of chronological) {
    if (!a.toTeamId || !a.toMemberId) continue;
    const gone = chronological.filter((d) => d.fromTeamId === a.toTeamId && d.fromMemberId && !used.has(d.fromMemberId) && d.gameweek <= a.gameweek);
    const d = gone.find((x) => a.batchId && x.batchId === a.batchId) ?? gone[0];
    if (!d) continue;
    used.add(d.fromMemberId!);
    previous.set(a.toMemberId, d.fromMemberId!);
  }
  return previous;
}

export const PLANNER_CHIPS = ["wildcard", "freehit", "bboost", "3xc"] as const;
export type ChipState = { chip: (typeof PLANNER_CHIPS)[number]; state: "free" | "used" | "blocked"; gw?: number; by?: number };

/** The chip period a gameweek falls in, as [first, last] gameweek. */
export const chipPeriod = (gw: number) => CHIP_PERIODS[Math.max(0, periodOf(gw))];

/**
 * A manager's chips for the period `gw` is in: used (by him in FPL, wherever he played), blocked
 * (Bench Boost / Triple Captain his place already used for this team), or still free.
 */
export function chipPlanner(w: Pick<World, "members" | "transfers">, rows: ChipRow[], memberId: number, gw: number): ChipState[] {
  const memberById = new Map(w.members.map((m) => [m.id, m]));
  const me = memberById.get(memberId);
  if (!me) return [];
  const period = periodOf(gw);
  const previous = predecessors(w);
  const before: number[] = [];
  for (let p = previous.get(memberId); p !== undefined && !before.includes(p); p = previous.get(p)) before.push(p);
  return PLANNER_CHIPS.map((chip) => {
    const own = rows.find((r) => r.fplEntryId === me.fplEntryId && r.chip === chip && periodOf(r.gameweek) === period);
    if (own) return { chip, state: "used", gw: own.gameweek };
    if (STRIPPABLE_CHIPS.has(chip)) {
      for (const p of before) {
        const m = memberById.get(p)!;
        const hit = rows.find((r) => r.fplEntryId === m.fplEntryId && r.chip === chip && periodOf(r.gameweek) === period
          && r.gameweek >= m.fromGw && (m.toGw === null || r.gameweek < m.toGw));
        if (hit) return { chip, state: "blocked", gw: hit.gameweek, by: m.fplEntryId };
      }
    }
    return { chip, state: "free" };
  });
}

/** His points for the team: FPL's, without the chip when the stage ignores chips or his place already used it. */
export function countedPoints(r: ChipRow, countChips: boolean, inherited: Map<string, unknown>) {
  const strip = !countChips || inherited.has(`${r.fplEntryId}:${r.gameweek}`);
  return strip ? (r.noChipPoints ?? r.points) : r.points;
}
