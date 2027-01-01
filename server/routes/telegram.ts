import express, { type Express, type RequestHandler } from 'express';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { telegramCoinRules, telegramDestinations } from '../../src/db/schema.ts';
import type { AuthRequest } from '../../src/middleware/auth.ts';
import type {
  TelegramCategory,
  TelegramDestinationType,
  TelegramEventRuleCondition,
  TelegramEventType,
  TelegramInlineButton,
  TelegramParseMode,
} from '../../src/types/telegram.ts';
import {
  createOrUpdateTelegramDraft,
  createScheduledTelegramMessage,
  decideTelegramApprovalRequest,
  deleteTelegramCoinRule,
  deleteTelegramDestination,
  deleteTelegramEventRule,
  getTelegramHistoryAndQueue,
  getTelegramOverview,
  getUserTelegramPermissions,
  listScheduledTelegramMessages,
  listTelegramApprovalRequests,
  listTelegramCoinRules,
  listTelegramDestinations,
  listTelegramDrafts,
  listTelegramEventRules,
  listTelegramPublishPermissions,
  listTelegramTemplates,
  publishComposerMessageNow,
  sendTestMessageToDestination,
  syncMacroCatalystsToPendingApproval,
  updateScheduledTelegramMessageStatus,
  updateTelegramAutomationSettings,
  updateTelegramBotConfig,
  upsertTelegramCoinRule,
  upsertTelegramDestination,
  upsertTelegramEventRule,
  upsertTelegramPublishPermission,
  upsertTelegramTemplate,
  verifyTelegramBotConnection,
  verifyTelegramDestination,
  computeTelegramPerformanceReport,
  sendTelegramPerformanceReportNow,
  type TelegramReportPeriod,
} from '../services/telegramService.ts';
import { validateBody, validateParams } from '../middleware/security.ts';
import { positiveIntIdParamsSchema } from '../validation/schemas.ts';
import { invalidatePerfCache } from '../utils/perfCache.ts';

export interface TelegramRouteDeps {
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
  rateLimit: (maxPerMin: number, scope?: string) => RequestHandler;
}

