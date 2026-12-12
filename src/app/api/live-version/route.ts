import { getPublicWorld } from "@/lib/view";

/**
 * A tiny "has anything changed?" check for open live pages: the time of the latest sync or score
 * change. Pages poll this instead of re-rendering every minute, and refresh only when it moves.
 */
export async function GET() {
  const w = await getPublicWorld();
  let v = 0;
  for (const s of w.gwState) for (const d of [s.liveSyncedAt, s.endedAt, s.finalSyncedAt]) if (d) v = Math.max(v, d.getTime());
  for (const f of w.fixtures) if (f.updatedAt) v = Math.max(v, f.updatedAt.getTime());
  return Response.json({ v }, { headers: { "Cache-Control": "no-store" } });
}
