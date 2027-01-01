import crypto from 'node:crypto';
import { and, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  bullBearCalls,
  telegramApprovalRequests,
  telegramAutomationSettings,
  telegramBotConfig,
  telegramCoinRules,
  telegramDeliveryLogs,
  telegramDestinations,
  telegramEventRules,
  telegramMessageDrafts,
  telegramMessageQueue,
  telegramMessageTemplates,
  telegramPublishPermissions,
  telegramPublishingAudit,
  telegramScheduledMessages,
} from '../../src/db/schema.ts';
import { isBootstrapAdminEmail } from '../../src/db/users.ts';
import type {
  TelegramApprovalRequestDto,
  TelegramAuditEntryDto,
  TelegramAutomationSettingsDto,
  TelegramBotConfigDto,
  TelegramCategory,
  TelegramCoinRuleDto,
  TelegramDeliveryLogDto,
  TelegramDestinationDto,
  TelegramDestinationType,
  TelegramDraftDto,
  TelegramEventRuleCondition,
  TelegramEventRuleDto,
  TelegramEventType,
  TelegramInlineButton,
  TelegramMessageStatus,
  TelegramOverviewDto,
  TelegramParseMode,
  TelegramPermissionKey,
  TelegramPublishPermissionDto,
  TelegramQueueItemDto,
  TelegramScheduledMessageDto,
  TelegramTemplateDto,
} from '../../src/types/telegram.ts';
import { DISCRETIONARY_CATEGORIES } from '../../src/types/telegram.ts';
import { meetsMinProfitThreshold, MIN_TRADE_PROFIT_PCT } from '../../src/utils/bullBearClassifier.ts';
import { getPlatformSettings, listFeatureControls } from './accessControlService.ts';
import { getUpcomingMacroAndCryptoCatalysts } from './catalystService.ts';
import { decryptSecretValue, encryptSecretValue } from './credentialsVault.ts';
import {
  encodeTelegramChartSpec,
  parseTelegramChartSpec,
  renderTelegramSignalChartPng,
  type TelegramSignalChartSpec,
} from './telegramChartService.ts';
import {
  buildAllTelegramPermissions,
  computeNextScheduledRun,
  computeRetryBackoffMs,
  computeTelegramContentHash,
  detectSignalAssetClass,
  evaluateRuleConditions,
  evaluateTelegramPublishHierarchy,
  eventTypeToCategory,
  isMarketClassEnabled,
  isSafeHttpUrl,
  isValidTelegramBotToken,
  isValidTelegramChatId,
  maskTelegramBotToken,
  parseTelegramRetryAfterSec,
  renderTelegramTemplate,
  sanitizeInlineButtons,
  sanitizeNonManualTelegramText,
  TELEGRAM_MARKET_LABELS,
} from './telegramHelpers.ts';

const DEFAULT_EVENT_ENABLED_MAP: Record<string, boolean> = {
  NEW_SIGNAL: true,
  TP1_HIT: true,
  TP2_HIT: true,
  TP3_HIT: true,
  SL_PRICE_TOUCHED: false,
  SL_ORDER_SUBMITTED: false,
  SL_ORDER_EXECUTED: true,
  SL_CONFIRMED: true,
  TRADE_CLOSED_MANUAL: true,
  TRADE_CANCELLED: true,
  TRADE_EXPIRED: true,
  BREAK_EVEN_REACHED: true,
  PARTIAL_PROFIT_BOOKED: true,
  TRAILING_STOP_ACTIVATED: true,
  ENTRY_ORDER_FILLED: true,
  ENTRY_ORDER_CANCELLED: false,
  PLAN_INVALIDATED: true,
  NEWS_DETECTED: false,
  MACRO_CATALYST: false,
  SYSTEM_STATUS: true,
  MARKET_CRYPTO: true,
  MARKET_ALPHA: true,
  MARKET_STOCK: true,
};

const DEFAULT_TEMPLATES: Array<{
  templateKey: string;
  name: string;
  category: TelegramCategory;
  parseMode: TelegramParseMode;
  requiredVars: string[];
  body: string;
}> = [
  {
    templateKey: 'new_signal',
    name: 'New Trade Signal',
    category: 'new_signal',
    parseMode: 'HTML',
    requiredVars: ['pair', 'direction', 'entry_price', 'stop_loss', 'tp1'],
    body: [
      '<b>NEW VERIFIED SIGNAL</b>',
      '',
      '<b>Asset:</b> {{pair}}',
      '<b>Market:</b> {{market_type}} · {{exchange}}',
      '<b>Direction:</b> {{direction}}',
      '<b>Entry:</b> {{entry_price}}',
      '<b>Stop Loss:</b> {{stop_loss}}{{sl_pct_tag}}',
      '<b>TP1:</b> {{tp1}}{{tp1_pct_tag}}',
      '<b>TP2:</b> {{tp2}}{{tp2_pct_tag}}',
      '<b>TP3:</b> {{tp3}}{{tp3_pct_tag}}',
    ].join('\n'),
  },
  {
    templateKey: 'tp1_hit',
    name: 'TP1 Hit',
    category: 'tp_hit',
    parseMode: 'HTML',
    requiredVars: ['pair', 'direction', 'entry_price', 'tp1', 'current_price'],
    body: [
      '🟢 <b>TP1 HIT{{hit_pct_tag}}</b>',
      '',
      '<b>Asset:</b> {{pair}}',
      '<b>Direction:</b> {{direction}}',
      '<b>Entry:</b> {{entry_price}}',
      '<b>TP1:</b> {{tp1}}{{tp1_pct_tag}}',
      '<b>Verified Price:</b> {{current_price}}',
      '<b>Profit Hit:</b> {{hit_pct}}',
      '<b>Exchange:</b> {{exchange}}',
      '',
      'Status: TP1 reached{{hit_pct_tag}}.',
    ].join('\n'),
  },
  {
    templateKey: 'tp2_hit',
    name: 'TP2 Hit',
    category: 'tp_hit',
    parseMode: 'HTML',
    requiredVars: ['pair', 'direction', 'entry_price', 'tp2', 'current_price'],
    body: [
      '🟢 <b>TP2 HIT{{hit_pct_tag}}</b>',
      '',
      '<b>Asset:</b> {{pair}}',
      '<b>Direction:</b> {{direction}}',
      '<b>Entry:</b> {{entry_price}}',
      '<b>TP2:</b> {{tp2}}{{tp2_pct_tag}}',
      '<b>Verified Price:</b> {{current_price}}',
      '<b>Profit Hit:</b> {{hit_pct}}',
      '<b>Exchange:</b> {{exchange}}',
      '',
      'Status: TP2 reached{{hit_pct_tag}}.',
    ].join('\n'),
  },
  {
    templateKey: 'tp3_hit',
    name: 'TP3 Hit',
    category: 'tp_hit',
    parseMode: 'HTML',
    requiredVars: ['pair', 'direction', 'entry_price', 'tp3', 'current_price'],
    body: [
      '🟢 <b>TP3 HIT{{hit_pct_tag}}</b>',
      '',
      '<b>Asset:</b> {{pair}}',
      '<b>Direction:</b> {{direction}}',
      '<b>Entry:</b> {{entry_price}}',
      '<b>TP3:</b> {{tp3}}{{tp3_pct_tag}}',
      '<b>Verified Price:</b> {{current_price}}',
      '<b>Profit Hit:</b> {{hit_pct}}',
      '<b>Exchange:</b> {{exchange}}',
      '',
      'Status: TP3 reached{{hit_pct_tag}}.',
    ].join('\n'),
  },
  {
    templateKey: 'sl_hit',
    name: 'Stop-Loss Hit',
    category: 'sl_hit',
    parseMode: 'HTML',
    requiredVars: ['pair', 'direction', 'entry_price', 'stop_loss', 'exit_price', 'status_label'],
    body: [
      '🔴 <b>{{status_label}}{{hit_pct_tag}}</b>',
      '',
      '<b>Asset:</b> {{pair}}',
      '<b>Direction:</b> {{direction}}',
      '<b>Entry:</b> {{entry_price}}',
      '<b>Stop Loss:</b> {{stop_loss}}{{sl_pct_tag}}',
      '<b>Verified Exit Price:</b> {{exit_price}}',
      '<b>Result:</b> {{hit_pct}}',
      '<b>Exchange:</b> {{exchange}}',
    ].join('\n'),
  },
  {
    templateKey: 'trade_closed',
    name: 'Trade Closed',
    category: 'trade_lifecycle',
    parseMode: 'HTML',
    requiredVars: ['pair', 'direction', 'entry_price', 'exit_price', 'status_label'],
    body: [
      '<b>TRADE UPDATE{{hit_pct_tag}}</b>',
      '',
      '<b>Asset:</b> {{pair}} ({{direction}})',
      '<b>Event:</b> {{status_label}}',
      '<b>Entry:</b> {{entry_price}}',
      '<b>Exit / Current:</b> {{exit_price}}',
      '<b>Result:</b> {{hit_pct}}',
      '<b>Exchange:</b> {{exchange}}',
    ].join('\n'),
  },
  {
    templateKey: 'market_update',
    name: 'Market Update',
    category: 'coin_update',
    parseMode: 'HTML',
    requiredVars: ['coin', 'headline', 'summary'],
    body: [
      '<b>MARKET UPDATE ({{coin}})</b>',
      '',
      '<b>{{headline}}</b>',
      '{{summary}}',
      '',
      '<b>Time:</b> {{event_time}}',
    ].join('\n'),
  },
  {
    templateKey: 'breaking_news',
    name: 'Breaking News',
    category: 'breaking_news',
    parseMode: 'HTML',
    requiredVars: ['headline', 'summary', 'source_name', 'source_url'],
    body: [
      '<b>BREAKING NEWS</b>',
      '',
      '<b>{{headline}}</b>',
      '{{summary}}',
      '',
      '<b>Assets:</b> {{asset_list}}',
      '<b>Source:</b> {{source_name}}',
      '<b>Link:</b> {{source_url}}',
      '<b>Time:</b> {{event_time}}',
    ].join('\n'),
  },
  {
    templateKey: 'exchange_listing',
    name: 'Exchange Listing',
    category: 'listing_delisting',
    parseMode: 'HTML',
    requiredVars: ['headline', 'summary', 'source_name', 'source_url'],
    body: [
      '<b>EXCHANGE LISTING / UPDATE</b>',
      '',
      '<b>{{headline}}</b>',
      '{{summary}}',
      '',
      '<b>Exchange:</b> {{exchange}}',
      '<b>Assets:</b> {{asset_list}}',
      '<b>Source:</b> {{source_name}} — {{source_url}}',
    ].join('\n'),
  },
  {
    templateKey: 'macro_announcement',
    name: 'Macro Announcement',
    category: 'macro_announcement',
    parseMode: 'HTML',
    requiredVars: ['headline', 'summary', 'event_time'],
    body: [
      '<b>MACRO CATALYST</b>',
      '',
      '<b>{{headline}}</b>',
      '{{summary}}',
      '',
      '<b>Scheduled:</b> {{event_time}}',
      '<b>Source:</b> {{source_name}} {{source_url}}',
    ].join('\n'),
  },
  {
    templateKey: 'product_announcement',
    name: 'Product Announcement',
    category: 'product_update',
    parseMode: 'HTML',
    requiredVars: ['title', 'message'],
    body: [
      '<b>PRODUCT ANNOUNCEMENT</b>',
      '',
      '<b>{{title}}</b>',
      '{{message}}',
    ].join('\n'),
  },
  {
    templateKey: 'maintenance_notice',
    name: 'Maintenance Notification',
    category: 'maintenance',
    parseMode: 'HTML',
    requiredVars: ['title', 'message', 'event_time'],
    body: [
      '<b>MAINTENANCE NOTICE</b>',
      '',
      '<b>{{title}}</b>',
      '{{message}}',
      '',
      '<b>Window:</b> {{event_time}}',
    ].join('\n'),
  },
  {
    templateKey: 'subscription_announcement',
    name: 'Subscription Announcement',
    category: 'subscription',
    parseMode: 'HTML',
    requiredVars: ['title', 'message'],
    body: [
      '<b>SUBSCRIPTION UPDATE</b>',
      '',
      '<b>{{title}}</b>',
      '{{message}}',
    ].join('\n'),
  },
];

let schemaReadyPromise: Promise<void> | null = null;
let seedReadyPromise: Promise<void> | null = null;
let queueWorkerTimer: NodeJS.Timeout | null = null;
let queueBusy = false;
let scheduleBusy = false;
const sendTimestamps: number[] = [];

export async function ensureTelegramSchemaReady(): Promise<void> {
  if (schemaReadyPromise) return schemaReadyPromise;
  schemaReadyPromise = (async () => {
    try {
      await db.execute(sql`SELECT 1 FROM telegram_bot_config LIMIT 0;`);
    } catch (err) {
      schemaReadyPromise = null;
      throw err;
    }
  })();
  return schemaReadyPromise;
}

export async function ensureTelegramDefaultsSeeded(): Promise<void> {
  await ensureTelegramSchemaReady();
  if (seedReadyPromise) return seedReadyPromise;
  seedReadyPromise = (async () => {
    try {
      const serverTz = process.env.TELEGRAM_SERVER_TIMEZONE?.trim() || 'UTC';
      const defaultOwner = process.env.ADMIN_OWNER_EMAIL?.trim() || process.env.BOOTSTRAP_ADMIN_EMAIL?.trim() || '';

      await db
        .insert(telegramBotConfig)
        .values({
          configKey: 'primary',
          defaultParseMode: 'HTML',
          defaultTimezone: serverTz,
          rateLimitPerMinute: 25,
          singleOwnerApprovalMode: false,
          ownerEmail: defaultOwner.toLowerCase(),
        })
        .onConflictDoNothing({ target: telegramBotConfig.configKey });

      await db
        .insert(telegramAutomationSettings)
        .values({
          settingsKey: 'primary',
          automationEnabled: false,
          emergencyStop: false,
          autoPublishVerifiedTradeEvents: false,
          requireApprovalForNews: true,
          requireApprovalForAnnouncements: true,
          requireApprovalForAiContent: true,
          eventEnabledMapJson: DEFAULT_EVENT_ENABLED_MAP,
          defaultCooldownMin: 15,
          defaultDedupWindowMin: 60,
          maxRetryAttempts: 4,
          retryBaseBackoffSec: 20,
          serverTimezone: serverTz,
          displayTimezone: serverTz,
        })
        .onConflictDoNothing({ target: telegramAutomationSettings.settingsKey });

      for (const tpl of DEFAULT_TEMPLATES) {
        await db
          .insert(telegramMessageTemplates)
          .values({
            templateKey: tpl.templateKey,
            name: tpl.name,
            category: tpl.category,
            parseMode: tpl.parseMode,
            body: tpl.body,
            requiredVarsJson: tpl.requiredVars,
            isSystem: true,
            enabled: true,
            version: 1,
            updatedByEmail: 'system',
          })
          .onConflictDoNothing({ target: telegramMessageTemplates.templateKey });
      }

      // Safely upgrade untouched legacy system defaults (preserves any custom admin edits)
      const legacyUpgradeKeys = ['new_signal', 'tp1_hit', 'tp2_hit', 'tp3_hit', 'sl_hit', 'trade_closed'];
      const existingDefaults = await db
        .select()
        .from(telegramMessageTemplates)
        .where(inArray(telegramMessageTemplates.templateKey, legacyUpgradeKeys));
      for (const row of existingDefaults) {
        const target = DEFAULT_TEMPLATES.find((t) => t.templateKey === row.templateKey);
        if (!target) continue;
        const body = row.body || '';
        const hasRemovedMeta =
          body.includes('{{signal_id}}') ||
          body.includes('{{event_time}}') ||
          body.includes('<b>Signal ID:</b>') ||
          body.includes('<b>Ref ID:</b>') ||
          body.includes('<b>Timestamp:</b>') ||
          body.includes('<b>Time:</b>');
        const shouldUpgrade =
          hasRemovedMeta ||
          (row.templateKey === 'new_signal' &&
            (body.includes('<b>R:R:</b> {{risk_reward}}') || body.includes('<b>Confidence:</b> {{confidence}}'))) ||
          (['tp1_hit', 'tp2_hit', 'tp3_hit'].includes(row.templateKey) && !body.includes('{{hit_pct}}')) ||
          (row.templateKey === 'sl_hit' && !body.includes('{{hit_pct}}')) ||
          (row.templateKey === 'trade_closed' && !body.includes('{{hit_pct}}'));
        if (shouldUpgrade && row.isSystem) {
          await db
            .update(telegramMessageTemplates)
            .set({
              body: target.body,
              requiredVarsJson: target.requiredVars,
              updatedAt: new Date(),
            })
            .where(eq(telegramMessageTemplates.id, row.id));
        }
      }

      // Default role permissions
      const adminPerms = buildAllTelegramPermissions(true);
      const supportPerms: Record<TelegramPermissionKey, boolean> = {
        ...buildAllTelegramPermissions(false),
        view_dashboard: true,
        create_drafts: true,
        view_delivery_logs: true,
      };
      await db
        .insert(telegramPublishPermissions)
        .values([
          { subjectType: 'role', subjectKey: 'admin', permissionsJson: adminPerms, updatedByEmail: 'system' },
          { subjectType: 'role', subjectKey: 'support', permissionsJson: supportPerms, updatedByEmail: 'system' },
        ])
        .onConflictDoNothing();

      // Starter coin rules (conservative defaults; automation remains PAUSED until admin enables it)
      const starterCoins = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP'];
      for (const sym of starterCoins) {
        await db
          .insert(telegramCoinRules)
          .values({
            symbol: sym,
            enabled: true,
            newSignalEnabled: true,
            tpEnabled: true,
            slEnabled: true,
            marketUpdateEnabled: false,
            aiCommentaryEnabled: false,
            allowedDestinationIdsJson: [],
            minSignalQuality: 0,
            dedupWindowMin: 60,
            cooldownMin: 15,
            allowedPairsJson: [],
            allowedExchangesJson: [],
            updatedByEmail: 'system',
          })
          .onConflictDoNothing({ target: telegramCoinRules.symbol });
      }
    } catch (err) {
      seedReadyPromise = null;
      throw err;
    }
  })();
  return seedReadyPromise;
}

export async function recordTelegramAudit(entry: {
  actorUserId?: number | null;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  symbol?: string;
  destinationId?: number | null;
  status?: string;
  summary: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await ensureTelegramSchemaReady();
    await db.insert(telegramPublishingAudit).values({
      actorUserId: entry.actorUserId ?? null,
      actorEmail: (entry.actorEmail || 'system').slice(0, 160),
      action: entry.action.slice(0, 80),
      entityType: entry.entityType.slice(0, 60),
      entityId: entry.entityId !== undefined ? String(entry.entityId).slice(0, 80) : '',
      symbol: (entry.symbol || '').slice(0, 24),
      destinationId: entry.destinationId ?? null,
      status: (entry.status || 'ok').slice(0, 32),
      summary: entry.summary.slice(0, 500),
      metadataJson: entry.metadata ?? {},
    });
  } catch {
    // Audit write must never crash primary operations
  }
}

// ── Credential Resolution (strictly server-side) ─────────────────────────────

async function resolveBotTokenInternal(): Promise<{
  token: string;
  source: 'database' | 'env' | 'none';
}> {
  await ensureTelegramDefaultsSeeded();
  const [cfg] = await db
    .select()
    .from(telegramBotConfig)
    .where(eq(telegramBotConfig.configKey, 'primary'))
    .limit(1);
  if (cfg?.botTokenEnc) {
    const dec = decryptSecretValue(cfg.botTokenEnc);
    if (dec && isValidTelegramBotToken(dec)) {
      return { token: dec, source: 'database' };
    }
  }
  const envTok = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  if (envTok && isValidTelegramBotToken(envTok)) {
    return { token: envTok, source: 'env' };
  }
  return { token: '', source: 'none' };
}

function sanitizeTelegramApiError(raw: string, token?: string): string {
  let clean = raw || 'Telegram API error';
  if (token) {
    clean = clean.split(token).join('[REDACTED]');
    clean = clean.split(encodeURIComponent(token)).join('[REDACTED]');
  }
  return clean.slice(0, 260);
}

function isTransientTelegramNetworkError(err: unknown): boolean {
  const parts: string[] = [];
  if (err && typeof err === 'object') {
    const anyErr = err as { name?: unknown; code?: unknown; message?: unknown; cause?: unknown };
    parts.push(String(anyErr.name || ''), String(anyErr.code || ''), String(anyErr.message || ''));
    if (anyErr.cause && typeof anyErr.cause === 'object') {
      const c = anyErr.cause as { name?: unknown; code?: unknown; message?: unknown };
      parts.push(String(c.name || ''), String(c.code || ''), String(c.message || ''));
    }
  } else {
    parts.push(String(err || ''));
  }
  const text = parts.join(' ').toLowerCase();
  return (
    text.includes('timeout') ||
    text.includes('aborted') ||
    text.includes('abort') ||
    text.includes('err_proxy_tunnel') ||
    text.includes('proxy tunnel') ||
    text.includes('econnreset') ||
    text.includes('etimedout') ||
    text.includes('eai_again') ||
    text.includes('socket hang up') ||
    text.includes('fetch failed')
  );
}

