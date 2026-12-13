/**
 * In-process cache for what public pages read. Every page used to reload the whole league
 * from the database on each request; now one load serves every request until the data changes.
 *
 * Stale-while-revalidate: when data changes (a sync or an admin write calls `dataChanged()`) or an
 * entry passes its 10-minute TTL, visitors keep getting the last copy while one fresh load runs
 * in the background, then everyone gets the new one. Without this, a live sync emptied the cache
 * and every open page reloaded everything at once, which froze the small server for 10-20s.
 * The main entries (league, scores, menu) start reloading the moment data changes.
 */
const TTL_MS = 10 * 60_000;
/** Older than this (e.g. after a quiet night) a copy isn't shown while reloading: the visitor waits for fresh data. */
const MAX_STALE_MS = 60 * 60_000;
/** Reloaded right away after a change, because nearly every page needs them. */
const HOT = ["world:", "entries:", "nav", "season:"];

type Entry = { at: number; value: Promise<unknown>; load: () => PromiseLike<unknown>; stale: boolean; refreshing: boolean };

// On globalThis so every route bundle in the process shares one cache.
const g = globalThis as unknown as { __publicCache?: Map<string, Entry>; __cacheGen?: number; __freshAt?: number };
const store = (g.__publicCache ??= new Map());
/** Bumped by every `dataChanged()`, so a reload that started before a write isn't taken as fresh. */
const gen = () => g.__cacheGen ?? 0;

/** When a fresh copy of the main data (league, scores, menu) last landed in the cache. */
export const lastFreshAt = () => g.__freshAt ?? 0;
const landed = (key: string) => {
  if (HOT.some((p) => key.startsWith(p))) g.__freshAt = Date.now();
};

function start(key: string, load: () => PromiseLike<unknown>): Entry {
  // Promise.resolve runs the load once and keeps the result. A Drizzle query is a lazy
  // "thenable" that runs its SQL again on every await, so it must never be cached as is.
  const entry: Entry = { at: Date.now(), value: Promise.resolve(load()), load, stale: false, refreshing: false };
  store.set(key, entry);
  entry.value.then(
    () => landed(key),
    // A failed load must not stick around for the whole TTL.
    () => {
      if (store.get(key) === entry) store.delete(key);
    },
  );
  return entry;
}

/** Load a fresh copy in the background and swap it in once it's ready; keep the old one if it fails. */
function refresh(key: string, entry: Entry) {
  if (entry.refreshing) return;
  entry.refreshing = true;
  const startedAt = gen();
  const next = Promise.resolve(entry.load());
  next.then(
    () => {
      if (store.get(key) !== entry) return;
      const fresh: Entry = { at: Date.now(), value: next, load: entry.load, stale: startedAt !== gen(), refreshing: false };
      store.set(key, fresh);
      // Data changed while this was loading: go again for the pages that need it most.
      if (fresh.stale && HOT.some((p) => key.startsWith(p))) refresh(key, fresh);
      else landed(key);
    },
    () => {
      // Try again in a minute; meanwhile the old copy keeps serving.
      entry.refreshing = false;
      entry.stale = false;
      entry.at = Date.now() - TTL_MS + 60_000;
    },
  );
}

/** Return the cached value for `key`, loading it once when missing (stale copies are served while they reload). */
export function memo<T>(key: string, load: () => PromiseLike<T>): Promise<T> {
  const hit = store.get(key);
  if (!hit) return start(key, load).value as Promise<T>;
  const age = Date.now() - hit.at;
  if (!hit.stale && age < TTL_MS) return hit.value as Promise<T>;
  if (!hit.stale && age > MAX_STALE_MS) return start(key, load).value as Promise<T>;
  hit.load = load;
  refresh(key, hit);
  return hit.value as Promise<T>;
}

/** Drop only the entries whose key starts with `prefix`, for a write that touches nothing else. */
export function forget(prefix: string): void {
  for (const key of store.keys()) if (key.startsWith(prefix)) store.delete(key);
}

/** Call after any write to league data: pages keep the last copy until the fresh one has loaded. */
export function dataChanged(): void {
  g.__cacheGen = gen() + 1;
  for (const [key, entry] of store) {
    entry.stale = true;
    if (HOT.some((p) => key.startsWith(p))) refresh(key, entry);
  }
}
