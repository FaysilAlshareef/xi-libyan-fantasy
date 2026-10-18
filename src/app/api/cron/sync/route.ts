import { dailySync } from "@/lib/sync";

export const maxDuration = 300;

/** Daily job (Vercel Cron / GitHub Actions). Protected by CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const result = await dailySync();
    return Response.json({ ok: true, result });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
