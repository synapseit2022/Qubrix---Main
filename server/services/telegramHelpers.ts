import crypto from 'node:crypto';
import type {
  TelegramCategory,
  TelegramEventRuleCondition,
  TelegramEventType,
  TelegramInlineButton,
  TelegramParseMode,
  TelegramPermissionKey,
} from '../../src/types/telegram.ts';
import { DISCRETIONARY_CATEGORIES } from '../../src/types/telegram.ts';

export function computeTelegramContentHash(input: {
  title: string;
  category: string;
  content: string;
  parseMode: string;
  mediaUrl?: string;
  buttons?: TelegramInlineButton[];
  sourceUrl?: string;
}): string {
  const payload = JSON.stringify({
    title: (input.title || '').trim(),
    category: (input.category || '').trim(),
    content: (input.content || '').trim(),
    parseMode: (input.parseMode || 'HTML').trim(),
    mediaUrl: (input.mediaUrl || '').trim(),
    buttons: input.buttons || [],
    sourceUrl: (input.sourceUrl || '').trim(),
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function maskTelegramBotToken(token: string): string {
  const clean = token.trim();
  if (!clean) return '';
  const [botId, secret] = clean.split(':');
  if (!botId || !secret) return '••••••';
  return `${botId}:••••${secret.slice(-4)}`;
}

export function isValidTelegramBotToken(token: string): boolean {
  return /^\d{6,14}:[A-Za-z0-9_-]{20,80}$/.test(token.trim());
}

export function isValidTelegramChatId(chatId: string): boolean {
  return /^-?\d{4,20}$|^@[A-Za-z0-9_]{4,40}$/.test(chatId.trim());
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function escapeTelegramHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeTelegramMarkdownV2(value: string): string {
  return String(value).replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, '\\$1');
}

const NON_MANUAL_ATTRIBUTION_LINE_RE =
  /^\s*(?:[-•*]\s*)?(?:<(?:b|strong|i|em)>|\*{1,2}|_{1,2})?\s*(?:triggered\s+by|sent\s+by|approved\s+by|requested\s+by|created\s+by|updated\s+by|initiated\s+by|published\s+by|posted\s+by|dispatched\s+by|decided\s+by|tested\s+by|submitted\s+by|generated\s+by|run\s+by|executed\s+by|verified\s+by|author|actor|operator|sender|owner|requested\s+email|approved\s+email|admin\s*(?:email|mail|user)?|user\s*(?:email|mail)|account\s*(?:email|mail)|contact\s*(?:email|mail)|e-?mail(?:\s+address)?|mail|reply-?to)\s*(?:<\/(?:b|strong|i|em)>|\*{1,2}|_{1,2})?\s*[:\-–—]/i;

const EMAIL_ADDRESS_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const MAILTO_LINK_RE = /<a\b[^>]*href=["']mailto:[^"']*["'][^>]*>.*?<\/a>|mailto:[^\s"'<>)]+/gi;
const INLINE_TRIGGER_CLAUSE_RE =
  /\s*(?:[|·•—–-]\s*)?(?:triggered|sent|approved|requested|initiated|published|posted|dispatched|decided|tested|submitted)\s+by\s*(?::\s*|\s+)(?:<(?:b|strong|i|em|code)>)?[^|·•—–\n<]{0,80}(?:<\/(?:b|strong|i|em|code)>)?(?=\s*(?:[|·•—–]|$))/gi;

/**
 * Strips email addresses, mailto links, and actor/attribution lines ("Triggered by",
 * "Sent by", "Approved by", "Email", "Operator", etc.) from outbound Telegram messages.
 * Manual composer messages bypass this sanitizer so admins retain full control of their copy.
 */
export function sanitizeNonManualTelegramText(raw: string): string {
  const input = String(raw || '');
  if (!input) return '';

  const cleanedLines = input
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => !NON_MANUAL_ATTRIBUTION_LINE_RE.test(line))
    .map((line) =>
      line
        .replace(MAILTO_LINK_RE, '')
        .replace(EMAIL_ADDRESS_RE, '')
        .replace(INLINE_TRIGGER_CLAUSE_RE, '')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\s+([.,;:|·•]+)$/g, '')
        .replace(/^([|·•—–-]+\s*)+/g, '')
        .trimEnd()
    );

  return cleanedLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function renderTelegramTemplate(params: {
  body: string;
  requiredVars?: string[];
  vars: Record<string, string | number | null | undefined>;
  parseMode: TelegramParseMode;
}): { ok: boolean; text: string; missingVars: string[]; invalidVars: string[] } {
  const placeholders = new Set<string>(params.requiredVars || []);
  const tokenRegex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(params.body)) !== null) {
    placeholders.add(match[1]);
  }

  const missingVars: string[] = [];
  const invalidVars: string[] = [];
  const resolved = new Map<string, string>();

  for (const key of placeholders) {
    const raw = params.vars[key];
    if (raw === undefined || raw === null || raw === '') {
      if ((params.requiredVars || []).includes(key)) {
        missingVars.push(key);
      }
      resolved.set(key, '');
      continue;
    }
    if (typeof raw === 'number' && !Number.isFinite(raw)) {
      invalidVars.push(key);
      resolved.set(key, '');
      continue;
    }
    const str = String(raw).trim();
    if (/^(undefined|null|NaN|Infinity|-Infinity)$/i.test(str)) {
      invalidVars.push(key);
      resolved.set(key, '');
      continue;
    }
    resolved.set(key, str);
  }

  if (missingVars.length > 0 || invalidVars.length > 0) {
    return { ok: false, text: '', missingVars, invalidVars };
  }

  const rendered = params.body.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_full, key: string) => {
    const val = resolved.get(key) ?? '';
    if (!val) return '';
    if (params.parseMode === 'HTML') {
      // Keep valid raw http/https URLs inside href or plain text safe
      return escapeTelegramHtml(val);
    }
    if (params.parseMode === 'MarkdownV2') {
      return escapeTelegramMarkdownV2(val);
    }
    return val;
  });

  return { ok: true, text: rendered.trim(), missingVars: [], invalidVars: [] };
}

