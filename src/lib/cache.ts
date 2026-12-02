/**
 * In-process cache for what public pages read. Every page used to reload the whole league
 * from the database on each request; now one load serves every request until the data changes.
 *
 * Writes made by this server call `dataChanged()`, so visitors see them straight away.
 * The 10-minute TTL only bounds how stale a page can be after writes made elsewhere
 * (another server instance, or the import scripts run from a laptop).
 */
const TTL_MS = 10 * 60_000;

type Entry = { at: number; value: Promise<unknown> };

// On globalThis so every route bundle in the process shares one cache.
const g = globalThis as unknown as { __publicCache?: Map<string, Entry> };
const store = (g.__publicCache ??= new Map());

/** Return the cached value for `key`, loading it once when missing or older than the TTL. */
export function memo<T>(key: string, load: () => PromiseLike<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as Promise<T>;
  // Promise.resolve runs the load once and keeps the result. A Drizzle query is a lazy
  // "thenable" that runs its SQL again on every await, so it must never be cached as is.
  const entry: Entry = { at: Date.now(), value: Promise.resolve(load()) };
  store.set(key, entry);
  // A failed load must not stick around for the whole TTL.
  entry.value.catch(() => {
    if (store.get(key) === entry) store.delete(key);
  });
  return entry.value as Promise<T>;
}

/** Drop only the entries whose key starts with `prefix`, for a write that touches nothing else. */
export function forget(prefix: string): void {
  for (const key of store.keys()) if (key.startsWith(prefix)) store.delete(key);
}

/** Call after any write to league data so the next page view reloads it. */
export function dataChanged(): void {
  store.clear();
}