export function registerTelegramRoutes(app: Express, deps: TelegramRouteDeps): void {
  const { requireAuth, requireAdmin, rateLimit } = deps;

  const actorOf = (req: AuthRequest) => ({
    id: req.dbUser?.id,
    email: req.dbUser?.email || req.user?.email || 'admin',
    role: req.dbUser?.role || 'member',
  });

  // Overview dashboard
  app.get(
    '/api/admin/telegram/overview',
    requireAuth,
    requireAdmin,
    rateLimit(90, 'admin:tg:overview'),
    async (req: AuthRequest, res) => {
      try {
        const data = await getTelegramOverview(actorOf(req));
        res.json(data);
      } catch (err) {
        console.error('Error in GET /api/admin/telegram/overview:', err);
        res.status(500).json({ error: 'Failed to load Telegram overview.' });
      }
    }
  );

  // Bot configuration (never returns raw token!)
  app.put(
    '/api/admin/telegram/bot-config',
    requireAuth,
    requireAdmin,
    rateLimit(30, 'admin:tg:botcfg'),
    async (req: AuthRequest, res) => {
      try {
        const actor = actorOf(req);
        const { permissions } = await getUserTelegramPermissions(actor);
        if (!permissions.manage_bot_config) {
          return res.status(403).json({ error: 'Missing permission: manage_bot_config.' });
        }
        const body = (req.body || {}) as Record<string, unknown>;
        const out = await updateTelegramBotConfig(
          {
            botToken: typeof body.botToken === 'string' ? body.botToken : undefined,
            clearBotToken: Boolean(body.clearBotToken),
            defaultParseMode: typeof body.defaultParseMode === 'string' ? (body.defaultParseMode as TelegramParseMode) : undefined,
            defaultTimezone: typeof body.defaultTimezone === 'string' ? body.defaultTimezone : undefined,
            rateLimitPerMinute: typeof body.rateLimitPerMinute === 'number' ? body.rateLimitPerMinute : undefined,
            singleOwnerApprovalMode:
              typeof body.singleOwnerApprovalMode === 'boolean' ? body.singleOwnerApprovalMode : undefined,
            ownerEmail: typeof body.ownerEmail === 'string' ? body.ownerEmail : undefined,
          },
          actor
        );
        if (!out.ok) return res.status(400).json({ error: out.error });
        res.json(out.config);
      } catch (err) {
        console.error('Error in PUT /api/admin/telegram/bot-config:', err);
        res.status(500).json({ error: 'Failed to update bot configuration.' });
      }
    }
  );

  app.post(
    '/api/admin/telegram/bot-config/verify',
    requireAuth,
    requireAdmin,
    rateLimit(20, 'admin:tg:verify'),
    async (req: AuthRequest, res) => {
      try {
        const out = await verifyTelegramBotConnection(actorOf(req));
        res.status(out.ok ? 200 : 400).json(out);
      } catch (err) {
        console.error('Error in POST /api/admin/telegram/bot-config/verify:', err);
        res.status(500).json({ error: 'Failed to verify bot connection.' });
      }
    }
  );

  // Master automation switch & global rules
  app.put(
    '/api/admin/telegram/settings',
    requireAuth,
    requireAdmin,
    rateLimit(40, 'admin:tg:settings'),
    async (req: AuthRequest, res) => {
      try {
        const actor = actorOf(req);
        const body = (req.body || {}) as Record<string, unknown>;
        const out = await updateTelegramAutomationSettings(
          {
            automationEnabled: typeof body.automationEnabled === 'boolean' ? body.automationEnabled : undefined,
            emergencyStop: typeof body.emergencyStop === 'boolean' ? body.emergencyStop : undefined,
            autoPublishVerifiedTradeEvents:
              typeof body.autoPublishVerifiedTradeEvents === 'boolean'
                ? body.autoPublishVerifiedTradeEvents
                : undefined,
            requireApprovalForNews:
              typeof body.requireApprovalForNews === 'boolean' ? body.requireApprovalForNews : undefined,
            requireApprovalForAnnouncements:
              typeof body.requireApprovalForAnnouncements === 'boolean'
                ? body.requireApprovalForAnnouncements
                : undefined,
            requireApprovalForAiContent:
              typeof body.requireApprovalForAiContent === 'boolean' ? body.requireApprovalForAiContent : undefined,
            eventEnabledMap:
              body.eventEnabledMap && typeof body.eventEnabledMap === 'object'
                ? (body.eventEnabledMap as Record<string, boolean>)
                : undefined,
            defaultCooldownMin: typeof body.defaultCooldownMin === 'number' ? body.defaultCooldownMin : undefined,
            defaultDedupWindowMin:
              typeof body.defaultDedupWindowMin === 'number' ? body.defaultDedupWindowMin : undefined,
            maxRetryAttempts: typeof body.maxRetryAttempts === 'number' ? body.maxRetryAttempts : undefined,
            retryBaseBackoffSec: typeof body.retryBaseBackoffSec === 'number' ? body.retryBaseBackoffSec : undefined,
            serverTimezone: typeof body.serverTimezone === 'string' ? body.serverTimezone : undefined,
            displayTimezone: typeof body.displayTimezone === 'string' ? body.displayTimezone : undefined,
          },
          actor
        );
        res.json(out);
      } catch (err) {
        console.error('Error in PUT /api/admin/telegram/settings:', err);
        res.status(500).json({ error: 'Failed to update automation settings.' });
      }
    }
  );

  // Destinations (Groups / Supergroups / Channels)
  app.get(
    '/api/admin/telegram/destinations',
    requireAuth,
    requireAdmin,
    rateLimit(90, 'admin:tg:dest:list'),
    async (_req, res) => {
      try {
        res.json({ destinations: await listTelegramDestinations() });
      } catch {
        res.status(500).json({ error: 'Failed to load Telegram destinations.' });
      }
    }
  );

  app.post(
    '/api/admin/telegram/destinations',
    requireAuth,
    requireAdmin,
    rateLimit(40, 'admin:tg:dest:save'),
    async (req: AuthRequest, res) => {
      try {
        const body = (req.body || {}) as Record<string, unknown>;
        const out = await upsertTelegramDestination(
          {
            id: typeof body.id === 'number' ? body.id : undefined,
            name: String(body.name || ''),
            chatId: String(body.chatId || ''),
            destinationType: (body.destinationType as TelegramDestinationType) || 'channel',
            enabled: typeof body.enabled === 'boolean' ? body.enabled : true,
            allowedCategories: Array.isArray(body.allowedCategories) ? body.allowedCategories.map(String) : undefined,
            approvalRequiredCategories: Array.isArray(body.approvalRequiredCategories)
              ? body.approvalRequiredCategories.map(String)
              : undefined,
            coinPolicyMode: (body.coinPolicyMode as 'inherit' | 'allowlist' | 'denylist') || 'inherit',
            allowedCoins: Array.isArray(body.allowedCoins) ? body.allowedCoins.map(String) : undefined,
            blockedCoins: Array.isArray(body.blockedCoins) ? body.blockedCoins.map(String) : undefined,
            notes: typeof body.notes === 'string' ? body.notes : undefined,
          },
          actorOf(req)
        );
        if (!out.ok) return res.status(400).json({ error: out.error });
        res.json({ destination: out.destination });
      } catch (err) {
        console.error('Error in POST /api/admin/telegram/destinations:', err);
        res.status(500).json({ error: 'Failed to save destination (ensure Chat ID is unique).' });
      }
    }
  );

  app.delete(
    '/api/admin/telegram/destinations/:id',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      const out = await deleteTelegramDestination(Number(req.params.id), actorOf(req));
      if (!out.ok) return res.status(404).json({ error: out.error });
      res.json({ ok: true });
    }
  );

  app.post(
    '/api/admin/telegram/destinations/:id/verify',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    rateLimit(25, 'admin:tg:dest:verify'),
    async (req: AuthRequest, res) => {
      const out = await verifyTelegramDestination(Number(req.params.id), actorOf(req));
      res.status(out.ok ? 200 : 400).json(out);
    }
  );

  app.post(
    '/api/admin/telegram/destinations/:id/test',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    rateLimit(15, 'admin:tg:dest:test'),
    async (req: AuthRequest, res) => {
      const text = typeof req.body?.text === 'string' ? req.body.text : undefined;
      const out = await sendTestMessageToDestination(Number(req.params.id), text, actorOf(req));
      res.status(out.ok ? 200 : 400).json(out);
    }
  );

  // Coin-specific publishing controls
  app.get('/api/admin/telegram/coins', requireAuth, requireAdmin, async (_req, res) => {
    try {
      res.json({ rules: await listTelegramCoinRules() });
    } catch {
      res.status(500).json({ error: 'Failed to load coin publishing rules.' });
    }
  });

  app.post('/api/admin/telegram/coins', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const out = await upsertTelegramCoinRule(
      {
        symbol: String(body.symbol || ''),
        enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
        newSignalEnabled: typeof body.newSignalEnabled === 'boolean' ? body.newSignalEnabled : undefined,
        tpEnabled: typeof body.tpEnabled === 'boolean' ? body.tpEnabled : undefined,
        slEnabled: typeof body.slEnabled === 'boolean' ? body.slEnabled : undefined,
        marketUpdateEnabled: typeof body.marketUpdateEnabled === 'boolean' ? body.marketUpdateEnabled : undefined,
        aiCommentaryEnabled: typeof body.aiCommentaryEnabled === 'boolean' ? body.aiCommentaryEnabled : undefined,
        allowedDestinationIds: Array.isArray(body.allowedDestinationIds)
          ? body.allowedDestinationIds.map(Number).filter(Number.isFinite)
          : undefined,
        minSignalQuality: typeof body.minSignalQuality === 'number' ? body.minSignalQuality : undefined,
        dedupWindowMin: typeof body.dedupWindowMin === 'number' ? body.dedupWindowMin : undefined,
        cooldownMin: typeof body.cooldownMin === 'number' ? body.cooldownMin : undefined,
        allowedPairs: Array.isArray(body.allowedPairs) ? body.allowedPairs.map(String) : undefined,
        allowedExchanges: Array.isArray(body.allowedExchanges) ? body.allowedExchanges.map(String) : undefined,
      },
      actorOf(req)
    );
    if (!out.ok) return res.status(400).json({ error: out.error });
    res.json({ rule: out.rule });
  });

  app.delete('/api/admin/telegram/coins/:symbol', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const ok = await deleteTelegramCoinRule(String(req.params.symbol || ''), actorOf(req));
    invalidatePerfCache('tg:');
    res.status(ok ? 200 : 404).json({ ok });
  });

  // Upload Excel / CSV coin list and assign to 1, multiple, or all channels
  app.post(
    '/api/admin/telegram/coins/import-excel',
    requireAuth,
    requireAdmin,
    rateLimit(20, 'admin:tg:coins:excel'),
    express.json({ limit: '8mb' }),
    async (req: AuthRequest, res) => {
      try {
        const body = (req.body || {}) as Record<string, unknown>;
        const rawFilename = String(body.filename || 'coins.xlsx').replace(/[\r\n\0]+/g, '');
        const lowerName = path.basename(rawFilename).toLowerCase();
        const dangerousExt = /\.(php|phtml|html|htm|svg|js|mjs|ts|exe|sh|bat|cmd|ps1)\b/i;
        if (dangerousExt.test(lowerName) || !/\.(xlsx|xls|csv)$/i.test(lowerName)) {
          return res.status(400).json({ error: 'Upload a valid .xlsx, .xls, or .csv spreadsheet file.' });
        }
        const rawData = String(body.base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
        if (!rawData) {
          return res.status(400).json({ error: 'Spreadsheet file content is empty.' });
        }
        const buffer = Buffer.from(rawData, 'base64');
        if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
          return res.status(400).json({ error: 'Spreadsheet file must be 5 MB or smaller.' });
        }

        const wb = XLSX.read(buffer, { type: 'buffer' });
        const sheetName = wb.SheetNames[0];
        if (!sheetName) {
          return res.status(400).json({ error: 'No worksheets found in the uploaded file.' });
        }
        const rows = XLSX.utils.sheet_to_json<Array<unknown>>(wb.Sheets[sheetName], {
          header: 1,
          defval: '',
        });
        if (rows.length === 0) {
          return res.status(400).json({ error: 'The uploaded worksheet is empty.' });
        }

        const cleanSymbol = (val: unknown): string => {
          let s = String(val ?? '')
            .trim()
            .toUpperCase()
            .replace(/^\$/, '')
            .replace(/\/(USDT|USD|BUSD|USDC|BTC|ETH)$/i, '')
            .replace(/-(USDT|USD|PERP)$/i, '');
          if (s.length > 5 && s.endsWith('USDT')) {
            s = s.slice(0, -4);
          }
          s = s.replace(/[^A-Z0-9]/g, '');
          return /^[A-Z0-9]{1,15}$/.test(s) ? s : '';
        };

        const parseBool = (val: unknown, fallback: boolean): boolean => {
          const s = String(val ?? '').trim().toLowerCase();
          if (!s) return fallback;
          if (['true', '1', 'yes', 'on', 'y', 'enable', 'enabled'].includes(s)) return true;
          if (['false', '0', 'no', 'off', 'n', 'disable', 'disabled'].includes(s)) return false;
          return fallback;
        };

        const headerRow = (rows[0] || []).map((c) => String(c ?? '').trim().toLowerCase());
        const symColIdx = headerRow.findIndex((h) =>
          ['symbol', 'coin', 'ticker', 'pair', 'asset', 'token', 'coins', 'symbols'].includes(h)
        );
        const startRow = symColIdx >= 0 ? 1 : 0;
        const colIdx = symColIdx >= 0 ? symColIdx : 0;
        const enabledCol = headerRow.findIndex((h) => ['enabled', 'active', 'auto', 'status'].includes(h));
        const newSigCol = headerRow.findIndex((h) => ['newsignal', 'new_signal', 'signal', 'signals'].includes(h));
        const tpCol = headerRow.findIndex((h) => ['tp', 'tpalerts', 'tp_enabled'].includes(h));
        const slCol = headerRow.findIndex((h) => ['sl', 'slalerts', 'sl_enabled'].includes(h));

        const parsedMap = new Map<string, { enabled: boolean; newSignal: boolean; tp: boolean; sl: boolean }>();
        const headerWords = new Set(['SYMBOL', 'COIN', 'TICKER', 'PAIR', 'ASSET', 'TOKEN', 'NAME', 'COINS']);
        for (let i = startRow; i < rows.length; i += 1) {
          const row = rows[i] || [];
          const rawCell = row[colIdx];
          // Support comma-separated coins in a single cell too
          const pieces = String(rawCell ?? '').split(/[\s,;]+/).filter(Boolean);
          for (const piece of pieces) {
            const sym = cleanSymbol(piece);
            if (!sym || headerWords.has(sym)) continue;
            parsedMap.set(sym, {
              enabled: enabledCol >= 0 ? parseBool(row[enabledCol], true) : true,
              newSignal: newSigCol >= 0 ? parseBool(row[newSigCol], true) : true,
              tp: tpCol >= 0 ? parseBool(row[tpCol], true) : true,
              sl: slCol >= 0 ? parseBool(row[slCol], true) : true,
            });
          }
        }

        const symbols = Array.from(parsedMap.keys());
        if (symbols.length === 0) {
          return res.status(400).json({ error: 'No valid coin symbols found. Put tickers like BTC, ETH, SOL in the first column or a "Symbol" column.' });
        }

        const mode = body.mode === 'replace' ? 'replace' : 'merge';
        const policyMode = body.policyMode === 'denylist' ? 'denylist' : 'allowlist';
        const applyToAll = Boolean(body.applyToAll);
        const requestedIds = Array.isArray(body.destinationIds)
          ? body.destinationIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)
          : [];

        const targetDestinations = applyToAll
          ? await db.select().from(telegramDestinations)
          : requestedIds.length > 0
          ? await db.select().from(telegramDestinations).where(inArray(telegramDestinations.id, requestedIds))
          : [];

        const targetIds = targetDestinations.map((d) => d.id);
        const actor = actorOf(req);

        // Update matching destinations with the imported coin list
        for (const dest of targetDestinations) {
          const currentAllowed = Array.isArray(dest.allowedCoinsJson) ? dest.allowedCoinsJson : [];
          const currentBlocked = Array.isArray(dest.blockedCoinsJson) ? dest.blockedCoinsJson : [];
          if (policyMode === 'allowlist') {
            const nextList =
              mode === 'replace' ? symbols : Array.from(new Set([...currentAllowed, ...symbols]));
            await db
              .update(telegramDestinations)
              .set({
                coinPolicyMode: 'allowlist',
                allowedCoinsJson: nextList,
                updatedAt: new Date(),
              })
              .where(eq(telegramDestinations.id, dest.id));
          } else {
            const nextList =
              mode === 'replace' ? symbols : Array.from(new Set([...currentBlocked, ...symbols]));
            await db
              .update(telegramDestinations)
              .set({
                coinPolicyMode: 'denylist',
                blockedCoinsJson: nextList,
                updatedAt: new Date(),
              })
              .where(eq(telegramDestinations.id, dest.id));
          }
        }

        // Upsert coin rules for every imported symbol
        for (const sym of symbols) {
          const meta = parsedMap.get(sym)!;
          await upsertTelegramCoinRule(
            {
              symbol: sym,
              enabled: meta.enabled,
              newSignalEnabled: meta.newSignal,
              tpEnabled: meta.tp,
              slEnabled: meta.sl,
              ...(targetIds.length > 0 && !applyToAll ? { allowedDestinationIds: targetIds } : {}),
            },
            actor
          );
        }

        invalidatePerfCache('tg:');
        res.json({
          ok: true,
          importedCount: symbols.length,
          symbols,
          updatedDestinationsCount: targetDestinations.length,
          updatedDestinationNames: targetDestinations.map((d) => d.name),
          mode,
          policyMode,
        });
      } catch (err) {
        console.error('Error in POST /api/admin/telegram/coins/import-excel:', err);
        res.status(500).json({ error: 'Failed to parse spreadsheet. Ensure it is a valid .xlsx, .xls, or .csv file.' });
      }
    }
  );

  // Bulk signal ON/OFF, add/remove coins, and multi-channel policy assignment
  app.post(
    '/api/admin/telegram/coins/bulk-action',
    requireAuth,
    requireAdmin,
    rateLimit(30, 'admin:tg:coins:bulk'),
    async (req: AuthRequest, res) => {
      try {
        const body = (req.body || {}) as Record<string, unknown>;
        const action = String(body.action || '').trim();
        const actor = actorOf(req);
        const applyToAll = Boolean(body.applyToAll);
        const destIds = Array.isArray(body.destinationIds)
          ? body.destinationIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)
          : [];
        const rawSymbols = Array.isArray(body.symbols)
          ? body.symbols.map((s) => String(s || '').toUpperCase().replace('/USDT', '').trim())
          : [];
        const symbols = Array.from(new Set(rawSymbols.filter((s) => /^[A-Z0-9]{1,15}$/.test(s))));

        if (action === 'all_on' || action === 'all_off') {
          const turnOn = action === 'all_on';
          if (symbols.length > 0) {
            await db
              .update(telegramCoinRules)
              .set({
                enabled: turnOn,
                newSignalEnabled: turnOn,
                tpEnabled: turnOn,
                slEnabled: turnOn,
                updatedByEmail: actor.email,
                updatedAt: new Date(),
              })
              .where(inArray(telegramCoinRules.symbol, symbols));
          } else {
            await db
              .update(telegramCoinRules)
              .set({
                enabled: turnOn,
                newSignalEnabled: turnOn,
                tpEnabled: turnOn,
                slEnabled: turnOn,
                updatedByEmail: actor.email,
                updatedAt: new Date(),
              });
          }

          // Also toggle selected destinations if specified
          if (destIds.length > 0 || applyToAll) {
            const target = applyToAll
              ? await db.select().from(telegramDestinations)
              : await db.select().from(telegramDestinations).where(inArray(telegramDestinations.id, destIds));
            for (const d of target) {
              await db
                .update(telegramDestinations)
                .set({ enabled: turnOn, updatedAt: new Date() })
                .where(eq(telegramDestinations.id, d.id));
            }
          }
          invalidatePerfCache('tg:');
          return res.json({
            ok: true,
            message: `Turned signals ${turnOn ? 'ON' : 'OFF'} for ${symbols.length > 0 ? `${symbols.length} selected coins` : 'all coins'}${destIds.length > 0 || applyToAll ? ' and selected channels' : ''}.`,
          });
        }

        if (action === 'add_coins') {
          if (symbols.length === 0) {
            return res.status(400).json({ error: 'Provide at least one valid coin symbol.' });
          }
          for (const sym of symbols) {
            await upsertTelegramCoinRule(
              {
                symbol: sym,
                enabled: true,
                newSignalEnabled: true,
                tpEnabled: true,
                slEnabled: true,
                ...(destIds.length > 0 && !applyToAll ? { allowedDestinationIds: destIds } : {}),
              },
              actor
            );
          }
          const targets = applyToAll
            ? await db.select().from(telegramDestinations)
            : destIds.length > 0
            ? await db.select().from(telegramDestinations).where(inArray(telegramDestinations.id, destIds))
            : [];
          for (const d of targets) {
            const curr = Array.isArray(d.allowedCoinsJson) ? d.allowedCoinsJson : [];
            await db
              .update(telegramDestinations)
              .set({
                coinPolicyMode: 'allowlist',
                allowedCoinsJson: Array.from(new Set([...curr, ...symbols])),
                updatedAt: new Date(),
              })
              .where(eq(telegramDestinations.id, d.id));
          }
          invalidatePerfCache('tg:');
          return res.json({
            ok: true,
            message: `Added ${symbols.length} coin(s)${targets.length > 0 ? ` to ${targets.length} channel(s)` : ''}.`,
          });
        }

        if (action === 'remove_coins') {
          if (symbols.length === 0) {
            return res.status(400).json({ error: 'Select or enter at least one coin symbol to remove.' });
          }
          const removeSet = new Set(symbols);
          const deleteGlobally = Boolean(body.deleteGlobally);
          const targets = applyToAll
            ? await db.select().from(telegramDestinations)
            : destIds.length > 0
            ? await db.select().from(telegramDestinations).where(inArray(telegramDestinations.id, destIds))
            : [];
          for (const d of targets) {
            const nextAllowed = (Array.isArray(d.allowedCoinsJson) ? d.allowedCoinsJson : []).filter(
              (c) => !removeSet.has(c.toUpperCase())
            );
            const nextBlocked = (Array.isArray(d.blockedCoinsJson) ? d.blockedCoinsJson : []).filter(
              (c) => !removeSet.has(c.toUpperCase())
            );
            await db
              .update(telegramDestinations)
              .set({
                allowedCoinsJson: nextAllowed,
                blockedCoinsJson: nextBlocked,
                updatedAt: new Date(),
              })
              .where(eq(telegramDestinations.id, d.id));
          }
          if (deleteGlobally || targets.length === 0) {
            await db.delete(telegramCoinRules).where(inArray(telegramCoinRules.symbol, symbols));
          }
          invalidatePerfCache('tg:');
          return res.json({
            ok: true,
            message: `Removed ${symbols.length} coin(s)${targets.length > 0 ? ` from ${targets.length} channel(s)` : ' globally'}.`,
          });
        }

        if (action === 'apply_policy') {
          const policyMode = ['inherit', 'allowlist', 'denylist'].includes(String(body.policyMode))
            ? (String(body.policyMode) as 'inherit' | 'allowlist' | 'denylist')
            : 'allowlist';
          const targets = applyToAll
            ? await db.select().from(telegramDestinations)
            : destIds.length > 0
            ? await db.select().from(telegramDestinations).where(inArray(telegramDestinations.id, destIds))
            : [];
          if (targets.length === 0) {
            return res.status(400).json({ error: 'Select at least one channel.' });
          }
          for (const d of targets) {
            await db
              .update(telegramDestinations)
              .set({
                coinPolicyMode: policyMode,
                ...(policyMode === 'allowlist' && symbols.length > 0 ? { allowedCoinsJson: symbols } : {}),
                ...(policyMode === 'denylist' && symbols.length > 0 ? { blockedCoinsJson: symbols } : {}),
                updatedAt: new Date(),
              })
              .where(eq(telegramDestinations.id, d.id));
          }
          invalidatePerfCache('tg:');
          return res.json({
            ok: true,
            message: `Applied "${policyMode}" coin policy to ${targets.length} channel(s).`,
          });
        }

        if (action === 'enable_destinations' || action === 'disable_destinations') {
          const enable = action === 'enable_destinations';
          const targets = applyToAll
            ? await db.select().from(telegramDestinations)
            : destIds.length > 0
            ? await db.select().from(telegramDestinations).where(inArray(telegramDestinations.id, destIds))
            : [];
          if (targets.length === 0) {
            return res.status(400).json({ error: 'Select at least one channel.' });
          }
          await db
            .update(telegramDestinations)
            .set({ enabled: enable, updatedAt: new Date() })
            .where(inArray(telegramDestinations.id, targets.map((t) => t.id)));
          invalidatePerfCache('tg:');
          return res.json({
            ok: true,
            message: `${enable ? 'Enabled' : 'Disabled'} ${targets.length} channel(s).`,
          });
        }

        return res.status(400).json({ error: 'Unknown bulk action.' });
      } catch (err) {
        console.error('Error in POST /api/admin/telegram/coins/bulk-action:', err);
        res.status(500).json({ error: 'Bulk Telegram coin action failed.' });
      }
    }
  );

  // Clone destination (speed up unlimited channel setup)
  app.post(
    '/api/admin/telegram/destinations/:id/clone',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      try {
        const [orig] = await db
          .select()
          .from(telegramDestinations)
          .where(eq(telegramDestinations.id, Number(req.params.id)))
          .limit(1);
        if (!orig) return res.status(404).json({ error: 'Channel not found.' });
        const customChatId = String(req.body?.chatId || '').trim();
        const customName = String(req.body?.name || `${orig.name} (Copy)`).trim().slice(0, 120);
        if (!customChatId) {
          return res.status(400).json({ error: 'Enter a unique Chat ID or @handle for the new cloned channel.' });
        }
        const out = await upsertTelegramDestination(
          {
            name: customName,
            chatId: customChatId,
            destinationType: orig.destinationType as TelegramDestinationType,
            enabled: orig.enabled,
            allowedCategories: Array.isArray(orig.allowedCategoriesJson) ? orig.allowedCategoriesJson : [],
            approvalRequiredCategories: Array.isArray(orig.approvalRequiredCategoriesJson)
              ? orig.approvalRequiredCategoriesJson
              : [],
            coinPolicyMode: orig.coinPolicyMode as 'inherit' | 'allowlist' | 'denylist',
            allowedCoins: Array.isArray(orig.allowedCoinsJson) ? orig.allowedCoinsJson : [],
            blockedCoins: Array.isArray(orig.blockedCoinsJson) ? orig.blockedCoinsJson : [],
            notes: orig.notes,
          },
          actorOf(req)
        );
        if (!out.ok) return res.status(400).json({ error: out.error });
        invalidatePerfCache('tg:');
        res.json({ destination: out.destination });
      } catch (err) {
        console.error('Error cloning destination:', err);
        res.status(500).json({ error: 'Failed to clone channel (ensure Chat ID is unique).' });
      }
    }
  );

  // Templates
  app.get('/api/admin/telegram/templates', requireAuth, requireAdmin, async (_req, res) => {
    try {
      res.json({ templates: await listTelegramTemplates() });
    } catch {
      res.status(500).json({ error: 'Failed to load templates.' });
    }
  });

  app.post('/api/admin/telegram/templates', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const out = await upsertTelegramTemplate(
      {
        templateKey: String(body.templateKey || ''),
        name: String(body.name || ''),
        category: (body.category as TelegramCategory) || 'product_update',
        parseMode: (body.parseMode as TelegramParseMode) || 'HTML',
        body: String(body.body || ''),
        requiredVars: Array.isArray(body.requiredVars) ? body.requiredVars.map(String) : undefined,
        enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      },
      actorOf(req)
    );
    if (!out.ok) return res.status(400).json({ error: out.error });
    res.json({ template: out.template });
  });

  // Visual IF/AND/OR Automation Rules
  app.get('/api/admin/telegram/rules', requireAuth, requireAdmin, async (_req, res) => {
    try {
      res.json({ rules: await listTelegramEventRules() });
    } catch {
      res.status(500).json({ error: 'Failed to load automation rules.' });
    }
  });

  app.post('/api/admin/telegram/rules', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const out = await upsertTelegramEventRule(
      {
        id: typeof body.id === 'number' ? body.id : undefined,
        name: String(body.name || ''),
        description: typeof body.description === 'string' ? body.description : undefined,
        enabled: typeof body.enabled === 'boolean' ? body.enabled : true,
        priority: typeof body.priority === 'number' ? body.priority : 10,
        eventType: (body.eventType as TelegramEventType) || 'NEW_SIGNAL',
        conditionLogic: body.conditionLogic === 'ANY' ? 'ANY' : 'ALL',
        conditions: Array.isArray(body.conditions)
          ? (body.conditions as TelegramEventRuleCondition[])
          : [],
        actionType: body.actionType === 'create_approval_draft' ? 'create_approval_draft' : 'publish_template',
        templateKey: typeof body.templateKey === 'string' ? body.templateKey : 'new_signal',
        destinationIds: Array.isArray(body.destinationIds)
          ? body.destinationIds.map(Number).filter(Number.isFinite)
          : [],
        coinFilterMode: (body.coinFilterMode as 'all' | 'include' | 'exclude') || 'all',
        coinFilters: Array.isArray(body.coinFilters) ? body.coinFilters.map(String) : [],
        cooldownMin: typeof body.cooldownMin === 'number' ? body.cooldownMin : 15,
      },
      actorOf(req)
    );
    if (!out.ok) return res.status(400).json({ error: out.error });
    res.json({ rule: out.rule });
  });

  app.delete(
    '/api/admin/telegram/rules/:id',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      const ok = await deleteTelegramEventRule(Number(req.params.id), actorOf(req));
      res.status(ok ? 200 : 404).json({ ok });
    }
  );

  // Drafts & Manual Composer
  app.get('/api/admin/telegram/drafts', requireAuth, requireAdmin, async (_req, res) => {
    try {
      res.json({ drafts: await listTelegramDrafts() });
    } catch {
      res.status(500).json({ error: 'Failed to load drafts.' });
    }
  });

  app.post('/api/admin/telegram/drafts', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const out = await createOrUpdateTelegramDraft(
      {
        id: typeof body.id === 'number' ? body.id : undefined,
        title: String(body.title || ''),
        category: (body.category as TelegramCategory) || 'product_update',
        content: String(body.content || ''),
        parseMode: (body.parseMode as TelegramParseMode) || 'HTML',
        inlineLinks: Array.isArray(body.inlineLinks) ? (body.inlineLinks as Array<{ label: string; url: string }>) : [],
        buttons: Array.isArray(body.buttons) ? (body.buttons as TelegramInlineButton[]) : [],
        mediaUrl: typeof body.mediaUrl === 'string' ? body.mediaUrl : '',
        mediaType: body.mediaType === 'document' ? 'document' : body.mediaType === 'photo' ? 'photo' : 'none',
        destinationIds: Array.isArray(body.destinationIds)
          ? body.destinationIds.map(Number).filter(Number.isFinite)
          : [],
        sourceName: typeof body.sourceName === 'string' ? body.sourceName : '',
        sourceUrl: typeof body.sourceUrl === 'string' ? body.sourceUrl : '',
        sourcePublishedAt: typeof body.sourcePublishedAt === 'string' ? body.sourcePublishedAt : null,
        relevantAssets: Array.isArray(body.relevantAssets) ? body.relevantAssets.map(String) : [],
        aiSummary: typeof body.aiSummary === 'string' ? body.aiSummary : '',
        verificationStatus: typeof body.verificationStatus === 'string' ? body.verificationStatus : undefined,
        submitForApproval: Boolean(body.submitForApproval),
      },
      actorOf(req)
    );
    if (!out.ok) return res.status(400).json({ error: out.error });
    res.json(out);
  });

  app.post(
    '/api/admin/telegram/composer/publish',
    requireAuth,
    requireAdmin,
    rateLimit(15, 'admin:tg:publish'),
    async (req: AuthRequest, res) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const out = await publishComposerMessageNow(
        {
          draftId: typeof body.draftId === 'number' ? body.draftId : undefined,
          title: String(body.title || 'Manual Broadcast'),
          category: (body.category as TelegramCategory) || 'product_update',
          content: String(body.content || ''),
          parseMode: (body.parseMode as TelegramParseMode) || 'HTML',
          destinationIds: Array.isArray(body.destinationIds)
            ? body.destinationIds.map(Number).filter(Number.isFinite)
            : [],
          mediaUrl: typeof body.mediaUrl === 'string' ? body.mediaUrl : '',
          mediaType: body.mediaType === 'document' ? 'document' : body.mediaType === 'photo' ? 'photo' : 'none',
          buttons: Array.isArray(body.buttons) ? (body.buttons as TelegramInlineButton[]) : [],
          sourceName: typeof body.sourceName === 'string' ? body.sourceName : '',
          sourceUrl: typeof body.sourceUrl === 'string' ? body.sourceUrl : '',
        },
        actorOf(req)
      );
      if (!out.ok) return res.status(400).json({ error: out.error });
      res.json(out);
    }
  );

  // Mandatory Approval Queue
  app.get('/api/admin/telegram/approvals', requireAuth, requireAdmin, async (_req, res) => {
    try {
      res.json({ requests: await listTelegramApprovalRequests() });
    } catch {
      res.status(500).json({ error: 'Failed to load approval queue.' });
    }
  });

  app.post(
    '/api/admin/telegram/approvals/sync-catalysts',
    requireAuth,
    requireAdmin,
    rateLimit(10, 'admin:tg:sync_catalysts'),
    async (req: AuthRequest, res) => {
      try {
        const out = await syncMacroCatalystsToPendingApproval(actorOf(req));
        res.json(out);
      } catch {
        res.status(500).json({ error: 'Failed to sync macro catalyst drafts.' });
      }
    }
  );

  app.post(
    '/api/admin/telegram/approvals/:id/decide',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    rateLimit(30, 'admin:tg:decide'),
    async (req: AuthRequest, res) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const decision = String(body.decision || '') as
        | 'approve_publish'
        | 'approve_schedule'
        | 'reject'
        | 'save_later';
      if (!['approve_publish', 'approve_schedule', 'reject', 'save_later'].includes(decision)) {
        return res.status(400).json({ error: 'Invalid approval decision.' });
      }
      const out = await decideTelegramApprovalRequest(
        {
          requestId: Number(req.params.id),
          decision,
          destinationIds: Array.isArray(body.destinationIds)
            ? body.destinationIds.map(Number).filter(Number.isFinite)
            : undefined,
          scheduledAtUtc: typeof body.scheduledAtUtc === 'string' ? body.scheduledAtUtc : undefined,
          displayTimezone: typeof body.displayTimezone === 'string' ? body.displayTimezone : undefined,
          repeatRule: ['none', 'daily', 'weekly', 'monthly'].includes(String(body.repeatRule || ''))
            ? (String(body.repeatRule) as 'none' | 'daily' | 'weekly' | 'monthly')
            : 'none',
          note: typeof body.note === 'string' ? body.note : undefined,
        },
        actorOf(req)
      );
      if (!out.ok) return res.status(403).json({ error: out.error });
      res.json(out);
    }
  );

  // Scheduled Messages
  app.get('/api/admin/telegram/scheduled', requireAuth, requireAdmin, async (_req, res) => {
    try {
      res.json({ messages: await listScheduledTelegramMessages() });
    } catch {
      res.status(500).json({ error: 'Failed to load scheduled messages.' });
    }
  });

  app.post('/api/admin/telegram/scheduled', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const out = await createScheduledTelegramMessage(
      {
        draftId: typeof body.draftId === 'number' ? body.draftId : null,
        title: String(body.title || ''),
        category: (body.category as TelegramCategory) || 'product_update',
        content: String(body.content || ''),
        parseMode: (body.parseMode as TelegramParseMode) || 'HTML',
        destinationIds: Array.isArray(body.destinationIds)
          ? body.destinationIds.map(Number).filter(Number.isFinite)
          : [],
        mediaUrl: typeof body.mediaUrl === 'string' ? body.mediaUrl : '',
        mediaType: body.mediaType === 'document' ? 'document' : body.mediaType === 'photo' ? 'photo' : 'none',
        buttons: Array.isArray(body.buttons) ? (body.buttons as TelegramInlineButton[]) : [],
        scheduledAtUtc: String(body.scheduledAtUtc || ''),
        displayTimezone: typeof body.displayTimezone === 'string' ? body.displayTimezone : 'UTC',
        repeatRule: ['none', 'daily', 'weekly', 'monthly'].includes(String(body.repeatRule || ''))
          ? (String(body.repeatRule) as 'none' | 'daily' | 'weekly' | 'monthly')
          : 'none',
      },
      actorOf(req)
    );
    if (!out.ok) return res.status(400).json({ error: out.error });
    res.json({ message: out.message });
  });

  app.post(
    '/api/admin/telegram/scheduled/:id/status',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      const action = String(req.body?.action || '');
      if (!['pause', 'resume', 'cancel'].includes(action)) {
        return res.status(400).json({ error: 'Invalid schedule action.' });
      }
      const out = await updateScheduledTelegramMessageStatus(
        Number(req.params.id),
        action as 'pause' | 'resume' | 'cancel',
        actorOf(req)
      );
      if (!out.ok) return res.status(404).json({ error: out.error });
      res.json({ message: out.message });
    }
  );

  // Publishing History, Queue & Immutable Audit Log
  app.get('/api/admin/telegram/history', requireAuth, requireAdmin, async (req, res) => {
    try {
      const out = await getTelegramHistoryAndQueue({
        symbol: typeof req.query.symbol === 'string' ? req.query.symbol : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
      });
      res.json(out);
    } catch {
      res.status(500).json({ error: 'Failed to load publishing history.' });
    }
  });

  // Granular Telegram Publishing Permissions
  app.get('/api/admin/telegram/permissions', requireAuth, requireAdmin, async (_req, res) => {
    try {
      res.json({ permissions: await listTelegramPublishPermissions() });
    } catch {
      res.status(500).json({ error: 'Failed to load Telegram permissions.' });
    }
  });

  app.post('/api/admin/telegram/permissions', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const subjectType = body.subjectType === 'user' ? 'user' : 'role';
    const subjectKey = String(body.subjectKey || '').trim();
    if (!subjectKey) return res.status(400).json({ error: 'Subject key (role slug or email) is required.' });
    const row = await upsertTelegramPublishPermission(
      {
        subjectType,
        subjectKey,
        permissions:
          body.permissions && typeof body.permissions === 'object'
            ? (body.permissions as Record<string, boolean>)
            : {},
      },
      actorOf(req)
    );
    res.json({ permission: row });
  });

  // Daily / Weekly / Monthly TP/SL Performance Summary Reports
  app.get('/api/admin/telegram/reports/summary', requireAuth, requireAdmin, async (req, res) => {
    try {
      const raw = String(req.query.period || 'daily').toLowerCase();
      const period: TelegramReportPeriod = raw === 'weekly' || raw === 'monthly' ? raw : 'daily';
      const summary = await computeTelegramPerformanceReport(period);
      res.json({ summary });
    } catch {
      res.status(500).json({ error: 'Failed to calculate Telegram performance report.' });
    }
  });

  app.post('/api/admin/telegram/reports/send', requireAuth, requireAdmin, rateLimit(10, 'admin:tg:report:send'), async (req: AuthRequest, res) => {
    try {
      const raw = String(req.body?.period || 'daily').toLowerCase();
      const period: TelegramReportPeriod = raw === 'weekly' || raw === 'monthly' ? raw : 'daily';
      const destinationIds = Array.isArray(req.body?.destinationIds)
        ? req.body.destinationIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
        : undefined;
      const out = await sendTelegramPerformanceReportNow({
        period,
        destinationIds,
        actor: actorOf(req),
      });
      res.status(out.ok ? 200 : 400).json(out);
    } catch {
      res.status(500).json({ error: 'Failed to dispatch performance report.' });
    }
  });
}