async function callTelegramBotApi<T = unknown>(
  token: string,
  method: 'getMe' | 'getChat' | 'getChatMember' | 'sendMessage' | 'sendPhoto' | 'sendDocument',
  payload?: Record<string, unknown>
): Promise<{ ok: boolean; status: number; result?: T; error?: string; retryAfterSec?: number }> {
  if (!token || !isValidTelegramBotToken(token)) {
    return { ok: false, status: 400, error: 'Bot token is not configured or invalid.' };
  }
  // Strict allowlist: always https://api.telegram.org
  const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/${method}`;
  const isReadMethod = method === 'getMe' || method === 'getChat' || method === 'getChatMember';
  const maxAttempts = isReadMethod ? 3 : 2;

  let lastErrMsg = 'Network error calling Telegram API';
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const resp = await fetch(url, {
        method: payload ? 'POST' : 'GET',
        headers: payload ? { 'Content-Type': 'application/json' } : undefined,
        body: payload ? JSON.stringify(payload) : undefined,
        signal: AbortSignal.timeout(18_000),
      });
      const text = await resp.text().catch(() => '');
      let parsed: { ok?: boolean; result?: T; description?: string } | null = null;
      try {
        parsed = JSON.parse(text) as { ok?: boolean; result?: T; description?: string };
      } catch {
        parsed = null;
      }
      if (resp.status === 429) {
        return {
          ok: false,
          status: 429,
          retryAfterSec: parseTelegramRetryAfterSec(text) ?? 30,
          error: sanitizeTelegramApiError(parsed?.description || 'Rate limited by Telegram (HTTP 429)', token),
        };
      }
      if (resp.status >= 502 && resp.status <= 504 && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
        continue;
      }
      if (!resp.ok || !parsed?.ok) {
        const rawDesc = parsed?.description || `Telegram HTTP ${resp.status}`;
        const friendlyDesc = rawDesc.includes('USER_BOT_TO_BOT_DISABLED')
          ? 'Bad Request: USER_BOT_TO_BOT_DISABLED — Destination Chat ID belongs to a bot. Enter your channel (@name) or private channel/group ID (starts with -100).'
          : rawDesc;
        return {
          ok: false,
          status: resp.status,
          error: sanitizeTelegramApiError(friendlyDesc, token),
        };
      }
      return { ok: true, status: resp.status, result: parsed.result };
    } catch (err) {
      const isTransient = isTransientTelegramNetworkError(err);
      const rawMsg = err instanceof Error ? err.message : 'Network error calling Telegram API';
      lastErrMsg =
        /aborted due to timeout|timeouterror|etimedout/i.test(rawMsg)
          ? 'Telegram API request timed out after retrying (slow outbound network/proxy). Please try again in a few seconds.'
          : rawMsg;
      if (isTransient && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 450 * attempt));
        continue;
      }
      break;
    }
  }

  return {
    ok: false,
    status: 0,
    error: sanitizeTelegramApiError(lastErrMsg, token),
  };
}

async function callTelegramBotApiMultipart<T = unknown>(
  token: string,
  method: 'sendPhoto',
  fields: {
    chat_id: string;
    fileBuffer: Buffer;
    filename: string;
    mimeType: string;
    caption?: string;
    parse_mode?: string;
    reply_markup?: Record<string, unknown>;
  }
): Promise<{ ok: boolean; status: number; result?: T; error?: string; retryAfterSec?: number }> {
  if (!token || !isValidTelegramBotToken(token)) {
    return { ok: false, status: 400, error: 'Bot token is not configured or invalid.' };
  }
  const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/${method}`;
  const maxAttempts = 2;
  let lastErrMsg = 'Network error uploading media to Telegram API';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const form = new FormData();
      form.append('chat_id', fields.chat_id);
      if (fields.caption) form.append('caption', fields.caption);
      if (fields.parse_mode) form.append('parse_mode', fields.parse_mode);
      if (fields.reply_markup) form.append('reply_markup', JSON.stringify(fields.reply_markup));
      const blob = new Blob([new Uint8Array(fields.fileBuffer)], { type: fields.mimeType });
      form.append('photo', blob, fields.filename);

      const resp = await fetch(url, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(22_000),
      });
      const text = await resp.text().catch(() => '');
      let parsed: { ok?: boolean; result?: T; description?: string } | null = null;
      try {
        parsed = JSON.parse(text) as { ok?: boolean; result?: T; description?: string };
      } catch {
        parsed = null;
      }
      if (resp.status === 429) {
        return {
          ok: false,
          status: 429,
          retryAfterSec: parseTelegramRetryAfterSec(text) ?? 30,
          error: sanitizeTelegramApiError(parsed?.description || 'Rate limited by Telegram (HTTP 429)', token),
        };
      }
      if (resp.status >= 502 && resp.status <= 504 && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 450 * attempt));
        continue;
      }
      if (!resp.ok || !parsed?.ok) {
        return {
          ok: false,
          status: resp.status,
          error: sanitizeTelegramApiError(parsed?.description || `Telegram HTTP ${resp.status}`, token),
        };
      }
      return { ok: true, status: resp.status, result: parsed.result };
    } catch (err) {
      const isTransient = isTransientTelegramNetworkError(err);
      const rawMsg = err instanceof Error ? err.message : 'Network error uploading media to Telegram API';
      lastErrMsg =
        /aborted due to timeout|timeouterror|etimedout/i.test(rawMsg)
          ? 'Telegram chart upload timed out after retrying.'
          : rawMsg;
      if (isTransient && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 500 * attempt));
        continue;
      }
      break;
    }
  }

  return {
    ok: false,
    status: 0,
    error: sanitizeTelegramApiError(lastErrMsg, token),
  };
}

async function isShortSignalsGloballyEnabled(): Promise<boolean> {
  try {
    const controls = await listFeatureControls();
    const shortCtrl = controls.find((c) => c.key === 'short_signals_access');
    if (!shortCtrl) return true;
    return shortCtrl.globalMode !== 'global_off';
  } catch {
    return true;
  }
}

function isShortSignalQueueItem(
  item: { textBody: string; mediaUrl: string; sourceEventType: string },
  chartSpec: TelegramSignalChartSpec | null
): boolean {
  if (chartSpec?.direction === 'SHORT') return true;
  if (item.sourceEventType === 'NEW_SIGNAL' || item.sourceEventType.startsWith('TP') || item.sourceEventType.startsWith('SL_')) {
    return /direction:\s*(?:<\/b>\s*)?short\b/i.test(item.textBody || '');
  }
  return false;
}

function buildSignalChartSpec(event: VerifiedTradeEventInput, cleanSym: string): TelegramSignalChartSpec | null {
  if (!cleanSym) return null;
  // Attach chart image ONLY on the initial NEW_SIGNAL message (not on TP/SL/update replies)
  if (event.eventType !== 'NEW_SIGNAL') return null;

  const hasValidPrice = [event.entryPrice, event.currentPrice, event.exitPrice, event.stopLoss, event.tp1].some(
    (v) => typeof v === 'number' && Number.isFinite(v) && v > 0
  );
  if (!hasValidPrice) return null;

  return {
    symbol: cleanSym,
    pair: event.pair || `${cleanSym}/USDT`,
    exchange: event.exchange || 'Binance',
    marketType: event.marketType || 'Spot',
    direction: event.direction === 'SHORT' ? 'SHORT' : 'LONG',
    eventType: event.eventType,
    entryPrice: event.entryPrice ?? null,
    currentPrice: event.currentPrice ?? null,
    exitPrice: event.exitPrice ?? null,
    stopLoss: event.stopLoss ?? null,
    tp1: event.tp1 ?? null,
    tp2: event.tp2 ?? null,
    tp3: event.tp3 ?? null,
    riskReward: event.riskReward ?? null,
    timeframe: event.timeframe || '1h',
    confidence: typeof event.confidence === 'number' && Number.isFinite(event.confidence) ? event.confidence : null,
    signalId: event.signalId || event.eventRef,
    statusLabel: event.statusLabel || '',
    eventTimeIso: event.eventTimeIso || new Date().toISOString(),
  };
}

function isTradeOutcomeReplyEvent(eventType: string): boolean {
  return (
    eventType === 'TP1_HIT' ||
    eventType === 'TP2_HIT' ||
    eventType === 'TP3_HIT' ||
    eventType.startsWith('SL_') ||
    eventType === 'TRADE_CLOSED_MANUAL' ||
    eventType === 'TRADE_CANCELLED' ||
    eventType === 'TRADE_EXPIRED' ||
    eventType === 'BREAK_EVEN_REACHED' ||
    eventType === 'PARTIAL_PROFIT_BOOKED' ||
    eventType === 'TRAILING_STOP_ACTIVATED' ||
    eventType === 'ENTRY_ORDER_FILLED' ||
    eventType === 'PLAN_INVALIDATED'
  );
}

function extractSignalRefBase(sourceEventRef: string): string {
  return String(sourceEventRef || '')
    .trim()
    .replace(/^evt:[^:]+:/i, '')
    .replace(/:(tp[123]|sl|tp[123]_hit|sl_hit|sl_confirmed|sl_executed|close|closed|expired|cancelled)$/i, '');
}

function extractSignalIdFromText(textBody: string): string {
  const m = String(textBody || '').match(/(?:Signal ID|Ref ID):\s*(?:<\/b>\s*)?<code>([^<]+)<\/code>/i);
  if (m && m[1]) return m[1].trim();
  const plain = String(textBody || '').match(/(?:Signal ID|Ref ID):\s*([A-Za-z0-9._:-]+)/i);
  return plain && plain[1] ? plain[1].trim() : '';
}

function buildCanonicalSignalRefs(sourceEventRef: string, signalId?: string): string[] {
  const refs = new Set<string>();
  const refBase = extractSignalRefBase(sourceEventRef);
  if (refBase) {
    refs.add(refBase);
    const bareRef = refBase.replace(/^call:/i, '').trim();
    if (bareRef) {
      refs.add(bareRef);
      refs.add(`call:${bareRef}`);
    }
  }
  const sig = (signalId || '').trim();
  if (sig) {
    const bareSig = sig.replace(/^call:/i, '').trim();
    if (bareSig) {
      refs.add(bareSig);
      refs.add(`call:${bareSig}`);
    }
  }
  return Array.from(refs);
}

export async function getActiveTelegramSentSignalRefs(lookbackDays = 14): Promise<string[]> {
  try {
    await ensureTelegramSchemaReady();
    const since = new Date(Date.now() - Math.max(1, lookbackDays) * 86_400_000);
    const [queueRefs, logRefs] = await Promise.all([
      db
        .select({ sourceEventRef: telegramMessageQueue.sourceEventRef })
        .from(telegramMessageQueue)
        .where(
          and(
            eq(telegramMessageQueue.sourceEventType, 'NEW_SIGNAL'),
            eq(telegramMessageQueue.status, 'SENT'),
            gte(telegramMessageQueue.sentAt, since)
          )
        )
        .orderBy(desc(telegramMessageQueue.sentAt))
        .limit(400),
      db
        .select({ sourceEventRef: telegramDeliveryLogs.sourceEventRef })
        .from(telegramDeliveryLogs)
        .where(
          and(
            eq(telegramDeliveryLogs.eventType, 'NEW_SIGNAL'),
            eq(telegramDeliveryLogs.status, 'SENT'),
            gte(telegramDeliveryLogs.createdAt, since)
          )
        )
        .orderBy(desc(telegramDeliveryLogs.createdAt))
        .limit(400),
    ]);

    const refs = new Set<string>();
    for (const row of [...queueRefs, ...logRefs]) {
      const base = extractSignalRefBase(row.sourceEventRef);
      if (!base) continue;
      const stripped = base.replace(/^call:/i, '').trim();
      if (stripped) refs.add(stripped);
    }
    return Array.from(refs);
  } catch (err) {
    console.warn(
      '[Telegram] getActiveTelegramSentSignalRefs failed:',
      err instanceof Error ? err.message : String(err)
    );
    return [];
  }
}

