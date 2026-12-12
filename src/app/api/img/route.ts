import type { NextRequest } from "next/server";

/**
 * Club badges, FPL shirts and team badges served from our own address, so a line-up can be saved as a picture
 * (the browser refuses to draw other sites' images into one). Only these hosts are passed through.
 */
const ALLOWED = new Set(["resources.premierleague.com", "fantasy.premierleague.com", "upload.wikimedia.org"]);
const cache = new Map<string, Promise<{ type: string; body: ArrayBuffer } | null>>();

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("u") ?? "";
  let url: URL;
  try { url = new URL(raw); } catch { return new Response("bad url", { status: 400 }); }
  if (url.protocol !== "https:" || !ALLOWED.has(url.hostname)) return new Response("not allowed", { status: 403 });
  const key = url.toString();
  if (!cache.has(key)) {
    if (cache.size > 300) cache.clear();
    cache.set(key, fetch(key, { headers: { "User-Agent": "Mozilla/5.0" } }).then(async (r) => {
      const type = r.headers.get("content-type") ?? "";
      if (!r.ok || !type.startsWith("image/")) return null;
      return { type, body: await r.arrayBuffer() };
    }).catch(() => null));
  }
  const img = await cache.get(key)!;
  if (!img) { cache.delete(key); return new Response("not found", { status: 404 }); }
  return new Response(img.body, { headers: { "Content-Type": img.type, "Cache-Control": "public, max-age=604800, immutable" } });
}
