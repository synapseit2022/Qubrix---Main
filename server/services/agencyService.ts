import crypto from 'node:crypto';
import { Client as PgClient } from 'pg';
import { and, desc, eq, sql } from 'drizzle-orm';
import { createPool, db } from '../../src/db/index.ts';
import {
  agencyCampaignLinks,
  agencyLicenseKeys,
  agencyLicenseRedemptions,
  agencyPayoutRequests,
  agencyPayouts,
  marketingAgencies,
  memberCrmMetadata,
  subscriptionPayments,
  users,
} from '../../src/db/schema.ts';
import {
  DbUserRow,
  invalidateAccessControlCaches,
  recordAdminAuditLog,
} from './accessControlService.ts';
import {
  hashPersonalPasswordScrypt,
  verifyPersonalPasswordScrypt,
} from './personalPasswordService.ts';
import { isValidEmail } from './mailService.ts';
import type {
  AgencyApprovalStatus,
  AgencyCampaignLinkDto,
  AgencyCustomerAttributionDto,
  AgencyLicenseKeyDto,
  AgencyLicenseRedemptionDto,
  AgencyOfferMode,
  AgencyPartnershipMode,
  AgencyPayoutRequestDto,
  AgencyPortalAccountDto,
  AgencyPortalWorkspacePayload,
  AgencyWhiteLabelConfigDto,
} from '../../src/types/agency.ts';
import type { PackageSlug } from '../../src/types/access.ts';
import firebaseConfig from '../../firebase-applet-config.json';

const AGENCY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MS = 5 * 60 * 1000;
const EPHEMERAL_AGENCY_SECRET = crypto.randomBytes(32);

const AMBIGUOUS_NEGOTIATION_PATTERN =
  /\b(negotia\w*|tbd|to\s+be\s+decided|to\s+be\s+discussed|flexible|open\s+to|depends|ask\s+me|let'?s\s+talk|let\s+us\s+talk|discuss\s+later|any\s+rate|whatever|custom\s+quote|dm\s+for|call\s+to\s+discuss|n\/a)\b/i;

const PKG_LIST_PRICE_USD: Record<'pro' | 'vip', number> = {
  pro: 49,
  vip: 149,
};

let ensureAgencySchemaPromise: Promise<void> | null = null;

function getAgencySigningSecret(): Buffer | string {
  const configured =
    process.env.AGENCY_JWT_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.SITE_SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  const anchor = [
    process.env.SQL_PASSWORD || '',
    process.env.GEMINI_API_KEY || '',
    firebaseConfig.projectId || '',
    firebaseConfig.apiKey || '',
  ]
    .filter(Boolean)
    .join('|');
  if (anchor.length >= 16) {
    return crypto.createHmac('sha256', anchor).update('qubrix:agency-portal-v1').digest();
  }
  return EPHEMERAL_AGENCY_SECRET;
}

async function withAgencyMigrationClient<T>(
  fn: (client: { query: (q: string) => Promise<unknown> }) => Promise<T>
): Promise<T> {
  if (
    process.env.SQL_HOST &&
    process.env.SQL_DB_NAME &&
    process.env.SQL_ADMIN_USER &&
    process.env.SQL_ADMIN_PASSWORD
  ) {
    const adminClient = new PgClient({
      host: process.env.SQL_HOST,
      database: process.env.SQL_DB_NAME,
      user: process.env.SQL_ADMIN_USER,
      password: process.env.SQL_ADMIN_PASSWORD,
      ssl: false,
      connectionTimeoutMillis: 20000,
    });
    await adminClient.connect();
    try {
      return await fn(adminClient as unknown as { query: (q: string) => Promise<unknown> });
    } finally {
      await adminClient.end().catch(() => undefined);
    }
  }

  const pool = createPool();
  const client = await pool.connect();
  try {
    return await fn(client as unknown as { query: (q: string) => Promise<unknown> });
  } finally {
    client.release();
  }
}

export async function ensureAgencySchemaReady(): Promise<void> {
  if (ensureAgencySchemaPromise) return ensureAgencySchemaPromise;
  ensureAgencySchemaPromise = (async () => {
    try {
      const check = await db.execute(sql`
        SELECT
          to_regclass('public.agency_license_keys') AS lk,
          to_regclass('public.agency_license_redemptions') AS lr,
          to_regclass('public.agency_campaign_links') AS cl,
          to_regclass('public.agency_payout_requests') AS pr,
          EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'marketing_agencies'
              AND column_name = 'fixed_commission_pct'
          ) AS has_fixed_col,
          EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'marketing_agencies'
              AND column_name = 'last_login_at'
          ) AS has_last_login_col
      `);
      const row = (check.rows?.[0] ?? {}) as {
        lk?: string | null;
        lr?: string | null;
        cl?: string | null;
        pr?: string | null;
        has_fixed_col?: boolean;
        has_last_login_col?: boolean;
      };
      if (row.lk && row.lr && row.cl && row.pr && row.has_fixed_col && row.has_last_login_col) {
        return;
      }

      await withAgencyMigrationClient(async (client) => {
        await client.query(`
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS password_hash text DEFAULT '' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS failed_login_attempts integer DEFAULT 0 NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS locked_until timestamp;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS website_url text DEFAULT '' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS marketing_channels text DEFAULT '' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS partnership_mode text DEFAULT 'affiliate' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS allowed_modes_json jsonb DEFAULT '["affiliate"]'::jsonb NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS requested_commission_pct double precision DEFAULT 0 NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS requested_retainer_usd double precision DEFAULT 0 NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS requested_license_price_usd double precision DEFAULT 0 NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS requested_terms_note text DEFAULT '' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS fixed_commission_pct double precision DEFAULT 0 NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS wholesale_discount_pct double precision DEFAULT 0 NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS approval_status text DEFAULT 'approved' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS reviewed_by_email text DEFAULT '' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS reviewed_at timestamp;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS admin_decision_note text DEFAULT '' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS license_key_quota integer DEFAULT 25 NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS white_label_enabled boolean DEFAULT false NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS white_label_slug text DEFAULT '' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS white_label_brand_name text DEFAULT '' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS white_label_tagline text DEFAULT '' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS white_label_logo_url text DEFAULT '' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS white_label_accent_color text DEFAULT '#0EA5E9' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS white_label_support_email text DEFAULT '' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS white_label_cta_label text DEFAULT 'Launch Quantitative Terminal' NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS white_label_hide_parent_branding boolean DEFAULT false NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS clicks_count integer DEFAULT 0 NOT NULL;
          ALTER TABLE marketing_agencies ADD COLUMN IF NOT EXISTS last_login_at timestamp;
        `);

        await client.query(`
          CREATE TABLE IF NOT EXISTS agency_license_keys (
            id serial PRIMARY KEY NOT NULL,
            agency_id integer NOT NULL REFERENCES marketing_agencies(id) ON DELETE CASCADE,
            key_code text NOT NULL UNIQUE,
            package_slug text DEFAULT 'pro' NOT NULL,
            duration_days integer DEFAULT 30 NOT NULL,
            max_uses integer DEFAULT 1 NOT NULL,
            used_count integer DEFAULT 0 NOT NULL,
            resale_price_usd double precision DEFAULT 0 NOT NULL,
            customer_note text DEFAULT '' NOT NULL,
            status text DEFAULT 'active' NOT NULL,
            expires_at timestamp,
            created_at timestamp DEFAULT now() NOT NULL
          );
        `);

        await client.query(`
          CREATE TABLE IF NOT EXISTS agency_license_redemptions (
            id serial PRIMARY KEY NOT NULL,
            license_key_id integer NOT NULL REFERENCES agency_license_keys(id) ON DELETE CASCADE,
            agency_id integer NOT NULL REFERENCES marketing_agencies(id) ON DELETE CASCADE,
            user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            user_email text NOT NULL,
            package_slug text NOT NULL,
            list_value_usd double precision DEFAULT 0 NOT NULL,
            resale_price_usd double precision DEFAULT 0 NOT NULL,
            commission_earned_usd double precision DEFAULT 0 NOT NULL,
            redeemed_at timestamp DEFAULT now() NOT NULL
          );
        `);

        await client.query(`
          CREATE TABLE IF NOT EXISTS agency_campaign_links (
            id serial PRIMARY KEY NOT NULL,
            agency_id integer NOT NULL REFERENCES marketing_agencies(id) ON DELETE CASCADE,
            slug text NOT NULL UNIQUE,
            label text NOT NULL,
            channel text DEFAULT 'direct' NOT NULL,
            utm_campaign text DEFAULT '' NOT NULL,
            clicks integer DEFAULT 0 NOT NULL,
            signups integer DEFAULT 0 NOT NULL,
            conversions integer DEFAULT 0 NOT NULL,
            is_active boolean DEFAULT true NOT NULL,
            created_at timestamp DEFAULT now() NOT NULL
          );
        `);

        await client.query(`
          CREATE TABLE IF NOT EXISTS agency_payout_requests (
            id serial PRIMARY KEY NOT NULL,
            agency_id integer NOT NULL REFERENCES marketing_agencies(id) ON DELETE CASCADE,
            amount_usd double precision NOT NULL,
            payout_method text DEFAULT 'usdc' NOT NULL,
            payout_address text NOT NULL,
            note text DEFAULT '' NOT NULL,
            status text DEFAULT 'requested' NOT NULL,
            tx_reference text DEFAULT '' NOT NULL,
            admin_note text DEFAULT '' NOT NULL,
            processed_by_email text DEFAULT '' NOT NULL,
            processed_at timestamp,
            created_at timestamp DEFAULT now() NOT NULL
          );
        `);
      });
    } catch (err) {
      ensureAgencySchemaPromise = null;
      throw err;
    }
  })();
  return ensureAgencySchemaPromise;
}

export function validateAgencySafeUrl(
  raw: string | undefined | null,
  allowEmpty = true
): { ok: boolean; value: string; error?: string } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return allowEmpty
      ? { ok: true, value: '' }
      : { ok: false, value: '', error: 'A valid http:// or https:// URL is required.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        ok: false,
        value: '',
        error: 'Only http:// and https:// URLs are permitted for security.',
      };
    }
    return { ok: true, value: parsed.toString().slice(0, 320) };
  } catch {
    return {
      ok: false,
      value: '',
      error: 'Enter a complete valid URL starting with https:// or http://.',
    };
  }
}

