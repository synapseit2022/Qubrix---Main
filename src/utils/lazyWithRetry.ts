import React from 'react';

const RELOAD_GUARD_KEY = 'qb_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

export function isDynamicImportError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk \d+ failed|ChunkLoadError/i.test(
    msg
  );
}

export function reloadOnceForChunkError(): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
    if (Date.now() - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Drop-in replacement for React.lazy that automatically retries transient
 * module fetch failures (e.g. after server restarts or new builds) and performs
 * one guarded reload if a stale chunk cannot be recovered.
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    let lastError: unknown;
    const delays = [0, 350, 1000];
    for (let i = 0; i < delays.length; i += 1) {
      if (delays[i] > 0) await sleep(delays[i]);
      try {
        return await factory();
      } catch (err) {
        lastError = err;
        if (!isDynamicImportError(err)) {
          throw err;
        }
      }
    }
    if (isDynamicImportError(lastError) && reloadOnceForChunkError()) {
      // Hold promise pending briefly while the browser reloads cleanly
      return new Promise<{ default: T }>(() => undefined);
    }
    throw lastError;
  });
}

// Recover cleanly if Vite reports a preload chunk error during navigation
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    reloadOnceForChunkError();
  });
}
