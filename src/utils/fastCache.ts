/**
 * Client-side request deduplication and short-TTL cache helper.
 * Prevents duplicate concurrent fetches during route switches and rapid refreshes.
 */
interface ClientCacheEntry<T> {
  data: T;
  expiresAt: number;
}

const MAX_CLIENT_ENTRIES = 120;
const clientCache = new Map<string, ClientCacheEntry<unknown>>();
const clientInflight = new Map<string, Promise<unknown>>();

export function getCachedValue<T>(key: string): T | null {
  const entry = clientCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    clientCache.delete(key);
    return null;
  }
  return entry.data as T;
}

export function setCachedValue<T>(key: string, data: T, ttlMs: number): T {
  if (clientCache.size >= MAX_CLIENT_ENTRIES) {
    const oldest = clientCache.keys().next().value;
    if (oldest !== undefined) clientCache.delete(oldest);
  }
  clientCache.set(key, { data, expiresAt: Date.now() + Math.max(500, ttlMs) });
  return data;
}

export function invalidateClientCache(prefix?: string): void {
  if (!prefix) {
    clientCache.clear();
    return;
  }
  for (const key of clientCache.keys()) {
    if (key === prefix || key.startsWith(prefix)) {
      clientCache.delete(key);
    }
  }
}

export async function dedupedFetchJson<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs = 15_000
): Promise<T> {
  const cached = getCachedValue<T>(key);
  if (cached !== null) return cached;

  const running = clientInflight.get(key) as Promise<T> | undefined;
  if (running) return running;

  const promise = fetcher()
    .then((result) => {
      setCachedValue(key, result, ttlMs);
      return result;
    })
    .finally(() => {
      clientInflight.delete(key);
    });

  clientInflight.set(key, promise);
  return promise;
}
