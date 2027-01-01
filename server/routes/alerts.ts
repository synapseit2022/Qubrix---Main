import { and, desc, eq } from 'drizzle-orm';
import type { Express, RequestHandler } from 'express';
import { db } from '../../src/db/index.ts';
import { alerts, notifications, watchlistItems, watchlists } from '../../src/db/schema.ts';
import type { FeatureKey } from '../../src/types/access.ts';
import type { AssetClass } from '../../src/types/quant.ts';
import type { AuthRequest } from '../../src/middleware/auth.ts';
import { validateBody, validateParams } from '../middleware/security.ts';
import {
  addWatchlistItemSchema,
  createAlertSchema,
  createWatchlistSchema,
  positiveIntIdParamsSchema,
  sendSetupSchema,
} from '../validation/schemas.ts';

export interface AlertsRouteDeps {
  requireAuth: RequestHandler;
  requireFeature: (key: FeatureKey) => RequestHandler;
  rateLimit: (maxPerMin: number, scope?: string) => RequestHandler;
  resolveUserPermissions: (user: NonNullable<AuthRequest['dbUser']>) => Promise<{
    features: Record<string, { enabled?: boolean } | undefined>;
  }>;
  sanitizeStockTicker: (raw: string) => string | null;
  getStockMarketSummary: (force: boolean) => Promise<{
    summaries: Array<{ symbol: string; consensusPlan?: { action?: string } | null }>;
  }>;
  getMarketQuantSummary: (force: boolean) => Promise<{
    summaries: Array<{ asset: { symbol: string }; consensusPlan?: { action?: string } | null }>;
  }>;
  getFullStockAnalysis: (symbol: string, timeframe: string) => Promise<any>;
  fetchAlphaTokenPrediction: (opts: {
    tokenId: string;
    symbol: string;
    timeframe: string;
  }) => Promise<{ analysis: any }>;
  analyzeCoinDeep: (symbol: string, timeframe: string) => Promise<any>;
  evaluateActiveAlerts: () => Promise<unknown>;
  sendPriceAlertEmail: (opts: {
    userId: number;
    symbol: string;
    title: string;
    message: string;
    tradePlan: any;
    appOrigin: string;
  }) => Promise<boolean>;
  dispatchAlertToExternalChannels: (opts: {
    userId: number;
    symbol: string;
    title: string;
    message: string;
    tradePlan: any;
  }) => Promise<{ discordSent: boolean; telegramSent: boolean; errors: unknown[] }>;
}