async function findOriginalSignalTelegramMessageId(item: {
  chatIdSnapshot: string;
  symbol: string;
  sourceEventRef: string;
  signalId?: string;
  textBody: string;
}): Promise<number | null> {
  try {
    const cleanChatId = String(item.chatIdSnapshot || '').trim();
    if (!cleanChatId) return null;
    const textSignalId = extractSignalIdFromText(item.textBody);
    const refs = buildCanonicalSignalRefs(item.sourceEventRef, item.signalId || textSignalId);
    if (refs.length === 0) return null;

    // 1. Exact ref lookup in queue (fast, unaffected by history size or stripped visible Signal ID)
    const exactQueueRows = await db
      .select({ telegramMessageId: telegramMessageQueue.telegramMessageId })
      .from(telegramMessageQueue)
      .where(
        and(
          eq(telegramMessageQueue.chatIdSnapshot, cleanChatId),
          eq(telegramMessageQueue.sourceEventType, 'NEW_SIGNAL'),
          eq(telegramMessageQueue.status, 'SENT'),
          inArray(telegramMessageQueue.sourceEventRef, refs)
        )
      )
      .orderBy(desc(telegramMessageQueue.sentAt))
      .limit(5);

    for (const row of exactQueueRows) {
      const msgNum = Number(row.telegramMessageId);
      if (Number.isInteger(msgNum) && msgNum > 0) return msgNum;
    }

    // 2. Exact ref lookup in delivery logs
    const exactLogRows = await db
      .select({ telegramMessageId: telegramDeliveryLogs.telegramMessageId })
      .from(telegramDeliveryLogs)
      .where(
        and(
          eq(telegramDeliveryLogs.chatId, cleanChatId),
          eq(telegramDeliveryLogs.eventType, 'NEW_SIGNAL'),
          eq(telegramDeliveryLogs.status, 'SENT'),
          inArray(telegramDeliveryLogs.sourceEventRef, refs)
        )
      )
      .orderBy(desc(telegramDeliveryLogs.createdAt))
      .limit(5);

    for (const row of exactLogRows) {
      const msgNum = Number(row.telegramMessageId);
      if (Number.isInteger(msgNum) && msgNum > 0) return msgNum;
    }

    // 3. Legacy fallback: match visible Signal ID text inside older sent NEW_SIGNAL messages
    const sigMatch = (item.signalId || textSignalId).trim();
    if (sigMatch) {
      const candidates = await db
        .select({
          textBody: telegramMessageQueue.textBody,
          telegramMessageId: telegramMessageQueue.telegramMessageId,
        })
        .from(telegramMessageQueue)
        .where(
          and(
            eq(telegramMessageQueue.chatIdSnapshot, cleanChatId),
            eq(telegramMessageQueue.sourceEventType, 'NEW_SIGNAL'),
            eq(telegramMessageQueue.status, 'SENT'),
            item.symbol ? eq(telegramMessageQueue.symbol, item.symbol) : sql`true`
          )
        )
        .orderBy(desc(telegramMessageQueue.sentAt))
        .limit(40);

      for (const row of candidates) {
        const msgNum = Number(row.telegramMessageId);
        if (!Number.isInteger(msgNum) || msgNum <= 0) continue;
        if (
          extractSignalIdFromText(row.textBody) === sigMatch ||
          row.textBody.includes(`<code>${sigMatch}</code>`)
        ) {
          return msgNum;
        }
      }
    }

    return null;
  } catch (err) {
    console.warn(
      '[Telegram] findOriginalSignalTelegramMessageId failed:',
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}

async function hasTpAlreadyHitForSignal(item: {
  chatIdSnapshot: string;
  symbol: string;
  sourceEventRef: string;
  signalId?: string;
}): Promise<boolean> {
  try {
    const refs = new Set(buildCanonicalSignalRefs(item.sourceEventRef, item.signalId));
    if (refs.size === 0) return false;
    const tpEvents = ['TP1_HIT', 'TP2_HIT', 'TP3_HIT', 'PARTIAL_PROFIT_BOOKED'];

    const [queuedTpRows, logTpRows] = await Promise.all([
      db
        .select({ sourceEventRef: telegramMessageQueue.sourceEventRef })
        .from(telegramMessageQueue)
        .where(
          and(
            eq(telegramMessageQueue.chatIdSnapshot, item.chatIdSnapshot),
            inArray(telegramMessageQueue.sourceEventType, tpEvents),
            inArray(telegramMessageQueue.status, ['QUEUED', 'SENDING', 'SENT']),
            item.symbol ? eq(telegramMessageQueue.symbol, item.symbol) : sql`true`
          )
        )
        .orderBy(desc(telegramMessageQueue.createdAt))
        .limit(60),
      db
        .select({ sourceEventRef: telegramDeliveryLogs.sourceEventRef })
        .from(telegramDeliveryLogs)
        .where(
          and(
            eq(telegramDeliveryLogs.chatId, item.chatIdSnapshot),
            inArray(telegramDeliveryLogs.eventType, tpEvents),
            eq(telegramDeliveryLogs.status, 'SENT'),
            item.symbol ? eq(telegramDeliveryLogs.symbol, item.symbol) : sql`true`
          )
        )
        .orderBy(desc(telegramDeliveryLogs.createdAt))
        .limit(60),
    ]);

    for (const r of queuedTpRows) {
      if (refs.has(extractSignalRefBase(r.sourceEventRef))) return true;
    }
    for (const r of logTpRows) {
      if (refs.has(extractSignalRefBase(r.sourceEventRef))) return true;
    }
    return false;
  } catch {
    return false;
  }
}

// ── DTO Mappers ───────────────────────────────────────────────────────────────

function mapBotConfig(row: typeof telegramBotConfig.$inferSelect, tokenSource: 'database' | 'env' | 'none', tokenHint: string): TelegramBotConfigDto {
  return {
    tokenConfigured: tokenSource !== 'none',
    tokenHint,
    tokenSource,
    botId: row.botId,
    botUsername: row.botUsername,
    botFirstName: row.botFirstName,
    connectionStatus: (row.connectionStatus as TelegramBotConfigDto['connectionStatus']) || 'unconfigured',
    lastVerifiedAt: row.lastVerifiedAt ? row.lastVerifiedAt.toISOString() : null,
    lastError: row.lastError,
    defaultParseMode: (row.defaultParseMode as TelegramParseMode) || 'HTML',
    defaultTimezone: row.defaultTimezone || 'UTC',
    rateLimitPerMinute: row.rateLimitPerMinute || 25,
    singleOwnerApprovalMode: Boolean(row.singleOwnerApprovalMode),
    ownerEmail: row.ownerEmail || '',
    updatedByEmail: row.updatedByEmail || '',
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

function mapAutomationSettings(row: typeof telegramAutomationSettings.$inferSelect): TelegramAutomationSettingsDto {
  return {
    automationEnabled: Boolean(row.automationEnabled),
    emergencyStop: Boolean(row.emergencyStop),
    autoPublishVerifiedTradeEvents: Boolean(row.autoPublishVerifiedTradeEvents),
    requireApprovalForNews: Boolean(row.requireApprovalForNews),
    requireApprovalForAnnouncements: Boolean(row.requireApprovalForAnnouncements),
    requireApprovalForAiContent: Boolean(row.requireApprovalForAiContent),
    eventEnabledMap: { ...DEFAULT_EVENT_ENABLED_MAP, ...(row.eventEnabledMapJson || {}) },
    defaultCooldownMin: row.defaultCooldownMin,
    defaultDedupWindowMin: row.defaultDedupWindowMin,
    maxRetryAttempts: row.maxRetryAttempts,
    retryBaseBackoffSec: row.retryBaseBackoffSec,
    serverTimezone: row.serverTimezone || 'UTC',
    displayTimezone: row.displayTimezone || 'UTC',
    updatedByEmail: row.updatedByEmail || '',
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

function mapDestination(row: typeof telegramDestinations.$inferSelect): TelegramDestinationDto {
  return {
    id: row.id,
    name: row.name,
    chatId: row.chatId,
    destinationType: (row.destinationType as TelegramDestinationType) || 'channel',
    enabled: Boolean(row.enabled),
    botPermissionStatus: row.botPermissionStatus,
    connectionHealth: row.connectionHealth,
    allowedCategories: row.allowedCategoriesJson || [],
    approvalRequiredCategories: row.approvalRequiredCategoriesJson || [],
    coinPolicyMode: (row.coinPolicyMode as TelegramDestinationDto['coinPolicyMode']) || 'inherit',
    allowedCoins: row.allowedCoinsJson || [],
    blockedCoins: row.blockedCoinsJson || [],
    notes: row.notes || '',
    lastSuccessAt: row.lastSuccessAt ? row.lastSuccessAt.toISOString() : null,
    lastError: row.lastError || '',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// ── Daily / Weekly / Monthly Performance Summary Reports ──────────────────────

export type TelegramReportPeriod = 'daily' | 'weekly' | 'monthly';

export interface TelegramPerformanceReportSummary {
  period: TelegramReportPeriod;
  periodLabel: string;
  windowStartIso: string;
  windowEndIso: string;
  totalSignals: number;
  tp1Hits: number;
  tp2Hits: number;
  tp3Hits: number;
  slHits: number;
  activeSignals: number;
  expiredOrMissed: number;
  tp1HitRatePct: number;
  slHitRatePct: number;
  avgPositivePct: number;
  avgNegativePct: number;
  grossSimulatedPct: number;
  netSimulatedPct: number;
  roundTripFeeAssumptionPct: number;
  formattedMessage: string;
}

const REPORT_ROUND_TRIP_FEE_PCT = 0.2;

function getPeriodWindow(period: TelegramReportPeriod, now = new Date()): {
  label: string;
  start: Date;
  slotKey: string;
} {
  const end = now;
  const start = new Date(end.getTime());
  if (period === 'daily') {
    start.setTime(end.getTime() - 24 * 60 * 60_000);
    return { label: 'Daily (24h)', start, slotKey: end.toISOString().slice(0, 10) };
  }
  if (period === 'weekly') {
    start.setTime(end.getTime() - 7 * 24 * 60 * 60_000);
    const jan1 = new Date(Date.UTC(end.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((end.getTime() - jan1.getTime()) / 86_400_000 + jan1.getUTCDay() + 1) / 7);
    return { label: 'Weekly (7d)', start, slotKey: `${end.getUTCFullYear()}-W${String(week).padStart(2, '0')}` };
  }
  start.setTime(end.getTime() - 30 * 24 * 60 * 60_000);
  return { label: 'Monthly (30d)', start, slotKey: end.toISOString().slice(0, 7) };
}

export async function computeTelegramPerformanceReport(
  period: TelegramReportPeriod
): Promise<TelegramPerformanceReportSummary> {
  const now = new Date();
  const { label, start } = getPeriodWindow(period, now);

  const rows = await db
    .select({
      status: bullBearCalls.status,
      goalHit: bullBearCalls.goalHit,
      stretchGoalHit: bullBearCalls.stretchGoalHit,
      stopHit: bullBearCalls.stopHit,
      returnPct: bullBearCalls.returnPct,
      entryPrice: bullBearCalls.entryPrice,
      settledPrice: bullBearCalls.settledPrice,
      direction: bullBearCalls.direction,
    })
    .from(bullBearCalls)
    .where(gte(bullBearCalls.createdAt, start));

  let tp1Hits = 0;
  let tp2Hits = 0;
  let tp3Hits = 0;
  let slHits = 0;
  let activeSignals = 0;
  let expiredOrMissed = 0;
  let posSum = 0;
  let posCount = 0;
  let negSum = 0;
  let negCount = 0;
  let grossSimulatedPct = 0;
  let settledCount = 0;

  for (const r of rows) {
    const status = String(r.status || '').toUpperCase();
    const isStretch = Boolean(r.stretchGoalHit) || status === 'STRETCH_GOAL_HIT';
    const isGoal = Boolean(r.goalHit) || status === 'GOAL_HIT' || isStretch;
    const isStop = Boolean(r.stopHit) || status === 'STOP_HIT';

    // Track target-level hits without double-counting TP and SL on the same signal
    if (isGoal) {
      tp1Hits++;
      if (isStretch) {
        tp2Hits++;
        if (typeof r.returnPct === 'number' && r.returnPct >= 10) tp3Hits++;
      }
    } else if (isStop) {
      slHits++;
    } else if (status === 'PENDING') {
      activeSignals++;
    } else {
      expiredOrMissed++;
    }

    let pct: number | null =
      typeof r.returnPct === 'number' && Number.isFinite(r.returnPct) ? r.returnPct : null;
    if (pct === null && r.entryPrice > 0 && typeof r.settledPrice === 'number' && r.settledPrice > 0) {
      const dir = String(r.direction || '').toLowerCase();
      pct =
        dir === 'bearish' || dir === 'short'
          ? ((r.entryPrice - r.settledPrice) / r.entryPrice) * 100
          : ((r.settledPrice - r.entryPrice) / r.entryPrice) * 100;
    }

    if (pct !== null && Number.isFinite(pct)) {
      settledCount++;
      grossSimulatedPct += pct;
      if (pct >= 0) {
        posSum += pct;
        posCount++;
      } else {
        negSum += pct;
        negCount++;
      }
    }
  }

  const totalSignals = rows.length;
  const closedDenominator = Math.max(1, totalSignals - activeSignals);
  const tp1HitRatePct = totalSignals > 0 ? Number(((tp1Hits / closedDenominator) * 100).toFixed(2)) : 0;
  const slHitRatePct = totalSignals > 0 ? Number(((slHits / closedDenominator) * 100).toFixed(2)) : 0;
  const avgPositivePct = posCount > 0 ? Number((posSum / posCount).toFixed(2)) : 0;
  const avgNegativePct = negCount > 0 ? Number((negSum / negCount).toFixed(2)) : 0;
  const grossRounded = Number(grossSimulatedPct.toFixed(2));
  const netRounded = Number((grossSimulatedPct - settledCount * REPORT_ROUND_TRIP_FEE_PCT).toFixed(2));

  const lines = [
    '<b>QUBRIX PERFORMANCE REPORT</b>',
    '',
    `<b>Period:</b> ${label}`,
    `<b>Total Signals:</b> ${totalSignals}`,
    `<b>TP1 Hits:</b> ${tp1Hits}`,
    `<b>TP2 Hits:</b> ${tp2Hits}`,
    `<b>TP3 Hits:</b> ${tp3Hits}`,
    `<b>SL Hits:</b> ${slHits}`,
    `<b>Active Signals:</b> ${activeSignals}`,
    '',
    `<b>TP1 Hit Rate:</b> ${tp1HitRatePct.toFixed(1)}%`,
    `<b>SL Hit Rate:</b> ${slHitRatePct.toFixed(1)}%`,
    `<b>Avg Winning Move:</b> ${avgPositivePct >= 0 ? '+' : ''}${avgPositivePct.toFixed(2)}%`,
    `<b>Avg Losing Move:</b> ${avgNegativePct.toFixed(2)}%`,
    '',
    `<b>Gross Simulated Sum:</b> ${grossRounded >= 0 ? '+' : ''}${grossRounded.toFixed(2)}%`,
    `<b>Net Simulated Sum (after ${REPORT_ROUND_TRIP_FEE_PCT.toFixed(2)}% est. fee/trade):</b> ${netRounded >= 0 ? '+' : ''}${netRounded.toFixed(2)}%`,
    '',
    '<i>Calculated from recorded verified signal outcomes. Simulated performance does not guarantee future results.</i>',
  ];

  return {
    period,
    periodLabel: label,
    windowStartIso: start.toISOString(),
    windowEndIso: now.toISOString(),
    totalSignals,
    tp1Hits,
    tp2Hits,
    tp3Hits,
    slHits,
    activeSignals,
    expiredOrMissed,
    tp1HitRatePct,
    slHitRatePct,
    avgPositivePct,
    avgNegativePct,
    grossSimulatedPct: grossRounded,
    netSimulatedPct: netRounded,
    roundTripFeeAssumptionPct: REPORT_ROUND_TRIP_FEE_PCT,
    formattedMessage: sanitizeNonManualTelegramText(lines.join('\n')),
  };
}

export async function sendTelegramPerformanceReportNow(params: {
  period: TelegramReportPeriod;
  destinationIds?: number[];
  actor: { id?: number; email: string };
  idempotencySuffix?: string;
}): Promise<{ ok: boolean; queuedCount: number; summary: TelegramPerformanceReportSummary; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  const summary = await computeTelegramPerformanceReport(params.period);
  const allDests = await db
    .select({ id: telegramDestinations.id, enabled: telegramDestinations.enabled })
    .from(telegramDestinations);
  const targetIds =
    params.destinationIds && params.destinationIds.length > 0
      ? params.destinationIds
      : allDests.filter((d) => d.enabled).map((d) => d.id);

  if (targetIds.length === 0) {
    return { ok: false, queuedCount: 0, summary, error: 'No enabled Telegram destinations found.' };
  }

  const suffix = params.idempotencySuffix || String(Date.now());
  const queued = await enqueueApprovedMessage({
    title: `Qubrix ${summary.periodLabel} Performance Report`,
    category: 'system_status',
    content: summary.formattedMessage,
    parseMode: 'HTML',
    destinationIds: targetIds,
    triggerSource: 'performance_report',
    actorEmail: params.actor.email,
    sourceEventType: `REPORT_${params.period.toUpperCase()}`,
    sourceEventRef: `report:${params.period}:${suffix}`,
    baseIdempotencyKey: `tg_report:${params.period}:${suffix}`,
  });

  processTelegramQueue().catch(() => {});
  return { ok: true, queuedCount: queued.queuedCount, summary };
}

let periodReportBusy = false;
async function processAutomatedTelegramPeriodReports(): Promise<void> {
  if (periodReportBusy) return;
  periodReportBusy = true;
  try {
    const [settings] = await db
      .select()
      .from(telegramAutomationSettings)
      .where(eq(telegramAutomationSettings.settingsKey, 'primary'))
      .limit(1);
    if (!settings || !settings.automationEnabled || settings.emergencyStop) return;
    const map = (settings.eventEnabledMapJson || {}) as Record<string, boolean>;
    const now = new Date();

    const periods: Array<{ period: TelegramReportPeriod; key: string; shouldRun: boolean }> = [
      { period: 'daily', key: 'REPORT_DAILY', shouldRun: Boolean(map.REPORT_DAILY) && now.getUTCHours() === 0 && now.getUTCMinutes() < 5 },
      { period: 'weekly', key: 'REPORT_WEEKLY', shouldRun: Boolean(map.REPORT_WEEKLY) && now.getUTCDay() === 1 && now.getUTCHours() === 0 && now.getUTCMinutes() < 5 },
      { period: 'monthly', key: 'REPORT_MONTHLY', shouldRun: Boolean(map.REPORT_MONTHLY) && now.getUTCDate() === 1 && now.getUTCHours() === 0 && now.getUTCMinutes() < 5 },
    ];

    for (const item of periods) {
      if (!item.shouldRun) continue;
      const { slotKey } = getPeriodWindow(item.period, now);
      await sendTelegramPerformanceReportNow({
        period: item.period,
        actor: { email: 'system' },
        idempotencySuffix: `auto_${slotKey}`,
      }).catch(() => {});
    }
  } finally {
    periodReportBusy = false;
  }
}

function mapCoinRule(row: typeof telegramCoinRules.$inferSelect): TelegramCoinRuleDto {
  return {
    id: row.id,
    symbol: row.symbol,
    enabled: Boolean(row.enabled),
    newSignalEnabled: Boolean(row.newSignalEnabled),
    tpEnabled: Boolean(row.tpEnabled),
    slEnabled: Boolean(row.slEnabled),
    marketUpdateEnabled: Boolean(row.marketUpdateEnabled),
    aiCommentaryEnabled: Boolean(row.aiCommentaryEnabled),
    allowedDestinationIds: row.allowedDestinationIdsJson || [],
    minSignalQuality: Number(row.minSignalQuality || 0),
    dedupWindowMin: row.dedupWindowMin,
    cooldownMin: row.cooldownMin,
    allowedPairs: row.allowedPairsJson || [],
    allowedExchanges: row.allowedExchangesJson || [],
    updatedByEmail: row.updatedByEmail || '',
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapEventRule(row: typeof telegramEventRules.$inferSelect): TelegramEventRuleDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description || '',
    enabled: Boolean(row.enabled),
    priority: row.priority,
    eventType: row.eventType as TelegramEventType,
    conditionLogic: (row.conditionLogic as 'ALL' | 'ANY') || 'ALL',
    conditions: (row.conditionsJson || []) as TelegramEventRuleCondition[],
    actionType: (row.actionType as TelegramEventRuleDto['actionType']) || 'publish_template',
    templateKey: row.templateKey,
    destinationIds: row.destinationIdsJson || [],
    coinFilterMode: (row.coinFilterMode as TelegramEventRuleDto['coinFilterMode']) || 'all',
    coinFilters: row.coinFiltersJson || [],
    cooldownMin: row.cooldownMin,
    executionCount: row.executionCount,
    lastTriggeredAt: row.lastTriggeredAt ? row.lastTriggeredAt.toISOString() : null,
    updatedByEmail: row.updatedByEmail || '',
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapTemplate(row: typeof telegramMessageTemplates.$inferSelect): TelegramTemplateDto {
  return {
    id: row.id,
    templateKey: row.templateKey,
    name: row.name,
    category: row.category as TelegramCategory,
    parseMode: (row.parseMode as TelegramParseMode) || 'HTML',
    body: row.body,
    requiredVars: row.requiredVarsJson || [],
    isSystem: Boolean(row.isSystem),
    enabled: Boolean(row.enabled),
    version: row.version,
    updatedByEmail: row.updatedByEmail || '',
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapDraft(row: typeof telegramMessageDrafts.$inferSelect): TelegramDraftDto {
  return {
    id: row.id,
    title: row.title,
    category: row.category as TelegramCategory,
    content: row.content,
    parseMode: (row.parseMode as TelegramParseMode) || 'HTML',
    inlineLinks: row.inlineLinksJson || [],
    buttons: row.buttonsJson || [],
    mediaUrl: row.mediaUrl || '',
    mediaType: (row.mediaType as TelegramDraftDto['mediaType']) || 'none',
    destinationIds: row.destinationIdsJson || [],
    sourceName: row.sourceName || '',
    sourceUrl: row.sourceUrl || '',
    sourcePublishedAt: row.sourcePublishedAt ? row.sourcePublishedAt.toISOString() : null,
    detectedAt: row.detectedAt ? row.detectedAt.toISOString() : null,
    relevantAssets: row.relevantAssetsJson || [],
    aiSummary: row.aiSummary || '',
    verificationStatus: row.verificationStatus || 'unverified',
    contentHash: row.contentHash || '',
    status: row.status as TelegramMessageStatus,
    requiresFreshApproval: Boolean(row.requiresFreshApproval),
    triggerSource: row.triggerSource || 'manual',
    createdByEmail: row.createdByEmail || '',
    approvedByEmail: row.approvedByEmail || '',
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    rejectedByEmail: row.rejectedByEmail || '',
    rejectedReason: row.rejectedReason || '',
    scheduledFor: row.scheduledFor ? row.scheduledFor.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapScheduled(row: typeof telegramScheduledMessages.$inferSelect): TelegramScheduledMessageDto {
  return {
    id: row.id,
    draftId: row.draftId ?? null,
    title: row.title,
    category: row.category as TelegramCategory,
    content: row.content,
    parseMode: (row.parseMode as TelegramParseMode) || 'HTML',
    destinationIds: row.destinationIdsJson || [],
    mediaUrl: row.mediaUrl || '',
    mediaType: (row.mediaType as TelegramScheduledMessageDto['mediaType']) || 'none',
    buttons: row.buttonsJson || [],
    scheduledAtUtc: row.scheduledAtUtc.toISOString(),
    displayTimezone: row.displayTimezone || 'UTC',
    repeatRule: (row.repeatRule as TelegramScheduledMessageDto['repeatRule']) || 'none',
    status: (row.status as TelegramScheduledMessageDto['status']) || 'SCHEDULED',
    lastRunAt: row.lastRunAt ? row.lastRunAt.toISOString() : null,
    nextRunAt: row.nextRunAt ? row.nextRunAt.toISOString() : null,
    idempotencyKey: row.idempotencyKey,
    createdByEmail: row.createdByEmail || '',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapDeliveryLog(row: typeof telegramDeliveryLogs.$inferSelect): TelegramDeliveryLogDto {
  return {
    id: row.id,
    queueId: row.queueId ?? null,
    idempotencyKey: row.idempotencyKey || '',
    destinationId: row.destinationId ?? null,
    destinationName: row.destinationName || '',
    chatId: row.chatId || '',
    symbol: row.symbol || '',
    eventType: row.eventType || '',
    category: row.category || '',
    messageType: row.messageType || 'automated',
    status: row.status,
    httpStatus: row.httpStatus ?? null,
    telegramMessageId: row.telegramMessageId || '',
    latencyMs: row.latencyMs ?? null,
    triggerSource: row.triggerSource || 'system',
    actorEmail: row.actorEmail || 'system',
    errorMessage: row.errorMessage || '',
    sourceEventRef: row.sourceEventRef || '',
    createdAt: row.createdAt.toISOString(),
  };
}

function mapAudit(row: typeof telegramPublishingAudit.$inferSelect): TelegramAuditEntryDto {
  return {
    id: row.id,
    actorEmail: row.actorEmail,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    symbol: row.symbol,
    destinationId: row.destinationId ?? null,
    status: row.status,
    summary: row.summary,
    metadata: (row.metadataJson || {}) as Record<string, unknown>,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapQueueItem(row: typeof telegramMessageQueue.$inferSelect): TelegramQueueItemDto {
  return {
    id: row.id,
    idempotencyKey: row.idempotencyKey,
    sourceEventType: row.sourceEventType,
    sourceEventRef: row.sourceEventRef,
    destinationId: row.destinationId ?? null,
    chatIdSnapshot: row.chatIdSnapshot,
    symbol: row.symbol,
    category: row.category,
    status: row.status as TelegramMessageStatus,
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
    nextAttemptAt: row.nextAttemptAt.toISOString(),
    lastError: row.lastError,
    telegramMessageId: row.telegramMessageId,
    triggerSource: row.triggerSource,
    actorEmail: row.actorEmail,
    sentAt: row.sentAt ? row.sentAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

// ── Permissions & Single-Owner Approval Enforcement ───────────────────────────

export async function getUserTelegramPermissions(user: {
  email: string;
  role: string;
}): Promise<{ permissions: Record<TelegramPermissionKey, boolean>; isOwner: boolean }> {
  await ensureTelegramDefaultsSeeded();
  const [cfg] = await db
    .select()
    .from(telegramBotConfig)
    .where(eq(telegramBotConfig.configKey, 'primary'))
    .limit(1);

  const emailLower = (user.email || '').toLowerCase();
  const isOwner =
    isBootstrapAdminEmail(emailLower) ||
    Boolean(cfg?.ownerEmail && cfg.ownerEmail.toLowerCase() === emailLower);

  if (isOwner || user.role === 'admin') {
    const perms = buildAllTelegramPermissions(true);
    // In single-owner approval mode, only the primary owner may approve news/announcements
    if (cfg?.singleOwnerApprovalMode && !isOwner) {
      perms.approve_news = false;
      perms.approve_announcements = false;
    }
    return { permissions: perms, isOwner };
  }

  const rows = await db
    .select()
    .from(telegramPublishPermissions)
    .where(
      or(
        and(
          eq(telegramPublishPermissions.subjectType, 'role'),
          eq(telegramPublishPermissions.subjectKey, user.role)
        ),
        and(
          eq(telegramPublishPermissions.subjectType, 'user'),
          eq(telegramPublishPermissions.subjectKey, emailLower)
        )
      )
    );

  const perms = buildAllTelegramPermissions(false);
  const roleRow = rows.find((r) => r.subjectType === 'role');
  const userRow = rows.find((r) => r.subjectType === 'user');
  if (roleRow?.permissionsJson) {
    for (const k of Object.keys(perms) as TelegramPermissionKey[]) {
      if (roleRow.permissionsJson[k] === true) perms[k] = true;
    }
  }
  if (userRow?.permissionsJson) {
    for (const k of Object.keys(perms) as TelegramPermissionKey[]) {
      if (typeof userRow.permissionsJson[k] === 'boolean') {
        perms[k] = Boolean(userRow.permissionsJson[k]);
      }
    }
  }
  if (cfg?.singleOwnerApprovalMode && !isOwner) {
    perms.approve_news = false;
    perms.approve_announcements = false;
  }
  return { permissions: perms, isOwner };
}

// ── Overview, Bot Config & Master Settings ────────────────────────────────────

export async function getTelegramOverview(user: {
  email: string;
  role: string;
}): Promise<TelegramOverviewDto> {
  await ensureTelegramDefaultsSeeded();
  const startOfDayUtc = new Date();
  startOfDayUtc.setUTCHours(0, 0, 0, 0);

  const [
    cfgRows,
    settingsRows,
    destRows,
    pendingRows,
    schedRows,
    deliveryRows,
    ruleRows,
    queueRows,
    auditRows,
    permInfo,
    resolvedTok,
  ] = await Promise.all([
    db.select().from(telegramBotConfig).where(eq(telegramBotConfig.configKey, 'primary')).limit(1),
    db.select().from(telegramAutomationSettings).where(eq(telegramAutomationSettings.settingsKey, 'primary')).limit(1),
    db.select().from(telegramDestinations),
    db.select({ id: telegramApprovalRequests.id }).from(telegramApprovalRequests).where(eq(telegramApprovalRequests.status, 'PENDING_APPROVAL')),
    db.select({ id: telegramScheduledMessages.id }).from(telegramScheduledMessages).where(eq(telegramScheduledMessages.status, 'SCHEDULED')),
    db.select().from(telegramDeliveryLogs).orderBy(desc(telegramDeliveryLogs.createdAt)).limit(250),
    db.select({ id: telegramEventRules.id, enabled: telegramEventRules.enabled }).from(telegramEventRules),
    db.select({ id: telegramMessageQueue.id }).from(telegramMessageQueue).where(inArray(telegramMessageQueue.status, ['QUEUED', 'SENDING'])),
    db.select().from(telegramPublishingAudit).orderBy(desc(telegramPublishingAudit.createdAt)).limit(30),
    getUserTelegramPermissions(user),
    resolveBotTokenInternal(),
  ]);

  const cfg = cfgRows[0];
  const settings = settingsRows[0];
  const hint =
    resolvedTok.source === 'database'
      ? cfg.tokenHint || maskTelegramBotToken(resolvedTok.token)
      : resolvedTok.source === 'env'
        ? maskTelegramBotToken(resolvedTok.token)
        : '';

  const connectedGroups = destRows.filter((d) => d.enabled && (d.destinationType === 'group' || d.destinationType === 'supergroup')).length;
  const connectedChannels = destRows.filter((d) => d.enabled && d.destinationType === 'channel').length;
  const sentToday = deliveryRows.filter((l) => l.status === 'SENT' && l.createdAt >= startOfDayUtc).length;
  const successfulDeliveries = deliveryRows.filter((l) => l.status === 'SENT').length;
  const failedDeliveries = deliveryRows.filter((l) => l.status === 'FAILED').length;
  const activeRules = ruleRows.filter((r) => r.enabled).length;
  const disabledRules = ruleRows.length - activeRules;

  return {
    botConfig: mapBotConfig(cfg, resolvedTok.source, hint),
    automationSettings: mapAutomationSettings(settings),
    stats: {
      connectedGroups,
      connectedChannels,
      totalDestinations: destRows.length,
      sentToday,
      pendingApprovals: pendingRows.length,
      scheduledMessages: schedRows.length,
      successfulDeliveries,
      failedDeliveries,
      queuedMessages: queueRows.length,
      activeRules,
      disabledRules,
    },
    recentActivity: deliveryRows.slice(0, 20).map(mapDeliveryLog),
    recentAudit: auditRows.map(mapAudit),
    myPermissions: permInfo.permissions,
    isOwner: permInfo.isOwner,
  };
}

export async function updateTelegramBotConfig(
  patch: {
    botToken?: string;
    clearBotToken?: boolean;
    defaultParseMode?: TelegramParseMode;
    defaultTimezone?: string;
    rateLimitPerMinute?: number;
    singleOwnerApprovalMode?: boolean;
    ownerEmail?: string;
  },
  actor: { id?: number; email: string }
): Promise<{ ok: boolean; config?: TelegramBotConfigDto; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  const [existing] = await db
    .select()
    .from(telegramBotConfig)
    .where(eq(telegramBotConfig.configKey, 'primary'))
    .limit(1);

  let nextEnc = existing.botTokenEnc;
  let nextHint = existing.tokenHint;
  let nextStatus = existing.connectionStatus;
  let nextError = existing.lastError;
  let nextBotId = existing.botId;
  let nextBotUsername = existing.botUsername;
  let nextBotFirstName = existing.botFirstName;
  let nextVerifiedAt = existing.lastVerifiedAt;

  if (patch.clearBotToken) {
    nextEnc = '';
    nextHint = '';
    nextStatus = 'unconfigured';
    nextBotId = '';
    nextBotUsername = '';
    nextBotFirstName = '';
    nextVerifiedAt = null;
    nextError = '';
  } else if (typeof patch.botToken === 'string' && patch.botToken.trim()) {
    const clean = patch.botToken.trim();
    if (!isValidTelegramBotToken(clean)) {
      return { ok: false, error: 'Bot token must match BotFather format (123456789:ABC...).' };
    }
    nextEnc = encryptSecretValue(clean);
    nextHint = maskTelegramBotToken(clean);
    nextStatus = 'disconnected';
    nextError = '';
  }

  const nextParseMode: TelegramParseMode =
    patch.defaultParseMode && ['HTML', 'MarkdownV2', 'PLAIN'].includes(patch.defaultParseMode)
      ? patch.defaultParseMode
      : (existing.defaultParseMode as TelegramParseMode);

  const [updated] = await db
    .update(telegramBotConfig)
    .set({
      botTokenEnc: nextEnc,
      tokenHint: nextHint,
      botId: nextBotId,
      botUsername: nextBotUsername,
      botFirstName: nextBotFirstName,
      connectionStatus: nextStatus,
      lastVerifiedAt: nextVerifiedAt,
      lastError: nextError,
      defaultParseMode: nextParseMode,
      defaultTimezone: patch.defaultTimezone?.trim() || existing.defaultTimezone || 'UTC',
      rateLimitPerMinute:
        typeof patch.rateLimitPerMinute === 'number'
          ? Math.max(5, Math.min(60, Math.round(patch.rateLimitPerMinute)))
          : existing.rateLimitPerMinute,
      singleOwnerApprovalMode:
        typeof patch.singleOwnerApprovalMode === 'boolean'
          ? patch.singleOwnerApprovalMode
          : existing.singleOwnerApprovalMode,
      ownerEmail:
        patch.ownerEmail !== undefined ? patch.ownerEmail.trim().toLowerCase() : existing.ownerEmail,
      updatedByEmail: actor.email,
      updatedAt: new Date(),
    })
    .where(eq(telegramBotConfig.id, existing.id))
    .returning();

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: 'bot_config_updated',
    entityType: 'bot_config',
    entityId: 'primary',
    summary: patch.clearBotToken
      ? 'Cleared Telegram bot token.'
      : patch.botToken
        ? 'Updated encrypted Telegram bot token and configuration.'
        : 'Updated Telegram bot settings.',
  });

  const resolved = await resolveBotTokenInternal();
  return {
    ok: true,
    config: mapBotConfig(
      updated,
      resolved.source,
      resolved.source === 'database' ? updated.tokenHint : maskTelegramBotToken(resolved.token)
    ),
  };
}

export async function verifyTelegramBotConnection(actor: {
  id?: number;
  email: string;
}): Promise<{ ok: boolean; config?: TelegramBotConfigDto; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  const resolved = await resolveBotTokenInternal();
  const [existing] = await db
    .select()
    .from(telegramBotConfig)
    .where(eq(telegramBotConfig.configKey, 'primary'))
    .limit(1);

  if (!resolved.token) {
    return { ok: false, error: 'No Telegram bot token is configured (save a token or set TELEGRAM_BOT_TOKEN).' };
  }

  const res = await callTelegramBotApi<{ id: number; username?: string; first_name?: string }>(
    resolved.token,
    'getMe'
  );

  const [updated] = await db
    .update(telegramBotConfig)
    .set({
      botId: res.ok && res.result ? String(res.result.id) : existing.botId,
      botUsername: res.ok && res.result?.username ? res.result.username : existing.botUsername,
      botFirstName: res.ok && res.result?.first_name ? res.result.first_name : existing.botFirstName,
      connectionStatus: res.ok ? 'connected' : 'error',
      lastVerifiedAt: res.ok ? new Date() : existing.lastVerifiedAt,
      lastError: res.ok ? '' : res.error || 'Connection verification failed',
      updatedByEmail: actor.email,
      updatedAt: new Date(),
    })
    .where(eq(telegramBotConfig.id, existing.id))
    .returning();

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: 'bot_connection_verified',
    entityType: 'bot_config',
    entityId: 'primary',
    status: res.ok ? 'ok' : 'error',
    summary: res.ok
      ? `Verified Telegram bot @${res.result?.username || res.result?.id}.`
      : `Bot verification failed: ${res.error}`,
  });

  if (!res.ok) {
    return {
      ok: false,
      error: res.error,
      config: mapBotConfig(updated, resolved.source, maskTelegramBotToken(resolved.token)),
    };
  }
  return {
    ok: true,
    config: mapBotConfig(updated, resolved.source, maskTelegramBotToken(resolved.token)),
  };
}

export async function updateTelegramAutomationSettings(
  patch: Partial<{
    automationEnabled: boolean;
    emergencyStop: boolean;
    autoPublishVerifiedTradeEvents: boolean;
    requireApprovalForNews: boolean;
    requireApprovalForAnnouncements: boolean;
    requireApprovalForAiContent: boolean;
    eventEnabledMap: Record<string, boolean>;
    defaultCooldownMin: number;
    defaultDedupWindowMin: number;
    maxRetryAttempts: number;
    retryBaseBackoffSec: number;
    serverTimezone: string;
    displayTimezone: string;
  }>,
  actor: { id?: number; email: string }
): Promise<TelegramAutomationSettingsDto> {
  await ensureTelegramDefaultsSeeded();
  const [existing] = await db
    .select()
    .from(telegramAutomationSettings)
    .where(eq(telegramAutomationSettings.settingsKey, 'primary'))
    .limit(1);

  const nextEventMap = patch.eventEnabledMap
    ? { ...DEFAULT_EVENT_ENABLED_MAP, ...(existing.eventEnabledMapJson || {}), ...patch.eventEnabledMap }
    : { ...DEFAULT_EVENT_ENABLED_MAP, ...(existing.eventEnabledMapJson || {}) };

  const [updated] = await db
    .update(telegramAutomationSettings)
    .set({
      automationEnabled:
        typeof patch.automationEnabled === 'boolean'
          ? patch.automationEnabled
          : existing.automationEnabled,
      emergencyStop:
        typeof patch.emergencyStop === 'boolean' ? patch.emergencyStop : existing.emergencyStop,
      autoPublishVerifiedTradeEvents:
        typeof patch.autoPublishVerifiedTradeEvents === 'boolean'
          ? patch.autoPublishVerifiedTradeEvents
          : existing.autoPublishVerifiedTradeEvents,
      requireApprovalForNews:
        typeof patch.requireApprovalForNews === 'boolean'
          ? patch.requireApprovalForNews
          : existing.requireApprovalForNews,
      requireApprovalForAnnouncements:
        typeof patch.requireApprovalForAnnouncements === 'boolean'
          ? patch.requireApprovalForAnnouncements
          : existing.requireApprovalForAnnouncements,
      requireApprovalForAiContent:
        typeof patch.requireApprovalForAiContent === 'boolean'
          ? patch.requireApprovalForAiContent
          : existing.requireApprovalForAiContent,
      eventEnabledMapJson: nextEventMap,
      defaultCooldownMin:
        typeof patch.defaultCooldownMin === 'number'
          ? Math.max(0, Math.min(1440, Math.round(patch.defaultCooldownMin)))
          : existing.defaultCooldownMin,
      defaultDedupWindowMin:
        typeof patch.defaultDedupWindowMin === 'number'
          ? Math.max(1, Math.min(10080, Math.round(patch.defaultDedupWindowMin)))
          : existing.defaultDedupWindowMin,
      maxRetryAttempts:
        typeof patch.maxRetryAttempts === 'number'
          ? Math.max(1, Math.min(10, Math.round(patch.maxRetryAttempts)))
          : existing.maxRetryAttempts,
      retryBaseBackoffSec:
        typeof patch.retryBaseBackoffSec === 'number'
          ? Math.max(5, Math.min(300, Math.round(patch.retryBaseBackoffSec)))
          : existing.retryBaseBackoffSec,
      serverTimezone: patch.serverTimezone?.trim() || existing.serverTimezone || 'UTC',
      displayTimezone: patch.displayTimezone?.trim() || existing.displayTimezone || 'UTC',
      updatedByEmail: actor.email,
      updatedAt: new Date(),
    })
    .where(eq(telegramAutomationSettings.id, existing.id))
    .returning();

  const summary =
    patch.emergencyStop === true
      ? 'Activated Telegram global EMERGENCY STOP.'
      : patch.automationEnabled === false && existing.automationEnabled
        ? 'Paused master Telegram automation (configs & schedules preserved).'
        : patch.automationEnabled === true && !existing.automationEnabled
          ? 'Enabled master Telegram automation.'
          : 'Updated Telegram automation rules and safety settings.';

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: patch.emergencyStop === true ? 'emergency_stop' : 'automation_settings_updated',
    entityType: 'automation_settings',
    entityId: 'primary',
    summary,
  });

  return mapAutomationSettings(updated);
}

// ── Destinations (Groups / Supergroups / Channels) ────────────────────────────

export async function listTelegramDestinations(): Promise<TelegramDestinationDto[]> {
  await ensureTelegramDefaultsSeeded();
  const rows = await db.select().from(telegramDestinations).orderBy(telegramDestinations.name);
  return rows.map(mapDestination);
}

export async function upsertTelegramDestination(
  input: {
    id?: number;
    name: string;
    chatId: string;
    destinationType: TelegramDestinationType;
    enabled?: boolean;
    allowedCategories?: string[];
    approvalRequiredCategories?: string[];
    coinPolicyMode?: 'inherit' | 'allowlist' | 'denylist';
    allowedCoins?: string[];
    blockedCoins?: string[];
    notes?: string;
  },
  actor: { id?: number; email: string }
): Promise<{ ok: boolean; destination?: TelegramDestinationDto; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  const name = input.name.trim().slice(0, 120);
  const chatId = input.chatId.trim();
  if (!name) return { ok: false, error: 'Destination name is required.' };
  if (!isValidTelegramChatId(chatId)) {
    return { ok: false, error: 'Chat ID must be numeric (e.g. -1001234567890) or @channel_username.' };
  }
  if (/^@[A-Za-z0-9_]*bot$/i.test(chatId)) {
    return {
      ok: false,
      error:
        'That handle looks like a Telegram bot username. Telegram bots cannot message other bots — enter your channel (@channel_name) or private group/channel Chat ID (starts with -100).',
    };
  }
  const [cfg] = await db
    .select({ botId: telegramBotConfig.botId, botUsername: telegramBotConfig.botUsername })
    .from(telegramBotConfig)
    .where(eq(telegramBotConfig.configKey, 'primary'))
    .limit(1);
  if (
    (cfg?.botId && chatId === cfg.botId) ||
    (cfg?.botUsername && chatId.replace(/^@/, '').toLowerCase() === cfg.botUsername.replace(/^@/, '').toLowerCase())
  ) {
    return {
      ok: false,
      error:
        'You entered your own bot ID/username as the destination. Enter your channel or group Chat ID instead (private channels/supergroups start with -100).',
    };
  }

  const destType: TelegramDestinationType = ['group', 'supergroup', 'channel'].includes(input.destinationType)
    ? input.destinationType
    : 'channel';
  const coinPolicyMode = ['inherit', 'allowlist', 'denylist'].includes(input.coinPolicyMode || '')
    ? (input.coinPolicyMode as TelegramDestinationDto['coinPolicyMode'])
    : 'inherit';

  const cleanCoins = (arr?: string[]) =>
    Array.from(new Set((arr || []).map((s) => s.toUpperCase().replace('/USDT', '').trim()).filter(Boolean)));

  const values = {
    name,
    chatId,
    destinationType: destType,
    enabled: input.enabled ?? true,
    allowedCategoriesJson: Array.from(new Set(input.allowedCategories || [])),
    approvalRequiredCategoriesJson: Array.from(new Set(input.approvalRequiredCategories || [])),
    coinPolicyMode,
    allowedCoinsJson: cleanCoins(input.allowedCoins),
    blockedCoinsJson: cleanCoins(input.blockedCoins),
    notes: (input.notes || '').trim().slice(0, 400),
    updatedAt: new Date(),
  };

  let row: typeof telegramDestinations.$inferSelect;
  if (input.id) {
    const [existing] = await db
      .select()
      .from(telegramDestinations)
      .where(eq(telegramDestinations.id, input.id))
      .limit(1);
    if (!existing) return { ok: false, error: 'Destination not found.' };
    const chatIdChanged = existing.chatId !== chatId;
    const [updated] = await db
      .update(telegramDestinations)
      .set({
        ...values,
        ...(chatIdChanged
          ? {
              lastError: '',
              connectionHealth: 'unknown',
              botPermissionStatus: 'unverified',
            }
          : {}),
      })
      .where(eq(telegramDestinations.id, input.id))
      .returning();
    if (!updated) return { ok: false, error: 'Destination not found.' };
    row = updated;
  } else {
    const [created] = await db.insert(telegramDestinations).values(values).returning();
    row = created;
  }

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: input.id ? 'destination_updated' : 'destination_created',
    entityType: 'destination',
    entityId: row.id,
    destinationId: row.id,
    summary: `${input.id ? 'Updated' : 'Added'} Telegram ${row.destinationType} "${row.name}" (${row.chatId}).`,
  });

  return { ok: true, destination: mapDestination(row) };
}

export async function deleteTelegramDestination(
  id: number,
  actor: { id?: number; email: string }
): Promise<{ ok: boolean; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  const [deleted] = await db.delete(telegramDestinations).where(eq(telegramDestinations.id, id)).returning();
  if (!deleted) return { ok: false, error: 'Destination not found.' };
  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: 'destination_deleted',
    entityType: 'destination',
    entityId: id,
    summary: `Removed Telegram destination "${deleted.name}" (${deleted.chatId}).`,
  });
  return { ok: true };
}

export async function verifyTelegramDestination(
  id: number,
  actor: { id?: number; email: string }
): Promise<{ ok: boolean; destination?: TelegramDestinationDto; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  const [dest] = await db.select().from(telegramDestinations).where(eq(telegramDestinations.id, id)).limit(1);
  if (!dest) return { ok: false, error: 'Destination not found.' };
  const resolved = await resolveBotTokenInternal();
  if (!resolved.token) return { ok: false, error: 'Telegram bot token is not configured.' };

  const chatRes = await callTelegramBotApi<{ id: number; title?: string; type?: string }>(
    resolved.token,
    'getChat',
    { chat_id: dest.chatId }
  );

  let permissionStatus = chatRes.ok ? 'verified_member' : 'unreachable';
  if (chatRes.ok) {
    const [cfgRow] = await db
      .select({ botId: telegramBotConfig.botId })
      .from(telegramBotConfig)
      .where(eq(telegramBotConfig.configKey, 'primary'))
      .limit(1);
    let numericBotId = cfgRow?.botId && /^\d+$/.test(cfgRow.botId) ? Number(cfgRow.botId) : 0;
    if (!numericBotId) {
      const meRes = await callTelegramBotApi<{ id: number }>(resolved.token, 'getMe');
      if (meRes.ok && meRes.result?.id) {
        numericBotId = meRes.result.id;
      }
    }
    if (numericBotId) {
      const memRes = await callTelegramBotApi<{ status?: string; can_post_messages?: boolean }>(
        resolved.token,
        'getChatMember',
        { chat_id: dest.chatId, user_id: numericBotId }
      );
      if (memRes.ok && memRes.result?.status) {
        if (memRes.result.status === 'administrator' || memRes.result.status === 'creator') {
          permissionStatus =
            memRes.result.can_post_messages === false ? 'admin_no_post' : 'admin_can_post';
        } else {
          permissionStatus = memRes.result.status;
        }
      }
    }
  }

  const [updated] = await db
    .update(telegramDestinations)
    .set({
      botPermissionStatus: permissionStatus,
      connectionHealth: chatRes.ok ? 'healthy' : 'error',
      lastError: chatRes.ok ? '' : chatRes.error || 'Chat verification failed',
      updatedAt: new Date(),
    })
    .where(eq(telegramDestinations.id, id))
    .returning();

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: 'destination_verified',
    entityType: 'destination',
    entityId: id,
    destinationId: id,
    status: chatRes.ok ? 'ok' : 'error',
    summary: chatRes.ok
      ? `Verified "${dest.name}" (${permissionStatus}).`
      : `Verification failed for "${dest.name}": ${chatRes.error}`,
  });

  if (!chatRes.ok) return { ok: false, error: chatRes.error, destination: mapDestination(updated) };
  return { ok: true, destination: mapDestination(updated) };
}

export async function sendTestMessageToDestination(
  id: number,
  customText: string | undefined,
  actor: { id?: number; email: string }
): Promise<{ ok: boolean; telegramMessageId?: string; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  const [dest] = await db.select().from(telegramDestinations).where(eq(telegramDestinations.id, id)).limit(1);
  if (!dest) return { ok: false, error: 'Destination not found.' };
  const resolved = await resolveBotTokenInternal();
  if (!resolved.token) return { ok: false, error: 'Telegram bot token is not configured.' };

  const started = Date.now();
  const rawBodyText =
    customText?.trim() ||
    `Connectivity test\nDestination: ${dest.name}\nTimestamp: ${new Date().toISOString()}`;
  const bodyText = sanitizeNonManualTelegramText(rawBodyText) || `Connectivity test\nDestination: ${dest.name}`;

  const res = await callTelegramBotApi<{ message_id: number }>(resolved.token, 'sendMessage', {
    chat_id: dest.chatId,
    text: bodyText.slice(0, 3800),
    disable_web_page_preview: true,
  });

  const latencyMs = Date.now() - started;
  const msgId = res.result?.message_id ? String(res.result.message_id) : '';

  await db
    .update(telegramDestinations)
    .set({
      connectionHealth: res.ok ? 'healthy' : 'error',
      lastSuccessAt: res.ok ? new Date() : dest.lastSuccessAt,
      lastError: res.ok ? '' : res.error || 'Test message failed',
      updatedAt: new Date(),
    })
    .where(eq(telegramDestinations.id, id));

  await db.insert(telegramDeliveryLogs).values({
    idempotencyKey: `test:${id}:${Date.now()}`,
    destinationId: id,
    destinationName: dest.name,
    chatId: dest.chatId,
    eventType: 'TEST_MESSAGE',
    category: 'system_status',
    messageType: 'test',
    status: res.ok ? 'SENT' : res.status === 429 ? 'RATE_LIMITED' : 'FAILED',
    httpStatus: res.status || null,
    telegramMessageId: msgId,
    latencyMs,
    triggerSource: 'admin_test',
    actorEmail: actor.email,
    errorMessage: res.error || '',
    sourceEventRef: `dest:${id}`,
  });

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: 'destination_test_sent',
    entityType: 'destination',
    entityId: id,
    destinationId: id,
    status: res.ok ? 'ok' : 'error',
    summary: res.ok
      ? `Sent test message to "${dest.name}" (msg #${msgId}).`
      : `Test message failed for "${dest.name}": ${res.error}`,
  });

  return res.ok ? { ok: true, telegramMessageId: msgId } : { ok: false, error: res.error };
}

// ── Coin Publishing Controls ──────────────────────────────────────────────────

export async function listTelegramCoinRules(): Promise<TelegramCoinRuleDto[]> {
  await ensureTelegramDefaultsSeeded();
  const rows = await db.select().from(telegramCoinRules).orderBy(telegramCoinRules.symbol);
  return rows.map(mapCoinRule);
}

export async function upsertTelegramCoinRule(
  input: {
    symbol: string;
    enabled?: boolean;
    newSignalEnabled?: boolean;
    tpEnabled?: boolean;
    slEnabled?: boolean;
    marketUpdateEnabled?: boolean;
    aiCommentaryEnabled?: boolean;
    allowedDestinationIds?: number[];
    minSignalQuality?: number;
    dedupWindowMin?: number;
    cooldownMin?: number;
    allowedPairs?: string[];
    allowedExchanges?: string[];
  },
  actor: { id?: number; email: string }
): Promise<{ ok: boolean; rule?: TelegramCoinRuleDto; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  const sym = input.symbol.toUpperCase().replace('/USDT', '').trim();
  if (!/^[A-Z0-9]{1,15}$/.test(sym)) {
    return { ok: false, error: 'Invalid coin symbol.' };
  }

  const [existing] = await db
    .select()
    .from(telegramCoinRules)
    .where(eq(telegramCoinRules.symbol, sym))
    .limit(1);

  const values = {
    symbol: sym,
    enabled: input.enabled ?? existing?.enabled ?? true,
    newSignalEnabled: input.newSignalEnabled ?? existing?.newSignalEnabled ?? true,
    tpEnabled: input.tpEnabled ?? existing?.tpEnabled ?? true,
    slEnabled: input.slEnabled ?? existing?.slEnabled ?? true,
    marketUpdateEnabled: input.marketUpdateEnabled ?? existing?.marketUpdateEnabled ?? false,
    aiCommentaryEnabled: input.aiCommentaryEnabled ?? existing?.aiCommentaryEnabled ?? false,
    allowedDestinationIdsJson:
      input.allowedDestinationIds ?? existing?.allowedDestinationIdsJson ?? [],
    minSignalQuality:
      typeof input.minSignalQuality === 'number'
        ? Math.max(0, Math.min(100, input.minSignalQuality))
        : existing?.minSignalQuality ?? 0,
    dedupWindowMin:
      typeof input.dedupWindowMin === 'number'
        ? Math.max(1, Math.min(10080, Math.round(input.dedupWindowMin)))
        : existing?.dedupWindowMin ?? 60,
    cooldownMin:
      typeof input.cooldownMin === 'number'
        ? Math.max(0, Math.min(1440, Math.round(input.cooldownMin)))
        : existing?.cooldownMin ?? 15,
    allowedPairsJson:
      input.allowedPairs?.map((p) => p.toUpperCase().trim()).filter(Boolean) ??
      existing?.allowedPairsJson ??
      [],
    allowedExchangesJson:
      input.allowedExchanges?.map((e) => e.trim()).filter(Boolean) ??
      existing?.allowedExchangesJson ??
      [],
    updatedByEmail: actor.email,
    updatedAt: new Date(),
  };

  let row: typeof telegramCoinRules.$inferSelect;
  if (existing) {
    const [updated] = await db
      .update(telegramCoinRules)
      .set(values)
      .where(eq(telegramCoinRules.id, existing.id))
      .returning();
    row = updated;
  } else {
    const [created] = await db.insert(telegramCoinRules).values(values).returning();
    row = created;
  }

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: 'coin_rule_updated',
    entityType: 'coin_rule',
    entityId: row.id,
    symbol: sym,
    summary: `Updated publishing controls for ${sym} (enabled=${row.enabled}, newSignal=${row.newSignalEnabled}, TP=${row.tpEnabled}, SL=${row.slEnabled}).`,
  });

  return { ok: true, rule: mapCoinRule(row) };
}

export async function deleteTelegramCoinRule(
  symbol: string,
  actor: { id?: number; email: string }
): Promise<boolean> {
  await ensureTelegramDefaultsSeeded();
  const sym = symbol.toUpperCase().trim();
  const [deleted] = await db.delete(telegramCoinRules).where(eq(telegramCoinRules.symbol, sym)).returning();
  if (!deleted) return false;
  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: 'coin_rule_deleted',
    entityType: 'coin_rule',
    entityId: deleted.id,
    symbol: sym,
    summary: `Deleted coin rule for ${sym}.`,
  });
  return true;
}

// ── Templates ─────────────────────────────────────────────────────────────────

export async function listTelegramTemplates(): Promise<TelegramTemplateDto[]> {
  await ensureTelegramDefaultsSeeded();
  const rows = await db
    .select()
    .from(telegramMessageTemplates)
    .orderBy(telegramMessageTemplates.category, telegramMessageTemplates.name);
  return rows.map(mapTemplate);
}

export async function upsertTelegramTemplate(
  input: {
    templateKey: string;
    name: string;
    category: TelegramCategory;
    parseMode: TelegramParseMode;
    body: string;
    requiredVars?: string[];
    enabled?: boolean;
  },
  actor: { id?: number; email: string }
): Promise<{ ok: boolean; template?: TelegramTemplateDto; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  const key = input.templateKey
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  if (!key || !input.body.trim()) {
    return { ok: false, error: 'Template key and body are required.' };
  }

  const [existing] = await db
    .select()
    .from(telegramMessageTemplates)
    .where(eq(telegramMessageTemplates.templateKey, key))
    .limit(1);

  const parseMode: TelegramParseMode = ['HTML', 'MarkdownV2', 'PLAIN'].includes(input.parseMode)
    ? input.parseMode
    : 'HTML';

  let row: typeof telegramMessageTemplates.$inferSelect;
  if (existing) {
    const [updated] = await db
      .update(telegramMessageTemplates)
      .set({
        name: input.name.trim().slice(0, 100) || existing.name,
        category: input.category || existing.category,
        parseMode,
        body: input.body.slice(0, 3800),
        requiredVarsJson: input.requiredVars ?? existing.requiredVarsJson,
        enabled: input.enabled ?? existing.enabled,
        version: existing.version + 1,
        updatedByEmail: actor.email,
        updatedAt: new Date(),
      })
      .where(eq(telegramMessageTemplates.id, existing.id))
      .returning();
    row = updated;
  } else {
    const [created] = await db
      .insert(telegramMessageTemplates)
      .values({
        templateKey: key,
        name: input.name.trim().slice(0, 100) || key,
        category: input.category || 'product_update',
        parseMode,
        body: input.body.slice(0, 3800),
        requiredVarsJson: input.requiredVars || [],
        isSystem: false,
        enabled: input.enabled ?? true,
        version: 1,
        updatedByEmail: actor.email,
      })
      .returning();
    row = created;
  }

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: existing ? 'template_updated' : 'template_created',
    entityType: 'template',
    entityId: key,
    summary: `${existing ? 'Updated' : 'Created'} Telegram template "${row.name}" (v${row.version}).`,
  });

  return { ok: true, template: mapTemplate(row) };
}

// ── Automation Rules (IF/AND/OR) ──────────────────────────────────────────────

export async function listTelegramEventRules(): Promise<TelegramEventRuleDto[]> {
  await ensureTelegramDefaultsSeeded();
  const rows = await db
    .select()
    .from(telegramEventRules)
    .orderBy(desc(telegramEventRules.priority), telegramEventRules.name);
  return rows.map(mapEventRule);
}

export async function upsertTelegramEventRule(
  input: {
    id?: number;
    name: string;
    description?: string;
    enabled?: boolean;
    priority?: number;
    eventType: TelegramEventType;
    conditionLogic?: 'ALL' | 'ANY';
    conditions?: TelegramEventRuleCondition[];
    actionType?: 'publish_template' | 'create_approval_draft';
    templateKey?: string;
    destinationIds?: number[];
    coinFilterMode?: 'all' | 'include' | 'exclude';
    coinFilters?: string[];
    cooldownMin?: number;
  },
  actor: { id?: number; email: string }
): Promise<{ ok: boolean; rule?: TelegramEventRuleDto; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  if (!input.name.trim()) return { ok: false, error: 'Rule name is required.' };

  // Enforce mandatory approval for news/macro/discretionary events
  const category = eventTypeToCategory(input.eventType);
  const safeActionType: 'publish_template' | 'create_approval_draft' = DISCRETIONARY_CATEGORIES.has(category)
    ? 'create_approval_draft'
    : input.actionType === 'create_approval_draft'
      ? 'create_approval_draft'
      : 'publish_template';

  const values = {
    name: input.name.trim().slice(0, 120),
    description: (input.description || '').trim().slice(0, 300),
    enabled: input.enabled ?? true,
    priority: Math.max(1, Math.min(100, Math.round(input.priority ?? 10))),
    eventType: input.eventType,
    conditionLogic: input.conditionLogic === 'ANY' ? 'ANY' : 'ALL',
    conditionsJson: Array.isArray(input.conditions) ? input.conditions.slice(0, 12) : [],
    actionType: safeActionType,
    templateKey: (input.templateKey || 'new_signal').trim(),
    destinationIdsJson: Array.isArray(input.destinationIds) ? input.destinationIds : [],
    coinFilterMode: ['all', 'include', 'exclude'].includes(input.coinFilterMode || '')
      ? (input.coinFilterMode as 'all' | 'include' | 'exclude')
      : 'all',
    coinFiltersJson: (input.coinFilters || []).map((c) => c.toUpperCase().trim()).filter(Boolean),
    cooldownMin: Math.max(0, Math.min(1440, Math.round(input.cooldownMin ?? 15))),
    updatedByEmail: actor.email,
    updatedAt: new Date(),
  };

  let row: typeof telegramEventRules.$inferSelect;
  if (input.id) {
    const [updated] = await db
      .update(telegramEventRules)
      .set(values)
      .where(eq(telegramEventRules.id, input.id))
      .returning();
    if (!updated) return { ok: false, error: 'Rule not found.' };
    row = updated;
  } else {
    const [created] = await db.insert(telegramEventRules).values(values).returning();
    row = created;
  }

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: input.id ? 'event_rule_updated' : 'event_rule_created',
    entityType: 'event_rule',
    entityId: row.id,
    summary: `${input.id ? 'Updated' : 'Created'} automation rule "${row.name}" (${row.eventType} → ${row.actionType}).`,
  });

  return { ok: true, rule: mapEventRule(row) };
}