export function validateHexColor(raw: string | undefined | null): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return /^#[0-9A-Fa-f]{6}$/.test(trimmed) ? trimmed.toUpperCase() : '#0EA5E9';
}

export function normalizePartnershipMode(raw: unknown): AgencyPartnershipMode {
  if (raw === 'license_key' || raw === 'white_label' || raw === 'hybrid') return raw;
  return 'affiliate';
}

export function normalizeAllowedModes(
  raw: unknown,
  fallbackMode: AgencyPartnershipMode
): AgencyPartnershipMode[] {
  const valid = new Set<AgencyPartnershipMode>(['affiliate', 'license_key', 'white_label', 'hybrid']);
  if (Array.isArray(raw)) {
    const list = raw
      .map((item) => String(item).trim() as AgencyPartnershipMode)
      .filter((item) => valid.has(item));
    if (list.length > 0) return Array.from(new Set(list));
  }
  if (fallbackMode === 'hybrid') {
    return ['affiliate', 'license_key', 'white_label'];
  }
  return [fallbackMode];
}

export function validateMandatoryAgencyCommissionProposal(input: {
  requestedCommissionPct: unknown;
  requestedTermsNote: unknown;
  requestedRetainerUsd?: unknown;
  requestedLicensePriceUsd?: unknown;
}): {
  ok: boolean;
  error?: string;
  requestedCommissionPct: number;
  requestedRetainerUsd: number;
  requestedLicensePriceUsd: number;
  requestedTermsNote: string;
} {
  const rawPct = input.requestedCommissionPct;
  if (typeof rawPct === 'string' && AMBIGUOUS_NEGOTIATION_PATTERN.test(rawPct)) {
    return {
      ok: false,
      error:
        'You must enter an exact numeric commission percentage (1%–75%). Vague answers like "negotiable" or "TBD" are not allowed.',
      requestedCommissionPct: 0,
      requestedRetainerUsd: 0,
      requestedLicensePriceUsd: 0,
      requestedTermsNote: '',
    };
  }
  const parsedPct = typeof rawPct === 'number' ? rawPct : Number(String(rawPct ?? '').trim());
  if (!Number.isFinite(parsedPct) || parsedPct < 1 || parsedPct > 75) {
    return {
      ok: false,
      error:
        'Mandatory exact commission % must be a concrete number between 1% and 75% (cannot be blank or negotiable).',
      requestedCommissionPct: 0,
      requestedRetainerUsd: 0,
      requestedLicensePriceUsd: 0,
      requestedTermsNote: '',
    };
  }

  const rawNote = typeof input.requestedTermsNote === 'string' ? input.requestedTermsNote.trim() : '';
  if (rawNote.length < 8) {
    return {
      ok: false,
      error:
        'Please specify your exact compensation & distribution terms in at least 8 characters (no vague "negotiable" phrases).',
      requestedCommissionPct: 0,
      requestedRetainerUsd: 0,
      requestedLicensePriceUsd: 0,
      requestedTermsNote: '',
    };
  }
  if (AMBIGUOUS_NEGOTIATION_PATTERN.test(rawNote)) {
    return {
      ok: false,
      error:
        'Negotiable or open-ended wording ("negotiable", "TBD", "flexible", "depends") is not accepted. State your exact numeric terms; final fixed rate is set by Admin.',
      requestedCommissionPct: 0,
      requestedRetainerUsd: 0,
      requestedLicensePriceUsd: 0,
      requestedTermsNote: '',
    };
  }

  const rawRetainer = input.requestedRetainerUsd;
  if (typeof rawRetainer === 'string' && rawRetainer.trim() && AMBIGUOUS_NEGOTIATION_PATTERN.test(rawRetainer)) {
    return {
      ok: false,
      error: 'Retainer expectation must be an exact USD number (or 0), never "negotiable".',
      requestedCommissionPct: 0,
      requestedRetainerUsd: 0,
      requestedLicensePriceUsd: 0,
      requestedTermsNote: '',
    };
  }
  const retainerUsd = Math.max(0, Math.min(25_000, Number(rawRetainer || 0) || 0));

  const rawLicensePrice = input.requestedLicensePriceUsd;
  if (
    typeof rawLicensePrice === 'string' &&
    rawLicensePrice.trim() &&
    AMBIGUOUS_NEGOTIATION_PATTERN.test(rawLicensePrice)
  ) {
    return {
      ok: false,
      error: 'Requested license resale/seat rate must be an exact USD number (or 0), never "negotiable".',
      requestedCommissionPct: 0,
      requestedRetainerUsd: 0,
      requestedLicensePriceUsd: 0,
      requestedTermsNote: '',
    };
  }
  const licensePriceUsd = Math.max(0, Math.min(2500, Number(rawLicensePrice || 0) || 0));

  return {
    ok: true,
    requestedCommissionPct: Number(parsedPct.toFixed(2)),
    requestedRetainerUsd: Number(retainerUsd.toFixed(2)),
    requestedLicensePriceUsd: Number(licensePriceUsd.toFixed(2)),
    requestedTermsNote: rawNote.slice(0, 600),
  };
}

function hashFingerprint(passwordHash: string): string {
  return crypto.createHash('sha256').update(`agency:${passwordHash}`).digest('hex').slice(0, 16);
}