export function sanitizeInlineButtons(raw: unknown): TelegramInlineButton[] {
  if (!Array.isArray(raw)) return [];
  const out: TelegramInlineButton[] = [];
  for (const item of raw.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const text = String((item as { text?: unknown }).text || '').trim().slice(0, 64);
    const url = String((item as { url?: unknown }).url || '').trim();
    if (text && isSafeHttpUrl(url)) {
      out.push({ text, url });
    }
  }
  return out;
}

export interface PermissionHierarchyInput {
  automationEnabled: boolean;
  emergencyStop: boolean;
  autoPublishVerifiedTradeEvents: boolean;
  globalEventEnabled: boolean;
  requireApprovalForNews: boolean;
  requireApprovalForAnnouncements: boolean;
  requireApprovalForAiContent: boolean;
  category: TelegramCategory;
  eventType: TelegramEventType;
  isManuallyApproved: boolean;
  destination: {
    enabled: boolean;
    allowedCategories: string[];
    approvalRequiredCategories: string[];
    coinPolicyMode: 'inherit' | 'allowlist' | 'denylist';
    allowedCoins: string[];
    blockedCoins: string[];
  };
  coinRule?: {
    enabled: boolean;
    newSignalEnabled: boolean;
    tpEnabled: boolean;
    slEnabled: boolean;
    marketUpdateEnabled: boolean;
    aiCommentaryEnabled: boolean;
    allowedDestinationIds: number[];
    minSignalQuality: number;
  } | null;
  destinationId: number;
  symbol?: string;
  signalQuality?: number | null;
  isDuplicate?: boolean;
  inCooldown?: boolean;
  isAiGenerated?: boolean;
  shortSignalsEnabled?: boolean;
  direction?: 'LONG' | 'SHORT' | '';
  marketEnabled?: boolean;
  marketLabel?: string;
}

export interface PermissionHierarchyResult {
  allowed: boolean;
  requiresApproval: boolean;
  blockedBy?: string;
  reason?: string;
}