export async function deleteTelegramEventRule(
  id: number,
  actor: { id?: number; email: string }
): Promise<boolean> {
  await ensureTelegramDefaultsSeeded();
  const [deleted] = await db.delete(telegramEventRules).where(eq(telegramEventRules.id, id)).returning();
  if (!deleted) return false;
  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: 'event_rule_deleted',
    entityType: 'event_rule',
    entityId: id,
    summary: `Deleted automation rule "${deleted.name}".`,
  });
  return true;
}

// ── Drafts, Manual Composer & Mandatory Approval Queue ────────────────────────

export async function listTelegramDrafts(): Promise<TelegramDraftDto[]> {
  await ensureTelegramDefaultsSeeded();
  const rows = await db
    .select()
    .from(telegramMessageDrafts)
    .orderBy(desc(telegramMessageDrafts.updatedAt))
    .limit(100);
  return rows.map(mapDraft);
}

export async function listTelegramApprovalRequests(): Promise<TelegramApprovalRequestDto[]> {
  await ensureTelegramDefaultsSeeded();
  const reqs = await db
    .select()
    .from(telegramApprovalRequests)
    .orderBy(desc(telegramApprovalRequests.createdAt))
    .limit(120);
  if (reqs.length === 0) return [];
  const draftIds = Array.from(new Set(reqs.map((r) => r.draftId)));
  const drafts = await db
    .select()
    .from(telegramMessageDrafts)
    .where(inArray(telegramMessageDrafts.id, draftIds));
  const draftMap = new Map(drafts.map((d) => [d.id, mapDraft(d)]));

  return reqs.map((r) => ({
    id: r.id,
    draftId: r.draftId,
    headline: r.headline,
    category: r.category as TelegramCategory,
    sourceName: r.sourceName,
    sourceUrl: r.sourceUrl,
    status: r.status as TelegramApprovalRequestDto['status'],
    proposedDestinationIds: r.proposedDestinationIdsJson || [],
    proposedPublishAt: r.proposedPublishAt ? r.proposedPublishAt.toISOString() : null,
    requestedBy: r.requestedBy,
    decisionByEmail: r.decisionByEmail,
    decisionNote: r.decisionNote,
    decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    draft: draftMap.get(r.draftId) ?? null,
  }));
}

