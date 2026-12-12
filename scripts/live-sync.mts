/**
 * The live sync, run by GitHub Actions every 5 minutes (.github/workflows/live-sync.yml):
 * refreshes the current gameweek's scores straight in the database, then tells the site to
 * reload its cache. Needs TURSO_DATABASE_URL and TURSO_AUTH_TOKEN; SITE_URL and CRON_SECRET
 * for the cache refresh. Run with: npx tsx --conditions=react-server scripts/live-sync.mts
 */
import { liveTick } from "../src/lib/sync";

const started = Date.now();
const msg = await liveTick();
console.log(msg ?? "Nothing to sync: no gameweek in play.", `(${Math.round((Date.now() - started) / 1000)}s)`);

const site = process.env.SITE_URL?.replace(/\/$/, "");
const secret = process.env.CRON_SECRET;
if (msg && site && secret) {
  // The free host may be asleep; give it time to wake.
  const res = await fetch(`${site}/api/cron/changed`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(90_000),
  }).catch((e: Error) => ({ ok: false, status: e.message }));
  console.log("Site cache refresh:", res.status);
}
process.exit(0);
