/**
 * Lightweight, bounded in-memory TTL cache for fast API reads & refreshes.
 * Automatically evicts expired entries and caps memory usage.
 */
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MAX_ENTRIES = 250;
const store = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

function pruneIfNeeded(now: number): void {
  if (store.size < MAX_ENTRIES) return;
  for (const [k, entry] of store.entries()) {
    if (entry.expiresAt <= now) {
      store.delete(k);
    }
  }
  if (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) {
      store.delete(oldestKey);
    }
  }
}

export function getPerfCache<T>(key: string): T | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    store.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setPerfCache<T>(key: string, value: T, ttlMs: number): T {
  const now = Date.now();
  pruneIfNeeded(now);
  store.set(key, { value, expiresAt: now + Math.max(250, ttlMs) });
  return value;
}

export function invalidatePerfCache(prefixOrKey?: string): void {
  if (!prefixOrKey) {
    store.clear();
    return;
  }
  for (const k of store.keys()) {
    if (k === prefixOrKey || k.startsWith(prefixOrKey)) {
      store.delete(k);
    }
  }
}

/**
 * Coalesces concurrent reads for the same key and caches the result for ttlMs.
 * Prevents database stampedes when multiple users or tabs refresh at once.
 */
export async function withPerfCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const hit = getPerfCache<T>(key);
  if (hit !== null) return hit;

  const pending = inflight.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const promise = loader()
    .then((val) => {
      setPerfCache(key, val, ttlMs);
      return val;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, promise);
  return promise;
}

export function getPerfCacheStats(): {
  entries: number;
  maxEntries: number;
  inflight: number;
} {
  const now = Date.now();
  let active = 0;
  for (const entry of store.values()) {
    if (entry.expiresAt > now) active += 1;
  }
  return {
    entries: active,
    maxEntries: MAX_ENTRIES,
    inflight: inflight.size,
  };
}