export async function createOrUpdateTelegramDraft(
  input: {
    id?: number;
    title: string;
    category: TelegramCategory;
    content: string;
    parseMode?: TelegramParseMode;
    inlineLinks?: Array<{ label: string; url: string }>;
    buttons?: TelegramInlineButton[];
    mediaUrl?: string;
    mediaType?: 'none' | 'photo' | 'document';
    destinationIds?: number[];
    sourceName?: string;
    sourceUrl?: string;
    sourcePublishedAt?: string | null;
    relevantAssets?: string[];
    aiSummary?: string;
    verificationStatus?: string;
    submitForApproval?: boolean;
    triggerSource?: string;
  },
  actor: { id?: number; email: string }
): Promise<{ ok: boolean; draft?: TelegramDraftDto; approvalRequestId?: number; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  const title = input.title.trim().slice(0, 180);
  const content = input.content.trim().slice(0, 3900);
  if (!title || !content) return { ok: false, error: 'Title and message content are required.' };

  const mediaUrl = (input.mediaUrl || '').trim();
  if (mediaUrl && !isSafeHttpUrl(mediaUrl)) {
    return { ok: false, error: 'Attachment URL must be a valid public http/https URL.' };
  }
  const sourceUrl = (input.sourceUrl || '').trim();
  if (sourceUrl && !isSafeHttpUrl(sourceUrl)) {
    return { ok: false, error: 'Source URL must be a valid public http/https URL.' };
  }
  const cleanButtons = sanitizeInlineButtons(input.buttons);
  const parseMode: TelegramParseMode = ['HTML', 'MarkdownV2', 'PLAIN'].includes(input.parseMode || '')
    ? (input.parseMode as TelegramParseMode)
    : 'HTML';

  const newHash = computeTelegramContentHash({
    title,
    category: input.category,
    content,
    parseMode,
    mediaUrl,
    buttons: cleanButtons,
    sourceUrl,
  });

  const cleanLinks = Array.isArray(input.inlineLinks)
    ? input.inlineLinks
        .filter((l) => l?.label && isSafeHttpUrl(l.url))
        .slice(0, 10)
    : [];

  let existing: typeof telegramMessageDrafts.$inferSelect | undefined;
  if (input.id) {
    const [found] = await db
      .select()
      .from(telegramMessageDrafts)
      .where(eq(telegramMessageDrafts.id, input.id))
      .limit(1);
    if (!found) return { ok: false, error: 'Draft not found.' };
    existing = found;
  }

  const materialChange = Boolean(existing && existing.contentHash && existing.contentHash !== newHash);
  const wasApproved = Boolean(existing && existing.status === 'APPROVED');
  const requiresFreshApproval = materialChange && wasApproved;

  let nextStatus: TelegramMessageStatus = existing?.status
    ? (existing.status as TelegramMessageStatus)
    : 'DRAFT';
  if (requiresFreshApproval || input.submitForApproval) {
    nextStatus = 'PENDING_APPROVAL';
  }

  const values = {
    title,
    category: input.category,
    content,
    parseMode,
    inlineLinksJson: cleanLinks,
    buttonsJson: cleanButtons,
    mediaUrl,
    mediaType: mediaUrl ? (input.mediaType === 'document' ? 'document' : 'photo') : 'none',
    destinationIdsJson: Array.isArray(input.destinationIds) ? input.destinationIds : [],
    sourceName: (input.sourceName || '').trim().slice(0, 120),
    sourceUrl,
    sourcePublishedAt: input.sourcePublishedAt ? new Date(input.sourcePublishedAt) : existing?.sourcePublishedAt ?? null,
    detectedAt: existing?.detectedAt ?? new Date(),
    relevantAssetsJson: (input.relevantAssets || []).map((s) => s.toUpperCase().trim()).filter(Boolean),
    aiSummary: (input.aiSummary || '').trim().slice(0, 1500),
    verificationStatus: (input.verificationStatus || existing?.verificationStatus || 'unverified').slice(0, 40),
    contentHash: newHash,
    status: nextStatus,
    requiresFreshApproval,
    approvedByEmail: requiresFreshApproval ? '' : existing?.approvedByEmail || '',
    approvedAt: requiresFreshApproval ? null : existing?.approvedAt ?? null,
    triggerSource: existing?.triggerSource || input.triggerSource || 'manual',
    updatedAt: new Date(),
  };

  let draftRow: typeof telegramMessageDrafts.$inferSelect;
  if (existing) {
    const [updated] = await db
      .update(telegramMessageDrafts)
      .set(values)
      .where(eq(telegramMessageDrafts.id, existing.id))
      .returning();
    draftRow = updated;
  } else {
    const [created] = await db
      .insert(telegramMessageDrafts)
      .values({ ...values, createdByEmail: actor.email })
      .returning();
    draftRow = created;
  }

  let approvalRequestId: number | undefined;
  if (requiresFreshApproval || input.submitForApproval) {
    // Supersede any old pending request for the same draft
    await db
      .update(telegramApprovalRequests)
      .set({ status: 'SUPERSEDED', updatedAt: new Date() })
      .where(
        and(
          eq(telegramApprovalRequests.draftId, draftRow.id),
          eq(telegramApprovalRequests.status, 'PENDING_APPROVAL')
        )
      );

    const [reqRow] = await db
      .insert(telegramApprovalRequests)
      .values({
        draftId: draftRow.id,
        headline: draftRow.title,
        category: draftRow.category,
        sourceName: draftRow.sourceName,
        sourceUrl: draftRow.sourceUrl,
        contentHashSnapshot: newHash,
        status: 'PENDING_APPROVAL',
        proposedDestinationIdsJson: draftRow.destinationIdsJson,
        requestedBy: actor.email,
      })
      .returning();
    approvalRequestId = reqRow.id;
  }

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: requiresFreshApproval
      ? 'draft_edited_approval_reset'
      : input.submitForApproval
        ? 'approval_requested'
        : existing
          ? 'draft_updated'
          : 'draft_created',
    entityType: 'draft',
    entityId: draftRow.id,
    summary: requiresFreshApproval
      ? `Edited approved draft "${draftRow.title}" — fresh approval required.`
      : input.submitForApproval
        ? `Submitted "${draftRow.title}" to Pending Approval queue.`
        : `${existing ? 'Updated' : 'Created'} draft "${draftRow.title}".`,
  });

  return { ok: true, draft: mapDraft(draftRow), approvalRequestId };
}

