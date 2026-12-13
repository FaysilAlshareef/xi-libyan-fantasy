import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import {
  STRIPPABLE_CHIPS, buildLiveContext, getBootstrap, getEntry, getFixturesCached, getHistory, getPicks, mapLimit, matchClock,
  scorePicks, type FplPick, type LiveContext, type MatchClock,
} from "./fpl";
import { forget, memo } from "./cache";
import { recomputeAll } from "./engine";
import { currentSeason } from "./season";

/** FPL only serves the season being played, so every sync writes to the current season. */
// Cached: it is read on every match page and live check; changing the season clears the cache.
const sid = async () => (await memo("season:current", currentSeason)).id;

// The live sync runs on GitHub Actions (scripts/live-sync.mts): every minute while a match is
// being played, and not at all between matches. GitHub's own schedule is often hours late, so
// while a match is on, page loads start a run when scores are this old (one cheap API call; the
// work stays off this small server)...
const START_GITHUB_AFTER_MS = 4 * 60_000;
// ...at most this often, so a run that is still starting isn't asked for twice...
const START_GITHUB_EVERY_MS = 5 * 60_000;
// ...and only if that fails too do page loads sync here, in the background.
const LIVE_TTL_MS = 15 * 60_000;
const FRESH_CHECK_MS = 30_000;
const freshness = ((globalThis as unknown as { __freshness?: { checkedAt?: number; githubAt?: number } }).__freshness ??= {});

/**
 * Starts the GitHub "Live sync" workflow. Needs GITHUB_DISPATCH_TOKEN: a fine-grained token for
 * this repo only, with "Actions: read and write". Without it, does nothing.
 */
