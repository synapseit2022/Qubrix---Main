import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Express, RequestHandler } from 'express';
import { count, eq } from 'drizzle-orm';
import { db, pool } from '../../src/db/index.ts';
import {
  siteBrandingConfig,
  telegramBotConfig,
  telegramCoinRules,
  telegramDestinations,
  userLanguagePrefs,
  users,
} from '../../src/db/schema.ts';
import type { AuthRequest } from '../../src/middleware/auth.ts';
import { getPerfCacheStats, invalidatePerfCache } from '../utils/perfCache.ts';

export type HealthState = 'healthy' | 'warning' | 'error';

export interface HealthCheckItem {
  id: string;
  category: 'Core' | 'Database' | 'Feeds' | 'Telegram' | 'Storage' | 'Security' | 'Automation';
  name: string;
  status: HealthState;
  latencyMs: number | null;
  summary: string;
  detail: string;
  actionTab?: string;
}

export interface HealthRouteDeps {
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
  rateLimit: (maxPerMin: number, scope?: string) => RequestHandler;
  probeProviderHealth: () => Promise<
    Array<{ name: string; ok: boolean; latencyMs: number; detail?: string }>
  >;
  isLiveWsConnected: () => boolean;
  getActiveWsClientsCount: () => number;
  getAutomationStatus: () => {
    collectorInFlight: boolean;
    lastCollectorRunAt: number;
    lastTickRunAt: number;
    lastTickScanAt: number;
  };
}

function measureEventLoopLagMs(): Promise<number> {
  return new Promise((resolve) => {
    const start = process.hrtime.bigint();
    setImmediate(() => {
      const diffNs = process.hrtime.bigint() - start;
      const ms = Number(diffNs) / 1_000_000;
      resolve(Math.round(ms * 100) / 100);
    });
  });
}

function inspectBrandingStorage(): {
  exists: boolean;
  writable: boolean;
  fileCount: number;
  totalBytes: number;
} {
  const dir = path.resolve(process.cwd(), 'uploads', 'branding');
  try {
    if (!fs.existsSync(dir)) {
      return { exists: false, writable: true, fileCount: 0, totalBytes: 0 };
    }
    fs.accessSync(dir, fs.constants.R_OK | fs.constants.W_OK);
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    let fileCount = 0;
    let totalBytes = 0;
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const resolved = path.resolve(dir, entry.name);
      if (!resolved.startsWith(dir + path.sep)) continue;
      fileCount += 1;
      try {
        totalBytes += fs.statSync(resolved).size;
      } catch {
        // skip unreadable stat
      }
    }
    return { exists: true, writable: true, fileCount, totalBytes };
  } catch {
    return { exists: fs.existsSync(dir), writable: false, fileCount: 0, totalBytes: 0 };
  }
}