export async function decideTelegramApprovalRequest(
  params: {
    requestId: number;
    decision: 'approve_publish' | 'approve_schedule' | 'reject' | 'save_later';
    destinationIds?: number[];
    scheduledAtUtc?: string;
    displayTimezone?: string;
    repeatRule?: 'none' | 'daily' | 'weekly' | 'monthly';
    note?: string;
  },
  actor: { id?: number; email: string; role: string }
): Promise<{ ok: boolean; error?: string; queuedCount?: number; scheduledId?: number }> {
  await ensureTelegramDefaultsSeeded();
  const [reqRow] = await db
    .select()
    .from(telegramApprovalRequests)
    .where(eq(telegramApprovalRequests.id, params.requestId))
    .limit(1);
  if (!reqRow) return { ok: false, error: 'Approval request not found.' };

  const [draft] = await db
    .select()
    .from(telegramMessageDrafts)
    .where(eq(telegramMessageDrafts.id, reqRow.draftId))
    .limit(1);
  if (!draft) return { ok: false, error: 'Associated draft not found.' };

  // Enforce permission & single-owner approval mode
  const { permissions } = await getUserTelegramPermissions(actor);
  const isNews = ['breaking_news', 'macro_announcement', 'ai_summary', 'market_commentary'].includes(
    draft.category
  );
  if (isNews && !permissions.approve_news) {
    return { ok: false, error: 'You do not have permission to approve news or AI content (single-owner mode may be active).' };
  }
  if (!isNews && !permissions.approve_announcements) {
    return { ok: false, error: 'You do not have permission to approve announcements.' };
  }

  // Freshness check: block approving stale snapshot
  if (
    (params.decision === 'approve_publish' || params.decision === 'approve_schedule') &&
    reqRow.contentHashSnapshot &&
    draft.contentHash &&
    reqRow.contentHashSnapshot !== draft.contentHash
  ) {
    return {
      ok: false,
      error: 'Draft content changed after this approval request was created. Submit for fresh approval first.',
    };
  }

  const destIds =
    params.destinationIds && params.destinationIds.length > 0
      ? params.destinationIds
      : reqRow.proposedDestinationIdsJson.length > 0
        ? reqRow.proposedDestinationIdsJson
        : draft.destinationIdsJson;

  if (params.decision === 'reject') {
    await db
      .update(telegramApprovalRequests)
      .set({
        status: 'REJECTED',
        decisionByEmail: actor.email,
        decisionNote: (params.note || '').slice(0, 400),
        decidedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(telegramApprovalRequests.id, reqRow.id));

    await db
      .update(telegramMessageDrafts)
      .set({
        status: 'REJECTED',
        rejectedByEmail: actor.email,
        rejectedReason: (params.note || '').slice(0, 400),
        updatedAt: new Date(),
      })
      .where(eq(telegramMessageDrafts.id, draft.id));

    await recordTelegramAudit({
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'approval_rejected',
      entityType: 'approval_request',
      entityId: reqRow.id,
      summary: `Rejected "${draft.title}"${params.note ? ` — ${params.note}` : ''}.`,
    });
    return { ok: true };
  }

  if (params.decision === 'save_later') {
    await db
      .update(telegramApprovalRequests)
      .set({
        status: 'SAVED_LATER',
        decisionByEmail: actor.email,
        decisionNote: (params.note || '').slice(0, 400),
        updatedAt: new Date(),
      })
      .where(eq(telegramApprovalRequests.id, reqRow.id));

    await recordTelegramAudit({
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'approval_saved_later',
      entityType: 'approval_request',
      entityId: reqRow.id,
      summary: `Saved "${draft.title}" for later review.`,
    });
    return { ok: true };
  }

  if (destIds.length === 0) {
    return { ok: false, error: 'Select at least one Telegram destination before approving.' };
  }

  // Mark approved
  await db
    .update(telegramApprovalRequests)
    .set({
      status: 'APPROVED',
      decisionByEmail: actor.email,
      decisionNote: (params.note || '').slice(0, 400),
      proposedDestinationIdsJson: destIds,
      decidedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(telegramApprovalRequests.id, reqRow.id));

  await db
    .update(telegramMessageDrafts)
    .set({
      status: params.decision === 'approve_schedule' ? 'SCHEDULED' : 'APPROVED',
      requiresFreshApproval: false,
      destinationIdsJson: destIds,
      approvedByEmail: actor.email,
      approvedAt: new Date(),
      scheduledFor: params.scheduledAtUtc ? new Date(params.scheduledAtUtc) : null,
      updatedAt: new Date(),
    })
    .where(eq(telegramMessageDrafts.id, draft.id));

  if (params.decision === 'approve_schedule') {
    if (!params.scheduledAtUtc) {
      return { ok: false, error: 'Schedule date/time is required.' };
    }
    const sched = await createScheduledTelegramMessage(
      {
        draftId: draft.id,
        title: draft.title,
        category: draft.category as TelegramCategory,
        content: buildAttributedMessage(draft),
        parseMode: draft.parseMode as TelegramParseMode,
        destinationIds: destIds,
        mediaUrl: draft.mediaUrl,
        mediaType: draft.mediaType as 'none' | 'photo' | 'document',
        buttons: draft.buttonsJson || [],
        scheduledAtUtc: params.scheduledAtUtc,
        displayTimezone: params.displayTimezone || 'UTC',
        repeatRule: params.repeatRule || 'none',
      },
      actor
    );
    if (!sched.ok) return { ok: false, error: sched.error };
    await recordTelegramAudit({
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'approval_approved_scheduled',
      entityType: 'approval_request',
      entityId: reqRow.id,
      summary: `Approved & scheduled "${draft.title}" for ${params.scheduledAtUtc}.`,
    });
    return { ok: true, scheduledId: sched.message?.id };
  }

  // Approve & Publish -> enqueue for immediate delivery
  const queued = await enqueueApprovedMessage({
    draftId: draft.id,
    title: draft.title,
    category: draft.category as TelegramCategory,
    content: buildAttributedMessage(draft),
    parseMode: draft.parseMode as TelegramParseMode,
    destinationIds: destIds,
    mediaUrl: draft.mediaUrl,
    mediaType: draft.mediaType as 'none' | 'photo' | 'document',
    buttons: draft.buttonsJson || [],
    triggerSource: 'admin_approved',
    actorEmail: actor.email,
    sourceEventRef: `approval:${reqRow.id}`,
    baseIdempotencyKey: `approval:${reqRow.id}:${draft.contentHash.slice(0, 12)}`,
  });

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: 'approval_approved_published',
    entityType: 'approval_request',
    entityId: reqRow.id,
    summary: `Approved & queued "${draft.title}" to ${queued.queuedCount} destination(s).`,
  });

  // Trigger queue dispatch asynchronously
  processTelegramQueue().catch(() => {});
  return { ok: true, queuedCount: queued.queuedCount };
}

function buildAttributedMessage(draft: typeof telegramMessageDrafts.$inferSelect): string {
  let text = draft.content;
  if (draft.sourceUrl && !text.includes(draft.sourceUrl)) {
    const label = draft.sourceName ? `${draft.sourceName}: ` : 'Source: ';
    text = `${text}\n\n${label}${draft.sourceUrl}`;
  }
  const finalText =
    draft.triggerSource === 'manual_composer' ? text : sanitizeNonManualTelegramText(text);
  return finalText.slice(0, 3950);
}

// ── Direct Publish from Manual Composer (strictly approved/admin action) ─────

export async function publishComposerMessageNow(
  input: {
    draftId?: number;
    title: string;
    category: TelegramCategory;
    content: string;
    parseMode: TelegramParseMode;
    destinationIds: number[];
    mediaUrl?: string;
    mediaType?: 'none' | 'photo' | 'document';
    buttons?: TelegramInlineButton[];
    sourceUrl?: string;
    sourceName?: string;
  },
  actor: { id?: number; email: string; role: string }
): Promise<{ ok: boolean; queuedCount?: number; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  const { permissions } = await getUserTelegramPermissions(actor);
  if (!permissions.publish_manual) {
    return { ok: false, error: 'You do not have permission to publish manual messages.' };
  }
  if (!input.destinationIds || input.destinationIds.length === 0) {
    return { ok: false, error: 'Select at least one Telegram destination.' };
  }
  if (!input.content.trim()) {
    return { ok: false, error: 'Message content cannot be empty.' };
  }
  if (input.mediaUrl && !isSafeHttpUrl(input.mediaUrl)) {
    return { ok: false, error: 'Attachment URL must be a valid public http/https URL.' };
  }

  // Record as an approved draft first for full traceability
  const saved = await createOrUpdateTelegramDraft(
    {
      id: input.draftId,
      title: input.title || 'Manual Telegram Broadcast',
      category: input.category,
      content: input.content,
      parseMode: input.parseMode,
      buttons: input.buttons,
      mediaUrl: input.mediaUrl,
      mediaType: input.mediaType,
      destinationIds: input.destinationIds,
      sourceName: input.sourceName,
      sourceUrl: input.sourceUrl,
      triggerSource: 'manual_composer',
    },
    actor
  );
  if (!saved.ok || !saved.draft) return { ok: false, error: saved.error };

  const [settings] = await db
    .select()
    .from(telegramAutomationSettings)
    .where(eq(telegramAutomationSettings.settingsKey, 'primary'))
    .limit(1);
  if (settings?.emergencyStop) {
    return { ok: false, error: 'Global EMERGENCY STOP is active. Clear it before publishing.' };
  }

  await db
    .update(telegramMessageDrafts)
    .set({
      status: 'APPROVED',
      approvedByEmail: actor.email,
      approvedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(telegramMessageDrafts.id, saved.draft.id));

  const bodyWithSource =
    input.sourceUrl && !input.content.includes(input.sourceUrl)
      ? `${input.content}\n\n${input.sourceName ? `${input.sourceName}: ` : 'Source: '}${input.sourceUrl}`
      : input.content;

  const queued = await enqueueApprovedMessage({
    draftId: saved.draft.id,
    title: saved.draft.title,
    category: input.category,
    content: bodyWithSource.slice(0, 3950),
    parseMode: input.parseMode,
    destinationIds: input.destinationIds,
    mediaUrl: input.mediaUrl || '',
    mediaType: input.mediaType || 'none',
    buttons: sanitizeInlineButtons(input.buttons),
    triggerSource: 'manual_composer',
    actorEmail: actor.email,
    sourceEventRef: `draft:${saved.draft.id}`,
    baseIdempotencyKey: `manual:${saved.draft.id}:${Date.now()}`,
  });

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: 'manual_message_published',
    entityType: 'draft',
    entityId: saved.draft.id,
    summary: `Published manual message "${saved.draft.title}" to ${queued.queuedCount} destination(s).`,
  });

  processTelegramQueue().catch(() => {});
  return { ok: true, queuedCount: queued.queuedCount };
}

// ── Scheduled Messages ────────────────────────────────────────────────────────

export async function listScheduledTelegramMessages(): Promise<TelegramScheduledMessageDto[]> {
  await ensureTelegramDefaultsSeeded();
  const rows = await db
    .select()
    .from(telegramScheduledMessages)
    .orderBy(desc(telegramScheduledMessages.scheduledAtUtc))
    .limit(120);
  return rows.map(mapScheduled);
}

export async function createScheduledTelegramMessage(
  input: {
    draftId?: number | null;
    title: string;
    category: TelegramCategory;
    content: string;
    parseMode?: TelegramParseMode;
    destinationIds: number[];
    mediaUrl?: string;
    mediaType?: 'none' | 'photo' | 'document';
    buttons?: TelegramInlineButton[];
    scheduledAtUtc: string;
    displayTimezone?: string;
    repeatRule?: 'none' | 'daily' | 'weekly' | 'monthly';
  },
  actor: { id?: number; email: string }
): Promise<{ ok: boolean; message?: TelegramScheduledMessageDto; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  const when = new Date(input.scheduledAtUtc);
  if (Number.isNaN(when.getTime())) {
    return { ok: false, error: 'Invalid schedule date/time.' };
  }
  if (!input.title.trim() || !input.content.trim()) {
    return { ok: false, error: 'Title and message content are required.' };
  }
  if (!input.destinationIds || input.destinationIds.length === 0) {
    return { ok: false, error: 'Select at least one Telegram destination.' };
  }
  if (input.mediaUrl && !isSafeHttpUrl(input.mediaUrl)) {
    return { ok: false, error: 'Media URL must be a valid public http/https URL.' };
  }

  const repeatRule = ['none', 'daily', 'weekly', 'monthly'].includes(input.repeatRule || '')
    ? (input.repeatRule as 'none' | 'daily' | 'weekly' | 'monthly')
    : 'none';

  const idempotencyKey = `sched:${crypto
    .createHash('sha256')
    .update(`${input.title.trim()}|${input.content.trim()}|${when.toISOString()}|${[...input.destinationIds].sort().join(',')}`)
    .digest('hex')
    .slice(0, 24)}`;

  const [existingDup] = await db
    .select()
    .from(telegramScheduledMessages)
    .where(eq(telegramScheduledMessages.idempotencyKey, idempotencyKey))
    .limit(1);
  if (existingDup) {
    return { ok: false, error: 'An identical message is already scheduled for that exact time and destination(s).' };
  }

  const [created] = await db
    .insert(telegramScheduledMessages)
    .values({
      draftId: input.draftId ?? null,
      title: input.title.trim().slice(0, 180),
      category: input.category,
      content: input.content.trim().slice(0, 3900),
      parseMode: input.parseMode || 'HTML',
      destinationIdsJson: input.destinationIds,
      mediaUrl: (input.mediaUrl || '').trim(),
      mediaType: input.mediaUrl ? (input.mediaType === 'document' ? 'document' : 'photo') : 'none',
      buttonsJson: sanitizeInlineButtons(input.buttons),
      scheduledAtUtc: when,
      displayTimezone: input.displayTimezone || 'UTC',
      repeatRule,
      status: 'SCHEDULED',
      nextRunAt: when,
      idempotencyKey,
      createdByEmail: actor.email,
    })
    .returning();

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: 'scheduled_message_created',
    entityType: 'scheduled_message',
    entityId: created.id,
    summary: `Scheduled "${created.title}" for ${when.toISOString()} (${repeatRule}).`,
  });

  return { ok: true, message: mapScheduled(created) };
}

export async function updateScheduledTelegramMessageStatus(
  id: number,
  action: 'pause' | 'resume' | 'cancel',
  actor: { id?: number; email: string }
): Promise<{ ok: boolean; message?: TelegramScheduledMessageDto; error?: string }> {
  await ensureTelegramDefaultsSeeded();
  const nextStatus = action === 'pause' ? 'PAUSED' : action === 'resume' ? 'SCHEDULED' : 'CANCELLED';
  const [updated] = await db
    .update(telegramScheduledMessages)
    .set({ status: nextStatus, updatedAt: new Date() })
    .where(eq(telegramScheduledMessages.id, id))
    .returning();
  if (!updated) return { ok: false, error: 'Scheduled message not found.' };

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: `scheduled_message_${action}`,
    entityType: 'scheduled_message',
    entityId: id,
    summary: `Marked scheduled message "${updated.title}" as ${nextStatus}.`,
  });
  return { ok: true, message: mapScheduled(updated) };
}

// ── Catalyst News Draft Sync (strictly into PENDING_APPROVAL!) ──────────────

export async function syncMacroCatalystsToPendingApproval(actor: {
  id?: number;
  email: string;
}): Promise<{ created: number; skipped: number }> {
  await ensureTelegramDefaultsSeeded();
  const { events } = getUpcomingMacroAndCryptoCatalysts();
  const upcoming = events.filter((e) => e.hoursUntil >= -2 && e.hoursUntil <= 168).slice(0, 8);
  let created = 0;
  let skipped = 0;

  for (const ev of upcoming) {
    const existing = await db
      .select({ id: telegramMessageDrafts.id })
      .from(telegramMessageDrafts)
      .where(
        and(
          eq(telegramMessageDrafts.title, ev.title),
          eq(telegramMessageDrafts.category, 'macro_announcement')
        )
      )
      .limit(1);
    if (existing.length > 0) {
      skipped++;
      continue;
    }

    const res = await createOrUpdateTelegramDraft(
      {
        title: ev.title,
        category: 'macro_announcement',
        content: `${ev.title}\n\n${ev.summary}\n\nScheduled Window: ${ev.timestampIso}\nImpact: ${ev.impact.toUpperCase()}`,
        parseMode: 'HTML',
        sourceName: 'Official Macro Calendar',
        sourceUrl: '',
        sourcePublishedAt: ev.timestampIso,
        relevantAssets: ev.assetScope === 'ALL' ? ['BTC', 'ETH', 'SPY'] : [ev.assetScope],
        aiSummary: ev.summary,
        verificationStatus: 'official_calendar',
        submitForApproval: true,
        triggerSource: 'macro_catalyst_sync',
      },
      actor
    );
    if (res.ok) created++;
  }

  return { created, skipped };
}

// ── Queue Enqueue & Worker Engine ─────────────────────────────────────────────

async function enqueueApprovedMessage(params: {
  draftId?: number | null;
  scheduledId?: number | null;
  title: string;
  category: TelegramCategory;
  content: string;
  parseMode: TelegramParseMode;
  destinationIds: number[];
  mediaUrl?: string;
  mediaType?: 'none' | 'photo' | 'document';
  buttons?: TelegramInlineButton[];
  triggerSource: string;
  actorEmail: string;
  sourceEventType?: string;
  sourceEventRef: string;
  symbol?: string;
  baseIdempotencyKey: string;
}): Promise<{ queuedCount: number }> {
  if (params.destinationIds.length === 0) return { queuedCount: 0 };
  const destRows = await db
    .select()
    .from(telegramDestinations)
    .where(inArray(telegramDestinations.id, params.destinationIds));
  const [settings] = await db
    .select()
    .from(telegramAutomationSettings)
    .where(eq(telegramAutomationSettings.settingsKey, 'primary'))
    .limit(1);
  const maxAttempts = settings?.maxRetryAttempts ?? 4;

  let queuedCount = 0;
  for (const dest of destRows) {
    if (!dest.enabled) continue;
    const idem = `${params.baseIdempotencyKey}:d${dest.id}`;
    const inserted = await db
      .insert(telegramMessageQueue)
      .values({
        idempotencyKey: idem,
        sourceEventType: params.sourceEventType || 'MANUAL',
        sourceEventRef: params.sourceEventRef,
        draftId: params.draftId ?? null,
        scheduledId: params.scheduledId ?? null,
        destinationId: dest.id,
        chatIdSnapshot: dest.chatId,
        symbol: (params.symbol || '').toUpperCase(),
        category: params.category,
        parseMode: params.parseMode,
        textBody: (params.triggerSource === 'manual_composer'
          ? params.content
          : sanitizeNonManualTelegramText(params.content)
        ).slice(0, 3950),
        mediaUrl: params.mediaUrl || '',
        mediaType: params.mediaType || 'none',
        buttonsJson: params.buttons || [],
        triggerSource: params.triggerSource,
        actorEmail: params.actorEmail,
        status: 'QUEUED',
        attempts: 0,
        maxAttempts,
        nextAttemptAt: new Date(),
      })
      .onConflictDoNothing({ target: telegramMessageQueue.idempotencyKey })
      .returning({ id: telegramMessageQueue.id });
    if (inserted.length > 0) queuedCount++;
  }
  return { queuedCount };
}

