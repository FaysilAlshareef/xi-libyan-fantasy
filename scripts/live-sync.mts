/**
 * The live sync, run by GitHub Actions (.github/workflows/live-sync.yml): refreshes the current
 * gameweek's scores straight in the database and, when anything moved, tells the site to reload.
 *
 * With LOOP_MINUTES set it keeps going at the pace of the real matches: every minute while one is
 * being played, every 3 minutes while FPL settles a finished match's bonus, and between matches it
 * waits for the next kick-off if that falls inside the run, or stops. If matches are still on when
 * the time is up it writes again=true to GITHUB_OUTPUT, so the workflow starts the next run.
 * Only one run goes at a time, so if another one is waiting (newer code, a manual start) this one
 * stops and lets it take over, instead of holding it back until the time is up.
 *
 * Needs TURSO_DATABASE_URL and TURSO_AUTH_TOKEN; SITE_URL and CRON_SECRET for the cache refresh.
 * Run with: npx tsx --conditions=react-server scripts/live-sync.mts
 */
import { appendFileSync } from "node:fs";
import { liveTick, type LiveRun } from "../src/lib/sync";

const LIVE_MS = 60_000;
const SETTLING_MS = 3 * 60_000;
const until = Date.now() + Number(process.env.LOOP_MINUTES ?? 0) * 60_000;
const site = process.env.SITE_URL?.replace(/\/$/, "");
const secret = process.env.CRON_SECRET;
const clockTime = (ms: number) => new Date(ms).toISOString().slice(11, 19);

/** Another Live sync run is queued behind this one (GitHub runs them one at a time). */
async function newerRunWaiting(): Promise<boolean> {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo } = process.env;
  if (!token || !repo) return false;
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/live-sync.yml/runs?status=pending&per_page=1`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok && ((await res.json()) as { total_count: number }).total_count > 0;
  } catch {
    return false;
  }
}

/** Wait until `at`, but stop early (returning true) if another run is waiting to take over. */
async function waitUntil(at: number): Promise<boolean> {
  while (Date.now() < at) {
    if (await newerRunWaiting()) return true;
    await new Promise((r) => setTimeout(r, Math.min(LIVE_MS, at - Date.now())));
  }
  return newerRunWaiting();
}

async function tellSite() {
  if (!site || !secret) return;
  // The free host may be asleep; give it time to wake.
  const res = await fetch(`${site}/api/cron/changed`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(90_000),
  }).catch((e: Error) => ({ status: e.message }));
  console.log("  site cache refresh:", res.status);
}

let again = false;
for (;;) {
  const started = Date.now();
  const at = clockTime(started);
  let run: LiveRun | null;
  let wait: number;
  try {
    run = await liveTick();
    if (!run) {
      console.log(`${at} Nothing to sync: no gameweek in play.`);
      break;
    }
    const { live, settling, nextKickoff } = run.clock;
    const state = live ? "match on" : settling ? "bonus settling" : nextKickoff ? `next kick-off ${clockTime(nextKickoff)}` : "no more matches";
    console.log(`${at} ${run.msg} · ${state} (${Math.round((Date.now() - started) / 1000)}s)`);
    if (run.changed) await tellSite();
    // Sync again a little after the next kick-off, when FPL starts counting.
    wait = live ? LIVE_MS : settling ? SETTLING_MS : nextKickoff ? nextKickoff + LIVE_MS - started : Infinity;
  } catch (e) {
    // A bad answer from FPL or the database: try again shortly.
    console.log(`${at} sync failed: ${(e as Error).message}`);
    run = null;
    wait = LIVE_MS;
  }
  const next = started + wait;
  if (next > until) {
    // Matches still on: hand over to a fresh run (GitHub stops a job after a while).
    again = !!run && (run.clock.live || run.clock.settling);
    if (!Number.isFinite(wait)) console.log("Stopping: nothing left to sync until the next gameweek's matches.");
    else if (!again) console.log(`Stopping: next sync due ${clockTime(next)}, after this run ends; the site starts a new run when a match is on.`);
    break;
  }
  if (await waitUntil(next)) {
    console.log("Another run is waiting: handing over to it.");
    break;
  }
}

console.log(again ? "Matches still on: starting the next run." : "Done.");
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `again=${again}\n`);
process.exit(0);
