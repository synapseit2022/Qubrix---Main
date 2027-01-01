import crypto from 'node:crypto';
import net from 'node:net';
import nodemailer from 'nodemailer';
import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { emailCampaigns, emailDeliveryLogs, smtpSettings, users } from '../../src/db/schema.ts';
import {
  EmailCampaignDto,
  EmailDeliveryLogDto,
  MailAudienceFilter,
  PackageSlug,
  SmtpSecurityMode,
  SmtpSettingsDto,
} from '../../src/types/access.ts';
import type { EmailDesignConfigDto, EmailThemePreset } from '../../src/types/mail.ts';
import { ConsensusTradePlan } from '../../src/types/quant.ts';
import { formatConsensusPrice } from '../quant/consensus.ts';
import { EMAIL_THEME_PALETTES, sanitizeHexColor } from './mailTemplates.ts';
import {
  buildUnsubscribeUrl,
  getMailDesignConfig,
  incrementTemplateUsage,
  listMarketingContacts,
  markContactsEmailed,
} from './mailMarketingService.ts';
import { generateQubrixOverviewPdf } from './qubrixPdfService.ts';

const PRIMARY_KEY = 'primary';

function getEncryptionKey(): Buffer {
  const secret =
    process.env.SMTP_ENCRYPTION_KEY?.trim() ||
    process.env.SITE_SESSION_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    'qubrix-smtp-vault-key-v1';
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptSmtpPassword(plain: string): string {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSmtpPassword(encoded: string): string {
  if (!encoded) return '';
  const parts = encoded.split(':');
  if (parts.length !== 3) return '';
  try {
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const data = Buffer.from(parts[2], 'hex');
    if (iv.length !== 12 || tag.length !== 16) return '';
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function stripCrlf(value: string): string {
  return value.replace(/[\r\n\0]+/g, ' ').trim();
}

export function isValidEmail(email: string): boolean {
  const clean = stripCrlf(email);
  if (!clean || clean.length > 254) return false;
  return /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/.test(clean);
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (net.isIPv4(lower)) {
    const [a, b] = lower.split('.').map(Number);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(lower)) {
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice(7);
      if (net.isIPv4(mapped)) return isPrivateOrLoopbackIp(mapped);
    }
    return false;
  }
  return false;
}

export function validateSmtpHost(rawHost: string): { ok: boolean; host: string; error?: string } {
  const host = stripCrlf(rawHost).toLowerCase();
  if (!host) {
    return { ok: true, host: '' };
  }
  if (host.length > 253 || /[\s/@\\:?#]/.test(host)) {
    return { ok: false, host, error: 'Invalid SMTP hostname format.' };
  }
  if (process.env.ALLOW_LOCAL_SMTP !== 'true') {
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      isPrivateOrLoopbackIp(host)
    ) {
      return {
        ok: false,
        host,
        error: 'Private, loopback, and local metadata hosts are not allowed for SMTP.',
      };
    }
  }
  if (net.isIP(host) === 0) {
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(host)) {
      return { ok: false, host, error: 'Enter a valid public SMTP domain (e.g., smtp.resend.com).' };
    }
  }
  return { ok: true, host };
}

function getEnvSmtpFallback() {
  const host = process.env.SMTP_HOST?.trim() || '';
  const port = Number(process.env.SMTP_PORT || 587);
  const username = process.env.SMTP_USER?.trim() || '';
  const password = process.env.SMTP_PASS?.trim() || '';
  const fromEmail = process.env.SMTP_FROM_EMAIL?.trim() || username;
  const fromName = process.env.SMTP_FROM_NAME?.trim() || 'Qubrix Quantitative Terminal';
  return {
    configured: Boolean(host),
    host,
    port: Number.isFinite(port) && port >= 1 && port <= 65535 ? Math.round(port) : 587,
    username,
    password,
    fromEmail,
    fromName,
  };
}

export async function ensureSmtpRow() {
  await db
    .insert(smtpSettings)
    .values({
      key: PRIMARY_KEY,
      enabled: false,
      host: '',
      port: 587,
      securityMode: 'starttls',
      username: '',
      encryptedPassword: '',
      fromName: 'Qubrix Quantitative Terminal',
      fromEmail: '',
      replyTo: '',
      autoWelcomeEmail: false,
      autoUpgradeEmail: true,
      lastTestStatus: 'untested',
      lastTestError: '',
    })
    .onConflictDoNothing({ target: smtpSettings.key });

  const [row] = await db
    .select()
    .from(smtpSettings)
    .where(eq(smtpSettings.key, PRIMARY_KEY))
    .limit(1);
  return row;
}

function resolveEffectiveSmtpConfig(row: Awaited<ReturnType<typeof ensureSmtpRow>>) {
  const env = getEnvSmtpFallback();
  const useEnvFallback = !row.host && env.configured;
  const host = row.host || env.host;
  const port = row.host ? row.port : env.port;
  const securityMode = (['starttls', 'smtps', 'plain'].includes(row.securityMode)
    ? row.securityMode
    : port === 465
    ? 'smtps'
    : 'starttls') as SmtpSecurityMode;
  const username = row.username || (useEnvFallback ? env.username : '');
  const password = row.encryptedPassword
    ? decryptSmtpPassword(row.encryptedPassword)
    : useEnvFallback
    ? env.password
    : '';
  const fromName = row.fromName || env.fromName || 'Qubrix Quantitative Terminal';
  const fromEmail = row.fromEmail || env.fromEmail || username;
  const replyTo = row.replyTo || fromEmail;

  return {
    enabled: Boolean(row.enabled || useEnvFallback),
    envManaged: useEnvFallback,
    host,
    port,
    securityMode,
    username,
    password,
    hasPassword: Boolean(password),
    fromName,
    fromEmail,
    replyTo,
    autoWelcomeEmail: Boolean(row.autoWelcomeEmail),
    autoUpgradeEmail: Boolean(row.autoUpgradeEmail),
    lastVerifiedAt: row.lastVerifiedAt ? row.lastVerifiedAt.toISOString() : null,
    lastTestStatus: (['untested', 'ok', 'error'].includes(row.lastTestStatus)
      ? row.lastTestStatus
      : 'untested') as 'untested' | 'ok' | 'error',
    lastTestError: row.lastTestError || '',
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getSmtpSettingsDto(): Promise<SmtpSettingsDto> {
  const row = await ensureSmtpRow();
  const cfg = resolveEffectiveSmtpConfig(row);
  return {
    enabled: cfg.enabled,
    host: cfg.host,
    port: cfg.port,
    securityMode: cfg.securityMode,
    username: cfg.username,
    hasPassword: cfg.hasPassword,
    envManaged: cfg.envManaged,
    fromName: cfg.fromName,
    fromEmail: cfg.fromEmail,
    replyTo: cfg.replyTo,
    autoWelcomeEmail: cfg.autoWelcomeEmail,
    autoUpgradeEmail: cfg.autoUpgradeEmail,
    lastVerifiedAt: cfg.lastVerifiedAt,
    lastTestStatus: cfg.lastTestStatus,
    lastTestError: cfg.lastTestError,
    updatedAt: cfg.updatedAt,
  };
}

export async function updateSmtpSettings(patch: {
  enabled?: boolean;
  host?: string;
  port?: number;
  securityMode?: SmtpSecurityMode;
  username?: string;
  password?: string;
  clearPassword?: boolean;
  fromName?: string;
  fromEmail?: string;
  replyTo?: string;
  autoWelcomeEmail?: boolean;
  autoUpgradeEmail?: boolean;
}): Promise<{ ok: boolean; settings?: SmtpSettingsDto; error?: string; statusCode?: number }> {
  const row = await ensureSmtpRow();

  let nextHost = row.host;
  if (typeof patch.host === 'string') {
    const validated = validateSmtpHost(patch.host);
    if (!validated.ok) {
      return { ok: false, statusCode: 400, error: validated.error };
    }
    nextHost = validated.host;
  }

  let nextPort = row.port;
  if (typeof patch.port === 'number' && Number.isFinite(patch.port)) {
    const p = Math.round(patch.port);
    if (p < 1 || p > 65535) {
      return { ok: false, statusCode: 400, error: 'SMTP port must be between 1 and 65535.' };
    }
    nextPort = p;
  }

  const nextSecurityMode: SmtpSecurityMode =
    patch.securityMode && ['starttls', 'smtps', 'plain'].includes(patch.securityMode)
      ? patch.securityMode
      : (row.securityMode as SmtpSecurityMode);

  const nextFromEmail =
    typeof patch.fromEmail === 'string' ? stripCrlf(patch.fromEmail) : row.fromEmail;
  if (nextFromEmail && !isValidEmail(nextFromEmail)) {
    return { ok: false, statusCode: 400, error: 'From Email must be a valid email address.' };
  }

  const nextReplyTo = typeof patch.replyTo === 'string' ? stripCrlf(patch.replyTo) : row.replyTo;
  if (nextReplyTo && !isValidEmail(nextReplyTo)) {
    return { ok: false, statusCode: 400, error: 'Reply-To Email must be a valid email address.' };
  }

  const nextEnabled = typeof patch.enabled === 'boolean' ? patch.enabled : row.enabled;
  if (nextEnabled && !nextHost && !getEnvSmtpFallback().configured) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Enter an SMTP host before enabling outbound mail delivery.',
    };
  }

  let nextEncryptedPassword = row.encryptedPassword;
  if (patch.clearPassword) {
    nextEncryptedPassword = '';
  } else if (typeof patch.password === 'string' && patch.password.length > 0) {
    nextEncryptedPassword = encryptSmtpPassword(patch.password);
  }

  await db
    .update(smtpSettings)
    .set({
      enabled: nextEnabled,
      host: nextHost,
      port: nextPort,
      securityMode: nextSecurityMode,
      username: typeof patch.username === 'string' ? stripCrlf(patch.username).slice(0, 200) : row.username,
      encryptedPassword: nextEncryptedPassword,
      fromName:
        typeof patch.fromName === 'string'
          ? stripCrlf(patch.fromName).slice(0, 120) || 'Qubrix Quantitative Terminal'
          : row.fromName,
      fromEmail: nextFromEmail.slice(0, 200),
      replyTo: nextReplyTo.slice(0, 200),
      autoWelcomeEmail:
        typeof patch.autoWelcomeEmail === 'boolean'
          ? patch.autoWelcomeEmail
          : row.autoWelcomeEmail,
      autoUpgradeEmail:
        typeof patch.autoUpgradeEmail === 'boolean'
          ? patch.autoUpgradeEmail
          : row.autoUpgradeEmail,
      updatedAt: new Date(),
    })
    .where(eq(smtpSettings.key, PRIMARY_KEY));

  const dto = await getSmtpSettingsDto();
  return { ok: true, settings: dto };
}

function buildTransporter(cfg: ReturnType<typeof resolveEffectiveSmtpConfig>, pooled = false) {
  const hostCheck = validateSmtpHost(cfg.host);
  if (!cfg.host || !hostCheck.ok) {
    throw new Error(hostCheck.error || 'SMTP host is not configured.');
  }

  return nodemailer.createTransport({
    host: hostCheck.host,
    port: cfg.port,
    secure: cfg.securityMode === 'smtps',
    requireTLS: cfg.securityMode === 'starttls',
    ignoreTLS: cfg.securityMode === 'plain',
    auth: cfg.username
      ? {
          user: cfg.username,
          pass: cfg.password,
        }
      : undefined,
    pool: pooled,
    maxConnections: pooled ? 3 : 1,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
}

export function parseAndValidateDirectRecipients(
  rawInput: string | string[],
  maxRecipients = 25
): {
  validEmails: string[];
  invalidTokens: string[];
  exceededLimit: boolean;
} {
  const rawTokens = Array.isArray(rawInput)
    ? rawInput.flatMap((entry) => String(entry || '').split(/[\s,;]+/))
    : String(rawInput || '').split(/[\s,;]+/);

  const seen = new Set<string>();
  const validEmails: string[] = [];
  const invalidTokens: string[] = [];

  for (const raw of rawTokens) {
    const clean = stripCrlf(raw);
    if (!clean) continue;
    if (!isValidEmail(clean)) {
      invalidTokens.push(clean.slice(0, 100));
      continue;
    }
    const lower = clean.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      validEmails.push(lower);
    }
  }

  return {
    validEmails,
    invalidTokens,
    exceededLimit: validEmails.length > maxRecipients,
  };
}

export function renderBrandedHtmlEmail(params: {
  subject: string;
  bodyText: string;
  recipientName: string;
  recipientEmail: string;
  packageSlug: string;
  appOrigin: string;
  ctaHref?: string;
  ctaLabel?: string;
  preheader?: string;
  highlights?: string[];
  couponCode?: string;
  discountPct?: string;
  pdfUrl?: string;
  pdfAttached?: boolean;
  design?: Partial<EmailDesignConfigDto> | null;
  themeOverride?: EmailThemePreset | null;
  detailsRows?: Array<{ label: string; value: string; highlight?: boolean }>;
  tradePlan?: ConsensusTradePlan | null;
  isExternalRecipient?: boolean;
  showUnsubscribe?: boolean;
}): { html: string; text: string; renderedSubject: string } {
  const safeName = params.recipientName || params.recipientEmail.split('@')[0] || 'Trader';
  const safePkg = (params.packageSlug || 'external').toUpperCase();
  const safeOrigin = (params.appOrigin || 'https://qubrix.app').replace(/\/+$/, '');
  const designCfg = params.design || null;

  const themeId: EmailThemePreset =
    params.themeOverride && EMAIL_THEME_PALETTES[params.themeOverride]
      ? params.themeOverride
      : designCfg?.themePreset && EMAIL_THEME_PALETTES[designCfg.themePreset]
      ? designCfg.themePreset
      : 'obsidian';
  const palette = EMAIL_THEME_PALETTES[themeId];
  const accent = params.themeOverride
    ? palette.defaultAccent
    : sanitizeHexColor(designCfg?.accentColor, palette.defaultAccent);

  const brandName = stripCrlf(designCfg?.brandName || 'Qubrix Quantitative Terminal').slice(0, 80);
  const brandTagline = stripCrlf(designCfg?.brandTagline || 'Qubrix · Zorted Labs').slice(0, 120);
  const logoText = stripCrlf(designCfg?.logoText || 'Q').slice(0, 3).toUpperCase() || 'Q';
  const headerStyle = designCfg?.headerStyle || 'band';
  const footerText = stripCrlf(
    designCfg?.footerText || 'Qubrix Quantitative Terminal · Engineered by Zorted Labs.'
  ).slice(0, 240);
  const companyAddress = stripCrlf(designCfg?.companyAddress || '').slice(0, 180);
  const supportEmail =
    designCfg?.supportEmail && isValidEmail(designCfg.supportEmail) ? designCfg.supportEmail : '';
  const websiteUrl =
    designCfg?.websiteUrl && /^https?:\/\//i.test(designCfg.websiteUrl)
      ? designCfg.websiteUrl
      : safeOrigin;
  const telegramUrl =
    designCfg?.telegramUrl && /^https?:\/\//i.test(designCfg.telegramUrl) ? designCfg.telegramUrl : '';
  const includeRiskDisclaimer = designCfg?.includeRiskDisclaimer !== false;
  const showUnsubscribe =
    params.showUnsubscribe !== undefined
      ? params.showUnsubscribe
      : designCfg?.includeUnsubscribe !== false;

  const safeCoupon = stripCrlf(params.couponCode || 'QUBRIX25').slice(0, 48);
  const safeDiscount = stripCrlf(params.discountPct || '25%').slice(0, 24);
  const safePdfUrl =
    params.pdfUrl && /^https?:\/\//i.test(params.pdfUrl.trim())
      ? params.pdfUrl.trim()
      : `${safeOrigin}/api/public/qubrix-brochure.pdf`;
  const unsubUrl = buildUnsubscribeUrl(safeOrigin, params.recipientEmail || 'member@qubrix.app');

  const rawCta = (params.ctaHref || '').trim();
  const safeCtaHref = /^https?:\/\//i.test(rawCta)
    ? rawCta
    : rawCta.startsWith('/')
    ? `${safeOrigin}${rawCta}`
    : safeOrigin;
  const safeCtaLabelRaw = stripCrlf(
    params.ctaLabel || designCfg?.defaultCtaLabel || 'Open Qubrix Terminal'
  ).slice(0, 80);

  const applyTokens = (raw: string, escapeValues: boolean) => {
    const val = (v: string) => (escapeValues ? escapeHtml(v) : v);
    const base = escapeValues ? escapeHtml(raw) : raw;
    return base
      .replace(/\{\{\s*name\s*\}\}/gi, val(safeName))
      .replace(/\{\{\s*email\s*\}\}/gi, val(params.recipientEmail))
      .replace(/\{\{\s*package\s*\}\}/gi, val(safePkg))
      .replace(/\{\{\s*app_url\s*\}\}/gi, val(safeOrigin))
      .replace(/\{\{\s*coupon_code\s*\}\}/gi, val(safeCoupon))
      .replace(/\{\{\s*discount_pct\s*\}\}/gi, val(safeDiscount))
      .replace(/\{\{\s*pdf_url\s*\}\}/gi, val(safePdfUrl))
      .replace(/\{\{\s*unsubscribe_url\s*\}\}/gi, val(unsubUrl));
  };

  const renderedSubject = stripCrlf(applyTokens(params.subject, false)).slice(0, 200);
  const renderedPreheader = stripCrlf(applyTokens(params.preheader || '', false)).slice(0, 180);
  const renderedCtaLabel = stripCrlf(applyTokens(safeCtaLabelRaw, false)).slice(0, 80);
  const plainTextLines = [applyTokens(params.bodyText, false)];
  if (Array.isArray(params.highlights) && params.highlights.length > 0) {
    plainTextLines.push('', 'KEY HIGHLIGHTS:');
    for (const h of params.highlights) {
      if (h.trim()) plainTextLines.push(`• ${applyTokens(h.trim(), false)}`);
    }
  }
  plainTextLines.push('', `${renderedCtaLabel}: ${safeCtaHref}`);
  if (params.pdfAttached) {
    plainTextLines.push(`Platform Overview PDF: ${safePdfUrl}`);
  }
  if (showUnsubscribe) {
    plainTextLines.push('', `Unsubscribe: ${unsubUrl}`);
  }
  const plainText = plainTextLines.join('\n');

  const htmlBodyParagraphs = applyTokens(params.bodyText, true)
    .split(/\n{2,}/)
    .map(
      (block) =>
        `<p style="margin:0 0 14px 0;color:${palette.bodyColor};font-size:14px;line-height:1.68;">${block.replace(
          /\n/g,
          '<br />'
        )}</p>`
    )
    .join('');

  const validHighlights = Array.isArray(params.highlights)
    ? params.highlights.map((h) => h.trim()).filter(Boolean).slice(0, 8)
    : [];
  const htmlHighlightsBlock =
    validHighlights.length > 0
      ? `<div style="margin:18px 0;padding:16px 18px;background-color:${palette.highlightBg};border:1px solid ${palette.panelBorder};border-radius:10px;">
          <div style="font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:${palette.eyebrowColor};margin-bottom:10px;">Key Highlights</div>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            ${validHighlights
              .map(
                (item) => `<tr>
                  <td style="width:18px;vertical-align:top;padding:3px 6px 3px 0;color:${accent};font-size:13px;font-weight:700;">&#10003;</td>
                  <td style="padding:3px 0;color:${palette.highlightText};font-size:13px;line-height:1.5;">${applyTokens(item, true)}</td>
                </tr>`
              )
              .join('')}
          </table>
        </div>`
      : '';

  const htmlPdfBlock = params.pdfAttached
    ? `<div style="margin:16px 0;padding:13px 16px;background-color:${palette.panelBg};border:1px solid ${palette.panelBorder};border-radius:10px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td style="vertical-align:middle;padding-right:12px;">
              <div style="font-size:12px;font-weight:700;color:${palette.eyebrowColor};">PDF Guide Attached: What Is Qubrix?</div>
              <div style="font-size:11px;color:${palette.mutedColor};margin-top:2px;">Complete platform architecture, modules &amp; live subscription tiers.</div>
            </td>
            <td align="right" style="vertical-align:middle;white-space:nowrap;">
              <a href="${escapeHtml(safePdfUrl)}" style="display:inline-block;padding:7px 12px;background-color:${palette.badgeBg};border:1px solid ${palette.panelBorder};color:${palette.badgeText};text-decoration:none;font-size:11px;font-weight:700;border-radius:6px;">Download PDF</a>
            </td>
          </tr>
        </table>
      </div>`
    : '';

  const tp = params.tradePlan;
  const actionColor =
    tp?.action === 'LONG' ? '#34D399' : tp?.action === 'SHORT' ? '#FB7185' : '#FBBF24';
  const htmlTradePlanBlock = tp
    ? `<div style="margin:18px 0;padding:16px 18px;background-color:${palette.panelBg};border:1px solid ${palette.panelBorder};border-radius:10px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;">
        <div style="font-size:12px;font-weight:700;color:${actionColor};letter-spacing:0.06em;margin-bottom:10px;text-transform:uppercase;">
          ${escapeHtml(tp.action)} · ${tp.alignedTimeframes}/${Math.max(1, tp.totalTimeframes)} Timeframes Aligned · R:R ${tp.riskReward1}x
        </div>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;color:${palette.highlightText};">
          <tr>
            <td style="padding:4px 0;color:${palette.mutedColor};width:90px;">Entry</td>
            <td style="padding:4px 0;font-weight:700;">: ${escapeHtml(formatConsensusPrice(tp.entryPrice))}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:${palette.mutedColor};">TP 1</td>
            <td style="padding:4px 0;font-weight:700;color:#10B981;">: ${escapeHtml(formatConsensusPrice(tp.takeProfit1))} (+${Math.abs(tp.tp1Pct).toFixed(2)}%)</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:${palette.mutedColor};">TP 2</td>
            <td style="padding:4px 0;font-weight:700;color:#059669;">: ${escapeHtml(formatConsensusPrice(tp.takeProfit2))} (+${Math.abs(tp.tp2Pct).toFixed(2)}%)</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:${palette.mutedColor};">SL</td>
            <td style="padding:4px 0;font-weight:700;color:#F43F5E;">: ${escapeHtml(formatConsensusPrice(tp.stopLoss))} (-${Math.abs(tp.slPct).toFixed(2)}%)</td>
          </tr>
        </table>
        <div style="margin-top:10px;padding-top:8px;border-top:1px solid ${palette.footerBorder};font-size:11px;color:${palette.mutedColor};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
          ${escapeHtml(tp.validUntilCondition)}
        </div>
      </div>`
    : '';

  const htmlDetailsBlock =
    Array.isArray(params.detailsRows) && params.detailsRows.length > 0
      ? `<div style="margin:18px 0;padding:16px 18px;background-color:${palette.panelBg};border:1px solid ${palette.panelBorder};border-radius:10px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;color:${palette.bodyColor};">
            ${params.detailsRows
              .map(
                (row) => `<tr>
                  <td style="padding:5px 0;color:${palette.mutedColor};width:140px;vertical-align:top;">${escapeHtml(row.label)}</td>
                  <td style="padding:5px 0;font-weight:${row.highlight ? '700' : '600'};color:${
                    row.highlight ? '#10B981' : palette.highlightText
                  };font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;word-break:break-word;">${escapeHtml(
                    row.value
                  )}</td>
                </tr>`
              )
              .join('')}
          </table>
        </div>`
      : '';

  const headerHtml =
    headerStyle === 'hero'
      ? `<tr>
          <td style="height:4px;background-color:${accent};font-size:0;line-height:0;">&nbsp;</td>
        </tr>
        <tr>
          <td style="padding:28px 28px 24px 28px;background-color:${palette.headerBg};border-bottom:1px solid ${palette.headerBorder};text-align:center;">
            <div style="display:inline-block;width:40px;height:40px;line-height:40px;border-radius:10px;background-color:${accent};color:${palette.ctaText};font-size:18px;font-weight:800;text-align:center;margin-bottom:10px;">${escapeHtml(logoText)}</div>
            <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:${palette.eyebrowColor};font-weight:700;">${escapeHtml(brandTagline)}</div>
            <h1 style="margin:10px 0 0 0;font-size:21px;line-height:1.3;color:${palette.titleColor};font-weight:800;">${escapeHtml(renderedSubject)}</h1>
          </td>
        </tr>`
      : headerStyle === 'minimal'
      ? `<tr>
          <td style="padding:22px 28px 16px 28px;background-color:${palette.cardBg};border-bottom:2px solid ${accent};">
            <div style="font-size:12px;font-weight:700;color:${accent};letter-spacing:0.06em;text-transform:uppercase;">${escapeHtml(brandName)}</div>
            <h1 style="margin:8px 0 0 0;font-size:19px;line-height:1.35;color:${palette.id === 'executive' ? '#0F172A' : palette.titleColor};font-weight:700;">${escapeHtml(renderedSubject)}</h1>
          </td>
        </tr>`
      : `<tr>
          <td style="height:3px;background-color:${accent};font-size:0;line-height:0;">&nbsp;</td>
        </tr>
        <tr>
          <td style="padding:22px 28px;background-color:${palette.headerBg};border-bottom:1px solid ${palette.headerBorder};">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              <tr>
                <td style="width:38px;vertical-align:middle;padding-right:12px;">
                  <div style="width:34px;height:34px;line-height:34px;border-radius:8px;background-color:${accent};color:${palette.ctaText};font-size:16px;font-weight:800;text-align:center;">${escapeHtml(logoText)}</div>
                </td>
                <td style="vertical-align:middle;">
                  <div style="font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:${palette.eyebrowColor};font-weight:700;">${escapeHtml(brandTagline)}</div>
                  <div style="font-size:12px;color:${palette.mutedColor};margin-top:1px;">${escapeHtml(brandName)}</div>
                </td>
              </tr>
            </table>
            <h1 style="margin:14px 0 0 0;font-size:19px;line-height:1.35;color:${palette.titleColor};font-weight:700;">${escapeHtml(renderedSubject)}</h1>
          </td>
        </tr>`;

  const footerLinks: string[] = [
    `<a href="${escapeHtml(websiteUrl)}" style="color:${palette.eyebrowColor};text-decoration:none;">Website</a>`,
  ];
  if (telegramUrl) {
    footerLinks.push(
      `<a href="${escapeHtml(telegramUrl)}" style="color:${palette.eyebrowColor};text-decoration:none;">Telegram</a>`
    );
  }
  if (supportEmail) {
    footerLinks.push(
      `<a href="mailto:${escapeHtml(supportEmail)}" style="color:${palette.eyebrowColor};text-decoration:none;">Support</a>`
    );
  }
  if (showUnsubscribe) {
    footerLinks.push(
      `<a href="${escapeHtml(unsubUrl)}" style="color:${palette.mutedColor};text-decoration:underline;">Unsubscribe</a>`
    );
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${escapeHtml(renderedSubject)}</title>
</head>
<body style="margin:0;padding:0;background-color:${palette.outerBg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  ${
    renderedPreheader
      ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(renderedPreheader)}</div>`
      : ''
  }
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:${palette.outerBg};padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:${palette.cardBg};border:1px solid ${palette.cardBorder};border-radius:14px;overflow:hidden;">
          ${headerHtml}
          <tr>
            <td style="padding:26px 28px;">
              ${htmlBodyParagraphs}
              ${htmlHighlightsBlock}
              ${htmlDetailsBlock}
              ${htmlTradePlanBlock}
              ${htmlPdfBlock}
              <div style="margin-top:22px;padding-top:18px;border-top:1px solid ${palette.footerBorder};${
                headerStyle === 'hero' ? 'text-align:center;' : ''
              }">
                <a href="${escapeHtml(
                  safeCtaHref
                )}" style="display:inline-block;padding:12px 24px;background-color:${accent};color:${palette.ctaText};text-decoration:none;font-size:13px;font-weight:700;border-radius:8px;letter-spacing:0.01em;">${escapeHtml(
                  renderedCtaLabel
                )}</a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:${palette.footerBg};border-top:1px solid ${palette.footerBorder};font-size:11px;color:${palette.mutedColor};line-height:1.55;">
              <div style="margin-bottom:6px;color:${palette.bodyColor};font-weight:600;">${escapeHtml(footerText)}</div>
              ${
                params.isExternalRecipient
                  ? `<div style="margin-bottom:6px;">${companyAddress ? escapeHtml(companyAddress) : 'Qubrix Official Mail Desk · Zorted Labs'}</div>`
                  : `<div style="margin-bottom:6px;">Member Tier: <strong>${escapeHtml(safePkg)}</strong>${
                      companyAddress ? ` · ${escapeHtml(companyAddress)}` : ''
                    }</div>`
              }
              <div style="margin-bottom:${includeRiskDisclaimer ? '8px' : '0'};">${footerLinks.join(' &nbsp;·&nbsp; ')}</div>
              ${
                includeRiskDisclaimer
                  ? `<div style="font-size:10px;opacity:0.78;line-height:1.45;">Informational analytics only — not personalized financial advice. Trading cryptocurrencies and derivatives carries risk.</div>`
                  : ''
              }
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { html, text: plainText, renderedSubject };
}

export async function verifyAndTestSmtpConnection(params: {
  testEmail?: string;
  appOrigin?: string;
}): Promise<{ ok: boolean; message: string; settings: SmtpSettingsDto; statusCode?: number }> {
  const row = await ensureSmtpRow();
  const cfg = resolveEffectiveSmtpConfig(row);

  if (!cfg.host) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Configure an SMTP host first before testing.',
      settings: await getSmtpSettingsDto(),
    };
  }

  if (params.testEmail && !isValidEmail(params.testEmail)) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Enter a valid recipient email address for the test message.',
      settings: await getSmtpSettingsDto(),
    };
  }

  try {
    const transporter = buildTransporter(cfg, false);
    await transporter.verify();

    let message = `SMTP handshake verified (${cfg.host}:${cfg.port} · ${cfg.securityMode.toUpperCase()}).`;

    if (params.testEmail) {
      const fromAddr = isValidEmail(cfg.fromEmail) ? cfg.fromEmail : cfg.username;
      if (!fromAddr || !isValidEmail(fromAddr)) {
        throw new Error('Set a valid From Email address before sending a test message.');
      }
      const rendered = renderBrandedHtmlEmail({
        subject: 'Qubrix SMTP Connection Verified',
        bodyText: `Hello {{name}},\n\nYour outbound SMTP mail server (${cfg.host}:${cfg.port}) is connected and delivering member emails cleanly.\n\nYou can now broadcast announcements, upgrade confirmations, and onboarding updates directly from Admin Control.`,
        recipientName: 'Administrator',
        recipientEmail: params.testEmail,
        packageSlug: 'vip',
        appOrigin: params.appOrigin || 'https://qubrix.app',
      });

      const info = await transporter.sendMail({
        from: `"${stripCrlf(cfg.fromName)}" <${fromAddr}>`,
        to: stripCrlf(params.testEmail),
        replyTo: isValidEmail(cfg.replyTo) ? cfg.replyTo : fromAddr,
        subject: rendered.renderedSubject,
        text: rendered.text,
        html: rendered.html,
      });
      message = `Test email sent to ${params.testEmail} (ID: ${info.messageId || 'accepted'}).`;
    }

    await db
      .update(smtpSettings)
      .set({
        lastVerifiedAt: new Date(),
        lastTestStatus: 'ok',
        lastTestError: '',
        updatedAt: new Date(),
      })
      .where(eq(smtpSettings.key, PRIMARY_KEY));

    return { ok: true, message, settings: await getSmtpSettingsDto() };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'SMTP verification failed.';
    await db
      .update(smtpSettings)
      .set({
        lastTestStatus: 'error',
        lastTestError: errMsg.slice(0, 400),
        updatedAt: new Date(),
      })
      .where(eq(smtpSettings.key, PRIMARY_KEY));

    return {
      ok: false,
      statusCode: 400,
      message: errMsg,
      settings: await getSmtpSettingsDto(),
    };
  }
}

export async function sendMemberCampaignEmail(params: {
  subject: string;
  bodyText: string;
  audienceFilter: MailAudienceFilter;
  customUserIds?: number[];
  respectOptOut?: boolean;
  senderEmail: string;
  appOrigin: string;
  preheader?: string;
  highlights?: string[];
  ctaLabel?: string;
  ctaPath?: string;
  couponCode?: string;
  discountPct?: string;
  themeOverride?: EmailThemePreset | null;
  attachQubrixPdf?: boolean;
  templateSlug?: string;
}): Promise<{
  ok: boolean;
  campaign?: EmailCampaignDto;
  error?: string;
  statusCode?: number;
}> {
  const cleanSubject = stripCrlf(params.subject).slice(0, 200);
  const cleanBody = params.bodyText.trim().slice(0, 12_000);
  if (!cleanSubject || !cleanBody) {
    return { ok: false, statusCode: 400, error: 'Both email subject and message body are required.' };
  }

  const row = await ensureSmtpRow();
  const cfg = resolveEffectiveSmtpConfig(row);
  if (!cfg.enabled || !cfg.host) {
    return {
      ok: false,
      statusCode: 400,
      error: 'SMTP mail server is disabled or unconfigured. Save & enable SMTP settings first.',
    };
  }

  const fromAddr = isValidEmail(cfg.fromEmail) ? cfg.fromEmail : cfg.username;
  if (!fromAddr || !isValidEmail(fromAddr)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Configure a valid Sender From Email address in SMTP settings first.',
    };
  }

  const design = await getMailDesignConfig();
  const audStr = String(params.audienceFilter || 'all');

  type TargetRecipient = {
    userId: number | null;
    email: string;
    name: string;
    packageSlug: string;
    isExternal: boolean;
  };
  let targets: TargetRecipient[] = [];

  if (audStr === 'leads_all' || audStr.startsWith('leads_tag:')) {
    const tag = audStr.startsWith('leads_tag:') ? audStr.slice('leads_tag:'.length) : undefined;
    const contacts = await listMarketingContacts({
      tag,
      status: params.respectOptOut === false ? 'all' : 'subscribed',
    });
    targets = contacts
      .filter((c) => isValidEmail(c.email))
      .map((c) => ({
        userId: null,
        email: c.email,
        name: c.name || c.email.split('@')[0],
        packageSlug: c.tags[0] || 'lead',
        isExternal: true,
      }));
  } else {
    const allUsers = await db.select().from(users);
    const customSet = new Set((params.customUserIds || []).map(Number).filter((n) => Number.isFinite(n)));
    const respectOptOut = params.respectOptOut !== false;
    const targetPkgSlug = audStr.startsWith('package:') ? audStr.slice('package:'.length) : null;

    targets = allUsers
      .filter((u) => {
        if (!isValidEmail(u.email)) return false;
        if (audStr !== 'custom' && respectOptOut && !u.emailNotificationsEnabled) {
          return false;
        }
        if (targetPkgSlug) {
          return !u.isSuspended && u.packageSlug === targetPkgSlug;
        }
        switch (audStr) {
          case 'all':
          case 'active':
            return !u.isSuspended;
          case 'free':
          case 'pro':
          case 'vip':
            return !u.isSuspended && u.packageSlug === audStr;
          case 'apptesters':
            return !u.isSuspended && u.role === 'apptester';
          case 'admins':
            return u.role === 'admin';
          case 'custom':
            return customSet.has(u.id);
          default:
            return !u.isSuspended && u.packageSlug === audStr;
        }
      })
      .map((u) => ({
        userId: u.id,
        email: u.email,
        name: u.displayName || u.email.split('@')[0],
        packageSlug: u.packageSlug || 'free',
        isExternal: false,
      }));
  }

  if (targets.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'No eligible recipients match the selected audience and opt-in filters.',
    };
  }

  let pdfAttachment: Array<{ filename: string; content: Buffer; contentType: string }> | undefined;
  let pdfMetaUrl: string | undefined;
  if (params.attachQubrixPdf) {
    const { buffer, meta } = await generateQubrixOverviewPdf({ appOrigin: params.appOrigin });
    pdfAttachment = [
      {
        filename: meta.filename,
        content: buffer,
        contentType: 'application/pdf',
      },
    ];
    pdfMetaUrl = `${params.appOrigin.replace(/\/+$/, '')}/api/public/qubrix-brochure.pdf`;
  }

  const [campaignRow] = await db
    .insert(emailCampaigns)
    .values({
      subject: cleanSubject,
      bodyText: cleanBody,
      audienceFilter: audStr,
      recipientCount: targets.length,
      sentCount: 0,
      failedCount: 0,
      status: 'sent',
      senderEmail: stripCrlf(params.senderEmail).slice(0, 200),
      errorSummary: '',
    })
    .returning();

  const transporter = buildTransporter(cfg, true);
  let sentCount = 0;
  let failedCount = 0;
  let firstError = '';
  const deliveryRows: Array<typeof emailDeliveryLogs.$inferInsert> = [];
  const emailedLeads: string[] = [];

  for (const recipient of targets) {
    const rendered = renderBrandedHtmlEmail({
      subject: cleanSubject,
      bodyText: cleanBody,
      recipientName: recipient.name,
      recipientEmail: recipient.email,
      packageSlug: recipient.packageSlug,
      appOrigin: params.appOrigin,
      preheader: params.preheader,
      highlights: params.highlights,
      ctaLabel: params.ctaLabel,
      ctaHref: params.ctaPath,
      couponCode: params.couponCode,
      discountPct: params.discountPct,
      design,
      themeOverride: params.themeOverride,
      pdfAttached: Boolean(params.attachQubrixPdf),
      pdfUrl: pdfMetaUrl,
      isExternalRecipient: recipient.isExternal,
    });

    try {
      const info = await transporter.sendMail({
        from: `"${stripCrlf(cfg.fromName)}" <${fromAddr}>`,
        to: stripCrlf(recipient.email),
        replyTo: isValidEmail(cfg.replyTo) ? cfg.replyTo : fromAddr,
        subject: rendered.renderedSubject,
        text: rendered.text,
        html: rendered.html,
        ...(pdfAttachment ? { attachments: pdfAttachment } : {}),
      });
      sentCount += 1;
      if (recipient.isExternal) emailedLeads.push(recipient.email);
      deliveryRows.push({
        campaignId: campaignRow.id,
        recipientUserId: recipient.userId,
        recipientEmail: recipient.email,
        recipientName: recipient.name,
        packageSlug: recipient.packageSlug,
        status: 'sent',
        messageId: String(info.messageId || '').slice(0, 200),
        error: '',
      });
    } catch (err) {
      failedCount += 1;
      const errMsg = err instanceof Error ? err.message : 'Delivery error';
      if (!firstError) firstError = errMsg;
      deliveryRows.push({
        campaignId: campaignRow.id,
        recipientUserId: recipient.userId,
        recipientEmail: recipient.email,
        recipientName: recipient.name,
        packageSlug: recipient.packageSlug,
        status: 'failed',
        messageId: '',
        error: errMsg.slice(0, 400),
      });
    }
  }

  if (emailedLeads.length > 0) await markContactsEmailed(emailedLeads);
  if (params.templateSlug && sentCount > 0) await incrementTemplateUsage(params.templateSlug);

  try {
    transporter.close();
  } catch {
    // ignore pool close errors
  }

  if (deliveryRows.length > 0) {
    await db.insert(emailDeliveryLogs).values(deliveryRows);
  }

  const finalStatus: 'sent' | 'partial' | 'failed' =
    failedCount === 0 ? 'sent' : sentCount > 0 ? 'partial' : 'failed';

  const [updatedCampaign] = await db
    .update(emailCampaigns)
    .set({
      sentCount,
      failedCount,
      status: finalStatus,
      errorSummary: firstError.slice(0, 400),
    })
    .where(eq(emailCampaigns.id, campaignRow.id))
    .returning();

  const savedDeliveries = await db
    .select()
    .from(emailDeliveryLogs)
    .where(eq(emailDeliveryLogs.campaignId, campaignRow.id))
    .orderBy(desc(emailDeliveryLogs.id))
    .limit(50);

  return {
    ok: finalStatus !== 'failed',
    statusCode: finalStatus === 'failed' ? 502 : 200,
    error: finalStatus === 'failed' ? firstError || 'Failed to deliver campaign.' : undefined,
    campaign: serializeCampaign(updatedCampaign, savedDeliveries),
  };
}

export async function sendDirectExternalEmail(params: {
  toEmails: string | string[];
  recipientName?: string;
  subject: string;
  bodyText: string;
  replyToOverride?: string;
  senderEmail: string;
  appOrigin: string;
  preheader?: string;
  highlights?: string[];
  ctaLabel?: string;
  ctaPath?: string;
  couponCode?: string;
  discountPct?: string;
  themeOverride?: EmailThemePreset | null;
  attachQubrixPdf?: boolean;
  templateSlug?: string;
}): Promise<{
  ok: boolean;
  campaign?: EmailCampaignDto;
  error?: string;
  statusCode?: number;
}> {
  const cleanSubject = stripCrlf(params.subject).slice(0, 200);
  const cleanBody = params.bodyText.trim().slice(0, 12_000);
  if (!cleanSubject || !cleanBody) {
    return { ok: false, statusCode: 400, error: 'Both email subject and message body are required.' };
  }

  const parsed = parseAndValidateDirectRecipients(params.toEmails, 25);
  if (parsed.invalidTokens.length > 0) {
    return {
      ok: false,
      statusCode: 400,
      error: `Invalid recipient email address: ${parsed.invalidTokens.slice(0, 3).join(', ')}`,
    };
  }
  if (parsed.exceededLimit) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Direct Mail allows up to 25 recipient addresses per dispatch.',
    };
  }
  if (parsed.validEmails.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Enter at least one valid recipient email address.',
    };
  }

  const cleanReplyTo = params.replyToOverride ? stripCrlf(params.replyToOverride) : '';
  if (cleanReplyTo && !isValidEmail(cleanReplyTo)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Reply-To override must be a valid email address.',
    };
  }

  const row = await ensureSmtpRow();
  const cfg = resolveEffectiveSmtpConfig(row);
  if (!cfg.enabled || !cfg.host) {
    return {
      ok: false,
      statusCode: 400,
      error: 'SMTP mail server is disabled or unconfigured. Save & enable SMTP settings first.',
    };
  }

  const fromAddr = isValidEmail(cfg.fromEmail) ? cfg.fromEmail : cfg.username;
  if (!fromAddr || !isValidEmail(fromAddr)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Configure a valid Sender From Email address in SMTP settings first.',
    };
  }

  const design = await getMailDesignConfig();
  let pdfAttachment: Array<{ filename: string; content: Buffer; contentType: string }> | undefined;
  let pdfMetaUrl: string | undefined;
  if (params.attachQubrixPdf) {
    const { buffer, meta } = await generateQubrixOverviewPdf({ appOrigin: params.appOrigin });
    pdfAttachment = [
      {
        filename: meta.filename,
        content: buffer,
        contentType: 'application/pdf',
      },
    ];
    pdfMetaUrl = `${params.appOrigin.replace(/\/+$/, '')}/api/public/qubrix-brochure.pdf`;
  }

  const cleanRecipientName = stripCrlf(params.recipientName || '').slice(0, 120);
  const effectiveReplyTo =
    cleanReplyTo || (isValidEmail(cfg.replyTo) ? cfg.replyTo : fromAddr);

  const [campaignRow] = await db
    .insert(emailCampaigns)
    .values({
      subject: cleanSubject,
      bodyText: cleanBody,
      audienceFilter: 'direct',
      recipientCount: parsed.validEmails.length,
      sentCount: 0,
      failedCount: 0,
      status: 'sent',
      senderEmail: stripCrlf(params.senderEmail).slice(0, 200),
      errorSummary: '',
    })
    .returning();

  const transporter = buildTransporter(cfg, parsed.validEmails.length > 1);
  let sentCount = 0;
  let failedCount = 0;
  let firstError = '';
  const deliveryRows: Array<typeof emailDeliveryLogs.$inferInsert> = [];

  for (const email of parsed.validEmails) {
    const resolvedName = cleanRecipientName || email.split('@')[0] || 'Recipient';
    const rendered = renderBrandedHtmlEmail({
      subject: cleanSubject,
      bodyText: cleanBody,
      recipientName: resolvedName,
      recipientEmail: email,
      packageSlug: 'external',
      appOrigin: params.appOrigin,
      preheader: params.preheader,
      highlights: params.highlights,
      ctaLabel: params.ctaLabel,
      ctaHref: params.ctaPath,
      couponCode: params.couponCode,
      discountPct: params.discountPct,
      design,
      themeOverride: params.themeOverride,
      pdfAttached: Boolean(params.attachQubrixPdf),
      pdfUrl: pdfMetaUrl,
      isExternalRecipient: true,
    });

    try {
      const info = await transporter.sendMail({
        from: `"${stripCrlf(cfg.fromName)}" <${fromAddr}>`,
        to: stripCrlf(email),
        replyTo: effectiveReplyTo,
        subject: rendered.renderedSubject,
        text: rendered.text,
        html: rendered.html,
        ...(pdfAttachment ? { attachments: pdfAttachment } : {}),
      });
      sentCount += 1;
      deliveryRows.push({
        campaignId: campaignRow.id,
        recipientUserId: null,
        recipientEmail: email,
        recipientName: resolvedName,
        packageSlug: 'external',
        status: 'sent',
        messageId: String(info.messageId || '').slice(0, 200),
        error: '',
      });
    } catch (err) {
      failedCount += 1;
      const errMsg = err instanceof Error ? err.message : 'Delivery error';
      if (!firstError) firstError = errMsg;
      deliveryRows.push({
        campaignId: campaignRow.id,
        recipientUserId: null,
        recipientEmail: email,
        recipientName: resolvedName,
        packageSlug: 'external',
        status: 'failed',
        messageId: '',
        error: errMsg.slice(0, 400),
      });
    }
  }
  if (params.templateSlug && sentCount > 0) await incrementTemplateUsage(params.templateSlug);

  try {
    transporter.close();
  } catch {
    // ignore pool close errors
  }

  if (deliveryRows.length > 0) {
    await db.insert(emailDeliveryLogs).values(deliveryRows);
  }

  const finalStatus: 'sent' | 'partial' | 'failed' =
    failedCount === 0 ? 'sent' : sentCount > 0 ? 'partial' : 'failed';

  const [updatedCampaign] = await db
    .update(emailCampaigns)
    .set({
      sentCount,
      failedCount,
      status: finalStatus,
      errorSummary: firstError.slice(0, 400),
    })
    .where(eq(emailCampaigns.id, campaignRow.id))
    .returning();

  const savedDeliveries = await db
    .select()
    .from(emailDeliveryLogs)
    .where(eq(emailDeliveryLogs.campaignId, campaignRow.id))
    .orderBy(desc(emailDeliveryLogs.id))
    .limit(50);

  return {
    ok: finalStatus !== 'failed',
    statusCode: finalStatus === 'failed' ? 502 : 200,
    error: finalStatus === 'failed' ? firstError || 'Failed to deliver direct email.' : undefined,
    campaign: serializeCampaign(updatedCampaign, savedDeliveries),
  };
}

export async function sendTransactionalUpgradeEmail(params: {
  userId: number;
  newPackageSlug: PackageSlug;
  appOrigin: string;
}): Promise<void> {
  try {
    const row = await ensureSmtpRow();
    const cfg = resolveEffectiveSmtpConfig(row);
    if (!cfg.enabled || !cfg.autoUpgradeEmail || !cfg.host) return;

    const [member] = await db.select().from(users).where(eq(users.id, params.userId)).limit(1);
    if (!member || !isValidEmail(member.email)) return;

    const fromAddr = isValidEmail(cfg.fromEmail) ? cfg.fromEmail : cfg.username;
    if (!fromAddr || !isValidEmail(fromAddr)) return;

    const tierLabel = params.newPackageSlug.toUpperCase();
    const rendered = renderBrandedHtmlEmail({
      subject: `Your Qubrix ${tierLabel} Tier Access is Now Active`,
      bodyText: `Hello {{name}},\n\nYour package upgrade request has been approved! Your account ({{email}}) now has active {{package}} tier privileges inside Qubrix Quantitative Terminal.\n\nSign in or refresh your workspace to explore all unlocked quantitative desks, live signals, and reports.`,
      recipientName: member.displayName || member.email.split('@')[0],
      recipientEmail: member.email,
      packageSlug: params.newPackageSlug,
      appOrigin: params.appOrigin,
    });

    const transporter = buildTransporter(cfg, false);
    await transporter.sendMail({
      from: `"${stripCrlf(cfg.fromName)}" <${fromAddr}>`,
      to: stripCrlf(member.email),
      replyTo: isValidEmail(cfg.replyTo) ? cfg.replyTo : fromAddr,
      subject: rendered.renderedSubject,
      text: rendered.text,
      html: rendered.html,
    });
  } catch (err) {
    console.error('Non-blocking transactional upgrade email failed:', err);
  }
}

export async function sendManualPaymentConfirmationEmail(params: {
  buyerEmail: string;
  buyerName?: string;
  orderRef: string;
  packageSlug: string;
  billingCycle: 'monthly' | 'annual';
  amountUsd: number;
  paymentChannel: string;
  txOrSessionRef: string;
  appOrigin: string;
}): Promise<{ status: 'confirmation_sent' | 'smtp_unconfigured' | 'failed'; note: string }> {
  try {
    if (!isValidEmail(params.buyerEmail)) {
      return { status: 'failed', note: 'Invalid recipient email address.' };
    }
    const row = await ensureSmtpRow();
    const cfg = resolveEffectiveSmtpConfig(row);
    if (!cfg.enabled || !cfg.host) {
      return {
        status: 'smtp_unconfigured',
        note: 'Order saved. Enable SMTP in Admin -> Mail & SMTP to dispatch confirmation emails automatically.',
      };
    }
    const fromAddr = isValidEmail(cfg.fromEmail) ? cfg.fromEmail : cfg.username;
    if (!fromAddr || !isValidEmail(fromAddr)) {
      return {
        status: 'smtp_unconfigured',
        note: 'Order saved. Configure a valid From Email in Admin -> Mail & SMTP.',
      };
    }

    const tierLabel =
      params.packageSlug === 'vip'
        ? 'VIP INSTITUTIONAL'
        : params.packageSlug === 'pro'
        ? 'PRO TRADER'
        : String(params.packageSlug || 'PAID').replace(/[_-]+/g, ' ').toUpperCase();
    const cleanName = stripCrlf(params.buyerName || params.buyerEmail.split('@')[0] || 'Trader');
    const cleanRef = stripCrlf(params.txOrSessionRef || params.orderRef);
    const cleanChannel = stripCrlf(params.paymentChannel || 'Manual Payment');
    const loginHref = `${params.appOrigin.replace(/\/+$/, '')}/?auth=1&email=${encodeURIComponent(
      params.buyerEmail
    )}&plan=${encodeURIComponent(params.packageSlug)}&orderRef=${encodeURIComponent(params.orderRef)}`;

    const bodyText = [
      `Hello {{name}},`,
      '',
      `We have received your manual payment submission for Qubrix ${tierLabel} (${params.billingCycle}).`,
      '',
      `Order Reference: ${params.orderRef}`,
      `Package & Billing: ${tierLabel} · ${params.billingCycle.toUpperCase()} ($${params.amountUsd.toFixed(2)} USD)`,
      `Payment Method: ${cleanChannel}`,
      `Submitted Reference / TxID: ${cleanRef}`,
      '',
      'Our billing team is verifying your transfer receipt. Once confirmed, you will immediately receive a follow-up email with your direct login access link and activated tier credentials.',
    ].join('\n');

    const rendered = renderBrandedHtmlEmail({
      subject: `Payment Confirmation Received · ${params.orderRef} (${tierLabel})`,
      bodyText,
      recipientName: cleanName,
      recipientEmail: params.buyerEmail,
      packageSlug: params.packageSlug,
      appOrigin: params.appOrigin,
      ctaHref: loginHref,
      ctaLabel: 'Open Qubrix Login & Order Status',
      detailsRows: [
        { label: 'Order Reference', value: params.orderRef, highlight: true },
        { label: 'Selected Package', value: `${tierLabel} (${params.billingCycle})` },
        { label: 'Amount Due', value: `$${params.amountUsd.toFixed(2)} USD` },
        { label: 'Payment Channel', value: cleanChannel },
        { label: 'Payment Proof / Ref', value: cleanRef },
        { label: 'Status', value: 'Pending Admin Verification' },
      ],
      isExternalRecipient: true,
    });

    const transporter = buildTransporter(cfg, false);
    const info = await transporter.sendMail({
      from: `"${stripCrlf(cfg.fromName)}" <${fromAddr}>`,
      to: stripCrlf(params.buyerEmail),
      replyTo: isValidEmail(cfg.replyTo) ? cfg.replyTo : fromAddr,
      subject: rendered.renderedSubject,
      text: rendered.text,
      html: rendered.html,
    });
    return {
      status: 'confirmation_sent',
      note: `Manual payment confirmation email sent to ${params.buyerEmail} (${info.messageId || 'accepted'}).`,
    };
  } catch (err) {
    console.error('Manual payment confirmation email error:', err);
    return {
      status: 'failed',
      note: err instanceof Error ? err.message : 'Unable to send confirmation email.',
    };
  }
}

export async function sendAutoPaymentLoginDetailsEmail(params: {
  buyerEmail: string;
  buyerName?: string;
  orderRef: string;
  packageSlug: string;
  billingCycle: 'monthly' | 'annual';
  amountUsd: number;
  paymentChannel: string;
  txOrSessionRef: string;
  activationCode?: string;
  grantedUntil?: Date | null;
  appOrigin: string;
}): Promise<{ status: 'login_details_sent' | 'smtp_unconfigured' | 'failed'; note: string }> {
  try {
    if (!isValidEmail(params.buyerEmail)) {
      return { status: 'failed', note: 'Invalid recipient email address.' };
    }
    const row = await ensureSmtpRow();
    const cfg = resolveEffectiveSmtpConfig(row);
    if (!cfg.enabled || !cfg.host) {
      return {
        status: 'smtp_unconfigured',
        note: 'Package activated. Enable SMTP in Admin -> Mail & SMTP to dispatch automatic login detail emails.',
      };
    }
    const fromAddr = isValidEmail(cfg.fromEmail) ? cfg.fromEmail : cfg.username;
    if (!fromAddr || !isValidEmail(fromAddr)) {
      return {
        status: 'smtp_unconfigured',
        note: 'Package activated. Configure a valid From Email in Admin -> Mail & SMTP.',
      };
    }

    const tierLabel =
      params.packageSlug === 'vip'
        ? 'VIP INSTITUTIONAL'
        : params.packageSlug === 'pro'
        ? 'PRO TRADER'
        : params.packageSlug === 'starter'
        ? 'STARTER'
        : String(params.packageSlug || 'PAID').replace(/[_-]+/g, ' ').toUpperCase();
    const cleanName = stripCrlf(params.buyerName || params.buyerEmail.split('@')[0] || 'Trader');
    const cleanRef = stripCrlf(params.txOrSessionRef || params.orderRef);
    const cleanChannel = stripCrlf(params.paymentChannel || 'Automatic Gateway');
    const cleanCode = stripCrlf(params.activationCode || '');
    const validUntilStr = params.grantedUntil
      ? new Date(params.grantedUntil).toISOString().slice(0, 10)
      : 'Active Subscription';

    const directLoginUrl = `${params.appOrigin.replace(/\/+$/, '')}/?auth=1&email=${encodeURIComponent(
      params.buyerEmail
    )}&plan=${encodeURIComponent(params.packageSlug)}${
      cleanCode ? `&coupon=${encodeURIComponent(cleanCode)}` : ''
    }&orderRef=${encodeURIComponent(params.orderRef)}`;

    const bodyText = [
      `Hello {{name}},`,
      '',
      `Your automatic payment has been verified and your Qubrix ${tierLabel} membership is now active!`,
      '',
      `Direct Login Link: ${directLoginUrl}`,
      `Registered Login Email: ${params.buyerEmail}`,
      ...(cleanCode ? [`Personal Activation Pass: ${cleanCode}`] : []),
      '',
      'How to enter your workspace:',
      `1. Click the "Sign In & Enter Qubrix" button below (or open the Direct Login Link above).`,
      `2. Sign In or Create Account using ${params.buyerEmail} (or Continue with Google using this email).`,
      `3. Your ${tierLabel} modules unlock automatically upon sign-in, and you will set your personal security lock password on first entry.`,
    ].join('\n');

    const detailsRows: Array<{ label: string; value: string; highlight?: boolean }> = [
      { label: 'Login Email', value: params.buyerEmail, highlight: true },
      { label: 'Active Package', value: `${tierLabel} (${params.billingCycle})`, highlight: true },
      ...(cleanCode ? [{ label: 'Activation Code', value: cleanCode, highlight: true }] : []),
      { label: 'Valid Through', value: validUntilStr },
      { label: 'Order Reference', value: params.orderRef },
      { label: 'Paid Via', value: `${cleanChannel} ($${params.amountUsd.toFixed(2)} USD)` },
      { label: 'Receipt / TX Ref', value: cleanRef },
    ];

    const rendered = renderBrandedHtmlEmail({
      subject: `Your Qubrix ${tierLabel} Login Details & Active Package (${params.orderRef})`,
      bodyText,
      recipientName: cleanName,
      recipientEmail: params.buyerEmail,
      packageSlug: params.packageSlug,
      appOrigin: params.appOrigin,
      ctaHref: directLoginUrl,
      ctaLabel: `Sign In & Unlock ${tierLabel}`,
      detailsRows,
      isExternalRecipient: false,
    });

    const transporter = buildTransporter(cfg, false);
    const info = await transporter.sendMail({
      from: `"${stripCrlf(cfg.fromName)}" <${fromAddr}>`,
      to: stripCrlf(params.buyerEmail),
      replyTo: isValidEmail(cfg.replyTo) ? cfg.replyTo : fromAddr,
      subject: rendered.renderedSubject,
      text: rendered.text,
      html: rendered.html,
    });
    return {
      status: 'login_details_sent',
      note: `Login details & activation pass emailed to ${params.buyerEmail} (${info.messageId || 'accepted'}).`,
    };
  } catch (err) {
    console.error('Auto payment login details email error:', err);
    return {
      status: 'failed',
      note: err instanceof Error ? err.message : 'Unable to send login details email.',
    };
  }
}

export async function sendSubscriptionInvoiceEmail(params: {
  buyerEmail: string;
  buyerName?: string;
  orderRef: string;
  invoiceNumber?: string;
  packageSlug: string;
  packageDisplayName?: string;
  billingCycle: 'monthly' | 'annual';
  originalAmountUsd?: number;
  discountAmountUsd?: number;
  couponCode?: string;
  amountUsd: number;
  paymentChannel: string;
  txOrSessionRef: string;
  grantedUntil?: Date | null;
  appOrigin: string;
}): Promise<{ status: 'invoice_sent' | 'smtp_unconfigured' | 'failed'; note: string }> {
  try {
    if (!isValidEmail(params.buyerEmail)) {
      return { status: 'failed', note: 'Invalid recipient email address.' };
    }
    const row = await ensureSmtpRow();
    const cfg = resolveEffectiveSmtpConfig(row);
    if (!cfg.enabled || !cfg.host) {
      return {
        status: 'smtp_unconfigured',
        note: 'SMTP is disabled. Enable SMTP in Admin -> Mail & SMTP to dispatch invoice emails.',
      };
    }
    const fromAddr = isValidEmail(cfg.fromEmail) ? cfg.fromEmail : cfg.username;
    if (!fromAddr || !isValidEmail(fromAddr)) {
      return {
        status: 'smtp_unconfigured',
        note: 'Configure a valid From Email in Admin -> Mail & SMTP to dispatch invoice emails.',
      };
    }

    const invoiceNo = stripCrlf(params.invoiceNumber || `INV-${params.orderRef}`);
    const cleanName = stripCrlf(params.buyerName || params.buyerEmail.split('@')[0] || 'Member');
    const cleanChannel = stripCrlf(params.paymentChannel || 'Verified Payment');
    const cleanRef = stripCrlf(params.txOrSessionRef || params.orderRef);
    const tierLabel = stripCrlf(
      params.packageDisplayName ||
        (params.packageSlug === 'vip'
          ? 'VIP Institutional'
          : params.packageSlug === 'pro'
          ? 'Pro Trader'
          : String(params.packageSlug || 'Subscription').replace(/[_-]+/g, ' '))
    ).toUpperCase();
    const paidDate = new Date().toISOString().slice(0, 10);
    const validUntilStr = params.grantedUntil
      ? new Date(params.grantedUntil).toISOString().slice(0, 10)
      : 'Active Subscription';
    const subtotal = Number(params.originalAmountUsd ?? params.amountUsd);
    const discount = Math.max(0, Number(params.discountAmountUsd ?? 0));
    const totalPaid = Math.max(0, Number(params.amountUsd));

    const detailsRows: Array<{ label: string; value: string; highlight?: boolean }> = [
      { label: 'Invoice Number', value: invoiceNo, highlight: true },
      { label: 'Order Reference', value: params.orderRef },
      { label: 'Package', value: `${tierLabel} (${params.billingCycle.toUpperCase()})`, highlight: true },
      { label: 'Issue Date', value: paidDate },
      { label: 'Access Valid Until', value: validUntilStr },
      { label: 'Subtotal', value: `$${subtotal.toFixed(2)} USD` },
      ...(discount > 0
        ? [
            {
              label: params.couponCode ? `Discount (${stripCrlf(params.couponCode)})` : 'Discount',
              value: `-$${discount.toFixed(2)} USD`,
            },
          ]
        : []),
      { label: 'Total Paid', value: `$${totalPaid.toFixed(2)} USD`, highlight: true },
      { label: 'Payment Method', value: cleanChannel },
      { label: 'Receipt / TX Ref', value: cleanRef },
      { label: 'Payment Status', value: 'PAID & CONFIRMED' },
    ];

    const bodyText = [
      `Hello {{name}},`,
      '',
      `Thank you for your payment. Please keep this invoice receipt for your records.`,
      '',
      `Invoice: ${invoiceNo}`,
      `Package: ${tierLabel} (${params.billingCycle.toUpperCase()})`,
      `Total Paid: $${totalPaid.toFixed(2)} USD`,
      `Payment Method: ${cleanChannel}`,
      `Receipt / TX Ref: ${cleanRef}`,
      `Valid Through: ${validUntilStr}`,
    ].join('\n');

    const rendered = renderBrandedHtmlEmail({
      subject: `Invoice ${invoiceNo} — Paid · ${tierLabel} (${params.billingCycle.toUpperCase()})`,
      bodyText,
      recipientName: cleanName,
      recipientEmail: params.buyerEmail,
      packageSlug: params.packageSlug,
      appOrigin: params.appOrigin,
      ctaHref: `${params.appOrigin.replace(/\/+$/, '')}/?tab=packages`,
      ctaLabel: 'View Subscription & Workspace',
      detailsRows,
      isExternalRecipient: false,
    });

    const transporter = buildTransporter(cfg, false);
    const info = await transporter.sendMail({
      from: `"${stripCrlf(cfg.fromName)}" <${fromAddr}>`,
      to: stripCrlf(params.buyerEmail),
      replyTo: isValidEmail(cfg.replyTo) ? cfg.replyTo : fromAddr,
      subject: rendered.renderedSubject,
      text: rendered.text,
      html: rendered.html,
    });

    return {
      status: 'invoice_sent',
      note: `Invoice ${invoiceNo} emailed to ${params.buyerEmail} (${info.messageId || 'accepted'}).`,
    };
  } catch (err) {
    console.error('Subscription invoice email error:', err);
    return {
      status: 'failed',
      note: err instanceof Error ? err.message : 'Unable to send invoice email.',
    };
  }
}

export async function sendWelcomeEmailIfEnabled(params: {
  userId: number;
  appOrigin: string;
}): Promise<void> {
  try {
    const row = await ensureSmtpRow();
    const cfg = resolveEffectiveSmtpConfig(row);
    if (!cfg.enabled || !cfg.autoWelcomeEmail || !cfg.host) return;

    const [member] = await db.select().from(users).where(eq(users.id, params.userId)).limit(1);
    if (!member || !isValidEmail(member.email)) return;

    const fromAddr = isValidEmail(cfg.fromEmail) ? cfg.fromEmail : cfg.username;
    if (!fromAddr || !isValidEmail(fromAddr)) return;

    const rendered = renderBrandedHtmlEmail({
      subject: 'Welcome to Qubrix Quantitative Terminal',
      bodyText: `Hello {{name}},\n\nWelcome aboard Qubrix Quantitative Terminal! Your {{package}} workspace is ready.\n\nStart with the Market Overview, filter setups in the Live Coin Explorer, scan confluence breakouts in the AI Market Scanner, and configure live price alerts from any chart.`,
      recipientName: member.displayName || member.email.split('@')[0],
      recipientEmail: member.email,
      packageSlug: member.packageSlug || 'free',
      appOrigin: params.appOrigin,
    });

    const transporter = buildTransporter(cfg, false);
    await transporter.sendMail({
      from: `"${stripCrlf(cfg.fromName)}" <${fromAddr}>`,
      to: stripCrlf(member.email),
      replyTo: isValidEmail(cfg.replyTo) ? cfg.replyTo : fromAddr,
      subject: rendered.renderedSubject,
      text: rendered.text,
      html: rendered.html,
    });
  } catch (err) {
    console.error('Non-blocking welcome email failed:', err);
  }
}

export async function sendPriceAlertEmail(params: {
  userId: number;
  symbol: string;
  title: string;
  message: string;
  tradePlan?: ConsensusTradePlan | null;
  appOrigin: string;
}): Promise<boolean> {
  try {
    const row = await ensureSmtpRow();
    const cfg = resolveEffectiveSmtpConfig(row);
    if (!cfg.enabled || !cfg.host) return false;

    const [member] = await db.select().from(users).where(eq(users.id, params.userId)).limit(1);
    if (!member || member.isSuspended || !member.emailNotificationsEnabled || !isValidEmail(member.email)) {
      return false;
    }

    const fromAddr = isValidEmail(cfg.fromEmail) ? cfg.fromEmail : cfg.username;
    if (!fromAddr || !isValidEmail(fromAddr)) return false;

    const cleanTitle = stripCrlf(params.title).slice(0, 140);
    const cleanMsg = params.message.replace(/\0/g, '').trim().slice(0, 1000);
    const bodyLines = [
      'Hello {{name}},',
      '',
      `Live MTF Trade Setup / Alert for ${params.symbol}:`,
      '',
      cleanMsg,
      '',
      `Open ${params.symbol} Intelligence inside Qubrix Terminal to review multi-timeframe alignment and live orderbook liquidity.`,
    ].join('\n');

    const rendered = renderBrandedHtmlEmail({
      subject: `[Qubrix Setup] ${cleanTitle}`,
      bodyText: bodyLines,
      recipientName: member.displayName || member.email.split('@')[0],
      recipientEmail: member.email,
      packageSlug: member.packageSlug || 'free',
      appOrigin: params.appOrigin || 'https://qubrix.app',
      tradePlan: params.tradePlan ?? null,
    });

    const transporter = buildTransporter(cfg, false);
    await transporter.sendMail({
      from: `"${stripCrlf(cfg.fromName)}" <${fromAddr}>`,
      to: stripCrlf(member.email),
      replyTo: isValidEmail(cfg.replyTo) ? cfg.replyTo : fromAddr,
      subject: rendered.renderedSubject,
      text: rendered.text,
      html: rendered.html,
    });
    return true;
  } catch (err) {
    console.error('Non-blocking price alert email failed:', err);
    return false;
  }
}

export async function sendMarketDigestBatch(params: {
  summaryLines: string[];
  marketHeadline: string;
  mode: 'daily' | 'weekly' | 'manual';
  senderEmail: string;
  appOrigin: string;
}): Promise<{
  ok: boolean;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  error?: string;
}> {
  const row = await ensureSmtpRow();
  const cfg = resolveEffectiveSmtpConfig(row);
  if (!cfg.enabled || !cfg.host) {
    return {
      ok: false,
      recipientCount: 0,
      sentCount: 0,
      failedCount: 0,
      error: 'SMTP mail server is disabled or unconfigured.',
    };
  }

  const allUsers = await db.select().from(users);
  const targeted = allUsers.filter((u) => {
    if (u.isSuspended || !u.emailNotificationsEnabled || !isValidEmail(u.email)) return false;
    if (params.mode === 'manual') {
      return u.digestFrequency !== 'off';
    }
    return u.digestFrequency === params.mode;
  });

  if (targeted.length === 0) {
    return {
      ok: false,
      recipientCount: 0,
      sentCount: 0,
      failedCount: 0,
      error:
        params.mode === 'manual'
          ? 'No active members have Daily or Weekly Market Digest enabled in Settings yet.'
          : `No members subscribed to ${params.mode} digest.`,
    };
  }

  const bodyLines = [
    'Hello {{name}},',
    '',
    `Here is your Qubrix Quantitative Market Digest (${params.marketHeadline}):`,
    '',
    ...params.summaryLines,
    '',
    'Open Qubrix Terminal to inspect live charts, On-Chain & Whale Flows, and Paper Trading Journal.',
  ].join('\n');

  const res = await sendMemberCampaignEmail({
    subject: `Qubrix Market Digest · ${params.marketHeadline}`,
    bodyText: bodyLines,
    audienceFilter: 'custom',
    customUserIds: targeted.map((u) => u.id),
    respectOptOut: true,
    senderEmail: params.senderEmail,
    appOrigin: params.appOrigin,
  });

  return {
    ok: res.ok,
    recipientCount: res.campaign?.recipientCount ?? targeted.length,
    sentCount: res.campaign?.sentCount ?? 0,
    failedCount: res.campaign?.failedCount ?? 0,
    error: res.error,
  };
}

function serializeCampaign(
  row: typeof emailCampaigns.$inferSelect,
  deliveries: Array<typeof emailDeliveryLogs.$inferSelect>
): EmailCampaignDto {
  return {
    id: row.id,
    subject: row.subject,
    bodyText: row.bodyText,
    audienceFilter: (row.audienceFilter || 'all') as MailAudienceFilter,
    recipientCount: row.recipientCount,
    sentCount: row.sentCount,
    failedCount: row.failedCount,
    status: (['sent', 'partial', 'failed'].includes(row.status)
      ? row.status
      : 'sent') as 'sent' | 'partial' | 'failed',
    senderEmail: row.senderEmail,
    errorSummary: row.errorSummary,
    sentAt: row.sentAt.toISOString(),
    deliveries: deliveries.map(
      (d): EmailDeliveryLogDto => ({
        id: d.id,
        campaignId: d.campaignId,
        recipientEmail: d.recipientEmail,
        recipientName: d.recipientName,
        packageSlug: d.packageSlug,
        status: d.status === 'failed' ? 'failed' : 'sent',
        messageId: d.messageId,
        error: d.error,
        createdAt: d.createdAt.toISOString(),
      })
    ),
  };
}

export async function listEmailCampaignsWithLogs(limit = 20): Promise<EmailCampaignDto[]> {
  const campaigns = await db
    .select()
    .from(emailCampaigns)
    .orderBy(desc(emailCampaigns.sentAt))
    .limit(limit);

  if (campaigns.length === 0) return [];
  const ids = campaigns.map((c) => c.id);
  const logs = await db
    .select()
    .from(emailDeliveryLogs)
    .where(inArray(emailDeliveryLogs.campaignId, ids))
    .orderBy(desc(emailDeliveryLogs.id));

  const logsByCampaign = new Map<number, Array<typeof emailDeliveryLogs.$inferSelect>>();
  for (const log of logs) {
    if (!logsByCampaign.has(log.campaignId)) logsByCampaign.set(log.campaignId, []);
    const bucket = logsByCampaign.get(log.campaignId)!;
    if (bucket.length < 30) bucket.push(log);
  }

  return campaigns.map((c) => serializeCampaign(c, logsByCampaign.get(c.id) || []));
}

export async function renderEmailPreviewHtml(params: {
  subject: string;
  bodyText: string;
  preheader?: string;
  highlights?: string[];
  ctaLabel?: string;
  ctaPath?: string;
  couponCode?: string;
  discountPct?: string;
  themeOverride?: EmailThemePreset | null;
  attachQubrixPdf?: boolean;
  recipientName?: string;
  recipientEmail?: string;
  packageSlug?: string;
  isExternalRecipient?: boolean;
  designOverride?: Partial<EmailDesignConfigDto> | null;
  appOrigin: string;
}): Promise<{ html: string; renderedSubject: string; text: string }> {
  const savedDesign = await getMailDesignConfig();
  const design: EmailDesignConfigDto = params.designOverride
    ? { ...savedDesign, ...params.designOverride }
    : savedDesign;
  const pdfUrl = `${params.appOrigin.replace(/\/+$/, '')}/api/public/qubrix-brochure.pdf`;

  const rendered = renderBrandedHtmlEmail({
    subject: params.subject || 'Qubrix Quantitative Terminal — Email Preview',
    bodyText:
      params.bodyText ||
      'Hello {{name}},\n\nPreview your SMTP email design, highlights, CTA button, and PDF brochure callout here.',
    recipientName: params.recipientName || 'Alex Morgan',
    recipientEmail: params.recipientEmail || 'alex@example.com',
    packageSlug: params.packageSlug || 'pro',
    appOrigin: params.appOrigin,
    preheader: params.preheader,
    highlights: params.highlights,
    ctaLabel: params.ctaLabel,
    ctaHref: params.ctaPath,
    couponCode: params.couponCode,
    discountPct: params.discountPct,
    pdfAttached: Boolean(params.attachQubrixPdf),
    pdfUrl,
    design,
    themeOverride: params.themeOverride,
    isExternalRecipient: params.isExternalRecipient,
  });

  return rendered;
}

export async function sendStyledTemplateTestEmail(params: {
  toEmail: string;
  subject: string;
  bodyText: string;
  preheader?: string;
  highlights?: string[];
  ctaLabel?: string;
  ctaPath?: string;
  couponCode?: string;
  discountPct?: string;
  themeOverride?: EmailThemePreset | null;
  attachQubrixPdf?: boolean;
  appOrigin: string;
}): Promise<{ ok: boolean; message?: string; error?: string; statusCode?: number }> {
  const to = stripCrlf(params.toEmail).toLowerCase();
  if (!isValidEmail(to)) {
    return { ok: false, statusCode: 400, error: 'Enter a valid test recipient email address.' };
  }
  const row = await ensureSmtpRow();
  const cfg = resolveEffectiveSmtpConfig(row);
  if (!cfg.enabled || !cfg.host) {
    return {
      ok: false,
      statusCode: 400,
      error: 'SMTP mail server is disabled or unconfigured. Enable SMTP in the SMTP Server tab first.',
    };
  }
  const fromAddr = isValidEmail(cfg.fromEmail) ? cfg.fromEmail : cfg.username;
  if (!fromAddr || !isValidEmail(fromAddr)) {
    return { ok: false, statusCode: 400, error: 'Configure a valid Sender From Email address first.' };
  }

  try {
    const design = await getMailDesignConfig();
    let pdfAttachment: Array<{ filename: string; content: Buffer; contentType: string }> | undefined;
    let pdfMetaUrl: string | undefined;
    if (params.attachQubrixPdf) {
      const { buffer, meta } = await generateQubrixOverviewPdf({ appOrigin: params.appOrigin });
      pdfAttachment = [{ filename: meta.filename, content: buffer, contentType: 'application/pdf' }];
      pdfMetaUrl = `${params.appOrigin.replace(/\/+$/, '')}/api/public/qubrix-brochure.pdf`;
    }

    const rendered = renderBrandedHtmlEmail({
      subject: `[TEST] ${params.subject || 'Qubrix Styled Email Preview'}`,
      bodyText: params.bodyText || 'Hello {{name}},\n\nThis is a live test of your Qubrix email template.',
      recipientName: 'Test Preview',
      recipientEmail: to,
      packageSlug: 'pro',
      appOrigin: params.appOrigin,
      preheader: params.preheader,
      highlights: params.highlights,
      ctaLabel: params.ctaLabel,
      ctaHref: params.ctaPath,
      couponCode: params.couponCode,
      discountPct: params.discountPct,
      design,
      themeOverride: params.themeOverride,
      pdfAttached: Boolean(params.attachQubrixPdf),
      pdfUrl: pdfMetaUrl,
      isExternalRecipient: true,
    });

    const transporter = buildTransporter(cfg, false);
    const info = await transporter.sendMail({
      from: `"${stripCrlf(cfg.fromName)}" <${fromAddr}>`,
      to,
      replyTo: isValidEmail(cfg.replyTo) ? cfg.replyTo : fromAddr,
      subject: rendered.renderedSubject,
      text: rendered.text,
      html: rendered.html,
      ...(pdfAttachment ? { attachments: pdfAttachment } : {}),
    });

    return {
      ok: true,
      message: `Styled test email${params.attachQubrixPdf ? ' (+ Qubrix PDF)' : ''} sent to ${to} (${info.messageId || 'accepted'}).`,
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: 502,
      error: err instanceof Error ? err.message : 'Failed to send test email.',
    };
  }
}

export async function sendSingleSystemEmail(params: {
  toEmail: string;
  recipientName?: string;
  subject: string;
  bodyText: string;
  detailsRows?: Array<{ label: string; value: string; highlight?: boolean }>;
  ctaLabel?: string;
  ctaPath?: string;
  appOrigin?: string;
  preheader?: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const to = stripCrlf(params.toEmail).toLowerCase();
  if (!isValidEmail(to)) {
    return { ok: false, error: 'Invalid recipient email address.' };
  }
  const row = await ensureSmtpRow();
  const cfg = resolveEffectiveSmtpConfig(row);
  if (!cfg.enabled || !cfg.host) {
    return { ok: false, error: 'Outbound SMTP mail server is not configured or enabled.' };
  }
  const fromAddr = isValidEmail(cfg.fromEmail) ? cfg.fromEmail : cfg.username;
  if (!fromAddr || !isValidEmail(fromAddr)) {
    return { ok: false, error: 'Sender From Email is not configured in SMTP settings.' };
  }
  let transporter: ReturnType<typeof buildTransporter> | null = null;
  try {
    const design = await getMailDesignConfig();
    const rendered = renderBrandedHtmlEmail({
      subject: params.subject,
      bodyText: params.bodyText,
      recipientName: params.recipientName || to.split('@')[0] || 'Trader',
      recipientEmail: to,
      packageSlug: 'intelligence',
      appOrigin: params.appOrigin || process.env.APP_URL || 'https://qubrix.app',
      preheader: params.preheader,
      detailsRows: params.detailsRows,
      ctaLabel: params.ctaLabel || 'Open Smart Wallet Intelligence',
      ctaHref: params.ctaPath || '/',
      design,
      showUnsubscribe: false,
      isExternalRecipient: false,
    });
    transporter = buildTransporter(cfg, false);
    const info = await transporter.sendMail({
      from: `"${stripCrlf(cfg.fromName)}" <${fromAddr}>`,
      to,
      replyTo: isValidEmail(cfg.replyTo) ? cfg.replyTo : fromAddr,
      subject: rendered.renderedSubject,
      text: rendered.text,
      html: rendered.html,
    });
    return { ok: true, messageId: String(info.messageId || '') };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message.slice(0, 300) : 'Email delivery failed.',
    };
  } finally {
    try {
      transporter?.close();
    } catch {
      // ignore close errors
    }
  }
}