export function evaluateTelegramPublishHierarchy(
  input: PermissionHierarchyInput
): PermissionHierarchyResult {
  // Level 1: Global automation pause & emergency stop
  if (input.emergencyStop) {
    return {
      allowed: false,
      requiresApproval: false,
      blockedBy: 'L1_EMERGENCY_STOP',
      reason: 'Global emergency stop is active.',
    };
  }
  if (!input.automationEnabled) {
    return {
      allowed: false,
      requiresApproval: false,
      blockedBy: 'L1_GLOBAL_PAUSE',
      reason: 'Master Telegram automation switch is paused.',
    };
  }
  if (input.shortSignalsEnabled === false && String(input.direction || '').toUpperCase() === 'SHORT') {
    return {
      allowed: false,
      requiresApproval: false,
      blockedBy: 'L1_SHORT_SIGNALS_CLOSED',
      reason: 'Short signals are turned off in the Admin Panel.',
    };
  }
  if (input.marketEnabled === false) {
    return {
      allowed: false,
      requiresApproval: false,
      blockedBy: 'L1_MARKET_DISABLED',
      reason: `${input.marketLabel || 'This market'} signals are turned off in Telegram Control Center.`,
    };
  }

  // Discretionary / AI / News mandatory approval gate
  const isDiscretionary = DISCRETIONARY_CATEGORIES.has(input.category);
  const needsApprovalByPolicy =
    isDiscretionary ||
    (input.isAiGenerated && input.requireApprovalForAiContent) ||
    ((input.category === 'breaking_news' || input.category === 'macro_announcement') &&
      input.requireApprovalForNews) ||
    (input.category === 'product_update' && input.requireApprovalForAnnouncements) ||
    input.destination.approvalRequiredCategories.includes(input.category);

  if (needsApprovalByPolicy && !input.isManuallyApproved) {
    return {
      allowed: false,
      requiresApproval: true,
      blockedBy: 'L2_APPROVAL_REQUIRED',
      reason: 'Explicit administrator approval is required before publishing.',
    };
  }

  // Level 2: Global administrator permission for automated trade events
  if (!isDiscretionary && !input.isManuallyApproved && !input.autoPublishVerifiedTradeEvents) {
    return {
      allowed: false,
      requiresApproval: false,
      blockedBy: 'L2_AUTO_TRADE_DISABLED',
      reason: 'Automated trade-event publishing is globally disabled.',
    };
  }

  // Level 3: Destination-specific permission
  if (!input.destination.enabled) {
    return {
      allowed: false,
      requiresApproval: false,
      blockedBy: 'L3_DESTINATION_DISABLED',
      reason: 'Target Telegram group/channel is disabled.',
    };
  }
  if (
    input.destination.allowedCategories.length > 0 &&
    !input.destination.allowedCategories.includes(input.category)
  ) {
    return {
      allowed: false,
      requiresApproval: false,
      blockedBy: 'L3_DESTINATION_CATEGORY_BLOCKED',
      reason: `Category "${input.category}" is disabled for this destination.`,
    };
  }
  const cleanSym = (input.symbol || '').toUpperCase().replace('/USDT', '').trim();
  if (cleanSym) {
    if (
      input.destination.coinPolicyMode === 'allowlist' &&
      !input.destination.allowedCoins.map((c) => c.toUpperCase()).includes(cleanSym)
    ) {
      return {
        allowed: false,
        requiresApproval: false,
        blockedBy: 'L3_DESTINATION_COIN_NOT_ALLOWED',
        reason: `${cleanSym} is not in this destination's coin allowlist.`,
      };
    }
    if (
      input.destination.coinPolicyMode === 'denylist' &&
      input.destination.blockedCoins.map((c) => c.toUpperCase()).includes(cleanSym)
    ) {
      return {
        allowed: false,
        requiresApproval: false,
        blockedBy: 'L3_DESTINATION_COIN_BLOCKED',
        reason: `${cleanSym} is blocked on this destination.`,
      };
    }
  }

  // Level 4: Coin-specific permission
  if (cleanSym && input.coinRule) {
    if (!input.coinRule.enabled) {
      return {
        allowed: false,
        requiresApproval: false,
        blockedBy: 'L4_COIN_DISABLED',
        reason: `Publishing is disabled for ${cleanSym}.`,
      };
    }
    if (
      input.coinRule.allowedDestinationIds.length > 0 &&
      !input.coinRule.allowedDestinationIds.includes(input.destinationId)
    ) {
      return {
        allowed: false,
        requiresApproval: false,
        blockedBy: 'L4_COIN_DEST_BLOCKED',
        reason: `${cleanSym} is not allowed to publish to this destination.`,
      };
    }
    if (input.eventType === 'NEW_SIGNAL' && !input.coinRule.newSignalEnabled) {
      return {
        allowed: false,
        requiresApproval: false,
        blockedBy: 'L4_COIN_NEW_SIGNAL_OFF',
        reason: `New signal alerts are disabled for ${cleanSym}.`,
      };
    }
    if (
      (input.eventType === 'TP1_HIT' ||
        input.eventType === 'TP2_HIT' ||
        input.eventType === 'TP3_HIT') &&
      !input.coinRule.tpEnabled
    ) {
      return {
        allowed: false,
        requiresApproval: false,
        blockedBy: 'L4_COIN_TP_OFF',
        reason: `TP notifications are disabled for ${cleanSym}.`,
      };
    }
    if (
      input.eventType.startsWith('SL_') &&
      !input.coinRule.slEnabled
    ) {
      return {
        allowed: false,
        requiresApproval: false,
        blockedBy: 'L4_COIN_SL_OFF',
        reason: `SL notifications are disabled for ${cleanSym}.`,
      };
    }
    if (input.category === 'coin_update' && !input.coinRule.marketUpdateEnabled) {
      return {
        allowed: false,
        requiresApproval: false,
        blockedBy: 'L4_COIN_UPDATE_OFF',
        reason: `Market updates are disabled for ${cleanSym}.`,
      };
    }
    if (input.isAiGenerated && !input.coinRule.aiCommentaryEnabled) {
      return {
        allowed: false,
        requiresApproval: false,
        blockedBy: 'L4_COIN_AI_OFF',
        reason: `AI commentary is disabled for ${cleanSym}.`,
      };
    }
    if (
      input.coinRule.minSignalQuality > 0 &&
      typeof input.signalQuality === 'number' &&
      input.signalQuality < input.coinRule.minSignalQuality
    ) {
      return {
        allowed: false,
        requiresApproval: false,
        blockedBy: 'L4_COIN_QUALITY_THRESHOLD',
        reason: `${cleanSym} signal quality ${input.signalQuality} is below minimum ${input.coinRule.minSignalQuality}.`,
      };
    }
  }

  // Level 5: Event-specific permission
  if (!input.isManuallyApproved && !input.globalEventEnabled) {
    return {
      allowed: false,
      requiresApproval: false,
      blockedBy: 'L5_EVENT_DISABLED',
      reason: `Event type ${input.eventType} is globally disabled.`,
    };
  }

  // Level 6: Duplicate and cooldown safety checks
  if (input.isDuplicate) {
    return {
      allowed: false,
      requiresApproval: false,
      blockedBy: 'L6_DUPLICATE_EVENT',
      reason: 'Duplicate event blocked by idempotency protection.',
    };
  }
  if (input.inCooldown) {
    return {
      allowed: false,
      requiresApproval: false,
      blockedBy: 'L6_COOLDOWN_ACTIVE',
      reason: 'Cooldown window active for this coin/event.',
    };
  }

  return { allowed: true, requiresApproval: false };
}