async function startGithubSync(): Promise<boolean> {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) return false;
  if (Date.now() - (freshness.githubAt ?? 0) < START_GITHUB_EVERY_MS) return true;
  freshness.githubAt = Date.now();
  const repo = process.env.GITHUB_REPO || "FaysilAlshareef/xi-libyan-fantasy";
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/live-sync.yml/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify({ ref: "master" }),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status !== 204) throw new Error(`Couldn't start the GitHub live sync: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return true;
}

async function log(kind: string, ok: boolean, message: string) {
  await db.insert(schema.syncLog).values({ kind, ok, message: message.slice(0, 1000) });
}

async function allEntryIds(gw?: number): Promise<number[]> {
  const rows = await db.select().from(schema.members).where(eq(schema.members.seasonId, await sid()));
  const ids = rows.filter((m) => gw === undefined || (m.fromGw <= gw && (m.toGw === null || gw < m.toGw))).map((m) => m.fplEntryId);
  return [...new Set(ids)];
}

function upsertEntryGw(v: typeof schema.entryGameweeks.$inferInsert) {
  return db.insert(schema.entryGameweeks).values(v).onConflictDoUpdate({
    target: [schema.entryGameweeks.seasonId, schema.entryGameweeks.fplEntryId, schema.entryGameweeks.gameweek],
    set: {
      points: v.points, noChipPoints: v.noChipPoints ?? null, transferCost: v.transferCost,
      chip: v.chip ?? null, isFinal: v.isFinal, syncedAt: v.syncedAt,
    },
  });
}

async function setGwState(gw: number, patch: { liveSyncedAt?: Date | null; endedAt?: Date | null; finalSyncedAt?: Date | null }) {
  await db.insert(schema.gameweekState).values({ seasonId: await sid(), gameweek: gw, ...patch })
    .onConflictDoUpdate({ target: [schema.gameweekState.seasonId, schema.gameweekState.gameweek], set: patch });
}

/** Picks are cached per entry+gw; fetched from FPL once. */
export async function picksFor(entryIds: number[], gw: number) {
  const seasonId = await sid();
  const cached = await db.select().from(schema.entryPicks)
    .where(and(eq(schema.entryPicks.seasonId, seasonId), eq(schema.entryPicks.gameweek, gw), inArray(schema.entryPicks.fplEntryId, entryIds.length ? entryIds : [-1])));
  const have = new Map(cached.map((c) => [c.fplEntryId, c]));
  const missing = entryIds.filter((id) => !have.has(id));
  await mapLimit(missing, 8, async (id) => {
    try {
      const p = await getPicks(id, gw);
      const row = {
        seasonId, fplEntryId: id, gameweek: gw, picksJson: JSON.stringify(p.picks),
        chip: p.active_chip, transferCost: p.entry_history.event_transfers_cost,
      };
      await db.insert(schema.entryPicks).values(row).onConflictDoNothing();
      have.set(id, row);
    } catch {
      // Entry didn't exist / no team that week: treat as 0 points.
    }
  });
  return have;
}

/**
 * Final (official) points from /entry/{id}/history/. One request per manager covers every
 * gameweek. Only finished gameweeks are written; rows are final once FPL marks data_checked.
 */
export async function syncFinal(onlyGws?: number[], onlyEntries?: number[]): Promise<string> {
  const boot = await getBootstrap(0);
  const finished = new Map(boot.events.filter((e) => e.finished).map((e) => [e.id, e.data_checked]));
  const wanted = (gw: number) => finished.has(gw) && (!onlyGws || onlyGws.includes(gw));
  const ids = onlyEntries ?? (await allEntryIds());
  const seasonId = await sid();
  const now = new Date();
  const ctxCache = new Map<number, Promise<LiveContext>>();
  const ctxFor = (gw: number) => {
    if (!ctxCache.has(gw)) ctxCache.set(gw, buildLiveContext(gw));
    return ctxCache.get(gw)!;
  };
  let rows = 0, failed = 0;

  await mapLimit(ids, 8, async (id) => {
    try {
      const h = await getHistory(id);
      const chipByGw = new Map(h.chips.map((c) => [c.event, c.name]));
      for (const ev of h.current) {
        if (!wanted(ev.event)) continue;
        const chip = chipByGw.get(ev.event) ?? null;
        let noChipPoints: number | null = null;
        if (chip && STRIPPABLE_CHIPS.has(chip)) {
          // FPL's points stay authoritative; we only subtract what the chip added.
          const picks = (await picksFor([id], ev.event)).get(id);
          if (picks) {
            const parsed = JSON.parse(picks.picksJson) as FplPick[];
            const ctx = await ctxFor(ev.event);
            noChipPoints = ev.points - (scorePicks(parsed, chip, ctx) - scorePicks(parsed, chip, ctx, true));
          }
        }
        await upsertEntryGw({
          seasonId, fplEntryId: id, gameweek: ev.event, points: ev.points, noChipPoints,
          transferCost: ev.event_transfers_cost, chip, isFinal: finished.get(ev.event) === true, syncedAt: now,
        });
        rows++;
      }
    } catch (e) {
      failed++;
      await log("final", false, `entry ${id}: ${(e as Error).message}`);
    }
  });

  const gws = [...finished.entries()].filter(([gw]) => wanted(gw));
  for (const [gw, checked] of gws) {
    await setGwState(gw, checked ? { finalSyncedAt: now } : { liveSyncedAt: now, endedAt: now, finalSyncedAt: null });
  }
  const r = await recomputeAll();
  const msg = `final sync: ${ids.length} managers, ${rows} rows, ${failed} failed, ${r.fixtures} fixtures updated`;
  await log("final", failed === 0, msg);
  return msg;
}

export type LiveRun = { msg: string; changed: boolean; clock: MatchClock };

/**
 * Live points for the current gameweek computed from player stats (FPL's own total lags). Writes
 * only the managers whose numbers moved, so running it every minute costs little when nothing did.
 */
async function runLive(gw: number): Promise<LiveRun> {
  const ids = await allEntryIds(gw);
  const seasonId = await sid();
  const [rows, [state]] = await Promise.all([
    db.select().from(schema.entryGameweeks)
      .where(and(eq(schema.entryGameweeks.seasonId, seasonId), eq(schema.entryGameweeks.gameweek, gw))),
    db.select().from(schema.gameweekState)
      .where(and(eq(schema.gameweekState.seasonId, seasonId), eq(schema.gameweekState.gameweek, gw))),
  ]);
  const have = new Map(rows.map((r) => [r.fplEntryId, r]));
  const todo = ids.filter((id) => !have.get(id)?.isFinal);
  const [picks, ctx] = await Promise.all([picksFor(todo, gw), buildLiveContext(gw)]);
  const now = new Date();
  const stmts = todo.flatMap((id) => {
    const p = picks.get(id);
    if (!p) return [];
    const parsed = JSON.parse(p.picksJson) as FplPick[];
    const points = scorePicks(parsed, p.chip, ctx);
    const noChipPoints = p.chip && STRIPPABLE_CHIPS.has(p.chip) ? scorePicks(parsed, p.chip, ctx, true) : null;
    const old = have.get(id);
    if (old && old.points === points && old.noChipPoints === noChipPoints && old.transferCost === p.transferCost && old.chip === p.chip) return [];
    return [upsertEntryGw({
      seasonId, fplEntryId: id, gameweek: gw, points, noChipPoints, transferCost: p.transferCost,
      chip: p.chip, isFinal: false, syncedAt: now,
    })];
  });
  if (stmts.length) await db.batch(stmts as [typeof stmts[number], ...typeof stmts]);
  // Once the last match is over the gameweek stops being live; FPL's official numbers replace these later.
  const endedChanged = ctx.allFinished !== !!state?.endedAt;
  await setGwState(gw, { liveSyncedAt: now, endedAt: ctx.allFinished ? now : null });
  // League scores only move when a manager's points did (or the gameweek just ended).
  const r = stmts.length || endedChanged || !state ? await recomputeAll() : { fixtures: 0 };
  const msg = `live GW${gw}: ${stmts.length} managers changed, ${r.fixtures} fixtures updated${ctx.allFinished ? ", all matches over" : ""}`;
  const changed = stmts.length > 0 || r.fixtures > 0 || endedChanged;
  if (changed) await log("live", true, msg);
  return { msg, changed, clock: ctx.clock };
}

export async function syncLive(gw: number): Promise<string> {
  return (await runLive(gw)).msg;
}

/**
 * One round of the live job (scripts/live-sync.mts on GitHub Actions): refreshes the current
 * gameweek's scores, or promotes it to final once FPL confirms the data. Returns what it did and
 * where the matches stand (so the job knows when to go again), or null when the gameweek is done.
 */
export async function liveTick(): Promise<LiveRun | null> {
  const boot = await getBootstrap(0);
  const cur = boot.events.find((e) => e.is_current);
  if (!cur || new Date(cur.deadline_time).getTime() > Date.now()) return null;
  const seasonId = await sid();
  const [state] = await db.select().from(schema.gameweekState)
    .where(and(eq(schema.gameweekState.seasonId, seasonId), eq(schema.gameweekState.gameweek, cur.id)));
  if (state?.finalSyncedAt) return null;
  if ((await allEntryIds(cur.id)).length === 0) return null;
  if (cur.finished && cur.data_checked) {
    return { msg: await syncFinal([cur.id]), changed: true, clock: { live: false, settling: false, nextKickoff: null } };
  }
  // All matches over: nothing changes until FPL checks the data.
  if (state?.endedAt) return null;
  return runLive(cur.id);
}

/**
 * Runs on public page loads (and open pages' live checks), after the response is sent: while a
 * match is on, starts the GitHub live sync if scores are 4 minutes old, syncs here itself if they
 * are 15 minutes old, and gets the gameweek promoted to final once FPL confirms. Never throws.
 */
export async function ensureFresh(): Promise<void> {
  // The check itself costs several database reads, so run it at most every 30 seconds per server.
  if (Date.now() - (freshness.checkedAt ?? 0) < FRESH_CHECK_MS) return;
  freshness.checkedAt = Date.now();
  try {
    const boot = await getBootstrap();
    const cur = boot.events.find((e) => e.is_current);
    if (!cur || new Date(cur.deadline_time).getTime() > Date.now()) return;
    const seasonId = await sid();
    const [state] = await db.select().from(schema.gameweekState)
      .where(and(eq(schema.gameweekState.seasonId, seasonId), eq(schema.gameweekState.gameweek, cur.id)));
    if (state?.finalSyncedAt) return;
    if (await allEntryIds(cur.id).then((x) => x.length === 0)) return;

    const github = () => startGithubSync().catch(async (e: Error) => {
      await log("live", false, e.message).catch(() => {});
      return false;
    });
    if (cur.finished && cur.data_checked) {
      // FPL's final numbers: one request per manager, so let GitHub do it when it can.
      if (!(await github())) await syncFinal([cur.id]);
      return;
    }
    // All matches over: nothing changes until FPL checks the data, so stop polling.
    if (state?.endedAt) return;
    // Between matches nothing changes either.
    const clock = matchClock(await getFixturesCached(cur.id));
    if (!clock.live && !clock.settling) return;
    const last = state?.liveSyncedAt?.getTime() ?? 0;
    if (Date.now() - last >= START_GITHUB_AFTER_MS) await github();
    if (Date.now() - last < LIVE_TTL_MS) return;
    // Claim the refresh so concurrent visitors don't all hit FPL.
    const claimed = await db.update(schema.gameweekState)
      .set({ liveSyncedAt: new Date() })
      .where(and(eq(schema.gameweekState.seasonId, seasonId), eq(schema.gameweekState.gameweek, cur.id), sql`coalesce(${schema.gameweekState.liveSyncedAt}, 0) = ${Math.floor(last / 1000)}`))
      .returning();
    if (state && claimed.length === 0) return;
    await syncLive(cur.id);
  } catch (e) {
    await log("live", false, (e as Error).message).catch(() => {});
  }
}

/**
 * Each manager's own FPL numbers for the player cards: global, country and club rank, team value,
 * transfers, rank per gameweek and past seasons. Two requests per manager.
 */
export async function syncProfiles(onlyEntries?: number[]): Promise<string> {
  const ids = onlyEntries ?? (await allEntryIds());
  const seasonId = await sid();
  const boot = await getBootstrap();
  const clubs = new Map(boot.teams.map((t) => [t.id, t]));
  let ok = 0, failed = 0;
  await mapLimit(ids, 6, async (id) => {
    try {
      const [e, h] = await Promise.all([getEntry(id), getHistory(id)]);
      const classic = e.leagues?.classic ?? [];
      const sys = classic.filter((l) => l.league_type === "s");
      const club = e.favourite_team ? clubs.get(e.favourite_team) : undefined;
      // System leagues: "Overall", the country (named like the region) and the favourite club.
      const overall = sys.find((l) => l.name === "Overall");
      const country = sys.find((l) => l.name === e.player_region_name);
      const clubLeague = club ? sys.find((l) => l.name === club.name) : undefined;
      const last = h.current.at(-1);
      const row = {
        seasonId, fplEntryId: id,
        regionName: e.player_region_name ?? null, regionIso: e.player_region_iso_code_short ?? null,
        favouriteClub: club?.name ?? null, favouriteCode: club?.code ?? null,
        yearsActive: e.years_active ?? null, startedEvent: e.started_event ?? null,
        overallPoints: e.summary_overall_points ?? null, overallRank: e.summary_overall_rank ?? overall?.entry_rank ?? null,
        overallCount: overall?.rank_count ?? null,
        countryRank: country?.entry_rank ?? null, countryCount: country?.rank_count ?? null,
        clubRank: clubLeague?.entry_rank ?? null, clubCount: clubLeague?.rank_count ?? null,
        eventRank: e.summary_event_rank ?? null,
        value: e.last_deadline_value ?? last?.value ?? null, bank: e.last_deadline_bank ?? last?.bank ?? null,
        totalTransfers: e.last_deadline_total_transfers ?? null,
        benchPoints: h.current.reduce((s, x) => s + (x.points_on_bench ?? 0), 0),
        historyJson: JSON.stringify(h.current.map((x) => ({
          gw: x.event, rank: x.rank ?? null, overallRank: x.overall_rank ?? null, value: x.value ?? null,
          bench: x.points_on_bench ?? 0, transfers: x.event_transfers ?? 0,
        }))),
        pastJson: JSON.stringify((h.past ?? []).map((p) => ({ season: p.season_name, points: p.total_points, rank: p.rank }))),
        updatedAt: new Date(),
      };
      await db.insert(schema.fplProfiles).values(row)
        .onConflictDoUpdate({ target: [schema.fplProfiles.seasonId, schema.fplProfiles.fplEntryId], set: { ...row, seasonId: undefined, fplEntryId: undefined } });
      ok++;
    } catch (e) {
      failed++;
      await log("profiles", false, `entry ${id}: ${(e as Error).message}`);
    }
  });
  // Profiles change nothing else, so a card's one-off fetch must not reload the whole league.
  if (ok) forget("profiles:");
  const msg = `profiles: ${ok} updated, ${failed} failed`;
  if (!onlyEntries) await log("profiles", failed === 0, msg);
  return msg;
}

/** Nightly job: re-pull every finished gameweek (catches FPL corrections) + refresh live. */
export async function dailySync(): Promise<string> {
  const parts = [await syncFinal(), await syncProfiles()];
  const boot = await getBootstrap(0);
  const cur = boot.events.find((e) => e.is_current);
  if (cur && !(cur.finished && cur.data_checked) && new Date(cur.deadline_time).getTime() < Date.now()) {
    parts.push(await syncLive(cur.id));
  }
  return parts.join(" | ");
}
