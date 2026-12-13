import { lastFreshAt } from "@/lib/cache";
import { getPublicWorld } from "@/lib/view";

/**
 * A tiny "has anything changed?" check for open live pages: when fresh scores last landed in the
 * site's cache (only after a sync that changed something), or the gameweek ended or went final.
 * Pages poll this instead of re-rendering on a timer, and refresh only when it moves.
 */
export async function GET() {
  const w = await getPublicWorld();
  let v = lastFreshAt();
  for (const s of w.gwState) for (const d of [s.endedAt, s.finalSyncedAt]) if (d) v = Math.max(v, d.getTime());
  return Response.json({ v }, { headers: { "Cache-Control": "no-store" } });
}