export function evaluateRuleConditions(
  logic: 'ALL' | 'ANY',
  conditions: TelegramEventRuleCondition[],
  context: Record<string, string | number | boolean | null | undefined>
): boolean {
  if (!conditions || conditions.length === 0) return true;
  const check = (cond: TelegramEventRuleCondition): boolean => {
    const raw = context[cond.field];
    if (raw === undefined || raw === null) return false;
    const strVal = String(raw).trim().toLowerCase();
    const target = String(cond.value ?? '').trim().toLowerCase();
    switch (cond.op) {
      case 'eq':
        return strVal === target;
      case 'neq':
        return strVal !== target;
      case 'contains':
        return strVal.includes(target);
      case 'in':
        return target
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .includes(strVal);
      case 'gte': {
        const a = Number(raw);
        const b = Number(cond.value);
        return Number.isFinite(a) && Number.isFinite(b) && a >= b;
      }
      case 'lte': {
        const a = Number(raw);
        const b = Number(cond.value);
        return Number.isFinite(a) && Number.isFinite(b) && a <= b;
      }
      default:
        return false;
    }
  };
  return logic === 'ANY' ? conditions.some(check) : conditions.every(check);
}

export function computeRetryBackoffMs(attempts: number, baseBackoffSec: number, retryAfterSec?: number): number {
  if (typeof retryAfterSec === 'number' && Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
    return Math.min(3600_000, Math.ceil(retryAfterSec * 1000) + 1000);
  }
  const safeBase = Math.max(5, Math.min(300, baseBackoffSec || 20));
  const exp = Math.min(6, Math.max(0, attempts - 1));
  return Math.min(3600_000, safeBase * 1000 * Math.pow(2, exp));
}

export function parseTelegramRetryAfterSec(responseBodyText: string): number | undefined {
  try {
    const parsed = JSON.parse(responseBodyText) as { parameters?: { retry_after?: number } };
    const val = parsed?.parameters?.retry_after;
    return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : undefined;
  } catch {
    return undefined;
  }
}

