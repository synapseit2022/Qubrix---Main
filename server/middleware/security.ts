import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError, type ZodTypeAny } from 'zod';

interface RateBucket {
  count: number;
  resetAt: number;
}

const WINDOW_MS = 60_000;
const CLEANUP_INTERVAL_MS = 5 * 60_000;
const MAX_BUCKETS = 25_000;

const scopedBuckets = new Map<string, RateBucket>();
let lastCleanupAt = Date.now();

function pruneExpiredBuckets(now: number): void {
  if (now - lastCleanupAt < CLEANUP_INTERVAL_MS && scopedBuckets.size < MAX_BUCKETS) {
    return;
  }
  lastCleanupAt = now;
  for (const [key, bucket] of scopedBuckets.entries()) {
    if (bucket.resetAt <= now) {
      scopedBuckets.delete(key);
    }
  }
  // Safety cap against unbounded memory growth under rotating-IP floods.
  if (scopedBuckets.size > MAX_BUCKETS) {
    const overflow = scopedBuckets.size - MAX_BUCKETS;
    let removed = 0;
    for (const key of scopedBuckets.keys()) {
      scopedBuckets.delete(key);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

export interface RateLimiterOptions {
  /** Logical scope name so unrelated endpoints do not share the same counter. */
  scope?: string;
  windowMs?: number;
  message?: string;
}

/**
 * Per-IP, per-scope fixed-window rate limiter with automatic stale-bucket pruning
 * and standard `Retry-After` response headers.
 */
export function createRateLimiter(
  maxPerWindow: number,
  options: RateLimiterOptions = {}
): RequestHandler {
  const windowMs = Math.max(1_000, options.windowMs ?? WINDOW_MS);
  const message =
    options.message ?? 'Rate limit exceeded. Please wait a minute and retry.';

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    pruneExpiredBuckets(now);

    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const scope = options.scope || `${req.method}:${req.baseUrl || ''}${req.path || ''}`;
    const key = `${scope}::${ip}`;

    const existing = scopedBuckets.get(key);
    if (!existing || existing.resetAt <= now) {
      scopedBuckets.set(key, { count: 1, resetAt: now + windowMs });
      res.setHeader('X-RateLimit-Limit', String(maxPerWindow));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxPerWindow - 1)));
      return next();
    }

    if (existing.count >= maxPerWindow) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(maxPerWindow));
      res.setHeader('X-RateLimit-Remaining', '0');
      return res.status(429).json({ error: message, retryAfterSec });
    }

    existing.count += 1;
    res.setHeader('X-RateLimit-Limit', String(maxPerWindow));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxPerWindow - existing.count)));
    return next();
  };
}

/** Clears all in-memory rate-limit counters (used by automated tests). */
export function resetRateLimitBuckets(): void {
  scopedBuckets.clear();
  lastCleanupAt = Date.now();
}

export function formatZodError(err: ZodError): {
  error: string;
  issues: Array<{ path: string; message: string }>;
} {
  const issues = err.issues.map((issue) => ({
    path: issue.path.join('.') || 'body',
    message: issue.message,
  }));
  const first = issues[0];
  const error = first
    ? first.path === 'body'
      ? first.message
      : `Invalid ${first.path}: ${first.message}`
    : 'Invalid request payload.';
  return { error, issues };
}

/** Validates and replaces `req.body` using a Zod schema. */
export function validateBody<T extends ZodTypeAny>(schema: T): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json(formatZodError(parsed.error));
    }
    req.body = parsed.data;
    return next();
  };
}

/** Validates `req.params` using a Zod schema. */
export function validateParams<T extends ZodTypeAny>(schema: T): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.params ?? {});
    if (!parsed.success) {
      return res.status(400).json(formatZodError(parsed.error));
    }
    req.params = parsed.data as Request['params'];
    return next();
  };
}

/** Validates `req.query` using a Zod schema. */
export function validateQuery<T extends ZodTypeAny>(schema: T): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.query ?? {});
    if (!parsed.success) {
      return res.status(400).json(formatZodError(parsed.error));
    }
    req.query = parsed.data as Request['query'];
    return next();
  };
}

export interface AdminGuardDeps {
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
  requireSupportOrAdmin: RequestHandler;
  supportReadablePaths?: ReadonlyArray<string>;
}

/**
 * Defense-in-depth router guard mounted on `/api/admin`.
 * Guarantees every route under `/api/admin/*` enforces authentication and role checks
 * even if an individual route handler forgets to list the middleware explicitly.
 */
export function createAdminRouteGuard(deps: AdminGuardDeps): RequestHandler {
  const supportPaths = new Set(
    (deps.supportReadablePaths ?? ['/team-performance']).map((p) => p.toLowerCase())
  );

  return (req: Request, res: Response, next: NextFunction) => {
    const subPath = (req.path || '/').toLowerCase();
    const allowSupport = req.method === 'GET' && supportPaths.has(subPath);
    const roleMiddleware = allowSupport ? deps.requireSupportOrAdmin : deps.requireAdmin;

    return deps.requireAuth(req, res, (authErr?: unknown) => {
      if (authErr) return next(authErr);
      return roleMiddleware(req, res, next);
    });
  };
}