export async function processTelegramQueue(): Promise<{ processed: number; sent: number; failed: number }> {
  if (queueBusy) return { processed: 0, sent: 0, failed: 0 };
  queueBusy = true;
  let processed = 0;
  let sent = 0;
  let failed = 0;

  try {
    await ensureTelegramDefaultsSeeded();
    const [settings] = await db
      .select()
      .from(telegramAutomationSettings)
      .where(eq(telegramAutomationSettings.settingsKey, 'primary'))
      .limit(1);
    const plat = await getPlatformSettings().catch(() => null);
    if (plat?.signalsKillSwitch || plat?.siteClosed) return { processed: 0, sent: 0, failed: 0 };
    if (settings?.emergencyStop) return { processed: 0, sent: 0, failed: 0 };

    const [cfg] = await db
      .select()
      .from(telegramBotConfig)
      .where(eq(telegramBotConfig.configKey, 'primary'))
      .limit(1);
    const rateLimitPerMin = cfg?.rateLimitPerMinute ?? 25;

    const now = new Date();
    // Recover any queue items stranded in SENDING if the server restarted/slept mid-request
    const staleSendingBefore = new Date(now.getTime() - 2 * 60_000);
    await db
      .update(telegramMessageQueue)
      .set({
        status: sql`CASE WHEN ${telegramMessageQueue.attempts} < ${telegramMessageQueue.maxAttempts} THEN 'QUEUED' ELSE 'FAILED' END`,
        lastError: 'Recovered after interrupted send attempt.',
        nextAttemptAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(telegramMessageQueue.status, 'SENDING'),
          lte(telegramMessageQueue.updatedAt, staleSendingBefore)
        )
      );

    const dueRows = await db
      .select()
      .from(telegramMessageQueue)
      .where(and(eq(telegramMessageQueue.status, 'QUEUED'), lte(telegramMessageQueue.nextAttemptAt, now)))
      .orderBy(telegramMessageQueue.createdAt)
      .limit(12);

    if (dueRows.length === 0) return { processed: 0, sent: 0, failed: 0 };
    const resolved = await resolveBotTokenInternal();
    if (!resolved.token) return { processed: 0, sent: 0, failed: 0 };

    for (const item of dueRows) {
      // In-memory sliding-window rate limiter
      const cutoff = Date.now() - 60_000;
      while (sendTimestamps.length > 0 && sendTimestamps[0] < cutoff) {
        sendTimestamps.shift();
      }
      if (sendTimestamps.length >= rateLimitPerMin) {
        break;
      }

      // If automated item and automation was paused, defer without deleting
      if (
        !settings?.automationEnabled &&
        !['manual_composer', 'admin_approved', 'scheduled'].includes(item.triggerSource)
      ) {
        continue;
      }

      const isNewSignal = item.sourceEventType === 'NEW_SIGNAL';
      const isOutcomeReply = isTradeOutcomeReplyEvent(item.sourceEventType);
      // Only attach chart PNG on NEW_SIGNAL — never on TP/SL/outcome replies
      const chartSpec =
        isNewSignal && item.mediaType === 'chart' ? parseTelegramChartSpec(item.mediaUrl) : null;

      // Enforce Admin Panel short-signal switch before dispatching queued automated signals
      if (
        !['manual_composer', 'admin_approved'].includes(item.triggerSource) &&
        isShortSignalQueueItem(item, chartSpec) &&
        !(await isShortSignalsGloballyEnabled())
      ) {
        await db
          .update(telegramMessageQueue)
          .set({
            status: 'CANCELLED',
            lastError: 'Cancelled: Short signals are closed in the Admin Panel.',
            updatedAt: new Date(),
          })
          .where(eq(telegramMessageQueue.id, item.id));
        continue;
      }

      // Enforce per-market signal toggle (Crypto / Alpha / Stock) before dispatching queued automated signals
      if (!['manual_composer', 'admin_approved', 'scheduled'].includes(item.triggerSource)) {
        const qEventMap = { ...DEFAULT_EVENT_ENABLED_MAP, ...(settings?.eventEnabledMapJson || {}) };
        const qMarket = detectSignalAssetClass({
          triggerSource: item.triggerSource,
          exchange: chartSpec?.exchange,
          pair: chartSpec?.pair,
          textBody: item.textBody,
        });
        if (!isMarketClassEnabled(qEventMap, qMarket)) {
          await db
            .update(telegramMessageQueue)
            .set({
              status: 'CANCELLED',
              lastError: `Cancelled: ${TELEGRAM_MARKET_LABELS[qMarket]} signals are turned off in Telegram Control Center.`,
              updatedAt: new Date(),
            })
            .where(eq(telegramMessageQueue.id, item.id));
          continue;
        }
      }

      const isManualOrScheduled = ['manual_composer', 'admin_approved', 'scheduled'].includes(item.triggerSource);
      const replyToMessageId = isOutcomeReply
        ? await findOriginalSignalTelegramMessageId({
            chatIdSnapshot: item.chatIdSnapshot,
            symbol: item.symbol,
            sourceEventRef: item.sourceEventRef,
            textBody: item.textBody,
          })
        : null;

      // Never send automated TP/SL/outcome messages for signals that were never sent to this destination
      if (!isManualOrScheduled && isOutcomeReply && !replyToMessageId) {
        console.warn(
          `[Telegram Queue] Cancelled ${item.sourceEventType} ${item.symbol} (ref=${item.sourceEventRef}) chat=${item.chatIdSnapshot}: original NEW_SIGNAL not found as SENT.`
        );
        await db
          .update(telegramMessageQueue)
          .set({
            status: 'CANCELLED',
            lastError: 'Cancelled: Original NEW_SIGNAL was never sent to this destination.',
            updatedAt: new Date(),
          })
          .where(eq(telegramMessageQueue.id, item.id));
        continue;
      }

      // Never send an SL message if TP1/TP2/TP3 already hit for this signal in this destination
      if (
        !isManualOrScheduled &&
        item.sourceEventType.startsWith('SL_') &&
        (await hasTpAlreadyHitForSignal({
          chatIdSnapshot: item.chatIdSnapshot,
          symbol: item.symbol,
          sourceEventRef: item.sourceEventRef,
        }))
      ) {
        await db
          .update(telegramMessageQueue)
          .set({
            status: 'CANCELLED',
            lastError: 'Cancelled: Stop-loss suppressed because TP1/TP2/TP3 was already hit for this signal.',
            updatedAt: new Date(),
          })
          .where(eq(telegramMessageQueue.id, item.id));
        continue;
      }

      const replyParams = replyToMessageId
        ? {
            reply_parameters: {
              message_id: replyToMessageId,
              allow_sending_without_reply: true,
            },
          }
        : {};

      processed++;
      const attemptNum = item.attempts + 1;
      await db
        .update(telegramMessageQueue)
        .set({ status: 'SENDING', attempts: attemptNum, updatedAt: new Date() })
        .where(eq(telegramMessageQueue.id, item.id));

      const started = Date.now();
      const buttons = (item.buttonsJson || []).filter((b) => b?.text && isSafeHttpUrl(b.url));
      const replyMarkup =
        buttons.length > 0
          ? { inline_keyboard: buttons.map((b) => [{ text: b.text, url: b.url }]) }
          : undefined;
      const parseModeParam =
        item.parseMode === 'HTML' || item.parseMode === 'MarkdownV2' ? item.parseMode : undefined;

      const outboundText =
        item.triggerSource === 'manual_composer'
          ? item.textBody
          : sanitizeNonManualTelegramText(item.textBody);

      let res: { ok: boolean; status: number; result?: { message_id?: number }; error?: string; retryAfterSec?: number };
      if (chartSpec) {
        let chartBuffer: Buffer | null = null;
        try {
          chartBuffer = await renderTelegramSignalChartPng(chartSpec);
        } catch (chartErr) {
          console.warn(
            '[Telegram Chart] render failed, falling back to text:',
            chartErr instanceof Error ? chartErr.message : String(chartErr)
          );
        }
        if (chartBuffer && chartBuffer.length > 0) {
          res = await callTelegramBotApiMultipart<{ message_id?: number }>(resolved.token, 'sendPhoto', {
            chat_id: item.chatIdSnapshot,
            fileBuffer: chartBuffer,
            filename: `${chartSpec.symbol.toLowerCase()}_${String(chartSpec.eventType).toLowerCase()}.png`,
            mimeType: 'image/png',
            caption: outboundText.slice(0, 1020),
            ...(parseModeParam ? { parse_mode: parseModeParam } : {}),
            ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
          });
          // Graceful fallback to text message if photo upload fails (except 429 rate limit)
          if (!res.ok && res.status !== 429) {
            console.warn('[Telegram Chart] sendPhoto failed, falling back to sendMessage:', res.error);
            res = await callTelegramBotApi<{ message_id?: number }>(resolved.token, 'sendMessage', {
              chat_id: item.chatIdSnapshot,
              text: outboundText.slice(0, 3950),
              disable_web_page_preview: true,
              ...(parseModeParam ? { parse_mode: parseModeParam } : {}),
              ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
            });
          }
        } else {
          res = await callTelegramBotApi<{ message_id?: number }>(resolved.token, 'sendMessage', {
            chat_id: item.chatIdSnapshot,
            text: outboundText.slice(0, 3950),
            disable_web_page_preview: true,
            ...(parseModeParam ? { parse_mode: parseModeParam } : {}),
            ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
          });
        }
      } else if (!isOutcomeReply && item.mediaUrl && isSafeHttpUrl(item.mediaUrl) && item.mediaType === 'photo') {
        res = await callTelegramBotApi<{ message_id?: number }>(resolved.token, 'sendPhoto', {
          chat_id: item.chatIdSnapshot,
          photo: item.mediaUrl,
          caption: outboundText.slice(0, 1020),
          ...(parseModeParam ? { parse_mode: parseModeParam } : {}),
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        });
      } else if (!isOutcomeReply && item.mediaUrl && isSafeHttpUrl(item.mediaUrl) && item.mediaType === 'document') {
        res = await callTelegramBotApi<{ message_id?: number }>(resolved.token, 'sendDocument', {
          chat_id: item.chatIdSnapshot,
          document: item.mediaUrl,
          caption: outboundText.slice(0, 1020),
          ...(parseModeParam ? { parse_mode: parseModeParam } : {}),
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        });
      } else {
        res = await callTelegramBotApi<{ message_id?: number }>(resolved.token, 'sendMessage', {
          chat_id: item.chatIdSnapshot,
          text: outboundText.slice(0, 3950),
          disable_web_page_preview: true,
          ...(parseModeParam ? { parse_mode: parseModeParam } : {}),
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
          ...replyParams,
        });
        // If Telegram rejected the reply reference (e.g. original message deleted), resend cleanly without reply
        if (!res.ok && replyToMessageId && /replied not found|reply.*not found/i.test(res.error || '')) {
          res = await callTelegramBotApi<{ message_id?: number }>(resolved.token, 'sendMessage', {
            chat_id: item.chatIdSnapshot,
            text: outboundText.slice(0, 3950),
            disable_web_page_preview: true,
            ...(parseModeParam ? { parse_mode: parseModeParam } : {}),
            ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
          });
        }
      }

      const latencyMs = Date.now() - started;
      sendTimestamps.push(Date.now());

      const destName = item.destinationId
        ? (
            await db
              .select({ name: telegramDestinations.name })
              .from(telegramDestinations)
              .where(eq(telegramDestinations.id, item.destinationId))
              .limit(1)
          )[0]?.name || item.chatIdSnapshot
        : item.chatIdSnapshot;

      if (res.ok) {
        sent++;
        const msgId = res.result?.message_id ? String(res.result.message_id) : '';
        await db
          .update(telegramMessageQueue)
          .set({ status: 'SENT', telegramMessageId: msgId, lastError: '', sentAt: new Date(), updatedAt: new Date() })
          .where(eq(telegramMessageQueue.id, item.id));

        if (item.destinationId) {
          await db
            .update(telegramDestinations)
            .set({ lastSuccessAt: new Date(), connectionHealth: 'healthy', lastError: '', updatedAt: new Date() })
            .where(eq(telegramDestinations.id, item.destinationId));
        }

        if (item.draftId) {
          await db
            .update(telegramMessageDrafts)
            .set({ status: 'SENT', updatedAt: new Date() })
            .where(eq(telegramMessageDrafts.id, item.draftId));
        }

        await db.insert(telegramDeliveryLogs).values({
          queueId: item.id,
          idempotencyKey: item.idempotencyKey,
          destinationId: item.destinationId ?? null,
          destinationName: destName,
          chatId: item.chatIdSnapshot,
          symbol: item.symbol,
          eventType: item.sourceEventType,
          category: item.category,
          messageType: item.triggerSource === 'manual_composer' ? 'manual' : 'automated',
          status: 'SENT',
          httpStatus: res.status || 200,
          telegramMessageId: msgId,
          latencyMs,
          triggerSource: item.triggerSource,
          actorEmail: item.actorEmail,
          errorMessage: '',
          sourceEventRef: item.sourceEventRef,
        });
      } else {
        const shouldRetry = attemptNum < item.maxAttempts && (res.status === 429 || res.status >= 500 || res.status === 0);
        const backoffMs = computeRetryBackoffMs(attemptNum, settings?.retryBaseBackoffSec ?? 20, res.retryAfterSec);

        await db
          .update(telegramMessageQueue)
          .set({
            status: shouldRetry ? 'QUEUED' : 'FAILED',
            lastError: res.error || 'Delivery failed',
            nextAttemptAt: new Date(Date.now() + backoffMs),
            updatedAt: new Date(),
          })
          .where(eq(telegramMessageQueue.id, item.id));

        if (!shouldRetry) failed++;
        if (item.destinationId) {
          await db
            .update(telegramDestinations)
            .set({ lastError: res.error || 'Delivery failed', connectionHealth: 'error', updatedAt: new Date() })
            .where(eq(telegramDestinations.id, item.destinationId));
        }

        await db.insert(telegramDeliveryLogs).values({
          queueId: item.id,
          idempotencyKey: item.idempotencyKey,
          destinationId: item.destinationId ?? null,
          destinationName: destName,
          chatId: item.chatIdSnapshot,
          symbol: item.symbol,
          eventType: item.sourceEventType,
          category: item.category,
          messageType: item.triggerSource === 'manual_composer' ? 'manual' : 'automated',
          status: res.status === 429 ? 'RATE_LIMITED' : 'FAILED',
          httpStatus: res.status || null,
          telegramMessageId: '',
          latencyMs,
          triggerSource: item.triggerSource,
          actorEmail: item.actorEmail,
          errorMessage: res.error || 'Delivery failed',
          sourceEventRef: item.sourceEventRef,
        });
      }
    }
  } catch (err) {
    console.warn('[Telegram Queue] worker error:', err instanceof Error ? err.message : String(err));
  } finally {
    queueBusy = false;
  }

  return { processed, sent, failed };
}

export async function processScheduledTelegramMessages(): Promise<{ dispatched: number }> {
  if (scheduleBusy) return { dispatched: 0 };
  scheduleBusy = true;
  let dispatched = 0;

  try {
    await ensureTelegramDefaultsSeeded();
    const [settings] = await db
      .select()
      .from(telegramAutomationSettings)
      .where(eq(telegramAutomationSettings.settingsKey, 'primary'))
      .limit(1);
    const plat = await getPlatformSettings().catch(() => null);
    if (plat?.signalsKillSwitch || plat?.siteClosed) return { dispatched: 0 };
    if (settings?.emergencyStop) return { dispatched: 0 };

    const now = new Date();
    const due = await db
      .select()
      .from(telegramScheduledMessages)
      .where(and(eq(telegramScheduledMessages.status, 'SCHEDULED'), lte(telegramScheduledMessages.scheduledAtUtc, now)))
      .limit(10);

    for (const msg of due) {
      const runSlot = msg.scheduledAtUtc.toISOString();
      await enqueueApprovedMessage({
        draftId: msg.draftId,
        scheduledId: msg.id,
        title: msg.title,
        category: msg.category as TelegramCategory,
        content: msg.content,
        parseMode: msg.parseMode as TelegramParseMode,
        destinationIds: msg.destinationIdsJson || [],
        mediaUrl: msg.mediaUrl,
        mediaType: msg.mediaType as 'none' | 'photo' | 'document',
        buttons: msg.buttonsJson || [],
        triggerSource: 'scheduled',
        actorEmail: msg.createdByEmail || 'scheduler',
        sourceEventRef: `scheduled:${msg.id}:${runSlot}`,
        baseIdempotencyKey: `sched_run:${msg.id}:${runSlot}`,
      });

      const nextRun = computeNextScheduledRun(
        msg.scheduledAtUtc,
        (msg.repeatRule as 'none' | 'daily' | 'weekly' | 'monthly') || 'none'
      );

      await db
        .update(telegramScheduledMessages)
        .set({
          lastRunAt: now,
          nextRunAt: nextRun,
          scheduledAtUtc: nextRun ?? msg.scheduledAtUtc,
          status: nextRun ? 'SCHEDULED' : 'SENT',
          updatedAt: new Date(),
        })
        .where(eq(telegramScheduledMessages.id, msg.id));

      dispatched++;
    }

    if (dispatched > 0) {
      processTelegramQueue().catch(() => {});
    }
  } catch (err) {
    console.warn('[Telegram Scheduler] worker error:', err instanceof Error ? err.message : String(err));
  } finally {
    scheduleBusy = false;
  }

  return { dispatched };
}

export function startTelegramWorkers(): void {
  if (queueWorkerTimer) return;
  ensureTelegramDefaultsSeeded().catch((err) => {
    console.warn('[Telegram] initial seed failed:', err instanceof Error ? err.message : String(err));
  });
  // Immediate catch-up sweep on boot so pending signals/schedules don't wait for the first interval
  const bootTimer = setTimeout(() => {
    processScheduledTelegramMessages().catch(() => {});
    processTelegramQueue().catch(() => {});
  }, 2_500);
  if (typeof bootTimer.unref === 'function') bootTimer.unref();

  queueWorkerTimer = setInterval(() => {
    processScheduledTelegramMessages().catch(() => {});
    processAutomatedTelegramPeriodReports().catch(() => {});
    processTelegramQueue().catch(() => {});
  }, 15_000);
}

// ── Verified Trade Event Consumer (non-blocking hook for Qubrix engines) ──────

export interface VerifiedTradeEventInput {
  eventType: TelegramEventType;
  eventRef: string;
  symbol: string;
  pair: string;
  assetClass?: string;
  exchange?: string;
  marketType?: 'Spot' | 'Futures';
  direction?: 'LONG' | 'SHORT';
  entryPrice?: number | null;
  currentPrice?: number | null;
  exitPrice?: number | null;
  stopLoss?: number | null;
  tp1?: number | null;
  tp2?: number | null;
  tp3?: number | null;
  riskReward?: string | number | null;
  timeframe?: string;
  confidence?: number | null;
  signalId?: string;
  statusLabel?: string;
  headline?: string;
  summary?: string;
  triggerSource?: string;
  eventTimeIso?: string;
}

