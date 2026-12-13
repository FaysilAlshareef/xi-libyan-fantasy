/**
 * The live sync, run by GitHub Actions (.github/workflows/live-sync.yml): refreshes the current
 * gameweek's scores straight in the database, then tells the site to reload its cache.
 *
 * With LOOP_MINUTES set it keeps going, one sync every 5 minutes, until that time is up or no
 * gameweek is in play any more (GitHub's schedule is too late to rely on for every 5 minutes; the
 * site starts a new run when scores get old).
 *
 * Needs TURSO_DATABASE_URL and TURSO_AUTH_TOKEN; SITE_URL and CRON_SECRET for the cache refresh.
 * Run with: npx tsx --conditions=react-server scripts/live-sync.mts
 */
import { liveTick } from "../src/lib/sync";

const EVERY_MS = 5 * 60_000;
const until = Date.now() + Number(process.env.LOOP_MINUTES ?? 0) * 60_000;
const site = process.env.SITE_URL?.replace(/\/$/, "");
const secret = process.env.CRON_SECRET;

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

for (;;) {
  const started = Date.now();
  const at = new Date().toISOString().slice(11, 19);
  let msg: string | null;
  try {
    msg = await liveTick();
  } catch (e) {
    // A bad answer from FPL or the database: try again next round.
    console.log(`${at} sync failed: ${(e as Error).message}`);
    msg = "";
  }
  if (msg) {
    console.log(`${at} ${msg} (${Math.round((Date.now() - started) / 1000)}s)`);
    await tellSite();
  }
  if (msg === null) {
    console.log(`${at} Nothing to sync: no gameweek in play.`);
    break;
  }
  const next = started + EVERY_MS;
  if (next > until) break;
  await new Promise((r) => setTimeout(r, next - Date.now()));
}
process.exit(0);