export function issueAgencyAuthToken(params: {
  agencyId: number;
  email: string;
  passwordHash: string;
}): string {
  const now = Date.now();
  const payload = Buffer.from(
    JSON.stringify({
      sub: `agency:${params.agencyId}`,
      agencyId: params.agencyId,
      email: params.email,
      v: hashFingerprint(params.passwordHash),
      iat: now,
      exp: now + AGENCY_TOKEN_TTL_MS,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAgencySigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAgencyAuthToken(rawToken: string | null | undefined): {
  valid: boolean;
  agencyId?: number;
  email?: string;
  v?: string;
} {
  if (!rawToken || typeof rawToken !== 'string') return { valid: false };
  const dot = rawToken.indexOf('.');
  if (dot <= 0 || dot === rawToken.length - 1) return { valid: false };
  const payloadB64 = rawToken.slice(0, dot);
  const sigB64 = rawToken.slice(dot + 1);
  if (!payloadB64 || !sigB64 || sigB64.includes('.')) return { valid: false };

  const expectedSig = crypto
    .createHmac('sha256', getAgencySigningSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      agencyId?: number;
      email?: string;
      v?: string;
      exp?: number;
    };
    if (
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now() ||
      typeof parsed.agencyId !== 'number' ||
      parsed.agencyId <= 0 ||
      typeof parsed.email !== 'string' ||
      typeof parsed.v !== 'string'
    ) {
      return { valid: false };
    }
    return {
      valid: true,
      agencyId: parsed.agencyId,
      email: parsed.email,
      v: parsed.v,
    };
  } catch {
    return { valid: false };
  }
}

export async function authenticateAgencyToken(
  rawToken: string | null | undefined
): Promise<typeof marketingAgencies.$inferSelect | null> {
  await ensureAgencySchemaReady();
  const parsed = verifyAgencyAuthToken(rawToken);
  if (!parsed.valid || !parsed.agencyId || !parsed.v) return null;

  const [agency] = await db
    .select()
    .from(marketingAgencies)
    .where(eq(marketingAgencies.id, parsed.agencyId))
    .limit(1);
  if (!agency || !agency.passwordHash) return null;
  if (hashFingerprint(agency.passwordHash) !== parsed.v) return null;
  return agency;
}

function slugifyAgencyBrand(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned || `partner-${crypto.randomBytes(2).toString('hex')}`;
}

function maskEmailAddress(email: string): string {
  const trimmed = String(email || '').trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 1) return trimmed ? `${trimmed[0]}***` : 'Member';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx);
  return `${local.slice(0, 2)}***${domain}`;
}

function serializeAgencyAccount(
  a: typeof marketingAgencies.$inferSelect
): AgencyPortalAccountDto {
  const mode = normalizePartnershipMode(a.partnershipMode);
  const allowedModes = normalizeAllowedModes(a.allowedModesJson, mode);
  const fixedPct = Number(a.fixedCommissionPct || a.commissionPct || 0);
  const wlSlug = (a.whiteLabelSlug || a.referralCode).toLowerCase();

  return {
    id: a.id,
    name: a.name,
    contactName: a.contactName,
    contactEmail: a.contactEmail,
    websiteUrl: a.websiteUrl || '',
    marketingChannels: a.marketingChannels || '',
    partnershipMode: mode,
    allowedModes,
    offerType: (a.offerType || 'offer_b_net') as AgencyOfferMode,
    requestedCommissionPct: Number(a.requestedCommissionPct || 0),
    requestedRetainerUsd: Number(a.requestedRetainerUsd || 0),
    requestedLicensePriceUsd: Number(a.requestedLicensePriceUsd || 0),
    requestedTermsNote: a.requestedTermsNote || '',
    fixedCommissionPct: fixedPct,
    wholesaleDiscountPct: Number(a.wholesaleDiscountPct || 0),
    baseRetainerUsd: Number(a.baseRetainerUsd || 0),
    tailMonths: Number(a.tailMonths || 24),
    referralCode: a.referralCode,
    couponCode: a.couponCode || '',
    payoutMethod: (['usdc', 'bank', 'wise'].includes(a.payoutMethod)
      ? a.payoutMethod
      : 'usdc') as 'usdc' | 'bank' | 'wise',
    payoutAddress: a.payoutAddress || '',
    approvalStatus: (['pending_review', 'approved', 'rejected', 'suspended'].includes(a.approvalStatus)
      ? a.approvalStatus
      : 'approved') as AgencyApprovalStatus,
    adminDecisionNote: a.adminDecisionNote || '',
    licenseKeyQuota: Number(a.licenseKeyQuota || 0),
    whiteLabel: {
      enabled: Boolean(a.whiteLabelEnabled),
      slug: wlSlug,
      brandName: a.whiteLabelBrandName || a.name,
      tagline:
        a.whiteLabelTagline ||
        `Institutional Quantitative Markets & AI Terminal powered by ${a.name}`,
      logoUrl: a.whiteLabelLogoUrl || '',
      accentColor: validateHexColor(a.whiteLabelAccentColor),
      supportEmail: a.whiteLabelSupportEmail || a.contactEmail,
      ctaLabel: a.whiteLabelCtaLabel || 'Enter Partner Terminal',
      hideParentBranding: Boolean(a.whiteLabelHideParentBranding),
      referralCode: a.referralCode,
    },
    clicksCount: Number(a.clicksCount || 0),
    status: a.status === 'paused' ? 'paused' : 'active',
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
}

export async function registerAgencyPartnerAccount(input: {
  agencyName: string;
  contactName: string;
  email: string;
  password: string;
  websiteUrl?: string;
  marketingChannels?: string;
  partnershipMode?: AgencyPartnershipMode;
  requestedCommissionPct: unknown;
  requestedRetainerUsd?: unknown;
  requestedLicensePriceUsd?: unknown;
  requestedTermsNote: unknown;
  payoutMethod?: 'usdc' | 'bank' | 'wise';
  payoutAddress?: string;
  whiteLabelBrandName?: string;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  error?: string;
  token?: string;
  workspace?: AgencyPortalWorkspacePayload;
}> {
  await ensureAgencySchemaReady();
  const agencyName = String(input.agencyName || '').trim().slice(0, 80);
  const contactName = String(input.contactName || '').trim().slice(0, 80);
  const email = String(input.email || '').trim().toLowerCase().slice(0, 140);
  const password = String(input.password || '').trim();

  if (agencyName.length < 2) {
    return { ok: false, statusCode: 400, error: 'Agency / partner organization name is required.' };
  }
  if (contactName.length < 2) {
    return { ok: false, statusCode: 400, error: 'Primary contact full name is required.' };
  }
  if (!isValidEmail(email)) {
    return { ok: false, statusCode: 400, error: 'Enter a valid business contact email address.' };
  }
  if (password.length < 8 || password.length > 128) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Agency portal password must be between 8 and 128 characters.',
    };
  }

  const websiteCheck = validateAgencySafeUrl(input.websiteUrl, true);
  if (!websiteCheck.ok) {
    return { ok: false, statusCode: 400, error: websiteCheck.error };
  }

  const proposalCheck = validateMandatoryAgencyCommissionProposal({
    requestedCommissionPct: input.requestedCommissionPct,
    requestedTermsNote: input.requestedTermsNote,
    requestedRetainerUsd: input.requestedRetainerUsd,
    requestedLicensePriceUsd: input.requestedLicensePriceUsd,
  });
  if (!proposalCheck.ok) {
    return { ok: false, statusCode: 400, error: proposalCheck.error };
  }

  const existingEmail = await db
    .select({ id: marketingAgencies.id })
    .from(marketingAgencies)
    .where(sql`lower(${marketingAgencies.contactEmail}) = ${email}`)
    .limit(1);
  if (existingEmail.length > 0) {
    return {
      ok: false,
      statusCode: 409,
      error: 'An agency account with this email already exists. Please sign in instead.',
    };
  }

  const partnershipMode = normalizePartnershipMode(input.partnershipMode);
  const allowedModes = normalizeAllowedModes(undefined, partnershipMode);
  const passwordHash = hashPersonalPasswordScrypt(password);
  const referralCode = `AGY-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const baseSlug = slugifyAgencyBrand(input.whiteLabelBrandName || agencyName);
  const whiteLabelSlug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;
  const payoutMethod =
    input.payoutMethod === 'bank' || input.payoutMethod === 'wise' ? input.payoutMethod : 'usdc';

  const [created] = await db
    .insert(marketingAgencies)
    .values({
      name: agencyName,
      contactName,
      contactEmail: email,
      passwordHash,
      websiteUrl: websiteCheck.value,
      marketingChannels: String(input.marketingChannels || '').trim().slice(0, 240),
      partnershipMode,
      allowedModesJson: allowedModes,
      offerType: 'offer_b_net',
      requestedCommissionPct: proposalCheck.requestedCommissionPct,
      requestedRetainerUsd: proposalCheck.requestedRetainerUsd,
      requestedLicensePriceUsd: proposalCheck.requestedLicensePriceUsd,
      requestedTermsNote: proposalCheck.requestedTermsNote,
      fixedCommissionPct: 0, // Fixed exclusively by Admin upon approval
      commissionPct: 0,
      baseRetainerUsd: 0,
      tailMonths: 24,
      referralCode,
      couponCode: '',
      payoutMethod,
      payoutAddress: String(input.payoutAddress || '').trim().slice(0, 200),
      approvalStatus: 'pending_review',
      licenseKeyQuota: 0,
      whiteLabelEnabled: partnershipMode === 'white_label' || partnershipMode === 'hybrid',
      whiteLabelSlug,
      whiteLabelBrandName: (input.whiteLabelBrandName || agencyName).trim().slice(0, 80),
      whiteLabelTagline: `Institutional Quantitative Markets & AI Terminal · Partnered with ${agencyName}`.slice(0, 180),
      whiteLabelSupportEmail: email,
      status: 'active',
      notes: `Self-registered via Agency Portal. Requested ${proposalCheck.requestedCommissionPct}% (${partnershipMode}).`,
      lastLoginAt: new Date(),
    })
    .returning();

  await recordAdminAuditLog({
    actorEmail: email,
    action: 'agency_self_registered',
    target: created.name,
    details: `mode=${partnershipMode}, requested=${proposalCheck.requestedCommissionPct}%, terms="${proposalCheck.requestedTermsNote.slice(0, 80)}"`,
  }).catch(() => {});

  const token = issueAgencyAuthToken({
    agencyId: created.id,
    email: created.contactEmail,
    passwordHash,
  });
  const workspace = await getAgencyPortalWorkspace(created.id);

  return {
    ok: true,
    token,
    workspace: workspace ?? undefined,
  };
}

export async function loginAgencyPartnerAccount(input: {
  email: string;
  password: string;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  error?: string;
  token?: string;
  workspace?: AgencyPortalWorkspacePayload;
}> {
  await ensureAgencySchemaReady();
  const email = String(input.email || '').trim().toLowerCase();
  const password = String(input.password || '').trim();
  if (!email || !password) {
    return { ok: false, statusCode: 400, error: 'Business email and password are required.' };
  }

  const [agency] = await db
    .select()
    .from(marketingAgencies)
    .where(sql`lower(${marketingAgencies.contactEmail}) = ${email}`)
    .limit(1);

  if (!agency) {
    return { ok: false, statusCode: 401, error: 'Invalid agency email or password.' };
  }
  if (!agency.passwordHash) {
    return {
      ok: false,
      statusCode: 403,
      error:
        'This partner record was onboarded by an admin without a portal password. Ask Admin to set or reset a portal password, or register a new agency portal account.',
    };
  }

  const now = Date.now();
  if (agency.lockedUntil && agency.lockedUntil.getTime() > now) {
    const sec = Math.max(1, Math.ceil((agency.lockedUntil.getTime() - now) / 1000));
    return {
      ok: false,
      statusCode: 423,
      error: `Too many failed sign-in attempts. Retry in ${sec}s.`,
    };
  }

  const matched = verifyPersonalPasswordScrypt(password, agency.passwordHash);
  if (!matched) {
    const attempts = Number(agency.failedLoginAttempts || 0) + 1;
    const lockUntil = attempts >= MAX_LOGIN_ATTEMPTS ? new Date(now + LOCKOUT_MS) : null;
    await db
      .update(marketingAgencies)
      .set({
        failedLoginAttempts: attempts,
        lockedUntil: lockUntil,
      })
      .where(eq(marketingAgencies.id, agency.id));

    return {
      ok: false,
      statusCode: lockUntil ? 423 : 401,
      error: lockUntil
        ? 'Account locked for 5 minutes after 5 incorrect password attempts.'
        : `Invalid email or password. ${MAX_LOGIN_ATTEMPTS - attempts} attempt(s) remaining.`,
    };
  }

  await db
    .update(marketingAgencies)
    .set({
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: new Date(),
    })
    .where(eq(marketingAgencies.id, agency.id));

  const token = issueAgencyAuthToken({
    agencyId: agency.id,
    email: agency.contactEmail,
    passwordHash: agency.passwordHash,
  });
  const workspace = await getAgencyPortalWorkspace(agency.id);

  return {
    ok: true,
    token,
    workspace: workspace ?? undefined,
  };
}

export async function getAgencyPortalWorkspace(
  agencyId: number
): Promise<AgencyPortalWorkspacePayload | null> {
  await ensureAgencySchemaReady();
  const [agency] = await db
    .select()
    .from(marketingAgencies)
    .where(eq(marketingAgencies.id, agencyId))
    .limit(1);
  if (!agency) return null;

  const [
    keyRows,
    redemptionRows,
    campaignRows,
    payoutRows,
    payoutReqRows,
    crmRows,
    userRows,
    paymentRows,
  ] = await Promise.all([
    db
      .select()
      .from(agencyLicenseKeys)
      .where(eq(agencyLicenseKeys.agencyId, agencyId))
      .orderBy(desc(agencyLicenseKeys.createdAt)),
    db
      .select()
      .from(agencyLicenseRedemptions)
      .where(eq(agencyLicenseRedemptions.agencyId, agencyId))
      .orderBy(desc(agencyLicenseRedemptions.redeemedAt)),
    db
      .select()
      .from(agencyCampaignLinks)
      .where(eq(agencyCampaignLinks.agencyId, agencyId))
      .orderBy(desc(agencyCampaignLinks.createdAt)),
    db
      .select()
      .from(agencyPayouts)
      .where(eq(agencyPayouts.agencyId, agencyId))
      .orderBy(desc(agencyPayouts.createdAt)),
    db
      .select()
      .from(agencyPayoutRequests)
      .where(eq(agencyPayoutRequests.agencyId, agencyId))
      .orderBy(desc(agencyPayoutRequests.createdAt)),
    db.select().from(memberCrmMetadata),
    db.select().from(users),
    db.select().from(subscriptionPayments),
  ]);

  const codeUpper = agency.referralCode.toUpperCase();
  const couponUpper = (agency.couponCode || '').toUpperCase();
  const crmUserIds = new Set(crmRows.filter((c) => c.agencyId === agencyId).map((c) => c.userId));
  const redeemedUserIds = new Set(redemptionRows.map((r) => r.userId));

  const matchedUsers = userRows.filter(
    (u) =>
      crmUserIds.has(u.id) ||
      redeemedUserIds.has(u.id) ||
      (u.invitedByCode && u.invitedByCode.toUpperCase() === codeUpper)
  );
  const matchedUserIds = new Set(matchedUsers.map((u) => u.id));

  const completedPayments = paymentRows.filter(
    (p) =>
      p.status === 'completed' &&
      (p.agencyId === agencyId ||
        matchedUserIds.has(p.userId) ||
        (couponUpper && p.couponCode.toUpperCase() === couponUpper))
  );

  const effectiveFixedPct = Number(agency.fixedCommissionPct || agency.commissionPct || 0);
  const paymentGrossUsd = completedPayments.reduce((s, p) => s + Number(p.amountUsd || 0), 0);
  const licenseGrossUsd = redemptionRows.reduce((s, r) => s + Number(r.listValueUsd || 0), 0);
  const grossAttributedSalesUsd = Number((paymentGrossUsd + licenseGrossUsd).toFixed(2));

  const paymentCommissionUsd = Number(((paymentGrossUsd * effectiveFixedPct) / 100).toFixed(2));
  const licenseCommissionUsd = redemptionRows.reduce(
    (s, r) => s + Number(r.commissionEarnedUsd || 0),
    0
  );
  const totalCommissionEarnedUsd = Number(
    (paymentCommissionUsd + licenseCommissionUsd).toFixed(2)
  );

  const paidFromStatements = payoutRows
    .filter((p) => p.status === 'paid')
    .reduce((s, p) => s + Number(p.totalPayoutUsd || 0), 0);
  const paidFromRequests = payoutReqRows
    .filter((r) => r.status === 'paid')
    .reduce((s, r) => s + Number(r.amountUsd || 0), 0);
  const paidOutUsd = Number((paidFromStatements + paidFromRequests).toFixed(2));

  const pendingWithdrawalsUsd = Number(
    payoutReqRows
      .filter((r) => r.status === 'requested' || r.status === 'approved')
      .reduce((s, r) => s + Number(r.amountUsd || 0), 0)
      .toFixed(2)
  );

  const availableBalanceUsd = Math.max(
    0,
    Number((totalCommissionEarnedUsd - paidOutUsd - pendingWithdrawalsUsd).toFixed(2))
  );

  const keyCodeMap = new Map(keyRows.map((k) => [k.id, k.keyCode]));
  const paymentByUser = new Map<number, number>();
  for (const p of completedPayments) {
    paymentByUser.set(p.userId, (paymentByUser.get(p.userId) || 0) + Number(p.amountUsd || 0));
  }
  const licenseRevByUser = new Map<number, { gross: number; comm: number }>();
  for (const r of redemptionRows) {
    const cur = licenseRevByUser.get(r.userId) || { gross: 0, comm: 0 };
    cur.gross += Number(r.listValueUsd || 0);
    cur.comm += Number(r.commissionEarnedUsd || 0);
    licenseRevByUser.set(r.userId, cur);
  }

  const customers: AgencyCustomerAttributionDto[] = matchedUsers
    .map((u) => {
      const payAmt = paymentByUser.get(u.id) || 0;
      const lic = licenseRevByUser.get(u.id) || { gross: 0, comm: 0 };
      const source: AgencyCustomerAttributionDto['source'] = redeemedUserIds.has(u.id)
        ? 'license_key'
        : u.invitedByCode && u.invitedByCode.toUpperCase() === codeUpper
        ? 'referral'
        : 'crm';
      return {
        id: u.id,
        labelMasked: u.displayName
          ? `${u.displayName} (${maskEmailAddress(u.email)})`
          : maskEmailAddress(u.email),
        packageSlug: u.packageSlug,
        source,
        grossSalesUsd: Number((payAmt + lic.gross).toFixed(2)),
        commissionEarnedUsd: Number(
          (((payAmt * effectiveFixedPct) / 100) + lic.comm).toFixed(2)
        ),
        joinedAt: u.createdAt.toISOString(),
      };
    })
    .slice(0, 100);

  const totalCampaignClicks = campaignRows.reduce((s, c) => s + Number(c.clicks || 0), 0);
  const clicksCount = Math.max(Number(agency.clicksCount || 0), totalCampaignClicks);
  const paidConversions = completedPayments.length + redemptionRows.length;
  const conversionRatePct =
    matchedUsers.length > 0
      ? Number(Math.min(100, (paidConversions / matchedUsers.length) * 100).toFixed(1))
      : 0;

  return {
    agency: serializeAgencyAccount(agency),
    metrics: {
      clicksCount,
      attributedSignups: matchedUsers.length,
      paidConversions,
      conversionRatePct,
      licenseKeysMinted: keyRows.length,
      licenseKeysRedeemed: redemptionRows.length,
      licenseKeyQuotaRemaining: Math.max(0, Number(agency.licenseKeyQuota || 0) - keyRows.length),
      grossAttributedSalesUsd,
      totalCommissionEarnedUsd,
      paidOutUsd,
      pendingWithdrawalsUsd,
      availableBalanceUsd,
    },
    licenseKeys: keyRows.map((k): AgencyLicenseKeyDto => ({
      id: k.id,
      agencyId: k.agencyId,
      keyCode: k.keyCode,
      packageSlug: k.packageSlug === 'vip' ? 'vip' : 'pro',
      durationDays: k.durationDays,
      maxUses: k.maxUses,
      usedCount: k.usedCount,
      resalePriceUsd: Number(k.resalePriceUsd || 0),
      customerNote: k.customerNote || '',
      status:
        k.status === 'revoked'
          ? 'revoked'
          : k.usedCount >= k.maxUses
          ? 'exhausted'
          : 'active',
      expiresAt: k.expiresAt ? k.expiresAt.toISOString() : null,
      createdAt: k.createdAt.toISOString(),
    })),
    redemptions: redemptionRows.map((r): AgencyLicenseRedemptionDto => ({
      id: r.id,
      licenseKeyId: r.licenseKeyId,
      keyCode: keyCodeMap.get(r.licenseKeyId) || undefined,
      userEmailMasked: maskEmailAddress(r.userEmail),
      packageSlug: r.packageSlug === 'vip' ? 'vip' : 'pro',
      listValueUsd: Number(r.listValueUsd || 0),
      resalePriceUsd: Number(r.resalePriceUsd || 0),
      commissionEarnedUsd: Number(r.commissionEarnedUsd || 0),
      redeemedAt: r.redeemedAt.toISOString(),
    })),
    campaigns: campaignRows.map((c): AgencyCampaignLinkDto => ({
      id: c.id,
      agencyId: c.agencyId,
      slug: c.slug,
      label: c.label,
      channel: c.channel,
      utmCampaign: c.utmCampaign,
      clicks: c.clicks,
      signups: c.signups,
      conversions: c.conversions,
      isActive: c.isActive,
      createdAt: c.createdAt.toISOString(),
    })),
    customers,
    payoutStatements: payoutRows.map((p) => ({
      id: p.id,
      periodMonth: p.periodMonth,
      attributedSignups: p.attributedSignups,
      paidConversions: p.paidConversions,
      grossSalesUsd: Number(p.grossSalesUsd || 0),
      netProfitUsd: Number(p.netProfitUsd || 0),
      commissionUsd: Number(p.commissionUsd || 0),
      retainerUsd: Number(p.retainerUsd || 0),
      totalPayoutUsd: Number(p.totalPayoutUsd || 0),
      status: (['pending', 'approved', 'paid'].includes(p.status)
        ? p.status
        : 'pending') as 'pending' | 'approved' | 'paid',
      txReference: p.txReference || '',
      paidAt: p.paidAt ? p.paidAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
    payoutRequests: payoutReqRows.map((r): AgencyPayoutRequestDto => ({
      id: r.id,
      agencyId: r.agencyId,
      agencyName: agency.name,
      amountUsd: Number(r.amountUsd || 0),
      payoutMethod: (['usdc', 'bank', 'wise'].includes(r.payoutMethod)
        ? r.payoutMethod
        : 'usdc') as 'usdc' | 'bank' | 'wise',
      payoutAddress: r.payoutAddress,
      note: r.note || '',
      status: (['requested', 'approved', 'paid', 'rejected'].includes(r.status)
        ? r.status
        : 'requested') as AgencyPayoutRequestDto['status'],
      txReference: r.txReference || '',
      adminNote: r.adminNote || '',
      processedByEmail: r.processedByEmail || '',
      processedAt: r.processedAt ? r.processedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

export async function updateAgencyProfileSettings(
  agencyId: number,
  patch: {
    contactName?: string;
    websiteUrl?: string;
    marketingChannels?: string;
    payoutMethod?: 'usdc' | 'bank' | 'wise';
    payoutAddress?: string;
  }
): Promise<{ ok: boolean; statusCode?: number; error?: string; workspace?: AgencyPortalWorkspacePayload }> {
  await ensureAgencySchemaReady();
  const [agency] = await db
    .select()
    .from(marketingAgencies)
    .where(eq(marketingAgencies.id, agencyId))
    .limit(1);
  if (!agency) return { ok: false, statusCode: 404, error: 'Agency not found.' };

  const updates: Partial<typeof marketingAgencies.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (typeof patch.contactName === 'string' && patch.contactName.trim()) {
    updates.contactName = patch.contactName.trim().slice(0, 80);
  }
  if (patch.websiteUrl !== undefined) {
    const urlCheck = validateAgencySafeUrl(patch.websiteUrl, true);
    if (!urlCheck.ok) return { ok: false, statusCode: 400, error: urlCheck.error };
    updates.websiteUrl = urlCheck.value;
  }
  if (patch.marketingChannels !== undefined) {
    updates.marketingChannels = String(patch.marketingChannels).trim().slice(0, 240);
  }
  if (patch.payoutMethod && ['usdc', 'bank', 'wise'].includes(patch.payoutMethod)) {
    updates.payoutMethod = patch.payoutMethod;
  }
  if (patch.payoutAddress !== undefined) {
    updates.payoutAddress = String(patch.payoutAddress).trim().slice(0, 200);
  }

  await db.update(marketingAgencies).set(updates).where(eq(marketingAgencies.id, agencyId));
  const workspace = await getAgencyPortalWorkspace(agencyId);
  return { ok: true, workspace: workspace ?? undefined };
}

export async function updateAgencyWhiteLabelSettings(
  agencyId: number,
  patch: {
    enabled?: boolean;
    slug?: string;
    brandName?: string;
    tagline?: string;
    logoUrl?: string;
    accentColor?: string;
    supportEmail?: string;
    ctaLabel?: string;
    hideParentBranding?: boolean;
  }
): Promise<{ ok: boolean; statusCode?: number; error?: string; workspace?: AgencyPortalWorkspacePayload }> {
  await ensureAgencySchemaReady();
  const [agency] = await db
    .select()
    .from(marketingAgencies)
    .where(eq(marketingAgencies.id, agencyId))
    .limit(1);
  if (!agency) return { ok: false, statusCode: 404, error: 'Agency not found.' };

  if (agency.approvalStatus !== 'approved') {
    return {
      ok: false,
      statusCode: 403,
      error: 'White-label portal publishing activates once Admin approves your agency account.',
    };
  }

  const allowed = normalizeAllowedModes(
    agency.allowedModesJson,
    normalizePartnershipMode(agency.partnershipMode)
  );
  if (!allowed.includes('white_label') && !allowed.includes('hybrid') && !agency.whiteLabelEnabled) {
    return {
      ok: false,
      statusCode: 403,
      error: 'White-label mode is not enabled for your partner tier. Ask Admin to enable White-Label access.',
    };
  }

  const logoCheck = validateAgencySafeUrl(patch.logoUrl ?? agency.whiteLabelLogoUrl, true);
  if (!logoCheck.ok) {
    return { ok: false, statusCode: 400, error: `Logo URL error: ${logoCheck.error}` };
  }

  const cleanSlug =
    patch.slug !== undefined
      ? slugifyAgencyBrand(patch.slug)
      : agency.whiteLabelSlug || slugifyAgencyBrand(agency.name);

  if (cleanSlug !== agency.whiteLabelSlug) {
    const clash = await db
      .select({ id: marketingAgencies.id })
      .from(marketingAgencies)
      .where(
        and(
          sql`lower(${marketingAgencies.whiteLabelSlug}) = ${cleanSlug.toLowerCase()}`,
          sql`${marketingAgencies.id} != ${agencyId}`
        )
      )
      .limit(1);
    if (clash.length > 0) {
      return {
        ok: false,
        statusCode: 409,
        error: `Partner portal slug "${cleanSlug}" is already taken.`,
      };
    }
  }

  const supportEmail =
    patch.supportEmail !== undefined ? String(patch.supportEmail).trim() : agency.whiteLabelSupportEmail;
  if (supportEmail && !isValidEmail(supportEmail)) {
    return { ok: false, statusCode: 400, error: 'White-label support email must be valid.' };
  }

  await db
    .update(marketingAgencies)
    .set({
      whiteLabelEnabled:
        typeof patch.enabled === 'boolean' ? patch.enabled : agency.whiteLabelEnabled,
      whiteLabelSlug: cleanSlug,
      whiteLabelBrandName:
        patch.brandName !== undefined
          ? String(patch.brandName).trim().slice(0, 80) || agency.name
          : agency.whiteLabelBrandName || agency.name,
      whiteLabelTagline:
        patch.tagline !== undefined
          ? String(patch.tagline).trim().slice(0, 180)
          : agency.whiteLabelTagline,
      whiteLabelLogoUrl: logoCheck.value,
      whiteLabelAccentColor:
        patch.accentColor !== undefined
          ? validateHexColor(patch.accentColor)
          : validateHexColor(agency.whiteLabelAccentColor),
      whiteLabelSupportEmail: supportEmail.slice(0, 140),
      whiteLabelCtaLabel:
        patch.ctaLabel !== undefined
          ? String(patch.ctaLabel).trim().slice(0, 48) || 'Enter Partner Terminal'
          : agency.whiteLabelCtaLabel,
      whiteLabelHideParentBranding:
        typeof patch.hideParentBranding === 'boolean'
          ? patch.hideParentBranding
          : agency.whiteLabelHideParentBranding,
      updatedAt: new Date(),
    })
    .where(eq(marketingAgencies.id, agencyId));

  const workspace = await getAgencyPortalWorkspace(agencyId);
  return { ok: true, workspace: workspace ?? undefined };
}

export async function mintAgencyLicenseKeys(
  agencyId: number,
  input: {
    packageSlug: 'pro' | 'vip';
    durationDays?: number;
    maxUses?: number;
    quantity?: number;
    resalePriceUsd?: number;
    customerNote?: string;
    expiresInDays?: number | null;
  }
): Promise<{
  ok: boolean;
  statusCode?: number;
  error?: string;
  keys?: AgencyLicenseKeyDto[];
  workspace?: AgencyPortalWorkspacePayload;
}> {
  await ensureAgencySchemaReady();
  const [agency] = await db
    .select()
    .from(marketingAgencies)
    .where(eq(marketingAgencies.id, agencyId))
    .limit(1);
  if (!agency) return { ok: false, statusCode: 404, error: 'Agency not found.' };

  if (agency.approvalStatus !== 'approved' || agency.status !== 'active') {
    return {
      ok: false,
      statusCode: 403,
      error: 'License key minting requires an approved and active agency account.',
    };
  }

  const allowed = normalizeAllowedModes(
    agency.allowedModesJson,
    normalizePartnershipMode(agency.partnershipMode)
  );
  if (!allowed.includes('license_key') && !allowed.includes('hybrid')) {
    return {
      ok: false,
      statusCode: 403,
      error: 'License key reselling is not enabled on your partner plan. Request License Key access from Admin.',
    };
  }

  const quantity = Math.max(1, Math.min(25, Math.round(Number(input.quantity || 1))));
  const existingKeys = await db
    .select({ id: agencyLicenseKeys.id })
    .from(agencyLicenseKeys)
    .where(eq(agencyLicenseKeys.agencyId, agencyId));

  const quota = Number(agency.licenseKeyQuota || 0);
  if (existingKeys.length + quantity > quota) {
    return {
      ok: false,
      statusCode: 403,
      error: `License key quota exceeded (${existingKeys.length}/${quota} used). Request a higher quota from Admin.`,
    };
  }

  const packageSlug: 'pro' | 'vip' = input.packageSlug === 'vip' ? 'vip' : 'pro';
  const durationDays = Math.max(7, Math.min(730, Math.round(Number(input.durationDays || 30))));
  const maxUses = Math.max(1, Math.min(100, Math.round(Number(input.maxUses || 1))));
  const resalePriceUsd = Math.max(
    0,
    Math.min(10000, Number(input.resalePriceUsd ?? PKG_LIST_PRICE_USD[packageSlug]))
  );
  const customerNote = String(input.customerNote || '').trim().slice(0, 140);
  const expiresAt =
    typeof input.expiresInDays === 'number' && input.expiresInDays > 0
      ? new Date(Date.now() + input.expiresInDays * 86_400_000)
      : null;

  const prefix = packageSlug.toUpperCase();
  const valuesToInsert = Array.from({ length: quantity }, () => ({
    agencyId,
    keyCode: `QBX-${prefix}-${crypto.randomBytes(2).toString('hex').toUpperCase()}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`,
    packageSlug,
    durationDays,
    maxUses,
    usedCount: 0,
    resalePriceUsd,
    customerNote,
    status: 'active',
    expiresAt,
  }));

  const inserted = await db.insert(agencyLicenseKeys).values(valuesToInsert).returning();
  const workspace = await getAgencyPortalWorkspace(agencyId);

  return {
    ok: true,
    keys: inserted.map((k) => ({
      id: k.id,
      agencyId: k.agencyId,
      keyCode: k.keyCode,
      packageSlug: k.packageSlug === 'vip' ? 'vip' : 'pro',
      durationDays: k.durationDays,
      maxUses: k.maxUses,
      usedCount: k.usedCount,
      resalePriceUsd: Number(k.resalePriceUsd || 0),
      customerNote: k.customerNote || '',
      status: 'active',
      expiresAt: k.expiresAt ? k.expiresAt.toISOString() : null,
      createdAt: k.createdAt.toISOString(),
    })),
    workspace: workspace ?? undefined,
  };
}

export async function revokeAgencyLicenseKey(
  agencyId: number,
  keyId: number
): Promise<{ ok: boolean; statusCode?: number; error?: string; workspace?: AgencyPortalWorkspacePayload }> {
  await ensureAgencySchemaReady();
  const [updated] = await db
    .update(agencyLicenseKeys)
    .set({ status: 'revoked' })
    .where(and(eq(agencyLicenseKeys.id, keyId), eq(agencyLicenseKeys.agencyId, agencyId)))
    .returning();

  if (!updated) {
    return { ok: false, statusCode: 404, error: 'License key not found for this agency.' };
  }
  const workspace = await getAgencyPortalWorkspace(agencyId);
  return { ok: true, workspace: workspace ?? undefined };
}

export async function createAgencyCampaignLink(
  agencyId: number,
  input: { label: string; channel?: string; utmCampaign?: string }
): Promise<{ ok: boolean; statusCode?: number; error?: string; workspace?: AgencyPortalWorkspacePayload }> {
  await ensureAgencySchemaReady();
  const label = String(input.label || '').trim().slice(0, 80);
  if (label.length < 2) {
    return { ok: false, statusCode: 400, error: 'Campaign label is required.' };
  }
  const channel = ['youtube', 'telegram', 'x', 'newsletter', 'whitelabel', 'direct'].includes(
    String(input.channel || '')
  )
    ? String(input.channel)
    : 'direct';
  const slug = `${slugifyAgencyBrand(label).slice(0, 16)}-${crypto.randomBytes(2).toString('hex')}`;

  await db.insert(agencyCampaignLinks).values({
    agencyId,
    slug,
    label,
    channel,
    utmCampaign: String(input.utmCampaign || slug).trim().slice(0, 80),
  });

  const workspace = await getAgencyPortalWorkspace(agencyId);
  return { ok: true, workspace: workspace ?? undefined };
}

export async function submitAgencyPayoutRequest(
  agencyId: number,
  input: {
    amountUsd: number;
    payoutMethod?: 'usdc' | 'bank' | 'wise';
    payoutAddress?: string;
    note?: string;
  }
): Promise<{ ok: boolean; statusCode?: number; error?: string; workspace?: AgencyPortalWorkspacePayload }> {
  await ensureAgencySchemaReady();
  const workspace = await getAgencyPortalWorkspace(agencyId);
  if (!workspace) return { ok: false, statusCode: 404, error: 'Agency not found.' };

  if (workspace.agency.approvalStatus !== 'approved') {
    return {
      ok: false,
      statusCode: 403,
      error: 'Payout withdrawals require an approved agency account.',
    };
  }

  const amount = Number(input.amountUsd || 0);
  if (!Number.isFinite(amount) || amount < 10) {
    return { ok: false, statusCode: 400, error: 'Minimum payout request is $10.00 USD.' };
  }
  if (amount > workspace.metrics.availableBalanceUsd + 0.01) {
    return {
      ok: false,
      statusCode: 400,
      error: `Requested amount ($${amount.toFixed(2)}) exceeds available commission balance ($${workspace.metrics.availableBalanceUsd.toFixed(2)}).`,
    };
  }

  const payoutMethod =
    input.payoutMethod === 'bank' || input.payoutMethod === 'wise'
      ? input.payoutMethod
      : workspace.agency.payoutMethod;
  const payoutAddress = String(input.payoutAddress ?? workspace.agency.payoutAddress).trim().slice(0, 200);
  if (payoutAddress.length < 4) {
    return { ok: false, statusCode: 400, error: 'Enter a valid payout destination address or account ID.' };
  }

  await db.insert(agencyPayoutRequests).values({
    agencyId,
    amountUsd: Number(amount.toFixed(2)),
    payoutMethod,
    payoutAddress,
    note: String(input.note || '').trim().slice(0, 300),
    status: 'requested',
  });

  const refreshed = await getAgencyPortalWorkspace(agencyId);
  return { ok: true, workspace: refreshed ?? undefined };
}

export async function getPublicPartnerBranding(
  slugOrRef: string
): Promise<AgencyWhiteLabelConfigDto | null> {
  await ensureAgencySchemaReady();
  const clean = String(slugOrRef || '').trim();
  if (!clean) return null;

  const [agency] = await db
    .select()
    .from(marketingAgencies)
    .where(
      and(
        eq(marketingAgencies.approvalStatus, 'approved'),
        eq(marketingAgencies.status, 'active'),
        sql`(lower(${marketingAgencies.whiteLabelSlug}) = ${clean.toLowerCase()} OR upper(${marketingAgencies.referralCode}) = ${clean.toUpperCase()})`
      )
    )
    .limit(1);

  if (!agency) return null;
  return serializeAgencyAccount(agency).whiteLabel;
}

export async function recordPublicPartnerClick(params: {
  partnerSlugOrRef?: string;
  campaignSlug?: string;
}): Promise<void> {
  await ensureAgencySchemaReady();
  const camp = String(params.campaignSlug || '').trim();
  if (camp) {
    const updated = await db
      .update(agencyCampaignLinks)
      .set({ clicks: sql`${agencyCampaignLinks.clicks} + 1` })
      .where(and(eq(agencyCampaignLinks.slug, camp), eq(agencyCampaignLinks.isActive, true)))
      .returning({ agencyId: agencyCampaignLinks.agencyId });
    if (updated[0]) {
      await db
        .update(marketingAgencies)
        .set({ clicksCount: sql`${marketingAgencies.clicksCount} + 1` })
        .where(eq(marketingAgencies.id, updated[0].agencyId));
      return;
    }
  }

  const clean = String(params.partnerSlugOrRef || '').trim();
  if (!clean) return;
  await db
    .update(marketingAgencies)
    .set({ clicksCount: sql`${marketingAgencies.clicksCount} + 1` })
    .where(
      sql`lower(${marketingAgencies.whiteLabelSlug}) = ${clean.toLowerCase()} OR upper(${marketingAgencies.referralCode}) = ${clean.toUpperCase()}`
    );
}

export async function previewAgencyLicenseKey(rawKey: string): Promise<{
  valid: boolean;
  keyCode?: string;
  packageSlug?: 'pro' | 'vip';
  durationDays?: number;
  agencyName?: string;
  reason?: string;
}> {
  await ensureAgencySchemaReady();
  const code = String(rawKey || '').trim().toUpperCase();
  if (!code || code.length < 6) {
    return { valid: false, reason: 'Enter a valid license key code.' };
  }

  const [row] = await db
    .select()
    .from(agencyLicenseKeys)
    .where(eq(agencyLicenseKeys.keyCode, code))
    .limit(1);
  if (!row) return { valid: false, reason: 'License key not found.' };
  if (row.status === 'revoked') return { valid: false, reason: 'This license key has been revoked.' };
  if (row.usedCount >= row.maxUses) {
    return { valid: false, reason: 'This license key has reached its maximum activations.' };
  }
  if (row.expiresAt && row.expiresAt.getTime() < Date.now()) {
    return { valid: false, reason: 'This license key has expired.' };
  }

  const [agency] = await db
    .select()
    .from(marketingAgencies)
    .where(eq(marketingAgencies.id, row.agencyId))
    .limit(1);
  if (!agency || agency.approvalStatus !== 'approved' || agency.status !== 'active') {
    return { valid: false, reason: 'Issuing partner is currently inactive.' };
  }

  return {
    valid: true,
    keyCode: row.keyCode,
    packageSlug: row.packageSlug === 'vip' ? 'vip' : 'pro',
    durationDays: row.durationDays,
    agencyName: agency.whiteLabelBrandName || agency.name,
  };
}

export async function redeemAgencyLicenseKeyForUser(
  userRow: DbUserRow,
  rawKey: string
): Promise<{
  ok: boolean;
  statusCode?: number;
  error?: string;
  updatedUser?: DbUserRow;
  grantedPackageSlug?: PackageSlug;
  durationDays?: number;
  agencyName?: string;
}> {
  await ensureAgencySchemaReady();
  const keyCode = String(rawKey || '').trim().toUpperCase();
  if (!keyCode || keyCode.length < 6) {
    return { ok: false, statusCode: 400, error: 'Enter a valid agency license key.' };
  }

  const result = await db.transaction(async (tx) => {
    const [keyRow] = await tx
      .select()
      .from(agencyLicenseKeys)
      .where(eq(agencyLicenseKeys.keyCode, keyCode))
      .limit(1);

    if (!keyRow) {
      return { ok: false as const, statusCode: 404, error: 'License key was not found.' };
    }
    if (keyRow.status === 'revoked') {
      return { ok: false as const, statusCode: 400, error: 'This license key has been revoked.' };
    }
    if (keyRow.expiresAt && keyRow.expiresAt.getTime() < Date.now()) {
      return { ok: false as const, statusCode: 400, error: 'This license key has expired.' };
    }
    if (keyRow.usedCount >= keyRow.maxUses) {
      return {
        ok: false as const,
        statusCode: 400,
        error: 'This license key has already reached its maximum activations.',
      };
    }

    const [already] = await tx
      .select({ id: agencyLicenseRedemptions.id })
      .from(agencyLicenseRedemptions)
      .where(
        and(
          eq(agencyLicenseRedemptions.licenseKeyId, keyRow.id),
          eq(agencyLicenseRedemptions.userId, userRow.id)
        )
      )
      .limit(1);
    if (already) {
      return {
        ok: false as const,
        statusCode: 409,
        error: 'You have already activated this license key on your account.',
      };
    }

    const [agency] = await tx
      .select()
      .from(marketingAgencies)
      .where(eq(marketingAgencies.id, keyRow.agencyId))
      .limit(1);
    if (!agency || agency.approvalStatus !== 'approved' || agency.status !== 'active') {
      return { ok: false as const, statusCode: 403, error: 'Issuing partner is not currently active.' };
    }

    const updatedKeyRows = await tx
      .update(agencyLicenseKeys)
      .set({
        usedCount: sql`${agencyLicenseKeys.usedCount} + 1`,
        status: sql`CASE WHEN ${agencyLicenseKeys.usedCount} + 1 >= ${agencyLicenseKeys.maxUses} THEN 'exhausted' ELSE 'active' END`,
      })
      .where(
        and(
          eq(agencyLicenseKeys.id, keyRow.id),
          eq(agencyLicenseKeys.status, 'active'),
          sql`${agencyLicenseKeys.usedCount} < ${agencyLicenseKeys.maxUses}`
        )
      )
      .returning();

    if (updatedKeyRows.length === 0) {
      return {
        ok: false as const,
        statusCode: 409,
        error: 'License key could not be claimed (quota exhausted).',
      };
    }

    const pkgSlug: 'pro' | 'vip' = keyRow.packageSlug === 'vip' ? 'vip' : 'pro';
    const months = Math.max(1, keyRow.durationDays / 30);
    const listValueUsd = Number((PKG_LIST_PRICE_USD[pkgSlug] * months).toFixed(2));
    const commissionPct = Number(agency.fixedCommissionPct || agency.commissionPct || 0);
    const commissionEarnedUsd = Number(((listValueUsd * commissionPct) / 100).toFixed(2));

    const currentExpiry =
      userRow.subscriptionExpiresAt && new Date(userRow.subscriptionExpiresAt).getTime() > Date.now()
        ? new Date(userRow.subscriptionExpiresAt).getTime()
        : Date.now();
    const grantedUntil = new Date(currentExpiry + keyRow.durationDays * 86_400_000);

    const nextPkg = userRow.packageSlug === 'vip' ? 'vip' : pkgSlug;
    const [updatedUser] = await tx
      .update(users)
      .set({
        packageSlug: nextPkg,
        subscriptionExpiresAt: grantedUntil,
        invitedByCode: userRow.invitedByCode || agency.referralCode,
      })
      .where(eq(users.id, userRow.id))
      .returning();

    await tx
      .insert(memberCrmMetadata)
      .values({
        userId: userRow.id,
        leadSource: 'agency_license',
        agencyId: agency.id,
        tags: ['license_key'],
      })
      .onConflictDoUpdate({
        target: memberCrmMetadata.userId,
        set: {
          agencyId: agency.id,
          updatedAt: new Date(),
        },
      });

    await tx.insert(agencyLicenseRedemptions).values({
      licenseKeyId: keyRow.id,
      agencyId: agency.id,
      userId: userRow.id,
      userEmail: userRow.email,
      packageSlug: pkgSlug,
      listValueUsd,
      resalePriceUsd: Number(keyRow.resalePriceUsd || 0),
      commissionEarnedUsd,
    });

    await tx.insert(subscriptionPayments).values({
      userId: userRow.id,
      packageSlug: pkgSlug,
      billingCycle: keyRow.durationDays >= 300 ? 'annual' : 'monthly',
      paymentMethod: 'agency_license',
      paymentChannel: `${agency.name} License Key`,
      amountUsd: Number(keyRow.resalePriceUsd || listValueUsd),
      txOrSessionRef: keyCode,
      status: 'completed',
      agencyId: agency.id,
      grantedUntil,
    });

    return {
      ok: true as const,
      updatedUser: updatedUser as DbUserRow,
      grantedPackageSlug: pkgSlug as PackageSlug,
      durationDays: keyRow.durationDays,
      agencyName: agency.whiteLabelBrandName || agency.name,
    };
  });

  if (result.ok && result.updatedUser) {
    invalidateAccessControlCaches(userRow.id);
  }
  return result;
}

export async function adminReviewAgencyApplication(params: {
  agencyId: number;
  decision: AgencyApprovalStatus;
  fixedCommissionPct?: number;
  wholesaleDiscountPct?: number;
  baseRetainerUsd?: number;
  tailMonths?: number;
  licenseKeyQuota?: number;
  offerType?: AgencyOfferMode;
  partnershipMode?: AgencyPartnershipMode;
  allowedModes?: AgencyPartnershipMode[];
  whiteLabelEnabled?: boolean;
  adminDecisionNote?: string;
  actorUserId?: number;
  actorEmail: string;
}) {
  await ensureAgencySchemaReady();
  const [existing] = await db
    .select()
    .from(marketingAgencies)
    .where(eq(marketingAgencies.id, params.agencyId))
    .limit(1);
  if (!existing) return null;

  const nextPct =
    params.fixedCommissionPct !== undefined
      ? Math.min(80, Math.max(0, Number(params.fixedCommissionPct)))
      : Number(existing.fixedCommissionPct || existing.commissionPct || existing.requestedCommissionPct || 25);

  const nextPartnership = params.partnershipMode
    ? normalizePartnershipMode(params.partnershipMode)
    : normalizePartnershipMode(existing.partnershipMode);
  const nextAllowedModes = params.allowedModes
    ? normalizeAllowedModes(params.allowedModes, nextPartnership)
    : normalizeAllowedModes(existing.allowedModesJson, nextPartnership);

  const nextApproval: AgencyApprovalStatus = ['pending_review', 'approved', 'rejected', 'suspended'].includes(
    params.decision
  )
    ? params.decision
    : 'approved';

  const [updated] = await db
    .update(marketingAgencies)
    .set({
      approvalStatus: nextApproval,
      status: nextApproval === 'approved' ? 'active' : 'paused',
      fixedCommissionPct: nextPct,
      commissionPct: nextPct,
      wholesaleDiscountPct:
        params.wholesaleDiscountPct !== undefined
          ? Math.min(80, Math.max(0, Number(params.wholesaleDiscountPct)))
          : existing.wholesaleDiscountPct,
      baseRetainerUsd:
        params.baseRetainerUsd !== undefined
          ? Math.max(0, Number(params.baseRetainerUsd))
          : existing.baseRetainerUsd,
      tailMonths:
        params.tailMonths !== undefined
          ? Math.min(60, Math.max(0, Math.round(Number(params.tailMonths))))
          : existing.tailMonths,
      licenseKeyQuota:
        params.licenseKeyQuota !== undefined
          ? Math.max(0, Math.min(10000, Math.round(Number(params.licenseKeyQuota))))
          : nextAllowedModes.includes('license_key') || nextAllowedModes.includes('hybrid')
          ? Math.max(25, existing.licenseKeyQuota)
          : existing.licenseKeyQuota,
      offerType: params.offerType || existing.offerType,
      partnershipMode: nextPartnership,
      allowedModesJson: nextAllowedModes,
      whiteLabelEnabled:
        typeof params.whiteLabelEnabled === 'boolean'
          ? params.whiteLabelEnabled
          : nextAllowedModes.includes('white_label') || nextAllowedModes.includes('hybrid')
          ? true
          : existing.whiteLabelEnabled,
      adminDecisionNote:
        params.adminDecisionNote !== undefined
          ? String(params.adminDecisionNote).trim().slice(0, 500)
          : existing.adminDecisionNote,
      reviewedByEmail: params.actorEmail,
      reviewedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(marketingAgencies.id, params.agencyId))
    .returning();

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'agency_reviewed',
    target: updated.name,
    details: `decision=${nextApproval}, fixedCommission=${nextPct}%, quota=${updated.licenseKeyQuota}, modes=${nextAllowedModes.join(',')}`,
  });

  return updated;
}

export async function adminSetAgencyPortalPassword(params: {
  agencyId: number;
  password: string;
  actorUserId?: number;
  actorEmail: string;
}): Promise<{ ok: boolean; statusCode?: number; error?: string }> {
  await ensureAgencySchemaReady();
  const clean = String(params.password || '').trim();
  if (clean.length < 8 || clean.length > 128) {
    return { ok: false, statusCode: 400, error: 'Password must be 8–128 characters.' };
  }
  const hash = hashPersonalPasswordScrypt(clean);
  const [updated] = await db
    .update(marketingAgencies)
    .set({
      passwordHash: hash,
      failedLoginAttempts: 0,
      lockedUntil: null,
      updatedAt: new Date(),
    })
    .where(eq(marketingAgencies.id, params.agencyId))
    .returning();
  if (!updated) return { ok: false, statusCode: 404, error: 'Agency not found.' };

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'agency_portal_password_set',
    target: updated.name,
    details: 'Admin set or rotated agency portal login password.',
  });
  return { ok: true };
}

export async function adminListAgencyPayoutRequests(): Promise<AgencyPayoutRequestDto[]> {
  await ensureAgencySchemaReady();
  const [reqRows, agRows] = await Promise.all([
    db.select().from(agencyPayoutRequests).orderBy(desc(agencyPayoutRequests.createdAt)).limit(100),
    db.select({ id: marketingAgencies.id, name: marketingAgencies.name }).from(marketingAgencies),
  ]);
  const agMap = new Map(agRows.map((a) => [a.id, a.name]));
  return reqRows.map((r) => ({
    id: r.id,
    agencyId: r.agencyId,
    agencyName: agMap.get(r.agencyId) || `Agency #${r.agencyId}`,
    amountUsd: Number(r.amountUsd || 0),
    payoutMethod: (['usdc', 'bank', 'wise'].includes(r.payoutMethod)
      ? r.payoutMethod
      : 'usdc') as 'usdc' | 'bank' | 'wise',
    payoutAddress: r.payoutAddress,
    note: r.note || '',
    status: (['requested', 'approved', 'paid', 'rejected'].includes(r.status)
      ? r.status
      : 'requested') as AgencyPayoutRequestDto['status'],
    txReference: r.txReference || '',
    adminNote: r.adminNote || '',
    processedByEmail: r.processedByEmail || '',
    processedAt: r.processedAt ? r.processedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function adminProcessAgencyPayoutRequest(params: {
  requestId: number;
  status: 'approved' | 'paid' | 'rejected';
  txReference?: string;
  adminNote?: string;
  actorUserId?: number;
  actorEmail: string;
}): Promise<AgencyPayoutRequestDto | null> {
  await ensureAgencySchemaReady();
  const [updated] = await db
    .update(agencyPayoutRequests)
    .set({
      status: params.status,
      txReference:
        params.txReference !== undefined ? String(params.txReference).trim().slice(0, 120) : undefined,
      adminNote:
        params.adminNote !== undefined ? String(params.adminNote).trim().slice(0, 300) : undefined,
      processedByEmail: params.actorEmail,
      processedAt: new Date(),
    })
    .where(eq(agencyPayoutRequests.id, params.requestId))
    .returning();
  if (!updated) return null;

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'agency_payout_request_processed',
    target: `request#${updated.id}`,
    details: `status=${updated.status}, amount=$${updated.amountUsd}, ref=${updated.txReference || 'none'}`,
  });

  return {
    id: updated.id,
    agencyId: updated.agencyId,
    amountUsd: Number(updated.amountUsd || 0),
    payoutMethod: (['usdc', 'bank', 'wise'].includes(updated.payoutMethod)
      ? updated.payoutMethod
      : 'usdc') as 'usdc' | 'bank' | 'wise',
    payoutAddress: updated.payoutAddress,
    note: updated.note || '',
    status: updated.status as AgencyPayoutRequestDto['status'],
    txReference: updated.txReference || '',
    adminNote: updated.adminNote || '',
    processedByEmail: updated.processedByEmail || '',
    processedAt: updated.processedAt ? updated.processedAt.toISOString() : null,
    createdAt: updated.createdAt.toISOString(),
  };
}

