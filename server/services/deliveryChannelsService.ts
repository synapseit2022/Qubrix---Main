import net from 'node:net';
import { eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { userSettings } from '../../src/db/schema.ts';
import {
  ConsensusTradePlan,
  DEFAULT_SIGNAL_WEIGHTS,
  NotificationChannelConfigDto,
} from '../../src/types/quant.ts';
import { formatConsensusPrice } from '../quant/consensus.ts';
import { decryptSecretValue, encryptSecretValue } from './credentialsVault.ts';
import { sanitizeNonManualTelegramText } from './telegramHelpers.ts';

const ALLOWED_DISCORD_HOSTS = new Set(['discord.com', 'discordapp.com', 'ptb.discord.com', 'canary.discord.com']);

function isPrivateIpLiteral(host: string): boolean {
  const clean = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIPv4(clean)) {
    const [a, b] = clean.split('.').map(Number);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (clean.startsWith('::ffff:')) return isPrivateIpLiteral(clean.slice(7));
    return false;
  }
  return false;
}

export function validateDiscordWebhookUrl(rawUrl: string): { ok: boolean; normalized: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: true, normalized: '' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, normalized: '', error: 'Invalid Discord webhook URL syntax.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, normalized: '', error: 'Webhook URL must use HTTPS.' };
  }
  if (parsed.port && parsed.port !== '443') {
    return { ok: false, normalized: '', error: 'Custom ports are not permitted for webhook URLs.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    isPrivateIpLiteral(host) ||
    !ALLOWED_DISCORD_HOSTS.has(host)
  ) {
    return {
      ok: false,
      normalized: '',
      error: 'Only official Discord webhook URLs (https://discord.com/api/webhooks/...) are allowed.',
    };
  }
  if (!/^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/.test(parsed.pathname)) {
    return {
      ok: false,
      normalized: '',
      error: 'Webhook path must match /api/webhooks/<id>/<token>.',
    };
  }
  return { ok: true, normalized: `https://${host}${parsed.pathname}` };
}

export function validateTelegramCredentials(
  botToken: string,
  chatId: string
): { ok: boolean; error?: string } {
  const tok = botToken.trim();
  const cid = chatId.trim();
  if (tok && !/^\d{6,14}:[A-Za-z0-9_-]{20,80}$/.test(tok)) {
    return { ok: false, error: 'Telegram Bot Token must match BotFather format (123456789:ABC...).' };
  }
  if (cid && !/^-?\d{4,20}$|^@[A-Za-z0-9_]{4,40}$/.test(cid)) {
    return { ok: false, error: 'Telegram Chat ID must be a numeric ID (e.g. -100123456789) or @channel.' };
  }
  return { ok: true };
}

const VALID_MTF_LIST = new Set(['15m', '1h', '2h', '4h', '6h', '1d']);

export function normalizeConsensusTimeframes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return ['15m', '1h', '2h', '4h', '6h', '1d'];
  const filtered = Array.from(
    new Set(raw.map((x) => String(x)).filter((x) => VALID_MTF_LIST.has(x)))
  );
  return filtered.length >= 2 ? filtered : ['15m', '1h', '2h', '4h', '6h', '1d'];
}

export async function getUserChannelConfig(userId: number): Promise<NotificationChannelConfigDto> {
  const [row] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  if (!row) {
    return {
      telegramBotTokenSet: false,
      telegramChatId: '',
      discordWebhookSet: false,
      channelAlertsEnabled: false,
      pushAlertsEnabled: false,
      customConsensusTimeframes: ['15m', '1h', '2h', '4h', '6h', '1d'],
      maxPortfolioHeatPct: 6,
    };
  }

  return {
    telegramBotTokenSet: Boolean(row.telegramBotTokenEnc),
    telegramChatId: row.telegramChatId || '',
    discordWebhookSet: Boolean(row.discordWebhookUrlEnc),
    channelAlertsEnabled: Boolean(row.channelAlertsEnabled),
    pushAlertsEnabled: Boolean(row.pushAlertsEnabled),
    customConsensusTimeframes: normalizeConsensusTimeframes(row.customConsensusTimeframes),
    maxPortfolioHeatPct: Number(row.maxPortfolioHeatPct || 6),
  };
}