export function registerAlertsRoutes(app: Express, deps: AlertsRouteDeps): void {
  const {
    requireAuth,
    requireFeature,
    rateLimit,
    resolveUserPermissions,
    sanitizeStockTicker,
    getStockMarketSummary,
    getMarketQuantSummary,
    getFullStockAnalysis,
    fetchAlphaTokenPrediction,
    analyzeCoinDeep,
    evaluateActiveAlerts,
    sendPriceAlertEmail,
    dispatchAlertToExternalChannels,
  } = deps;

  app.get('/api/watchlists', requireAuth, async (req: AuthRequest, res) => {
    try {
      const lists = await db
        .select()
        .from(watchlists)
        .where(eq(watchlists.userId, req.dbUser!.id))
        .orderBy(watchlists.createdAt);

      const populated = await Promise.all(
        lists.map(async (wl) => {
          const items = await db
            .select()
            .from(watchlistItems)
            .where(eq(watchlistItems.watchlistId, wl.id));
          return { ...wl, items };
        })
      );
      res.json(populated);
    } catch (err) {
      console.error('Watchlists GET error:', err);
      res.status(500).json({ error: 'Failed to load watchlists.' });
    }
  });

  app.post(
    '/api/watchlists',
    requireAuth,
    requireFeature('watchlists_alerts'),
    validateBody(createWatchlistSchema),
    async (req: AuthRequest, res) => {
      try {
        const { name, description } = req.body as { name: string; description: string };
        const [created] = await db
          .insert(watchlists)
          .values({ userId: req.dbUser!.id, name, description })
          .returning();
        res.status(201).json({ ...created, items: [] });
      } catch (err) {
        console.error('Watchlist create error:', err);
        res.status(500).json({ error: 'Failed to create watchlist.' });
      }
    }
  );

  app.delete(
    '/api/watchlists/:id',
    requireAuth,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        await db
          .delete(watchlists)
          .where(and(eq(watchlists.id, id), eq(watchlists.userId, req.dbUser!.id)));
        res.json({ ok: true });
      } catch (err) {
        console.error('Watchlist delete error:', err);
        res.status(500).json({ error: 'Failed to delete watchlist.' });
      }
    }
  );

  app.post(
    '/api/watchlists/:id/items',
    requireAuth,
    requireFeature('watchlists_alerts'),
    validateParams(positiveIntIdParamsSchema),
    validateBody(addWatchlistItemSchema),
    async (req: AuthRequest, res) => {
      try {
        const watchlistId = Number(req.params.id);
        const { symbol, pair, exchange, assetClass } = req.body as {
          symbol: string;
          pair?: string;
          exchange: string;
          assetClass?: 'crypto' | 'stock';
        };

        const [ownerCheck] = await db
          .select()
          .from(watchlists)
          .where(and(eq(watchlists.id, watchlistId), eq(watchlists.userId, req.dbUser!.id)));
        if (!ownerCheck) return res.status(404).json({ error: 'Watchlist not found.' });

        const resolvedClass: AssetClass = assetClass === 'stock' ? 'stock' : 'crypto';
        const requiredSuiteKey: FeatureKey =
          resolvedClass === 'stock' ? 'stock_market_suite' : 'crypto_market_suite';
        const perms = await resolveUserPermissions(req.dbUser!);
        if (!perms.features[requiredSuiteKey]?.enabled) {
          return res.status(403).json({
            error: `${resolvedClass === 'stock' ? 'Stock' : 'Crypto'} Market Features are disabled for your account.`,
            code: 'FEATURE_LOCKED',
            featureKey: requiredSuiteKey,
          });
        }
        const cleanSym =
          resolvedClass === 'stock'
            ? sanitizeStockTicker(symbol) || symbol.toUpperCase()
            : symbol.toUpperCase();
        const existing = await db
          .select()
          .from(watchlistItems)
          .where(
            and(
              eq(watchlistItems.watchlistId, watchlistId),
              eq(watchlistItems.symbol, cleanSym),
              eq(watchlistItems.assetClass, resolvedClass)
            )
          );
        if (existing.length > 0) return res.json(existing[0]);

        const [item] = await db
          .insert(watchlistItems)
          .values({
            watchlistId,
            assetClass: resolvedClass,
            symbol: cleanSym,
            pair: pair || (resolvedClass === 'stock' ? `${cleanSym}/USD` : `${cleanSym}/USDT`),
            exchange: resolvedClass === 'stock' ? exchange || 'US Equities' : exchange,
          })
          .returning();
        res.status(201).json(item);
      } catch (err) {
        console.error('Add watchlist item error:', err);
        res.status(500).json({ error: 'Failed to add asset to watchlist.' });
      }
    }
  );

  app.delete(
    '/api/watchlists/:id/items/:symbol',
    requireAuth,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      try {
        const watchlistId = Number(req.params.id);
        const cleanSym = String(req.params.symbol).toUpperCase();
        const [ownerCheck] = await db
          .select()
          .from(watchlists)
          .where(and(eq(watchlists.id, watchlistId), eq(watchlists.userId, req.dbUser!.id)));
        if (!ownerCheck) return res.status(404).json({ error: 'Watchlist not found.' });

        await db
          .delete(watchlistItems)
          .where(and(eq(watchlistItems.watchlistId, watchlistId), eq(watchlistItems.symbol, cleanSym)));
        res.json({ ok: true });
      } catch (err) {
        console.error('Remove watchlist item error:', err);
        res.status(500).json({ error: 'Failed to remove asset from watchlist.' });
      }
    }
  );

  app.get('/api/alerts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [userAlerts, userNotifs] = await Promise.all([
        db
          .select()
          .from(alerts)
          .where(eq(alerts.userId, req.dbUser!.id))
          .orderBy(desc(alerts.createdAt)),
        db
          .select()
          .from(notifications)
          .where(eq(notifications.userId, req.dbUser!.id))
          .orderBy(desc(notifications.createdAt))
          .limit(30),
      ]);
      res.json({ alerts: userAlerts, notifications: userNotifs });
    } catch (err) {
      console.error('Alerts GET error:', err);
      res.status(500).json({ error: 'Failed to load alerts.' });
    }
  });

  app.post(
    '/api/alerts',
    requireAuth,
    requireFeature('watchlists_alerts'),
    validateBody(createAlertSchema),
    async (req: AuthRequest, res) => {
      try {
        const { symbol, conditionType, threshold, timeframe, notifyEmail, assetClass } = req.body as {
          symbol: string;
          conditionType: string;
          threshold: number;
          timeframe: string;
          notifyEmail: boolean;
          assetClass?: 'crypto' | 'stock';
        };
        const resolvedClass: AssetClass = assetClass === 'stock' ? 'stock' : 'crypto';
        const requiredSuiteKey: FeatureKey =
          resolvedClass === 'stock' ? 'stock_market_suite' : 'crypto_market_suite';
        const perms = await resolveUserPermissions(req.dbUser!);
        if (!perms.features[requiredSuiteKey]?.enabled) {
          return res.status(403).json({
            error: `${resolvedClass === 'stock' ? 'Stock' : 'Crypto'} Market Features are disabled for your account.`,
            code: 'FEATURE_LOCKED',
            featureKey: requiredSuiteKey,
          });
        }
        const cleanSym =
          resolvedClass === 'stock'
            ? sanitizeStockTicker(symbol) || symbol.toUpperCase()
            : symbol.toUpperCase();

        let initialBaselineState: string | null = null;
        if (conditionType === 'consensus_flip') {
          try {
            if (resolvedClass === 'stock') {
              const stSummary = await getStockMarketSummary(false);
              initialBaselineState =
                stSummary.summaries.find((s) => s.symbol === cleanSym)?.consensusPlan?.action ?? 'WAIT';
            } else {
              const crSummary = await getMarketQuantSummary(false);
              initialBaselineState =
                crSummary.summaries.find((s) => s.asset.symbol === cleanSym)?.consensusPlan?.action ??
                'WAIT';
            }
          } catch {
            initialBaselineState = 'WAIT';
          }
        }

        const [created] = await db
          .insert(alerts)
          .values({
            userId: req.dbUser!.id,
            assetClass: resolvedClass,
            symbol: cleanSym,
            conditionType,
            threshold,
            timeframe,
            notifyEmail: notifyEmail !== false,
            baselineState: initialBaselineState,
          })
          .returning();
        evaluateActiveAlerts().catch(() => {});
        res.status(201).json(created);
      } catch (err) {
        console.error('Create alert error:', err);
        res.status(500).json({ error: 'Failed to create alert.' });
      }
    }
  );

  app.delete(
    '/api/alerts/:id',
    requireAuth,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        await db
          .delete(alerts)
          .where(and(eq(alerts.id, id), eq(alerts.userId, req.dbUser!.id)));
        res.json({ ok: true });
      } catch (err) {
        console.error('Delete alert error:', err);
        res.status(500).json({ error: 'Failed to delete alert.' });
      }
    }
  );

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, req.dbUser!.id));
      res.json({ ok: true });
    } catch (err) {
      console.error('Mark notifications read error:', err);
      res.status(500).json({ error: 'Failed to update notifications.' });
    }
  });

  app.post(
    '/api/alerts/send-setup',
    requireAuth,
    requireFeature('watchlists_alerts'),
    rateLimit(20, 'alerts:send-setup'),
    validateBody(sendSetupSchema),
    async (req: AuthRequest, res) => {
      try {
        const { symbol, assetClass, tokenId, trackTargets, sendEmail, respectLongOnly } = req.body as {
          symbol: string;
          assetClass: 'crypto' | 'stock' | 'alpha';
          tokenId?: string;
          trackTargets: boolean;
          sendEmail: boolean;
          respectLongOnly: boolean;
        };

        const resolvedClass: AssetClass = assetClass;
        const perms = await resolveUserPermissions(req.dbUser!);
        const requiredSuiteKey: FeatureKey =
          resolvedClass === 'stock' ? 'stock_market_suite' : 'crypto_market_suite';
        if (!perms.features[requiredSuiteKey]?.enabled) {
          return res.status(403).json({
            error: `${resolvedClass === 'stock' ? 'Stock' : 'Crypto'} Market Features are disabled for your account.`,
            code: 'FEATURE_LOCKED',
            featureKey: requiredSuiteKey,
          });
        }
        if (resolvedClass === 'alpha' && !perms.features.alpha_zone_suite?.enabled) {
          return res.status(403).json({
            error: 'Alpha Zone Features are disabled for your account.',
            code: 'FEATURE_LOCKED',
            featureKey: 'alpha_zone_suite',
          });
        }
        const cleanSym =
          resolvedClass === 'stock'
            ? sanitizeStockTicker(symbol)
            : symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

        if (!cleanSym) {
          return res.status(400).json({ error: 'Valid symbol is required.' });
        }

        const analysis =
          resolvedClass === 'stock'
            ? await getFullStockAnalysis(cleanSym, '1h')
            : resolvedClass === 'alpha'
              ? (
                  await fetchAlphaTokenPrediction({
                    tokenId: tokenId ? String(tokenId).trim() : '',
                    symbol: cleanSym,
                    timeframe: '1h',
                  })
                ).analysis
              : await analyzeCoinDeep(cleanSym, '1h');

        if (!analysis || !analysis.consensusPlan) {
          return res
            .status(404)
            .json({ error: `Unable to compute live trade setup for ${cleanSym}.` });
        }

        const plan = analysis.consensusPlan;
        if (respectLongOnly && plan.action === 'SHORT') {
          return res.status(400).json({
            error: `${cleanSym} consensus is SHORT while Longs-Only mode is active.`,
          });
        }

        const notifTitle = `${cleanSym}${resolvedClass === 'alpha' ? ' [ALPHA]' : ''} ${plan.action} Setup (${plan.alignedTimeframes}/${Math.max(1, plan.totalTimeframes)} TFs)`;
        const notifSeverity = plan.action === 'SHORT' ? 'bearish' : 'bullish';

        const [createdNotif] = await db
          .insert(notifications)
          .values({
            userId: req.dbUser!.id,
            symbol: cleanSym,
            title: notifTitle,
            message: plan.formattedSummary,
            severity: notifSeverity,
          })
          .returning();

        let createdAlertsCount = 0;
        if (trackTargets) {
          const isShortDir =
            plan.action === 'SHORT' ||
            (plan.action === 'WAIT' && plan.alignmentStatus === 'bounce_downtrend');
          const tpCond = isShortDir ? 'price_below' : 'price_above';
          const slCond = isShortDir ? 'price_above' : 'price_below';
          const alertAssetClass: 'crypto' | 'stock' = resolvedClass === 'stock' ? 'stock' : 'crypto';

          await db.insert(alerts).values([
            {
              userId: req.dbUser!.id,
              assetClass: alertAssetClass,
              symbol: cleanSym,
              conditionType: tpCond,
              threshold: plan.takeProfit1,
              timeframe: '1h',
              notifyEmail: sendEmail !== false,
            },
            {
              userId: req.dbUser!.id,
              assetClass: alertAssetClass,
              symbol: cleanSym,
              conditionType: slCond,
              threshold: plan.stopLoss,
              timeframe: '1h',
              notifyEmail: sendEmail !== false,
            },
          ]);
          createdAlertsCount = 2;
        }

        let emailSent = false;
        if (sendEmail !== false) {
          const appOrigin =
            process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
          emailSent = await sendPriceAlertEmail({
            userId: req.dbUser!.id,
            symbol: cleanSym,
            title: notifTitle,
            message: plan.formattedSummary,
            tradePlan: plan,
            appOrigin,
          });
        }

        const externalRes = await dispatchAlertToExternalChannels({
          userId: req.dbUser!.id,
          symbol: cleanSym,
          title: notifTitle,
          message: plan.formattedSummary,
          tradePlan: plan,
        }).catch(() => ({ discordSent: false, telegramSent: false, errors: [] }));

        res.status(201).json({
          ok: true,
          plan,
          notification: createdNotif,
          createdAlertsCount,
          emailSent,
          externalRes,
        });
      } catch (err) {
        console.error('Send setup alert error:', err);
        res.status(500).json({ error: 'Failed to dispatch trade setup notification.' });
      }
    }
  );
}