export async function attributeUserToAgencyPartner(params: {
  userRow: DbUserRow;
  partnerRef?: string;
  campaignSlug?: string;
}): Promise<DbUserRow> {
  await ensureAgencySchemaReady();
  const cleanRef = String(params.partnerRef || '').trim();
  const cleanCampaign = String(params.campaignSlug || '').trim();
  if (!cleanRef && !cleanCampaign) return params.userRow;

  let matchedAgency: typeof marketingAgencies.$inferSelect | undefined;
  let matchedCampaignId: number | null = null;

  if (cleanCampaign) {
    const [camp] = await db
      .select()
      .from(agencyCampaignLinks)
      .where(and(eq(agencyCampaignLinks.slug, cleanCampaign), eq(agencyCampaignLinks.isActive, true)))
      .limit(1);
    if (camp) {
      matchedCampaignId = camp.id;
      const [ag] = await db
        .select()
        .from(marketingAgencies)
        .where(eq(marketingAgencies.id, camp.agencyId))
        .limit(1);
      matchedAgency = ag;
    }
  }

  if (!matchedAgency && cleanRef) {
    const [ag] = await db
      .select()
      .from(marketingAgencies)
      .where(
        sql`(lower(${marketingAgencies.whiteLabelSlug}) = ${cleanRef.toLowerCase()} OR upper(${marketingAgencies.referralCode}) = ${cleanRef.toUpperCase()})`
      )
      .limit(1);
    matchedAgency = ag;
  }

  if (!matchedAgency || matchedAgency.approvalStatus !== 'approved' || matchedAgency.status !== 'active') {
    return params.userRow;
  }

  let updatedUser = params.userRow;
  if (!params.userRow.invitedByCode) {
    const [row] = await db
      .update(users)
      .set({ invitedByCode: matchedAgency.referralCode })
      .where(eq(users.id, params.userRow.id))
      .returning();
    if (row) updatedUser = row as DbUserRow;

    if (matchedCampaignId) {
      await db
        .update(agencyCampaignLinks)
        .set({ signups: sql`${agencyCampaignLinks.signups} + 1` })
        .where(eq(agencyCampaignLinks.id, matchedCampaignId));
    }
  }

  await db
    .insert(memberCrmMetadata)
    .values({
      userId: updatedUser.id,
      leadSource: 'agency_partner',
      agencyId: matchedAgency.id,
      tags: ['partner_referral'],
    })
    .onConflictDoUpdate({
      target: memberCrmMetadata.userId,
      set: {
        agencyId: matchedAgency.id,
        updatedAt: new Date(),
      },
    });

  return updatedUser;
}