export async function updateUserChannelConfig(
  userId: number,
  patch: {
    telegramBotToken?: string;
    clearTelegramToken?: boolean;
    telegramChatId?: string;
    discordWebhookUrl?: string;
    clearDiscordWebhook?: boolean;
    channelAlertsEnabled?: boolean;
    pushAlertsEnabled?: boolean;
    customConsensusTimeframes?: string[];
    maxPortfolioHeatPct?: number;
  }
): Promise<{ ok: boolean; config?: NotificationChannelConfigDto; error?: string }> {
  const [existing] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  let nextDiscordEnc = existing?.discordWebhookUrlEnc ?? '';
  if (patch.clearDiscordWebhook) {
    nextDiscordEnc = '';
  } else if (typeof patch.discordWebhookUrl === 'string' && patch.discordWebhookUrl.trim()) {
    const check = validateDiscordWebhookUrl(patch.discordWebhookUrl);
    if (!check.ok) return { ok: false, error: check.error };
    nextDiscordEnc = encryptSecretValue(check.normalized);
  }

  let nextTelegramEnc = existing?.telegramBotTokenEnc ?? '';
  if (patch.clearTelegramToken) {
    nextTelegramEnc = '';
  } else if (typeof patch.telegramBotToken === 'string' && patch.telegramBotToken.trim()) {
    const check = validateTelegramCredentials(patch.telegramBotToken, '');
    if (!check.ok) return { ok: false, error: check.error };
    nextTelegramEnc = encryptSecretValue(patch.telegramBotToken.trim());
  }

  let nextChatId = existing?.telegramChatId ?? '';
  if (typeof patch.telegramChatId === 'string') {
    const cid = patch.telegramChatId.trim();
    const check = validateTelegramCredentials('', cid);
    if (!check.ok) return { ok: false, error: check.error };
    nextChatId = cid;
  }

  const nextChannelEnabled =
    typeof patch.channelAlertsEnabled === 'boolean'
      ? patch.channelAlertsEnabled
      : Boolean(existing?.channelAlertsEnabled);
  const nextPushEnabled =
    typeof patch.pushAlertsEnabled === 'boolean'
      ? patch.pushAlertsEnabled
      : Boolean(existing?.pushAlertsEnabled);
  const nextTfs =
    patch.customConsensusTimeframes !== undefined
      ? normalizeConsensusTimeframes(patch.customConsensusTimeframes)
      : normalizeConsensusTimeframes(existing?.customConsensusTimeframes);
  const nextHeat =
    typeof patch.maxPortfolioHeatPct === 'number' && Number.isFinite(patch.maxPortfolioHeatPct)
      ? Math.max(1, Math.min(25, Number(patch.maxPortfolioHeatPct)))
      : Number(existing?.maxPortfolioHeatPct ?? 6);

  if (!existing) {
    await db.insert(userSettings).values({
      userId,
      signalWeights: DEFAULT_SIGNAL_WEIGHTS,
      refreshIntervalSec: 60,
      neutralThresholdFactor: 0.35,
      telegramBotTokenEnc: nextTelegramEnc,
      telegramChatId: nextChatId,
      discordWebhookUrlEnc: nextDiscordEnc,
      channelAlertsEnabled: nextChannelEnabled,
      pushAlertsEnabled: nextPushEnabled,
      customConsensusTimeframes: nextTfs,
      maxPortfolioHeatPct: nextHeat,
    });
  } else {
    await db
      .update(userSettings)
      .set({
        telegramBotTokenEnc: nextTelegramEnc,
        telegramChatId: nextChatId,
        discordWebhookUrlEnc: nextDiscordEnc,
        channelAlertsEnabled: nextChannelEnabled,
        pushAlertsEnabled: nextPushEnabled,
        customConsensusTimeframes: nextTfs,
        maxPortfolioHeatPct: nextHeat,
        updatedAt: new Date(),
      })
      .where(eq(userSettings.userId, userId));
  }

  return { ok: true, config: await getUserChannelConfig(userId) };
}