function fmtPrice(val?: number | null): string {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return '';
  if (val >= 1000) return `$${val.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (val >= 1) return `$${val.toFixed(4).replace(/\.?0+$/, '')}`;
  // Expand tiny numbers to exact decimal form (never emit scientific notation like 1.000e-12)
  const exp = Math.floor(Math.log10(val));
  const decimals = Math.min(20, Math.max(4, Math.abs(exp) + 5));
  return `$${val.toFixed(decimals).replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1')}`;
}

function computeDirectionalPct(
  entryPrice?: number | null,
  targetPrice?: number | null,
  direction?: 'LONG' | 'SHORT'
): number | null {
  if (
    typeof entryPrice !== 'number' ||
    !Number.isFinite(entryPrice) ||
    entryPrice <= 0 ||
    typeof targetPrice !== 'number' ||
    !Number.isFinite(targetPrice) ||
    targetPrice <= 0
  ) {
    return null;
  }
  const pct =
    direction === 'SHORT'
      ? ((entryPrice - targetPrice) / entryPrice) * 100
      : ((targetPrice - entryPrice) / entryPrice) * 100;
  return Number.isFinite(pct) ? pct : null;
}

function fmtPct(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return '';
  const sign = pct > 0 ? '+' : '';
  const abs = Math.abs(pct);
  const decimals = abs >= 10 ? 2 : abs >= 0.01 ? 2 : 4;
  return `${sign}${pct.toFixed(decimals)}%`;
}

function fmtPctTag(pct: number | null): string {
  const s = fmtPct(pct);
  return s ? ` (${s})` : '';
}

export function emitVerifiedTradeEvent(event: VerifiedTradeEventInput): void {
  // Strictly non-blocking: never throw, never delay caller (trading engine)
  void dispatchVerifiedTradeEventAsync(event).catch((err) => {
    console.warn(
      `[Telegram Event] ${event.eventType} ${event.symbol} dispatch failed:`,
      err instanceof Error ? err.message : String(err)
    );
  });
}

async function dispatchVerifiedTradeEventAsync(event: VerifiedTradeEventInput): Promise<void> {
  await ensureTelegramDefaultsSeeded();
  const [settings] = await db
    .select()
    .from(telegramAutomationSettings)
    .where(eq(telegramAutomationSettings.settingsKey, 'primary'))
    .limit(1);
  const plat = await getPlatformSettings().catch(() => null);
  if (plat?.signalsKillSwitch || plat?.siteClosed) {
    return;
  }
  const isOutcomeEvent = isTradeOutcomeReplyEvent(event.eventType);

  // Never dispatch trades or TP/SL alerts whose TP1 profit is <= 0.20% (exchange-fee floor)
  if (
    event.eventType === 'NEW_SIGNAL' ||
    event.eventType === 'TP1_HIT' ||
    event.eventType === 'TP2_HIT' ||
    event.eventType === 'TP3_HIT' ||
    event.eventType.startsWith('SL_')
  ) {
    if (
      event.entryPrice &&
      event.entryPrice > 0 &&
      event.tp1 &&
      event.tp1 > 0 &&
      !meetsMinProfitThreshold({
        entryPrice: event.entryPrice,
        tp1: event.tp1,
        direction: event.direction,
      })
    ) {
      console.warn(
        `[Telegram Event] Skipped ${event.eventType} ${event.symbol} (ref=${event.eventRef}): projected TP1 profit is <= ${MIN_TRADE_PROFIT_PCT.toFixed(2)}% exchange-fee floor.`
      );
      return;
    }
    if (event.eventType === 'TP1_HIT' && event.entryPrice && event.entryPrice > 0) {
      const hitPx = event.exitPrice ?? event.currentPrice ?? event.tp1;
      if (
        hitPx &&
        hitPx > 0 &&
        !meetsMinProfitThreshold({
          entryPrice: event.entryPrice,
          tp1: hitPx,
          direction: event.direction,
        })
      ) {
        console.warn(
          `[Telegram Event] Skipped TP1_HIT ${event.symbol} (ref=${event.eventRef}): realized TP1 profit is <= ${MIN_TRADE_PROFIT_PCT.toFixed(2)}% exchange-fee floor.`
        );
        return;
      }
    }
  }

  if (!settings || settings.emergencyStop || !settings.automationEnabled) {
    if (isOutcomeEvent) {
      console.warn(
        `[Telegram Event] Skipped ${event.eventType} ${event.symbol} (ref=${event.eventRef}): automation paused or emergency stop active.`
      );
    }
    return;
  }

  const shortSignalsEnabled = await isShortSignalsGloballyEnabled();
  if (!shortSignalsEnabled && (event.direction || '').toUpperCase() === 'SHORT') {
    if (isOutcomeEvent) {
      console.warn(
        `[Telegram Event] Skipped ${event.eventType} ${event.symbol} (ref=${event.eventRef}): short signals disabled globally.`
      );
    }
    return;
  }

  const category = eventTypeToCategory(event.eventType);
  if (DISCRETIONARY_CATEGORIES.has(category)) {
    // Never auto-publish discretionary content — place into approval queue
    await createOrUpdateTelegramDraft(
      {
        title: event.headline || `${event.symbol} ${event.eventType}`,
        category,
        content: event.summary || event.headline || `${event.symbol} event detected`,
        submitForApproval: true,
        relevantAssets: event.symbol ? [event.symbol] : [],
        triggerSource: event.triggerSource || 'event_listener',
      },
      { email: 'system' }
    );
    return;
  }

  const eventMap = { ...DEFAULT_EVENT_ENABLED_MAP, ...(settings.eventEnabledMapJson || {}) };
  const marketClass = detectSignalAssetClass({
    assetClass: event.assetClass,
    triggerSource: event.triggerSource,
    exchange: event.exchange,
    pair: event.pair,
  });
  const marketEnabled = isMarketClassEnabled(eventMap, marketClass);
  const marketLabel = TELEGRAM_MARKET_LABELS[marketClass];
  if (!marketEnabled) {
    if (isOutcomeEvent) {
      console.warn(
        `[Telegram Event] Skipped ${event.eventType} ${event.symbol} (ref=${event.eventRef}): ${marketLabel} market disabled.`
      );
    }
    return;
  }

  const globalEventEnabled = Boolean(eventMap[event.eventType]);
  const cleanSym = (event.symbol || '').toUpperCase().replace('/USDT', '').trim();
  const normalizedExchange =
    event.exchange && /^equit(?:y|ies)$/i.test(event.exchange.trim())
      ? 'Stock'
      : event.exchange || (marketClass === 'stock' ? 'Stock' : marketClass === 'alpha' ? 'Alpha' : 'Binance');

  const [destRows, coinRuleRows, tplRows, ruleRows] = await Promise.all([
    db.select().from(telegramDestinations),
    cleanSym
      ? db.select().from(telegramCoinRules).where(eq(telegramCoinRules.symbol, cleanSym)).limit(1)
      : Promise.resolve([]),
    db.select().from(telegramMessageTemplates).where(eq(telegramMessageTemplates.enabled, true)),
    db
      .select()
      .from(telegramEventRules)
      .where(and(eq(telegramEventRules.enabled, true), eq(telegramEventRules.eventType, event.eventType))),
  ]);

  const coinRuleRow = coinRuleRows[0] || null;
  const tplKey =
    event.eventType === 'NEW_SIGNAL'
      ? 'new_signal'
      : event.eventType === 'TP1_HIT'
        ? 'tp1_hit'
        : event.eventType === 'TP2_HIT'
          ? 'tp2_hit'
          : event.eventType === 'TP3_HIT'
            ? 'tp3_hit'
            : event.eventType.startsWith('SL_')
              ? 'sl_hit'
              : 'trade_closed';

  const template = tplRows.find((t) => t.templateKey === tplKey) || tplRows.find((t) => t.category === category);
  if (!template) {
    if (isOutcomeEvent) {
      console.warn(
        `[Telegram Event] Skipped ${event.eventType} ${cleanSym} (ref=${event.eventRef}): enabled template "${tplKey}" not found.`
      );
    }
    return;
  }

  const dirNorm: 'LONG' | 'SHORT' = event.direction === 'SHORT' ? 'SHORT' : 'LONG';
  const tp1Pct = computeDirectionalPct(event.entryPrice, event.tp1, dirNorm);
  const tp2Pct = computeDirectionalPct(event.entryPrice, event.tp2, dirNorm);
  const tp3Pct = computeDirectionalPct(event.entryPrice, event.tp3, dirNorm);
  const slPct = computeDirectionalPct(event.entryPrice, event.stopLoss, dirNorm);
  const outcomeRefPrice =
    event.exitPrice && event.exitPrice > 0
      ? event.exitPrice
      : event.currentPrice && event.currentPrice > 0
        ? event.currentPrice
        : event.eventType === 'TP1_HIT'
          ? event.tp1
          : event.eventType === 'TP2_HIT'
            ? event.tp2
            : event.eventType === 'TP3_HIT'
              ? event.tp3
              : event.eventType.startsWith('SL_')
                ? event.stopLoss
                : null;
  const hitPct = computeDirectionalPct(event.entryPrice, outcomeRefPrice, dirNorm);

  const vars: Record<string, string | number | null | undefined> = {
    coin: cleanSym,
    pair: event.pair || `${cleanSym}/USDT`,
    exchange: normalizedExchange,
    market_type: event.marketType || 'Spot',
    direction: dirNorm,
    entry_price: fmtPrice(event.entryPrice),
    current_price: fmtPrice(event.currentPrice),
    exit_price: fmtPrice(event.exitPrice ?? event.currentPrice),
    stop_loss: fmtPrice(event.stopLoss),
    tp1: fmtPrice(event.tp1),
    tp2: fmtPrice(event.tp2) || 'N/A',
    tp3: fmtPrice(event.tp3) || '',
    tp1_pct: fmtPct(tp1Pct) || 'N/A',
    tp2_pct: fmtPct(tp2Pct) || 'N/A',
    tp3_pct: fmtPct(tp3Pct) || '',
    sl_pct: fmtPct(slPct) || 'N/A',
    hit_pct: fmtPct(hitPct) || 'N/A',
    profit_pct: fmtPct(hitPct) || 'N/A',
    tp1_pct_tag: event.tp1 && event.tp1 > 0 ? fmtPctTag(tp1Pct) : '',
    tp2_pct_tag: event.tp2 && event.tp2 > 0 ? fmtPctTag(tp2Pct) : '',
    tp3_pct_tag: event.tp3 && event.tp3 > 0 ? fmtPctTag(tp3Pct) : '',
    sl_pct_tag: event.stopLoss && event.stopLoss > 0 ? fmtPctTag(slPct) : '',
    hit_pct_tag: fmtPctTag(hitPct),
    risk_reward: event.riskReward ? String(event.riskReward) : 'N/A',
    timeframe: event.timeframe || '1h',
    confidence:
      typeof event.confidence === 'number' && Number.isFinite(event.confidence)
        ? `${Math.round(event.confidence)}%`
        : 'Verified',
    signal_id: event.signalId || event.eventRef,
    event_time: event.eventTimeIso || new Date().toISOString(),
    status_label:
      event.statusLabel ||
      (event.eventType === 'SL_PRICE_TOUCHED'
        ? 'STOP-LOSS PRICE TOUCHED'
        : event.eventType === 'SL_ORDER_SUBMITTED'
          ? 'STOP-LOSS ORDER SUBMITTED'
          : event.eventType === 'SL_ORDER_EXECUTED'
            ? 'STOP-LOSS ORDER EXECUTED'
            : event.eventType === 'SL_CONFIRMED'
              ? 'STOP-LOSS HIT (CONFIRMED)'
              : event.eventType.replace(/_/g, ' ')),
    headline: event.headline || '',
    summary: event.summary || '',
  };

  // Dynamically omit TP3 when missing and strip Signal ID / Timestamp lines on signal & outcome messages
  const hasTp3 = typeof event.tp3 === 'number' && Number.isFinite(event.tp3) && event.tp3 > 0;
  const cleanedTemplateBody = template.body
    .split('\n')
    .filter((line) => {
      if (!hasTp3 && /(?:<b>\s*)?TP3\s*:/i.test(line)) return false;
      if (/(?:<b>\s*)?(?:Signal ID|Ref ID|Timestamp|Time)\s*:/i.test(line)) return false;
      return true;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const cleanedRequiredVars = (template.requiredVarsJson || []).filter((v) => {
    if (v === 'signal_id' || v === 'event_time') return false;
    if (!hasTp3 && v === 'tp3') return false;
    return true;
  });

  const rendered = renderTelegramTemplate({
    body: cleanedTemplateBody,
    requiredVars: cleanedRequiredVars,
    vars,
    parseMode: (template.parseMode as TelegramParseMode) || 'HTML',
  });
  if (!rendered.ok || !rendered.text) {
    console.warn(
      `[Telegram Event] template "${template.templateKey}" render failed for ${event.eventType} ${cleanSym}:`,
      { missingVars: rendered.missingVars, invalidVars: rendered.invalidVars }
    );
    return;
  }

  // Evaluate custom IF/AND/OR rules if any exist for this event type
  const matchingRuleDestSet = new Set<number>();
  let rulesApplied = false;
  for (const r of ruleRows) {
    if (r.coinFilterMode === 'include' && !r.coinFiltersJson.includes(cleanSym)) continue;
    if (r.coinFilterMode === 'exclude' && r.coinFiltersJson.includes(cleanSym)) continue;
    const condOk = evaluateRuleConditions(
      (r.conditionLogic as 'ALL' | 'ANY') || 'ALL',
      (r.conditionsJson || []) as TelegramEventRuleCondition[],
      {
        symbol: cleanSym,
        exchange: event.exchange || 'Binance',
        direction: event.direction || '',
        market_type: event.marketType || 'Spot',
        timeframe: event.timeframe || '',
        confidence: event.confidence ?? 0,
        event_type: event.eventType,
      }
    );
    if (!condOk) continue;
    rulesApplied = true;
    await db
      .update(telegramEventRules)
      .set({ executionCount: r.executionCount + 1, lastTriggeredAt: new Date() })
      .where(eq(telegramEventRules.id, r.id));

    if (r.actionType === 'create_approval_draft') {
      await createOrUpdateTelegramDraft(
        {
          title: `${cleanSym} ${event.eventType}`,
          category,
          content: rendered.text,
          parseMode: (template.parseMode as TelegramParseMode) || 'HTML',
          destinationIds: r.destinationIdsJson || [],
          submitForApproval: true,
          relevantAssets: [cleanSym],
          triggerSource: `rule:${r.id}`,
        },
        { email: 'system' }
      );
      continue;
    }
    for (const id of r.destinationIdsJson || []) matchingRuleDestSet.add(id);
  }

  const cooldownMin = coinRuleRow?.cooldownMin ?? settings.defaultCooldownMin ?? 15;
  const dedupWindowSince = new Date(Date.now() - cooldownMin * 60_000);

  for (const dest of destRows) {
    if (rulesApplied && matchingRuleDestSet.size > 0 && !matchingRuleDestSet.has(dest.id)) {
      continue;
    }

    const idemKey = `evt:${event.eventType}:${event.eventRef}:d${dest.id}`;
    const [existingIdem] = await db
      .select({ id: telegramMessageQueue.id })
      .from(telegramMessageQueue)
      .where(eq(telegramMessageQueue.idempotencyKey, idemKey))
      .limit(1);

    // Verified outcome replies (TP1/TP2/TP3/SL) are already protected by per-signal idempotency;
    // do not drop a distinct signal's confirmed TP/SL hit because another signal on the same coin fired recently.
    const recentCooldown =
      !isOutcomeEvent && cooldownMin > 0 && cleanSym
        ? await db
            .select({ id: telegramDeliveryLogs.id })
            .from(telegramDeliveryLogs)
            .where(
              and(
                eq(telegramDeliveryLogs.destinationId, dest.id),
                eq(telegramDeliveryLogs.symbol, cleanSym),
                eq(telegramDeliveryLogs.eventType, event.eventType),
                eq(telegramDeliveryLogs.status, 'SENT'),
                gte(telegramDeliveryLogs.createdAt, dedupWindowSince)
              )
            )
            .limit(1)
        : [];

    const check = evaluateTelegramPublishHierarchy({
      automationEnabled: settings.automationEnabled,
      emergencyStop: settings.emergencyStop,
      autoPublishVerifiedTradeEvents: settings.autoPublishVerifiedTradeEvents,
      globalEventEnabled,
      requireApprovalForNews: settings.requireApprovalForNews,
      requireApprovalForAnnouncements: settings.requireApprovalForAnnouncements,
      requireApprovalForAiContent: settings.requireApprovalForAiContent,
      category,
      eventType: event.eventType,
      isManuallyApproved: false,
      destination: {
        enabled: dest.enabled,
        allowedCategories: dest.allowedCategoriesJson || [],
        approvalRequiredCategories: dest.approvalRequiredCategoriesJson || [],
        coinPolicyMode: (dest.coinPolicyMode as TelegramDestinationDto['coinPolicyMode']) || 'inherit',
        allowedCoins: dest.allowedCoinsJson || [],
        blockedCoins: dest.blockedCoinsJson || [],
      },
      coinRule: coinRuleRow
        ? {
            enabled: coinRuleRow.enabled,
            newSignalEnabled: coinRuleRow.newSignalEnabled,
            tpEnabled: coinRuleRow.tpEnabled,
            slEnabled: coinRuleRow.slEnabled,
            marketUpdateEnabled: coinRuleRow.marketUpdateEnabled,
            aiCommentaryEnabled: coinRuleRow.aiCommentaryEnabled,
            allowedDestinationIds: coinRuleRow.allowedDestinationIdsJson || [],
            minSignalQuality: Number(coinRuleRow.minSignalQuality || 0),
          }
        : null,
      destinationId: dest.id,
      symbol: cleanSym,
      signalQuality: event.confidence ?? null,
      isDuplicate: Boolean(existingIdem),
      inCooldown: recentCooldown.length > 0,
      shortSignalsEnabled,
      direction: event.direction || '',
      marketEnabled,
      marketLabel,
    });

    if (!check.allowed) {
      if (isOutcomeEvent && check.blockedBy !== 'L6_DUPLICATE_EVENT') {
        console.warn(
          `[Telegram Event] Blocked ${event.eventType} ${cleanSym} (ref=${event.eventRef}) for dest=${dest.id}: ${check.blockedBy} — ${check.reason}`
        );
      }
      continue;
    }

    // Strict outcome rules:
    // 1. Only send TP/SL/outcome alerts if the original NEW_SIGNAL was actually SENT to this destination
    // 2. Never send an SL alert once TP1/TP2/TP3 has already been hit for this signal
    if (isOutcomeEvent) {
      const cleanChatId = String(dest.chatId || '').trim();
      const originalMsgId = await findOriginalSignalTelegramMessageId({
        chatIdSnapshot: cleanChatId,
        symbol: cleanSym,
        sourceEventRef: event.eventRef,
        signalId: event.signalId,
        textBody: rendered.text,
      });
      if (!originalMsgId) {
        console.warn(
          `[Telegram Event] Skipped ${event.eventType} ${cleanSym} (ref=${event.eventRef}) for dest=${dest.id} (${cleanChatId}): original NEW_SIGNAL not found as SENT.`
        );
        continue;
      }

      if (event.eventType.startsWith('SL_')) {
        const tpAlreadyHit = await hasTpAlreadyHitForSignal({
          chatIdSnapshot: cleanChatId,
          symbol: cleanSym,
          sourceEventRef: event.eventRef,
          signalId: event.signalId,
        });
        if (tpAlreadyHit) continue;
      }
    }

    const chartSpec = buildSignalChartSpec({ ...event, exchange: normalizedExchange }, cleanSym);

    await db
      .insert(telegramMessageQueue)
      .values({
        idempotencyKey: idemKey,
        sourceEventType: event.eventType,
        sourceEventRef: event.eventRef,
        destinationId: dest.id,
        chatIdSnapshot: dest.chatId,
        symbol: cleanSym,
        category,
        parseMode: (template.parseMode as TelegramParseMode) || 'HTML',
        textBody: sanitizeNonManualTelegramText(rendered.text),
        mediaUrl: chartSpec ? encodeTelegramChartSpec(chartSpec) : '',
        mediaType: chartSpec ? 'chart' : 'none',
        buttonsJson: [],
        triggerSource: event.triggerSource || 'quant_engine',
        actorEmail: 'system',
        status: 'QUEUED',
        attempts: 0,
        maxAttempts: settings.maxRetryAttempts ?? 4,
        nextAttemptAt: new Date(),
      })
      .onConflictDoNothing({ target: telegramMessageQueue.idempotencyKey });
  }

  processTelegramQueue().catch(() => {});
}

// ── History, Queue, Audit & Permissions Queries ───────────────────────────────

export async function getTelegramHistoryAndQueue(filters?: {
  symbol?: string;
  status?: string;
  limit?: number;
}): Promise<{
  logs: TelegramDeliveryLogDto[];
  queue: TelegramQueueItemDto[];
  audit: TelegramAuditEntryDto[];
}> {
  await ensureTelegramDefaultsSeeded();
  const lim = Math.min(250, Math.max(20, filters?.limit ?? 120));
  const [logRows, queueRows, auditRows] = await Promise.all([
    db.select().from(telegramDeliveryLogs).orderBy(desc(telegramDeliveryLogs.createdAt)).limit(lim),
    db.select().from(telegramMessageQueue).orderBy(desc(telegramMessageQueue.createdAt)).limit(80),
    db.select().from(telegramPublishingAudit).orderBy(desc(telegramPublishingAudit.createdAt)).limit(100),
  ]);

  const sym = (filters?.symbol || '').toUpperCase().trim();
  const st = (filters?.status || '').toUpperCase().trim();

  const filteredLogs = logRows.filter((l) => {
    if (sym && l.symbol.toUpperCase() !== sym) return false;
    if (st && l.status.toUpperCase() !== st) return false;
    return true;
  });

  return {
    logs: filteredLogs.map(mapDeliveryLog),
    queue: queueRows.map(mapQueueItem),
    audit: auditRows.map(mapAudit),
  };
}

export async function listTelegramPublishPermissions(): Promise<TelegramPublishPermissionDto[]> {
  await ensureTelegramDefaultsSeeded();
  const rows = await db
    .select()
    .from(telegramPublishPermissions)
    .orderBy(telegramPublishPermissions.subjectType, telegramPublishPermissions.subjectKey);
  return rows.map((r) => ({
    id: r.id,
    subjectType: r.subjectType as 'role' | 'user',
    subjectKey: r.subjectKey,
    permissions: { ...buildAllTelegramPermissions(false), ...(r.permissionsJson || {}) } as Record<
      TelegramPermissionKey,
      boolean
    >,
    updatedByEmail: r.updatedByEmail,
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function upsertTelegramPublishPermission(
  input: {
    subjectType: 'role' | 'user';
    subjectKey: string;
    permissions: Record<string, boolean>;
  },
  actor: { id?: number; email: string }
): Promise<TelegramPublishPermissionDto> {
  await ensureTelegramDefaultsSeeded();
  const key = input.subjectKey.trim().toLowerCase();
  const cleanPerms = buildAllTelegramPermissions(false);
  for (const k of Object.keys(cleanPerms) as TelegramPermissionKey[]) {
    cleanPerms[k] = Boolean(input.permissions[k]);
  }

  const [existing] = await db
    .select()
    .from(telegramPublishPermissions)
    .where(
      and(
        eq(telegramPublishPermissions.subjectType, input.subjectType),
        eq(telegramPublishPermissions.subjectKey, key)
      )
    )
    .limit(1);

  let row: typeof telegramPublishPermissions.$inferSelect;
  if (existing) {
    const [updated] = await db
      .update(telegramPublishPermissions)
      .set({ permissionsJson: cleanPerms, updatedByEmail: actor.email, updatedAt: new Date() })
      .where(eq(telegramPublishPermissions.id, existing.id))
      .returning();
    row = updated;
  } else {
    const [created] = await db
      .insert(telegramPublishPermissions)
      .values({
        subjectType: input.subjectType,
        subjectKey: key,
        permissionsJson: cleanPerms,
        updatedByEmail: actor.email,
      })
      .returning();
    row = created;
  }

  await recordTelegramAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: 'publish_permission_updated',
    entityType: 'permission',
    entityId: `${input.subjectType}:${key}`,
    summary: `Updated Telegram publishing permissions for ${input.subjectType} "${key}".`,
  });

  return {
    id: row.id,
    subjectType: row.subjectType as 'role' | 'user',
    subjectKey: row.subjectKey,
    permissions: cleanPerms,
    updatedByEmail: row.updatedByEmail,
    updatedAt: row.updatedAt.toISOString(),
  };
}