export function computeNextScheduledRun(
  fromDate: Date,
  repeatRule: 'none' | 'daily' | 'weekly' | 'monthly'
): Date | null {
  if (repeatRule === 'none') return null;
  const next = new Date(fromDate.getTime());
  if (repeatRule === 'daily') {
    next.setUTCDate(next.getUTCDate() + 1);
    return next;
  }
  if (repeatRule === 'weekly') {
    next.setUTCDate(next.getUTCDate() + 7);
    return next;
  }
  if (repeatRule === 'monthly') {
    next.setUTCMonth(next.getUTCMonth() + 1);
    return next;
  }
  return null;
}

export function buildAllTelegramPermissions(fill = false): Record<TelegramPermissionKey, boolean> {
  return {
    view_dashboard: fill,
    manage_destinations: fill,
    manage_bot_config: fill,
    manage_coin_rules: fill,
    manage_automation_rules: fill,
    create_drafts: fill,
    approve_news: fill,
    approve_announcements: fill,
    publish_manual: fill,
    manage_scheduled: fill,
    view_delivery_logs: fill,
    pause_automation: fill,
  };
}

export function eventTypeToCategory(eventType: TelegramEventType): TelegramCategory {
  switch (eventType) {
    case 'NEW_SIGNAL':
      return 'new_signal';
    case 'TP1_HIT':
    case 'TP2_HIT':
    case 'TP3_HIT':
      return 'tp_hit';
    case 'SL_PRICE_TOUCHED':
    case 'SL_ORDER_SUBMITTED':
    case 'SL_ORDER_EXECUTED':
    case 'SL_CONFIRMED':
      return 'sl_hit';
    case 'NEWS_DETECTED':
      return 'breaking_news';
    case 'MACRO_CATALYST':
      return 'macro_announcement';
    case 'SYSTEM_STATUS':
      return 'system_status';
    default:
      return 'trade_lifecycle';
  }
}

export type TelegramMarketClass = 'crypto' | 'alpha' | 'stock';

export const TELEGRAM_MARKET_SETTING_KEYS: Record<TelegramMarketClass, string> = {
  crypto: 'MARKET_CRYPTO',
  alpha: 'MARKET_ALPHA',
  stock: 'MARKET_STOCK',
};

export const TELEGRAM_MARKET_LABELS: Record<TelegramMarketClass, string> = {
  crypto: 'Crypto',
  alpha: 'Alpha',
  stock: 'Stock',
};

export function detectSignalAssetClass(input: {
  assetClass?: string | null;
  triggerSource?: string | null;
  exchange?: string | null;
  pair?: string | null;
  textBody?: string | null;
}): TelegramMarketClass {
  const explicit = String(input.assetClass || '').trim().toLowerCase();
  if (explicit === 'alpha') return 'alpha';
  if (explicit === 'stock' || explicit === 'equity' || explicit === 'equities') return 'stock';
  if (explicit === 'crypto') return 'crypto';

  const trigger = String(input.triggerSource || '').toLowerCase();
  if (trigger.includes('alpha')) return 'alpha';
  if (trigger.includes('stock')) return 'stock';

  const ex = String(input.exchange || '').toLowerCase();
  const pair = String(input.pair || '').toLowerCase();
  const body = String(input.textBody || '').toLowerCase();

  if (ex.includes('alpha') || pair.includes('binance alpha') || pair.includes('bybit alpha') || /market:\s*(?:<\/b>\s*)?.*alpha/i.test(body)) {
    return 'alpha';
  }
  if (
    ex === 'stock' ||
    ex === 'equities' ||
    ex === 'equity' ||
    ex.includes('nasdaq') ||
    ex.includes('nyse') ||
    (pair.endsWith('/usd') && !pair.endsWith('/usdt') && !pair.endsWith('/usdc')) ||
    /·\s*(?:stock|equities)\b/i.test(body)
  ) {
    return 'stock';
  }
  return 'crypto';
}

export function isMarketClassEnabled(
  eventEnabledMap: Record<string, boolean | undefined> | null | undefined,
  market: TelegramMarketClass
): boolean {
  if (!eventEnabledMap) return true;
  const key = TELEGRAM_MARKET_SETTING_KEYS[market];
  if (Object.prototype.hasOwnProperty.call(eventEnabledMap, key) && eventEnabledMap[key] === false) {
    return false;
  }
  return true;
}