export async function dispatchAlertToExternalChannels(params: {
  userId: number;
  symbol: string;
  title: string;
  message: string;
  tradePlan?: ConsensusTradePlan | null;
  forceDispatch?: boolean;
}): Promise<{ discordSent: boolean; telegramSent: boolean; errors: string[] }> {
  const result = { discordSent: false, telegramSent: false, errors: [] as string[] };
  try {
    const [row] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, params.userId))
      .limit(1);

    if (!row) return result;
    if (!params.forceDispatch && !row.channelAlertsEnabled) return result;

    const tp = params.tradePlan;
    const planText = tp
      ? [
          `${params.symbol} · ${tp.action} (${tp.alignedTimeframes}/${Math.max(1, tp.totalTimeframes)} TFs · R:R ${tp.riskReward1}:1)`,
          `Entry : ${formatConsensusPrice(tp.entryPrice)}`,
          `Tp 1  : ${formatConsensusPrice(tp.takeProfit1)} (+${Math.abs(tp.tp1Pct).toFixed(2)}%)`,
          `Tp 2  : ${formatConsensusPrice(tp.takeProfit2)} (+${Math.abs(tp.tp2Pct).toFixed(2)}%)`,
          `SL    : ${formatConsensusPrice(tp.stopLoss)} (-${Math.abs(tp.slPct).toFixed(2)}%)`,
        ].join('\n')
      : params.message.slice(0, 1200);

    // 1. Discord Webhook (verified strict allowlist)
    if (row.discordWebhookUrlEnc) {
      const url = decryptSecretValue(row.discordWebhookUrlEnc);
      const urlCheck = validateDiscordWebhookUrl(url);
      if (urlCheck.ok && urlCheck.normalized) {
        try {
          const color =
            tp?.action === 'LONG' ? 0x10b981 : tp?.action === 'SHORT' ? 0xf43f5e : 0x38bdf8;
          const resp = await fetch(urlCheck.normalized, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: 'Qubrix Quant Alerts',
              embeds: [
                {
                  title: params.title.slice(0, 180),
                  description: `\`\`\`\n${planText}\n\`\`\``,
                  color,
                  footer: { text: 'Qubrix by Zorted Labs · MTF Consensus' },
                  timestamp: new Date().toISOString(),
                },
              ],
            }),
            signal: AbortSignal.timeout(8000),
          });
          if (resp.ok) {
            result.discordSent = true;
          } else {
            result.errors.push(`Discord HTTP ${resp.status}`);
          }
        } catch (err) {
          result.errors.push(err instanceof Error ? err.message : 'Discord dispatch failed');
        }
      }
    }

    // 2. Telegram Bot API (strictly api.telegram.org)
    if (row.telegramBotTokenEnc && row.telegramChatId) {
      const botToken = decryptSecretValue(row.telegramBotTokenEnc);
      const tokenCheck = validateTelegramCredentials(botToken, row.telegramChatId);
      if (botToken && tokenCheck.ok) {
        try {
          const textBody = sanitizeNonManualTelegramText(`⚡ ${params.title}\n\n${planText}`);
          const tgResp = await fetch(
            `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: row.telegramChatId,
                text: textBody.slice(0, 3800),
                disable_web_page_preview: true,
              }),
              signal: AbortSignal.timeout(8000),
            }
          );
          if (tgResp.ok) {
            result.telegramSent = true;
          } else {
            const tgErr = await tgResp.text().catch(() => '');
            result.errors.push(`Telegram HTTP ${tgResp.status}${tgErr ? `: ${tgErr.slice(0, 80)}` : ''}`);
          }
        } catch (err) {
          result.errors.push(err instanceof Error ? err.message : 'Telegram dispatch failed');
        }
      }
    }
  } catch (err) {
    result.errors.push(err instanceof Error ? err.message : 'Channel dispatch failed');
  }
  return result;
}
