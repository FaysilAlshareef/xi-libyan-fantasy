import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Competition, Season } from "@/db/schema";
import { cookies } from "next/headers";
import { memo } from "./cache";
import { FAV_COOKIE } from "./prefs";
import { countedPoints, inheritedChips } from "./chips";
import { getBootstrap } from "./fpl";
import { SEASON_COOKIE, allSeasons, currentSeason } from "./season";
import { after } from "next/server";
import { ensureFresh } from "./sync";
import { currentGameweekFromState, loadWorld, type World } from "./world";

type EntryRow = typeof schema.entryGameweeks.$inferSelect;

/** Season a visitor is browsing (cookie set by the season switcher); undefined = current. */
export async function viewedSeasonId(): Promise<number | undefined> {
  const v = Number((await cookies()).get(SEASON_COOKIE)?.value);
  return Number.isInteger(v) && v > 0 ? v : undefined;
}

/** The visitor's favourite team, if he picked one that plays this season. */
export async function favoriteTeamId(w: World): Promise<number | null> {
  const v = Number((await cookies()).get(FAV_COOKIE)?.value);
  if (!Number.isInteger(v) || !w.teamById.has(v)) return null;
  return w.members.some((m) => m.teamId === v) || w.groupTeams.some((g) => g.teamId === v) ? v : null;
}

/** Load data for a public page. Read-only: shared between requests. */
export async function getPublicWorld(): Promise<World> {
  // Live scores come from the GitHub Actions job; this only covers for it if it falls behind,
  // after the page is sent, so no visitor waits for a sync.
  after(ensureFresh);
  const seasonId = await viewedSeasonId();
  return memo(`world:${seasonId ?? "current"}`, () => loadWorld(seasonId));
}

/** Every manager's points row of a season (a few thousand rows), shared between requests. */
export function seasonEntryRows(seasonId: number): Promise<EntryRow[]> {
  return memo(`entries:${seasonId}`, () => db.select().from(schema.entryGameweeks).where(eq(schema.entryGameweeks.seasonId, seasonId)));
}

/** Seasons and competitions for the site header. */
export function navData(): Promise<{ seasons: Season[]; current: Season; competitions: Competition[] }> {
  return memo("nav", async () => {
    const [seasons, current, competitions] = await Promise.all([allSeasons(), currentSeason(), db.select().from(schema.competitions)]);
    return { seasons, current, competitions };
  });
}

export async function currentGameweek(w: World): Promise<number | null> {
  try {
    const boot = await getBootstrap();
    return boot.events.find((e) => e.is_current)?.id ?? null;
  } catch {
    return currentGameweekFromState(w);
  }
}

/** Gameweeks that have at least one match. */
export function scheduledGameweeks(w: World): number[] {
  const roundIds = new Set(w.fixtures.map((f) => f.roundId));
  return [...new Set(w.rounds.filter((r) => roundIds.has(r.id)).map((r) => r.gameweek))].sort((a, b) => a - b);
}

export function fixturesInGameweek(w: World, gw: number) {
  const roundIds = new Set(w.rounds.filter((r) => r.gameweek === gw).map((r) => r.id));
  return w.fixtures.filter((f) => roundIds.has(f.roundId));
}


/** Live status of a gameweek for the refresh banner. */
export function liveInfo(w: World, gw: number | null | undefined) {
  const s = gw ? w.gwState.find((x) => x.gameweek === gw) : undefined;
  const live = !!s?.liveSyncedAt && !s.endedAt && !s.finalSyncedAt;
  return { live, syncedAt: live ? s!.liveSyncedAt!.toISOString() : null };
}

export const sortMembers = <T extends { sort: number; id: number; isCaptain: boolean }>(ms: T[]) =>
  [...ms].sort((a, b) => Number(b.isCaptain) - Number(a.isCaptain) || a.sort - b.sort || a.id - b.id);

/** Gameweek leaderboards: managers and teams by net points (after hits). Without chips, BB/TC points are removed as in knockouts. */
export async function gameweekLeaders(w: World, gw: number, countChips = true) {
  const active = w.members.filter((m) => m.fromGw <= gw && (m.toGw === null || gw < m.toGw) && !w.teamById.get(m.teamId)?.removed);
  if (!active.length) return { managers: [], teams: [] };
  const ids = new Set(active.map((m) => m.fplEntryId));
  const all = await seasonEntryRows(w.season.id);
  const inherited = inheritedChips(w, all);
  const rows = all.filter((r) => r.gameweek === gw && ids.has(r.fplEntryId));
  const byEntry = new Map(rows.map((r) => [r.fplEntryId, r]));
  const managers = active
    .flatMap((m) => {
      const r = byEntry.get(m.fplEntryId);
      if (!r) return [];
      const points = countedPoints(r, countChips, inherited);
      return [{ member: m, team: w.teamById.get(m.teamId)!, net: points - r.transferCost, chip: r.chip, hit: r.transferCost }];
    })
    .sort((a, b) => b.net - a.net);
  const teamTotals = new Map<number, number>();
  for (const x of managers) teamTotals.set(x.team.id, (teamTotals.get(x.team.id) ?? 0) + x.net);
  const teams = [...teamTotals.entries()]
    .map(([id, total]) => ({ team: w.teamById.get(id)!, total }))
    .sort((a, b) => b.total - a.total);
  return { managers, teams };
}

export type Leader = Awaited<ReturnType<typeof gameweekLeaders>>["managers"][number];

/**
 * Managers of a gameweek split by league group: groups whose stage has a round in this gameweek
 * (so after the group stage it follows e.g. the المظاليم final stage automatically).
 */
export function groupManagersOfWeek(w: World, gw: number, managers: Leader[], competitionId?: number) {
  return w.competitions
    .filter((c) => c.kind === "league" && (competitionId === undefined || c.id === competitionId))
    .flatMap((c) => w.stages.filter((st) => st.competitionId === c.id && st.type === "groups")
      .filter((st) => w.rounds.some((r) => r.stageId === st.id && r.gameweek === gw))
      .flatMap((st) => w.groups.filter((g) => g.stageId === st.id).map((g) => {
        const teamIds = new Set(w.groupTeams.filter((gt) => gt.groupId === g.id).map((gt) => gt.teamId));
        return { comp: c, stage: st, group: g, managers: managers.filter((m) => teamIds.has(m.team.id)) };
      })))
    .filter((x) => x.managers.length > 0);
}

/** The gameweek's FPL deadline is behind us, so squads are locked (FPL opens them to everyone shortly after). */
export async function deadlinePassed(gw: number): Promise<boolean> {
  try {
    const ev = (await getBootstrap()).events.find((e) => e.id === gw);
    return !!ev && new Date(ev.deadline_time).getTime() <= Date.now();
  } catch {
    return false;
  }
}

export async function nextDeadline() {
  try {
    const ev = (await getBootstrap()).events.find((e) => e.is_next);
    return ev ? { gw: ev.id, at: new Date(ev.deadline_time) } : null;
  } catch {
    return null;
  }
}
