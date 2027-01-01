import crypto from 'node:crypto';
import net from 'node:net';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  walletNotificationConnections,
  walletNotificationDeliveries,
  walletNotificationRules,
} from '../../src/db/schema.ts';
import type {
  NotificationConnectionDto,
  NotificationDeliveryDto,
  NotificationRuleDto,
  WalletMonitoringEventDto,
} from '../../src/types/smartWalletPro.ts';
import { decryptSecretValue, encryptSecretValue } from './credentialsVault.ts';
import { isValidEmail, sendSingleSystemEmail } from './mailService.ts';
import { sanitizeNonManualTelegramText } from './telegramHelpers.ts';

const ALLOWED_DISCORD_HOSTS = new Set([
  'discord.com',
  'discordapp.com',
  'ptb.discord.com',
  'canary.discord.com',
]);

function isPrivateOrBlockedHost(host: string): boolean {
  const lower = host.toLowerCase();
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIPv4(lower)) {
    const [a, b] = lower.split('.').map(Number);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (net.isIPv6(lower)) {
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) return true;
  }
  return false;
}

/**
 * Strict Discord webhook URL validator:
 * - HTTPS only
 * - Allowlisted Discord hostnames only (no private IPs, no arbitrary URLs)
 * - Standard port only
 * - Path must strictly match /api/webhooks/<id>/<token>
 */
export function validateDiscordWebhookUrl(rawUrl: string): {
  ok: boolean;
  normalizedUrl: string;
  preview: string;
  error?: string;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 360) {
    return { ok: false, normalizedUrl: '', preview: '', error: 'Enter a valid Discord webhook URL.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, normalizedUrl: '', preview: '', error: 'Malformed webhook URL format.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, normalizedUrl: '', preview: '', error: 'Discord webhook URL must use HTTPS.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrBlockedHost(host) || !ALLOWED_DISCORD_HOSTS.has(host)) {
    return {
      ok: false,
      normalizedUrl: '',
      preview: '',
      error: 'Only official Discord webhook endpoints (discord.com / discordapp.com) are permitted.',
    };
  }
  if (parsed.port && parsed.port !== '443') {
    return { ok: false, normalizedUrl: '', preview: '', error: 'Custom ports are not allowed.' };
  }
  const pathMatch = parsed.pathname.match(/^\/api\/webhooks\/(\d{10,24})\/([A-Za-z0-9_-]{20,120})$/);
  if (!pathMatch) {
    return {
      ok: false,
      normalizedUrl: '',
      preview: '',
      error: 'Webhook path must match /api/webhooks/{id}/{token}.',
    };
  }
  const webhookId = pathMatch[1];
  const tokenTail = pathMatch[2].slice(-4);
  return {
    ok: true,
    normalizedUrl: `https://discord.com/api/webhooks/${webhookId}/${pathMatch[2]}`,
    preview: `https://discord.com/api/webhooks/${webhookId}/…${tokenTail}`,
  };
}

export function validateTelegramTokenFormat(rawToken: string): {
  ok: boolean;
  token: string;
  preview: string;
  error?: string;
} {
  const token = String(rawToken || '').trim();
  if (!/^\d{6,16}:[A-Za-z0-9_-]{25,80}$/.test(token)) {
    return {
      ok: false,
      token: '',
      preview: '',
      error: 'Invalid Telegram Bot Token format (expected numeric ID followed by colon and secret).',
    };
  }
  const botId = token.split(':')[0];
  return {
    ok: true,
    token,
    preview: `${botId}:…${token.slice(-4)}`,
  };
}

export function maskSecretError(raw: string, secret?: string): string {
  let clean = String(raw || 'Delivery failed').slice(0, 260);
  if (secret && secret.length > 4) {
    clean = clean.split(secret).join('[REDACTED]');
    clean = clean.split(encodeURIComponent(secret)).join('[REDACTED]');
  }
  return clean;
}

