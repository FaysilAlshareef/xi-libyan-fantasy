import { dataChanged } from "@/lib/cache";

/**
 * Called by the GitHub Actions live sync after it writes new scores straight to the database,
 * so this server reloads its cached data (visitors keep the last copy until the new one is ready).
 * Protected by CRON_SECRET.
 */
export function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  dataChanged();
  return Response.json({ ok: true });
}