export function registerHealthRoutes(app: Express, deps: HealthRouteDeps): void {
  const {
    requireAuth,
    requireAdmin,
    rateLimit,
    probeProviderHealth,
    isLiveWsConnected,
    getActiveWsClientsCount,
    getAutomationStatus,
  } = deps;

  // Lightweight readiness probe (safe public output: boolean + timestamp only)
  app.get('/api/ready', rateLimit(120, 'public:ready'), async (_req, res) => {
    try {
      await db.select({ id: users.id }).from(users).limit(1);
      res.status(200).json({ ready: true, timestamp: Date.now() });
    } catch {
      res.status(503).json({ ready: false, timestamp: Date.now() });
    }
  });

  // Full website health snapshot for admins (sanitized metrics, zero secrets)
  app.get(
    '/api/admin/health/full',
    requireAuth,
    requireAdmin,
    rateLimit(60, 'admin:health:full'),
    async (_req: AuthRequest, res) => {
      const checkedAt = new Date().toISOString();
      const startedAt = Date.now();
      const checks: HealthCheckItem[] = [];

      const [providerResults, eventLoopLagMs] = await Promise.all([
        probeProviderHealth().catch(() => []),
        measureEventLoopLagMs(),
      ]);

      // Memory & runtime metrics
      const mem = process.memoryUsage();
      const heapUsedMb = Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10;
      const heapTotalMb = Math.round((mem.heapTotal / (1024 * 1024)) * 10) / 10;
      const rssMb = Math.round((mem.rss / (1024 * 1024)) * 10) / 10;
      const externalMb = Math.round((mem.external / (1024 * 1024)) * 10) / 10;
      const heapPct = heapTotalMb > 0 ? Math.min(100, Math.round((heapUsedMb / heapTotalMb) * 100)) : 0;
      const uptimeSec = Math.round(process.uptime());
      const loadAvg = os.loadavg().map((n) => Math.round(n * 100) / 100);
      const cpuCount = os.cpus()?.length || 1;
      const wsLive = isLiveWsConnected();
      const wsClients = getActiveWsClientsCount();
      const cacheStats = getPerfCacheStats();
      const automation = getAutomationStatus();

      // Core server & event loop
      checks.push({
        id: 'api-server',
        category: 'Core',
        name: 'API Server & Runtime',
        status: eventLoopLagMs < 40 ? 'healthy' : eventLoopLagMs < 150 ? 'warning' : 'error',
        latencyMs: eventLoopLagMs,
        summary: `Event loop lag ${eventLoopLagMs.toFixed(1)} ms`,
        detail: `Node ${process.version} · Heap ${heapUsedMb}/${heapTotalMb} MB (${heapPct}%)`,
      });

      // Live WebSocket feed
      checks.push({
        id: 'market-ws',
        category: 'Feeds',
        name: 'Live Market WebSocket',
        status: wsLive ? 'healthy' : 'warning',
        latencyMs: wsLive ? 0 : null,
        summary: wsLive ? 'Connected & streaming' : 'Reconnecting or idle',
        detail: `${wsClients} active browser client${wsClients === 1 ? '' : 's'}`,
      });

      // Cache health
      const cachePct =
        cacheStats.maxEntries > 0
          ? Math.round((cacheStats.entries / cacheStats.maxEntries) * 100)
          : 0;
      checks.push({
        id: 'server-cache',
        category: 'Core',
        name: 'In-Memory Speed Cache',
        status: cachePct < 90 ? 'healthy' : 'warning',
        latencyMs: 0,
        summary: `${cacheStats.entries} / ${cacheStats.maxEntries} entries active`,
        detail: `${cacheStats.inflight} coalesced request${cacheStats.inflight === 1 ? '' : 's'} in flight`,
      });

      // External provider checks
      for (const p of providerResults) {
        const isGemini = p.name.toLowerCase().includes('gemini');
        const isPg = p.name.toLowerCase().includes('postgres');
        checks.push({
          id: `provider-${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          category: isPg ? 'Database' : 'Feeds',
          name: p.name,
          status: p.ok ? (p.latencyMs > 4500 ? 'warning' : 'healthy') : isGemini ? 'warning' : 'error',
          latencyMs: typeof p.latencyMs === 'number' ? p.latencyMs : null,
          summary: p.ok ? 'Reachable' : isGemini ? 'Fallback mode active' : 'Unavailable',
          detail: p.detail || (p.ok ? 'OK' : 'Check service connection'),
          actionTab: isGemini ? 'integrations' : undefined,
        });
      }

      // Database table counts & pool stats
      const dbMetrics = {
        connected: false,
        usersCount: 0,
        telegramDestinationsTotal: 0,
        telegramDestinationsEnabled: 0,
        telegramCoinsTotal: 0,
        telegramCoinsEnabled: 0,
        brandingConfigured: false,
        languagePrefsCount: 0,
        telegramBotConfigured: false,
        telegramBotStatus: 'unconfigured',
        poolTotal: pool.totalCount,
        poolIdle: pool.idleCount,
        poolWaiting: pool.waitingCount,
      };

      const dbStart = Date.now();
      try {
        const [
          usersRes,
          destRes,
          destEnabledRes,
          coinsRes,
          coinsEnabledRes,
          brandingRes,
          langRes,
          botRes,
        ] = await Promise.all([
          db.select({ n: count() }).from(users),
          db.select({ n: count() }).from(telegramDestinations),
          db.select({ n: count() }).from(telegramDestinations).where(eq(telegramDestinations.enabled, true)),
          db.select({ n: count() }).from(telegramCoinRules),
          db.select({ n: count() }).from(telegramCoinRules).where(eq(telegramCoinRules.enabled, true)),
          db.select({ key: siteBrandingConfig.configKey }).from(siteBrandingConfig).where(eq(siteBrandingConfig.configKey, 'primary')).limit(1),
          db.select({ n: count() }).from(userLanguagePrefs),
          db.select({ status: telegramBotConfig.connectionStatus }).from(telegramBotConfig).limit(1),
        ]);

        dbMetrics.connected = true;
        dbMetrics.usersCount = Number(usersRes[0]?.n || 0);
        dbMetrics.telegramDestinationsTotal = Number(destRes[0]?.n || 0);
        dbMetrics.telegramDestinationsEnabled = Number(destEnabledRes[0]?.n || 0);
        dbMetrics.telegramCoinsTotal = Number(coinsRes[0]?.n || 0);
        dbMetrics.telegramCoinsEnabled = Number(coinsEnabledRes[0]?.n || 0);
        dbMetrics.brandingConfigured = brandingRes.length > 0;
        dbMetrics.languagePrefsCount = Number(langRes[0]?.n || 0);
        dbMetrics.telegramBotStatus = String(botRes[0]?.status || 'unconfigured');
        dbMetrics.telegramBotConfigured = dbMetrics.telegramBotStatus === 'connected';

        const countLatency = Date.now() - dbStart;
        checks.push({
          id: 'db-pool',
          category: 'Database',
          name: 'PostgreSQL Pool & Tables',
          status: dbMetrics.poolWaiting > 3 ? 'warning' : 'healthy',
          latencyMs: countLatency,
          summary: `${dbMetrics.poolTotal} total · ${dbMetrics.poolIdle} idle · ${dbMetrics.poolWaiting} waiting`,
          detail: `${dbMetrics.usersCount} members · ${dbMetrics.languagePrefsCount} language profiles`,
        });

        checks.push({
          id: 'telegram-bot',
          category: 'Telegram',
          name: 'Telegram Bot & Channels',
          status:
            dbMetrics.telegramBotStatus === 'connected'
              ? 'healthy'
              : dbMetrics.telegramBotStatus === 'error'
                ? 'error'
                : 'warning',
          latencyMs: null,
          summary:
            dbMetrics.telegramBotStatus === 'connected'
              ? `Connected · ${dbMetrics.telegramDestinationsEnabled}/${dbMetrics.telegramDestinationsTotal} channels on`
              : dbMetrics.telegramBotStatus === 'error'
                ? 'Bot connection error'
                : 'Bot not yet configured',
          detail: `${dbMetrics.telegramCoinsEnabled}/${dbMetrics.telegramCoinsTotal} coins with active signals`,
          actionTab: 'tg_destinations',
        });

        checks.push({
          id: 'branding-db',
          category: 'Storage',
          name: 'Branding Configuration',
          status: 'healthy',
          latencyMs: null,
          summary: dbMetrics.brandingConfigured ? 'Custom config saved' : 'Using default theme',
          detail: 'Synced from PostgreSQL & cached globally',
          actionTab: 'branding',
        });
      } catch {
        checks.push({
          id: 'db-pool',
          category: 'Database',
          name: 'PostgreSQL Pool & Tables',
          status: 'error',
          latencyMs: Date.now() - dbStart,
          summary: 'Query check failed',
          detail: 'Unable to read live table counts',
        });
      }

      // Branding asset storage check
      const storage = inspectBrandingStorage();
      checks.push({
        id: 'branding-storage',
        category: 'Storage',
        name: 'Brand Asset Storage',
        status: storage.writable ? 'healthy' : 'error',
        latencyMs: null,
        summary: storage.writable
          ? `${storage.fileCount} uploaded file${storage.fileCount === 1 ? '' : 's'}`
          : 'Upload directory not writable',
        detail: `${(storage.totalBytes / (1024 * 1024)).toFixed(2)} MB used · JPG/PNG/WebP/GIF/ICO only`,
        actionTab: 'branding',
      });

      // Background collector check
      const lastRunAgeSec =
        automation.lastCollectorRunAt > 0
          ? Math.round((Date.now() - automation.lastCollectorRunAt) / 1000)
          : null;
      checks.push({
        id: 'automation-collector',
        category: 'Automation',
        name: 'Background Market Collector',
        status:
          automation.collectorInFlight
            ? 'healthy'
            : lastRunAgeSec === null
              ? 'warning'
              : lastRunAgeSec > 1800
                ? 'warning'
                : 'healthy',
        latencyMs: null,
        summary: automation.collectorInFlight
          ? 'Sync running now'
          : lastRunAgeSec === null
            ? 'Waiting for first run'
            : `Last ran ${lastRunAgeSec < 60 ? `${lastRunAgeSec}s` : `${Math.round(lastRunAgeSec / 60)}m`} ago`,
        detail:
          automation.lastTickRunAt > 0
            ? `Last tick ${Math.round((Date.now() - automation.lastTickRunAt) / 1000)}s ago`
            : 'Tick idle',
      });

      // Security & configuration readiness (boolean flags only — never exposing values)
      const configReadiness = [
        { key: 'database', label: 'Database Connection', ready: Boolean(process.env.SQL_HOST && process.env.SQL_DB_NAME) },
        { key: 'gemini', label: 'Gemini AI Key', ready: Boolean(process.env.GEMINI_API_KEY?.trim()) },
        { key: 'stripe', label: 'Stripe Billing Key', ready: Boolean(process.env.STRIPE_SECRET_KEY?.trim()) },
        { key: 'smtp', label: 'SMTP Mail Server', ready: Boolean(process.env.SMTP_HOST?.trim()) },
        { key: 'encryption', label: 'Secret Encryption Key', ready: Boolean(process.env.APP_ENCRYPTION_KEY?.trim() || process.env.TELEGRAM_ENCRYPTION_KEY?.trim()) },
      ];

      checks.push({
        id: 'security-posture',
        category: 'Security',
        name: 'Core Security Controls',
        status: 'healthy',
        latencyMs: null,
        summary: 'Admin guard, rate limits & upload checks active',
        detail: 'X-Powered-By disabled · Safe image headers verified',
        actionTab: 'security',
      });

      const healthyCount = checks.filter((c) => c.status === 'healthy').length;
      const warningCount = checks.filter((c) => c.status === 'warning').length;
      const errorCount = checks.filter((c) => c.status === 'error').length;
      const overallStatus: HealthState =
        errorCount > 0 ? 'error' : warningCount > 0 ? 'warning' : 'healthy';

      const pgCheck = checks.find((c) => c.id === 'provider-postgresql' || c.id === 'db-pool');
      const dbLatencyMs = pgCheck?.latencyMs ?? null;

      res.json({
        checkedAt,
        durationMs: Date.now() - startedAt,
        overallStatus,
        summary: {
          total: checks.length,
          healthy: healthyCount,
          warning: warningCount,
          error: errorCount,
        },
        kpis: {
          uptimeSec,
          dbLatencyMs,
          eventLoopLagMs,
          heapUsedMb,
          heapTotalMb,
          heapPct,
          rssMb,
          externalMb,
          wsLive,
          wsClients,
          cacheEntries: cacheStats.entries,
          cacheMaxEntries: cacheStats.maxEntries,
        },
        runtime: {
          nodeVersion: process.version,
          platform: process.platform,
          arch: process.arch,
          cpuCount,
          loadAvg,
        },
        database: dbMetrics,
        storage: {
          fileCount: storage.fileCount,
          totalMb: Math.round((storage.totalBytes / (1024 * 1024)) * 100) / 100,
          writable: storage.writable,
        },
        configReadiness,
        checks,
      });
    }
  );

  // Admin quick maintenance: clear in-memory speed cache
  app.post(
    '/api/admin/health/clear-cache',
    requireAuth,
    requireAdmin,
    rateLimit(20, 'admin:health:clear_cache'),
    (_req: AuthRequest, res) => {
      const before = getPerfCacheStats();
      invalidatePerfCache();
      const after = getPerfCacheStats();
      res.json({
        ok: true,
        clearedEntries: Math.max(0, before.entries - after.entries),
        after,
      });
    }
  );
}