function mapConnectionDto(
  row: typeof walletNotificationConnections.$inferSelect
): NotificationConnectionDto {
  return {
    id: row.id,
    channelType: row.channelType as 'discord' | 'telegram' | 'email',
    name: row.name,
    secretPreview: row.secretPreview,
    targetMeta: (row.targetMetaJson || {}) as Record<string, unknown>,
    isEnabled: Boolean(row.isEnabled),
    isVerified: Boolean(row.isVerified),
    lastTestedAt: row.lastTestedAt ? row.lastTestedAt.toISOString() : null,
    lastError: row.lastError || '',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function buildDiscordEmbed(event: {
  title: string;
  walletAddress: string;
  walletCategory: string;
  chain: string;
  tokenSymbol: string;
  action: string;
  amountTokens: number;
  usdValue: number;
  intelligenceScore: number;
  confidenceLevel: string;
  exchangeTag?: string | null;
  interpretationNote?: string;
  explorerUrl?: string | null;
  detectedAt?: string;
}) {
  const shortAddr =
    event.walletAddress.length > 16
      ? `${event.walletAddress.slice(0, 6)}…${event.walletAddress.slice(-6)}`
      : event.walletAddress || 'Global';
  const color =
    event.action.includes('DEPOSIT') || event.action.includes('EXIT')
      ? 0xf43f5e
      : event.action.includes('BUY') || event.action.includes('ACCUM') || event.action.includes('CONFLUENCE')
      ? 0x10b981
      : 0x38bdf8;
  return {
    embeds: [
      {
        title: `QUBRIX SMART MONEY ALERT — ${event.title}`.slice(0, 250),
        color,
        fields: [
          { name: 'Wallet', value: `\`${shortAddr}\` (${event.walletCategory})`, inline: true },
          { name: 'Network', value: event.chain.toUpperCase(), inline: true },
          { name: 'Token', value: event.tokenSymbol || 'N/A', inline: true },
          { name: 'Action', value: event.action.replace(/_/g, ' '), inline: true },
          {
            name: 'Estimated Value',
            value: `$${Math.round(event.usdValue).toLocaleString('en-US')}`,
            inline: true,
          },
          {
            name: 'Intel Score / Confidence',
            value: `${event.intelligenceScore.toFixed(1)} / 100 · ${event.confidenceLevel}`,
            inline: true,
          },
          ...(event.exchangeTag
            ? [{ name: 'Exchange Tag', value: event.exchangeTag, inline: true }]
            : []),
          ...(event.explorerUrl
            ? [{ name: 'Explorer', value: `[View Transaction](${event.explorerUrl})`, inline: true }]
            : []),
        ],
        footer: {
          text:
            event.interpretationNote ||
            'On-chain observation only; exchange deposits do not confirm a sale occurred.',
        },
        timestamp: event.detectedAt || new Date().toISOString(),
      },
    ],
  };
}

async function sendDiscordWebhookPayload(
  webhookUrl: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const valid = validateDiscordWebhookUrl(webhookUrl);
  if (!valid.ok) return { ok: false, error: valid.error };
  try {
    const resp = await fetch(valid.normalizedUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      return {
        ok: false,
        error: maskSecretError(`Discord returned HTTP ${resp.status}: ${txt.slice(0, 120)}`, webhookUrl),
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: maskSecretError(err instanceof Error ? err.message : 'Discord webhook request failed', webhookUrl),
    };
  }
}

async function callUserTelegramApi<T = unknown>(
  botToken: string,
  method: 'getMe' | 'sendMessage',
  body?: Record<string, unknown>
): Promise<{ ok: boolean; result?: T; error?: string }> {
  const valid = validateTelegramTokenFormat(botToken);
  if (!valid.ok) return { ok: false, error: valid.error };
  // Strict allowlist: always https://api.telegram.org
  const endpoint = `https://api.telegram.org/bot${encodeURIComponent(valid.token)}/${method}`;
  try {
    const resp = await fetch(endpoint, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(12_000),
    });
    const parsed = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      result?: T;
      description?: string;
    } | null;
    if (!resp.ok || !parsed?.ok) {
      return {
        ok: false,
        error: maskSecretError(parsed?.description || `Telegram HTTP ${resp.status}`, valid.token),
      };
    }
    return { ok: true, result: parsed.result };
  } catch (err) {
    return {
      ok: false,
      error: maskSecretError(err instanceof Error ? err.message : 'Telegram request failed', valid.token),
    };
  }
}

export async function listUserNotificationConnections(
  userId: number
): Promise<NotificationConnectionDto[]> {
  const rows = await db
    .select()
    .from(walletNotificationConnections)
    .where(eq(walletNotificationConnections.userId, userId))
    .orderBy(desc(walletNotificationConnections.createdAt));
  return rows.map(mapConnectionDto);
}

export async function createUserNotificationConnection(params: {
  userId: number;
  channelType: 'discord' | 'telegram' | 'email';
  name: string;
  webhookUrl?: string;
  botToken?: string;
  chatId?: string;
  emailAddress?: string;
}): Promise<{ ok: boolean; connection?: NotificationConnectionDto; error?: string }> {
  const cleanName = String(params.name || '').trim().slice(0, 80);
  if (!cleanName) return { ok: false, error: 'Connection name is required.' };

  let encryptedSecret = '';
  let secretPreview = '';
  let targetMetaJson: Record<string, unknown> = {};
  let isVerified = false;

  if (params.channelType === 'discord') {
    const check = validateDiscordWebhookUrl(params.webhookUrl || '');
    if (!check.ok) return { ok: false, error: check.error };
    encryptedSecret = encryptSecretValue(check.normalizedUrl);
    secretPreview = check.preview;
    targetMetaJson = { host: 'discord.com' };
  } else if (params.channelType === 'telegram') {
    const check = validateTelegramTokenFormat(params.botToken || '');
    if (!check.ok) return { ok: false, error: check.error };
    const chatId = String(params.chatId || '').trim();
    if (!chatId || !/^(@[A-Za-z0-9_]{5,}|-?\d{5,20})$/.test(chatId)) {
      return {
        ok: false,
        error: 'Enter a valid Telegram Chat ID (numeric ID, group ID like -100..., or @channel).',
      };
    }
    // Validate bot token strictly against api.telegram.org
    const me = await callUserTelegramApi<{ username?: string; first_name?: string }>(check.token, 'getMe');
    if (!me.ok) {
      return { ok: false, error: `Telegram bot check failed: ${me.error}` };
    }
    isVerified = true;
    encryptedSecret = encryptSecretValue(check.token);
    secretPreview = check.preview;
    targetMetaJson = {
      chatId,
      botUsername: me.result?.username || '',
      botName: me.result?.first_name || '',
    };
  } else if (params.channelType === 'email') {
    const email = String(params.emailAddress || '').trim().toLowerCase();
    if (!isValidEmail(email)) {
      return { ok: false, error: 'Enter a valid email destination address.' };
    }
    const [local, domain] = email.split('@');
    secretPreview = `${local.slice(0, 2)}…@${domain}`;
    encryptedSecret = encryptSecretValue(email);
    targetMetaJson = { emailMasked: secretPreview };
  } else {
    return { ok: false, error: 'Unsupported channel type.' };
  }

  const [created] = await db
    .insert(walletNotificationConnections)
    .values({
      userId: params.userId,
      channelType: params.channelType,
      name: cleanName,
      encryptedSecret,
      secretPreview,
      targetMetaJson,
      isEnabled: true,
      isVerified,
      lastTestedAt: isVerified ? new Date() : null,
      lastError: '',
    })
    .returning();

  return { ok: true, connection: mapConnectionDto(created) };
}

export async function updateUserNotificationConnection(params: {
  userId: number;
  connectionId: number;
  name?: string;
  isEnabled?: boolean;
}): Promise<{ ok: boolean; connection?: NotificationConnectionDto; error?: string }> {
  const [existing] = await db
    .select()
    .from(walletNotificationConnections)
    .where(
      and(
        eq(walletNotificationConnections.id, params.connectionId),
        eq(walletNotificationConnections.userId, params.userId)
      )
    )
    .limit(1);
  if (!existing) return { ok: false, error: 'Connection not found.' };

  const [updated] = await db
    .update(walletNotificationConnections)
    .set({
      name: typeof params.name === 'string' && params.name.trim() ? params.name.trim().slice(0, 80) : existing.name,
      isEnabled: typeof params.isEnabled === 'boolean' ? params.isEnabled : existing.isEnabled,
      updatedAt: new Date(),
    })
    .where(eq(walletNotificationConnections.id, existing.id))
    .returning();

  return { ok: true, connection: mapConnectionDto(updated) };
}

export async function deleteUserNotificationConnection(
  userId: number,
  connectionId: number
): Promise<boolean> {
  const deleted = await db
    .delete(walletNotificationConnections)
    .where(
      and(
        eq(walletNotificationConnections.id, connectionId),
        eq(walletNotificationConnections.userId, userId)
      )
    )
    .returning({ id: walletNotificationConnections.id });
  return deleted.length > 0;
}

export async function testUserNotificationConnection(
  userId: number,
  connectionId: number
): Promise<{ ok: boolean; message: string; connection?: NotificationConnectionDto }> {
  const [conn] = await db
    .select()
    .from(walletNotificationConnections)
    .where(
      and(
        eq(walletNotificationConnections.id, connectionId),
        eq(walletNotificationConnections.userId, userId)
      )
    )
    .limit(1);
  if (!conn) return { ok: false, message: 'Connection not found.' };

  const secret = decryptSecretValue(conn.encryptedSecret);
  if (!secret) {
    return { ok: false, message: 'Saved credential could not be decrypted. Please reconnect.' };
  }

  let result: { ok: boolean; error?: string } = { ok: false, error: 'Unsupported channel.' };
  const dedupeKey = `test:${Date.now()}:${crypto.randomBytes(4).toString('hex')}`;

  if (conn.channelType === 'discord') {
    const payload = buildDiscordEmbed({
      title: 'Test Connection Verified',
      walletAddress: '0x000000000000000000000000000000000000dEaD',
      walletCategory: 'Verification Test',
      chain: 'ethereum',
      tokenSymbol: 'TEST',
      action: 'LARGE_PURCHASE',
      amountTokens: 0,
      usdValue: 0,
      intelligenceScore: 0,
      confidenceLevel: 'Verification',
      interpretationNote: 'Your Qubrix Smart Wallet Discord channel is connected and ready.',
    });
    result = await sendDiscordWebhookPayload(secret, payload);
  } else if (conn.channelType === 'telegram') {
    const chatId = String((conn.targetMetaJson || {}).chatId || '');
    const msg = [
      '<b>QUBRIX SMART WALLET — CONNECTION VERIFIED</b>',
      '',
      `Channel: <b>${conn.name}</b>`,
      'Your Telegram notification route is active and ready for monitored wallet events.',
    ].join('\n');
    result = await callUserTelegramApi(secret, 'sendMessage', {
      chat_id: chatId,
      text: sanitizeNonManualTelegramText(msg),
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });
  } else if (conn.channelType === 'email') {
    result = await sendSingleSystemEmail({
      toEmail: secret,
      subject: 'Qubrix Smart Wallet Alerts — Email Destination Verified',
      bodyText: `Your email destination (${conn.secretPreview}) is now linked to Qubrix Smart Wallet Intelligence.\n\nYou will receive only the wallet alerts and digest reports enabled in your routing rules.`,
      detailsRows: [
        { label: 'Channel', value: conn.name },
        { label: 'Destination', value: conn.secretPreview },
      ],
    });
  }

  const [updated] = await db
    .update(walletNotificationConnections)
    .set({
      isVerified: result.ok ? true : conn.isVerified,
      lastTestedAt: new Date(),
      lastError: result.ok ? '' : String(result.error || 'Test failed').slice(0, 260),
      updatedAt: new Date(),
    })
    .where(eq(walletNotificationConnections.id, conn.id))
    .returning();

  await db
    .insert(walletNotificationDeliveries)
    .values({
      userId,
      connectionId: conn.id,
      eventType: 'TEST_NOTIFICATION',
      channelType: conn.channelType,
      status: result.ok ? 'sent' : 'failed',
      attemptCount: 1,
      dedupeKey,
      summary: `Test notification for "${conn.name}"`,
      errorMessage: result.ok ? '' : String(result.error || '').slice(0, 260),
      deliveredAt: result.ok ? new Date() : null,
    })
    .onConflictDoNothing();

  return {
    ok: result.ok,
    message: result.ok
      ? `Test notification delivered to "${conn.name}".`
      : result.error || 'Failed to deliver test notification.',
    connection: mapConnectionDto(updated),
  };
}

export async function listUserNotificationRules(userId: number): Promise<NotificationRuleDto[]> {
  const conns = await db
    .select()
    .from(walletNotificationConnections)
    .where(eq(walletNotificationConnections.userId, userId));
  const connMap = new Map(conns.map((c) => [c.id, c]));

  const rows = await db
    .select()
    .from(walletNotificationRules)
    .where(eq(walletNotificationRules.userId, userId))
    .orderBy(desc(walletNotificationRules.createdAt));

  return rows.map((r) => {
    const conn = connMap.get(r.connectionId);
    return {
      id: r.id,
      connectionId: r.connectionId,
      connectionName: conn?.name || 'Removed channel',
      channelType: (conn?.channelType || 'discord') as 'discord' | 'telegram' | 'email',
      walletAddress: r.walletAddress,
      chain: r.chain,
      events: Array.isArray(r.eventsJson) ? r.eventsJson : [],
      minUsdValue: Number(r.minUsdValue || 0),
      minIntelScore: Number(r.minIntelScore || 0),
      frequency: (r.frequency === 'daily_digest' ? 'daily_digest' : 'instant') as
        | 'instant'
        | 'daily_digest',
      isEnabled: Boolean(r.isEnabled),
      createdAt: r.createdAt.toISOString(),
    };
  });
}

export async function createUserNotificationRule(params: {
  userId: number;
  connectionId: number;
  walletAddress?: string | null;
  chain?: string | null;
  events: string[];
  minUsdValue?: number;
  minIntelScore?: number;
  frequency?: 'instant' | 'daily_digest';
}): Promise<{ ok: boolean; rule?: NotificationRuleDto; error?: string }> {
  const [conn] = await db
    .select()
    .from(walletNotificationConnections)
    .where(
      and(
        eq(walletNotificationConnections.id, params.connectionId),
        eq(walletNotificationConnections.userId, params.userId)
      )
    )
    .limit(1);
  if (!conn) return { ok: false, error: 'Selected destination connection not found.' };

  const cleanEvents = Array.isArray(params.events)
    ? Array.from(new Set(params.events.map((e) => String(e || '').trim().toUpperCase()).filter(Boolean)))
    : [];
  if (cleanEvents.length === 0) {
    return { ok: false, error: 'Select at least one alert event type.' };
  }

  const cleanAddr = params.walletAddress ? String(params.walletAddress).trim() : null;
  const cleanChain = params.chain ? String(params.chain).trim().toLowerCase() : null;

  const [created] = await db
    .insert(walletNotificationRules)
    .values({
      userId: params.userId,
      connectionId: conn.id,
      walletAddress: cleanAddr && cleanAddr.length >= 16 ? cleanAddr : null,
      chain: cleanChain || null,
      eventsJson: cleanEvents,
      minUsdValue: Math.max(0, Number(params.minUsdValue || 0)),
      minIntelScore: Math.max(0, Math.min(100, Number(params.minIntelScore || 0))),
      frequency: params.frequency === 'daily_digest' ? 'daily_digest' : 'instant',
      isEnabled: true,
    })
    .returning();

  return {
    ok: true,
    rule: {
      id: created.id,
      connectionId: conn.id,
      connectionName: conn.name,
      channelType: conn.channelType as 'discord' | 'telegram' | 'email',
      walletAddress: created.walletAddress,
      chain: created.chain,
      events: cleanEvents,
      minUsdValue: Number(created.minUsdValue || 0),
      minIntelScore: Number(created.minIntelScore || 0),
      frequency: created.frequency as 'instant' | 'daily_digest',
      isEnabled: Boolean(created.isEnabled),
      createdAt: created.createdAt.toISOString(),
    },
  };
}

export async function deleteUserNotificationRule(userId: number, ruleId: number): Promise<boolean> {
  const deleted = await db
    .delete(walletNotificationRules)
    .where(and(eq(walletNotificationRules.id, ruleId), eq(walletNotificationRules.userId, userId)))
    .returning({ id: walletNotificationRules.id });
  return deleted.length > 0;
}

export async function listUserNotificationDeliveries(
  userId: number,
  limit = 60
): Promise<NotificationDeliveryDto[]> {
  const rows = await db
    .select()
    .from(walletNotificationDeliveries)
    .where(eq(walletNotificationDeliveries.userId, userId))
    .orderBy(desc(walletNotificationDeliveries.createdAt))
    .limit(Math.max(1, Math.min(200, limit)));

  return rows.map((d) => ({
    id: d.id,
    connectionId: d.connectionId,
    eventId: d.eventId ?? null,
    eventType: d.eventType,
    walletAddress: d.walletAddress,
    tokenSymbol: d.tokenSymbol,
    channelType: d.channelType,
    status: d.status,
    attemptCount: d.attemptCount,
    summary: d.summary,
    errorMessage: d.errorMessage,
    deliveredAt: d.deliveredAt ? d.deliveredAt.toISOString() : null,
    createdAt: d.createdAt.toISOString(),
  }));
}

/**
 * Dispatches matching monitoring events to enabled user notification rules with
 * duplicate suppression via unique (connection_id, dedupe_key).
 */
export async function dispatchEventsToUserNotifications(
  events: WalletMonitoringEventDto[]
): Promise<{ sent: number; failed: number; skipped: number }> {
  if (events.length === 0) return { sent: 0, failed: 0, skipped: 0 };

  const activeRules = await db
    .select()
    .from(walletNotificationRules)
    .where(and(eq(walletNotificationRules.isEnabled, true), eq(walletNotificationRules.frequency, 'instant')));
  if (activeRules.length === 0) return { sent: 0, failed: 0, skipped: 0 };

  const conns = await db
    .select()
    .from(walletNotificationConnections)
    .where(eq(walletNotificationConnections.isEnabled, true));
  const connMap = new Map(conns.map((c) => [c.id, c]));

  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const event of events) {
    for (const rule of activeRules) {
      const conn = connMap.get(rule.connectionId);
      if (!conn || conn.userId !== rule.userId) continue;

      const allowedEvents = Array.isArray(rule.eventsJson) ? rule.eventsJson : [];
      if (!allowedEvents.includes(event.eventType)) continue;
      if (rule.walletAddress && rule.walletAddress.toLowerCase() !== event.walletAddress.toLowerCase()) {
        continue;
      }
      if (rule.chain && rule.chain.toLowerCase() !== event.chain.toLowerCase()) continue;
      if (event.usdValue < Number(rule.minUsdValue || 0)) continue;
      if (event.intelligenceScore < Number(rule.minIntelScore || 0)) continue;

      const dedupeKey = `evt:${event.eventKey}`;
      const existing = await db
        .select({ id: walletNotificationDeliveries.id })
        .from(walletNotificationDeliveries)
        .where(
          and(
            eq(walletNotificationDeliveries.connectionId, conn.id),
            eq(walletNotificationDeliveries.dedupeKey, dedupeKey)
          )
        )
        .limit(1);
      if (existing.length > 0) {
        skipped += 1;
        continue;
      }

      const secret = decryptSecretValue(conn.encryptedSecret);
      if (!secret) {
        failed += 1;
        continue;
      }

      let outcome: { ok: boolean; error?: string } = { ok: false, error: 'Unsupported channel' };
      if (conn.channelType === 'discord') {
        outcome = await sendDiscordWebhookPayload(
          secret,
          buildDiscordEmbed({
            title: event.title,
            walletAddress: event.walletAddress,
            walletCategory: event.walletCategory,
            chain: event.chain,
            tokenSymbol: event.tokenSymbol,
            action: event.eventType,
            amountTokens: event.amountTokens,
            usdValue: event.usdValue,
            intelligenceScore: event.intelligenceScore,
            confidenceLevel: String(event.confidenceLevel),
            exchangeTag: event.exchangeTag,
            interpretationNote: event.interpretationNote,
            explorerUrl: event.explorerUrl,
            detectedAt: event.detectedAt,
          })
        );
      } else if (conn.channelType === 'telegram') {
        const chatId = String((conn.targetMetaJson || {}).chatId || '');
        const text = [
          `<b>QUBRIX SMART MONEY ALERT</b>`,
          `<b>${event.title}</b>`,
          `Wallet: <code>${event.walletAddress.slice(0, 8)}…${event.walletAddress.slice(-6)}</code>`,
          `Token: <b>${event.tokenSymbol || 'N/A'}</b> · ${event.chain.toUpperCase()}`,
          `Value: <b>$${Math.round(event.usdValue).toLocaleString('en-US')}</b>`,
          `Score: ${event.intelligenceScore.toFixed(1)}/100 (${event.confidenceLevel})`,
          event.interpretationNote ? `\n<i>${event.interpretationNote}</i>` : '',
        ]
          .filter(Boolean)
          .join('\n');
        outcome = await callUserTelegramApi(secret, 'sendMessage', {
          chat_id: chatId,
          text: sanitizeNonManualTelegramText(text),
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        });
      } else if (conn.channelType === 'email') {
        outcome = await sendSingleSystemEmail({
          toEmail: secret,
          subject: `Qubrix Alert: ${event.title}`,
          bodyText: `${event.summary}\n\nNote: ${event.interpretationNote}`,
          detailsRows: [
            { label: 'Token', value: event.tokenSymbol || 'N/A', highlight: true },
            { label: 'Network', value: event.chain.toUpperCase() },
            { label: 'Est. Value', value: `$${Math.round(event.usdValue).toLocaleString('en-US')}` },
            { label: 'Intel Score', value: `${event.intelligenceScore.toFixed(1)} / 100 (${event.confidenceLevel})` },
          ],
        });
      }

      await db
        .insert(walletNotificationDeliveries)
        .values({
          userId: conn.userId,
          connectionId: conn.id,
          eventId: event.id || null,
          eventType: event.eventType,
          walletAddress: event.walletAddress,
          tokenSymbol: event.tokenSymbol,
          channelType: conn.channelType,
          status: outcome.ok ? 'sent' : 'failed',
          attemptCount: 1,
          dedupeKey,
          summary: event.title.slice(0, 200),
          errorMessage: outcome.ok ? '' : String(outcome.error || '').slice(0, 260),
          deliveredAt: outcome.ok ? new Date() : null,
        })
        .onConflictDoNothing();

      if (outcome.ok) sent += 1;
      else failed += 1;
    }
  }

  return { sent, failed, skipped };
}
