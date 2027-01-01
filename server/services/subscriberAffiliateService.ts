import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminAuditLogs,
  affiliateProgramConfig,
  subscriberAffiliateLedger,
  subscriberAffiliatePayouts,
  subscriberAffiliateWallets,
  subscriptionPayments,
  users,
} from '../../src/db/schema.ts';
import { invalidateUserByIdCache } from '../../src/db/users.ts';
import type { PackageSlug } from '../../src/types/access.ts';
import {
  ensureUserReferralCode,
  invalidateAccessControlCaches,
  listPackagesWithRules,
  type DbUserRow,
} from './accessControlService.ts';

export interface AffiliateTierRule {
  paidCount: number;
  freeDays: number;
  label: string;
}

export interface AffiliateProgramConfigDto {
  isEnabled: boolean;
  commissionPctPro: number;
  commissionPctVip: number;
  recurringEnabled: boolean;
  refereeBonusDays: number;
  referrerBonusDays: number;
  minPayoutUsd: number;
  holdDays: number;
  attributionDays: number;
  autoApproveCommissions: boolean;
  allowWalletToSubscription: boolean;
  tierRules: AffiliateTierRule[];
  updatedByEmail: string;
  updatedAt: string;
}

const DEFAULT_TIER_RULES: AffiliateTierRule[] = [
  { paidCount: 3, freeDays: 15, label: 'Starter (3 paid referrals)' },
  { paidCount: 5, freeDays: 30, label: 'Growth (5 paid referrals)' },
  { paidCount: 10, freeDays: 60, label: 'Ambassador (10 paid referrals)' },
];

const DEFAULT_CONFIG: Omit<AffiliateProgramConfigDto, 'updatedAt'> = {
  isEnabled: true,
  commissionPctPro: 20,
  commissionPctVip: 25,
  recurringEnabled: true,
  refereeBonusDays: 7,
  referrerBonusDays: 14,
  minPayoutUsd: 25,
  holdDays: 0,
  attributionDays: 30,
  autoApproveCommissions: false,
  allowWalletToSubscription: true,
  tierRules: DEFAULT_TIER_RULES,
  updatedByEmail: '',
};

const VALID_PAYOUT_METHODS = new Set(['usdc', 'bank', 'wise', 'bkash', 'nagad']);

function roundUsd(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function maskEmailLabel(displayName: string | null | undefined, email: string): string {
  const cleanName = (displayName || '').trim();
  if (cleanName) return cleanName;
  const parts = String(email || '').split('@');
  const local = parts[0] || 'tr';
  const domain = parts[1] || 'member';
  return `${local.slice(0, 2)}***@${domain}`;
}

function sanitizeTierRules(raw: unknown): AffiliateTierRule[] {
  if (!Array.isArray(raw)) return DEFAULT_TIER_RULES;
  const cleaned = raw
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const paidCount = Math.max(1, Math.min(1000, Math.floor(Number(obj.paidCount) || 0)));
      const freeDays = Math.max(1, Math.min(365, Math.floor(Number(obj.freeDays) || 0)));
      const label = String(obj.label || `${paidCount} paid referrals`).trim().slice(0, 64);
      if (!paidCount || !freeDays) return null;
      return { paidCount, freeDays, label };
    })
    .filter((x): x is AffiliateTierRule => Boolean(x))
    .sort((a, b) => a.paidCount - b.paidCount)
    .slice(0, 8);
  return cleaned.length > 0 ? cleaned : DEFAULT_TIER_RULES;
}

let configCache: { data: AffiliateProgramConfigDto; expiresAt: number } | null = null;
const CONFIG_TTL_MS = 20_000;

export function invalidateAffiliateConfigCache(): void {
  configCache = null;
}

function serializeConfig(row: typeof affiliateProgramConfig.$inferSelect): AffiliateProgramConfigDto {
  return {
    isEnabled: Boolean(row.isEnabled),
    commissionPctPro: roundUsd(Number(row.commissionPctPro ?? 20)),
    commissionPctVip: roundUsd(Number(row.commissionPctVip ?? 25)),
    recurringEnabled: Boolean(row.recurringEnabled),
    refereeBonusDays: Math.max(0, Number(row.refereeBonusDays ?? 7)),
    referrerBonusDays: Math.max(0, Number(row.referrerBonusDays ?? 14)),
    minPayoutUsd: Math.max(1, roundUsd(Number(row.minPayoutUsd ?? 25))),
    holdDays: Math.max(0, Number(row.holdDays ?? 0)),
    attributionDays: Math.max(1, Number(row.attributionDays ?? 30)),
    autoApproveCommissions: Boolean(row.autoApproveCommissions),
    allowWalletToSubscription: Boolean(row.allowWalletToSubscription),
    tierRules: sanitizeTierRules(row.tierRulesJson),
    updatedByEmail: row.updatedByEmail || '',
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
  };
}

export async function getAffiliateProgramConfig(): Promise<AffiliateProgramConfigDto> {
  if (configCache && Date.now() < configCache.expiresAt) {
    return configCache.data;
  }
  const [existing] = await db
    .select()
    .from(affiliateProgramConfig)
    .where(eq(affiliateProgramConfig.id, 1))
    .limit(1);

  if (existing) {
    const dto = serializeConfig(existing);
    configCache = { data: dto, expiresAt: Date.now() + CONFIG_TTL_MS };
    return dto;
  }

  const [created] = await db
    .insert(affiliateProgramConfig)
    .values({
      id: 1,
      isEnabled: DEFAULT_CONFIG.isEnabled,
      commissionPctPro: DEFAULT_CONFIG.commissionPctPro,
      commissionPctVip: DEFAULT_CONFIG.commissionPctVip,
      recurringEnabled: DEFAULT_CONFIG.recurringEnabled,
      refereeBonusDays: DEFAULT_CONFIG.refereeBonusDays,
      referrerBonusDays: DEFAULT_CONFIG.referrerBonusDays,
      minPayoutUsd: DEFAULT_CONFIG.minPayoutUsd,
      holdDays: DEFAULT_CONFIG.holdDays,
      attributionDays: DEFAULT_CONFIG.attributionDays,
      autoApproveCommissions: DEFAULT_CONFIG.autoApproveCommissions,
      allowWalletToSubscription: DEFAULT_CONFIG.allowWalletToSubscription,
      tierRulesJson: DEFAULT_TIER_RULES,
      updatedByEmail: 'system',
    })
    .onConflictDoNothing({ target: affiliateProgramConfig.id })
    .returning();

  if (created) {
    const dto = serializeConfig(created);
    configCache = { data: dto, expiresAt: Date.now() + CONFIG_TTL_MS };
    return dto;
  }

  const [reloaded] = await db
    .select()
    .from(affiliateProgramConfig)
    .where(eq(affiliateProgramConfig.id, 1))
    .limit(1);
  const dto = reloaded
    ? serializeConfig(reloaded)
    : { ...DEFAULT_CONFIG, updatedAt: new Date().toISOString() };
  configCache = { data: dto, expiresAt: Date.now() + CONFIG_TTL_MS };
  return dto;
}

export async function updateAffiliateProgramConfig(
  patch: Partial<{
    isEnabled: boolean;
    commissionPctPro: number;
    commissionPctVip: number;
    recurringEnabled: boolean;
    refereeBonusDays: number;
    referrerBonusDays: number;
    minPayoutUsd: number;
    holdDays: number;
    attributionDays: number;
    autoApproveCommissions: boolean;
    allowWalletToSubscription: boolean;
    tierRules: AffiliateTierRule[];
  }>,
  adminEmail: string,
  adminUserId?: number
): Promise<AffiliateProgramConfigDto> {
  const current = await getAffiliateProgramConfig();

  const clampPct = (v: unknown, fallback: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(80, roundUsd(n)));
  };
  const clampInt = (v: unknown, fallback: number, min: number, max: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.floor(n)));
  };

  const next = {
    isEnabled: typeof patch.isEnabled === 'boolean' ? patch.isEnabled : current.isEnabled,
    commissionPctPro:
      patch.commissionPctPro !== undefined
        ? clampPct(patch.commissionPctPro, current.commissionPctPro)
        : current.commissionPctPro,
    commissionPctVip:
      patch.commissionPctVip !== undefined
        ? clampPct(patch.commissionPctVip, current.commissionPctVip)
        : current.commissionPctVip,
    recurringEnabled:
      typeof patch.recurringEnabled === 'boolean'
        ? patch.recurringEnabled
        : current.recurringEnabled,
    refereeBonusDays:
      patch.refereeBonusDays !== undefined
        ? clampInt(patch.refereeBonusDays, current.refereeBonusDays, 0, 90)
        : current.refereeBonusDays,
    referrerBonusDays:
      patch.referrerBonusDays !== undefined
        ? clampInt(patch.referrerBonusDays, current.referrerBonusDays, 0, 180)
        : current.referrerBonusDays,
    minPayoutUsd:
      patch.minPayoutUsd !== undefined
        ? Math.max(1, Math.min(10000, roundUsd(Number(patch.minPayoutUsd) || current.minPayoutUsd)))
        : current.minPayoutUsd,
    holdDays:
      patch.holdDays !== undefined
        ? clampInt(patch.holdDays, current.holdDays, 0, 90)
        : current.holdDays,
    attributionDays:
      patch.attributionDays !== undefined
        ? clampInt(patch.attributionDays, current.attributionDays, 1, 365)
        : current.attributionDays,
    autoApproveCommissions:
      typeof patch.autoApproveCommissions === 'boolean'
        ? patch.autoApproveCommissions
        : current.autoApproveCommissions,
    allowWalletToSubscription:
      typeof patch.allowWalletToSubscription === 'boolean'
        ? patch.allowWalletToSubscription
        : current.allowWalletToSubscription,
    tierRulesJson:
      patch.tierRules !== undefined ? sanitizeTierRules(patch.tierRules) : current.tierRules,
    updatedByEmail: adminEmail,
    updatedAt: new Date(),
  };

  const [updated] = await db
    .update(affiliateProgramConfig)
    .set(next)
    .where(eq(affiliateProgramConfig.id, 1))
    .returning();

  await db.insert(adminAuditLogs).values({
    actorUserId: adminUserId ?? null,
    actorEmail: adminEmail,
    action: 'affiliate_program.config_updated',
    target: 'affiliate_program_config',
    details: `enabled=${next.isEnabled}, pro=${next.commissionPctPro}%, vip=${next.commissionPctVip}%, recurring=${next.recurringEnabled}, minPayout=$${next.minPayoutUsd}, autoApprove=${next.autoApproveCommissions}`,
  });

  invalidateAffiliateConfigCache();
  return updated ? serializeConfig(updated) : { ...current, ...next, tierRules: next.tierRulesJson, updatedAt: next.updatedAt.toISOString() };
}

async function ensureSubscriberWalletInTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  userId: number
) {
  await tx
    .insert(subscriberAffiliateWallets)
    .values({ userId })
    .onConflictDoNothing({ target: subscriberAffiliateWallets.userId });

  const lockResult = await tx.execute(
    sql`SELECT * FROM subscriber_affiliate_wallets WHERE user_id = ${userId} FOR UPDATE`
  );
  const rawRow = (lockResult as unknown as { rows?: Array<Record<string, unknown>> }).rows?.[0];
  if (rawRow) {
    return {
      id: Number(rawRow.id),
      userId: Number(rawRow.user_id),
      currency: String(rawRow.currency || 'USD'),
      pendingCommissionUsd: roundUsd(Number(rawRow.pending_commission_usd || 0)),
      availableUsd: roundUsd(Number(rawRow.available_usd || 0)),
      reservedHoldUsd: roundUsd(Number(rawRow.reserved_hold_usd || 0)),
      totalSalesUsd: roundUsd(Number(rawRow.total_sales_usd || 0)),
      lifetimeEarnedUsd: roundUsd(Number(rawRow.lifetime_earned_usd || 0)),
      lifetimePaidUsd: roundUsd(Number(rawRow.lifetime_paid_usd || 0)),
      lifetimeAppliedToSubUsd: roundUsd(Number(rawRow.lifetime_applied_to_sub_usd || 0)),
      linkClicks: Number(rawRow.link_clicks || 0),
      paidConversionsCount: Number(rawRow.paid_conversions_count || 0),
      payoutMethod: String(rawRow.payout_method || 'usdc'),
      payoutAddress: String(rawRow.payout_address || ''),
    };
  }

  const [fallback] = await tx
    .select()
    .from(subscriberAffiliateWallets)
    .where(eq(subscriberAffiliateWallets.userId, userId))
    .limit(1);
  return {
    id: fallback.id,
    userId: fallback.userId,
    currency: fallback.currency,
    pendingCommissionUsd: roundUsd(fallback.pendingCommissionUsd),
    availableUsd: roundUsd(fallback.availableUsd),
    reservedHoldUsd: roundUsd(fallback.reservedHoldUsd),
    totalSalesUsd: roundUsd(fallback.totalSalesUsd),
    lifetimeEarnedUsd: roundUsd(fallback.lifetimeEarnedUsd),
    lifetimePaidUsd: roundUsd(fallback.lifetimePaidUsd),
    lifetimeAppliedToSubUsd: roundUsd(fallback.lifetimeAppliedToSubUsd),
    linkClicks: Number(fallback.linkClicks || 0),
    paidConversionsCount: Number(fallback.paidConversionsCount || 0),
    payoutMethod: fallback.payoutMethod || 'usdc',
    payoutAddress: fallback.payoutAddress || '',
  };
}

export async function trackSubscriberReferralClick(
  rawCode: string
): Promise<{ ok: boolean; tracked: boolean; error?: string }> {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!/^QB-REF-[A-F0-9]{6}$/.test(code)) {
    return { ok: false, tracked: false, error: 'Invalid referral code format.' };
  }

  const [owner] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.referralCode, code))
    .limit(1);

  if (!owner) {
    return { ok: true, tracked: false };
  }

  await db
    .insert(subscriberAffiliateWallets)
    .values({ userId: owner.id, linkClicks: 1 })
    .onConflictDoUpdate({
      target: subscriberAffiliateWallets.userId,
      set: {
        linkClicks: sql`${subscriberAffiliateWallets.linkClicks} + 1`,
        updatedAt: new Date(),
      },
    });

  return { ok: true, tracked: true };
}

function parsePlanUsd(priceLabel: string | undefined, fallback: number): number {
  const cleaned = Number(String(priceLabel || '').replace(/,/g, '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(cleaned) && cleaned > 0 ? roundUsd(cleaned) : fallback;
}

export async function getLiveSubscriptionPlanPricing(): Promise<
  Array<{
    slug: 'pro' | 'vip';
    name: string;
    monthlyUsd: number;
    annualUsd: number;
  }>
> {
  const pkgs = await listPackagesWithRules();
  const out: Array<{ slug: 'pro' | 'vip'; name: string; monthlyUsd: number; annualUsd: number }> = [];
  for (const slug of ['pro', 'vip'] as const) {
    const pkg = pkgs.find((p) => p.slug === slug);
    const monthlyUsd = parsePlanUsd(pkg?.priceLabel, slug === 'vip' ? 149 : 49);
    const annualUsd = parsePlanUsd(pkg?.annualPriceLabel, roundUsd(monthlyUsd * 10));
    out.push({
      slug,
      name: pkg?.name || (slug === 'vip' ? 'VIP Desk' : 'Pro Trader'),
      monthlyUsd,
      annualUsd,
    });
  }
  return out;
}

export async function getSubscriberAffiliateDashboard(userRow: DbUserRow) {
  const [referralCode, config, plans] = await Promise.all([
    ensureUserReferralCode(userRow),
    getAffiliateProgramConfig(),
    getLiveSubscriptionPlanPricing(),
  ]);

  const [walletRow] = await db
    .insert(subscriberAffiliateWallets)
    .values({ userId: userRow.id })
    .onConflictDoNothing({ target: subscriberAffiliateWallets.userId })
    .returning();

  const wallet =
    walletRow ||
    (
      await db
        .select()
        .from(subscriberAffiliateWallets)
        .where(eq(subscriberAffiliateWallets.userId, userRow.id))
        .limit(1)
    )[0];

  const [referredRows, payoutRows, ledgerRows] = await Promise.all([
    db
      .select({
        id: users.id,
        displayName: users.displayName,
        email: users.email,
        packageSlug: users.packageSlug,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.referredByUserId, userRow.id))
      .orderBy(desc(users.createdAt))
      .limit(50),
    db
      .select()
      .from(subscriberAffiliatePayouts)
      .where(eq(subscriberAffiliatePayouts.userId, userRow.id))
      .orderBy(desc(subscriberAffiliatePayouts.createdAt))
      .limit(30),
    db
      .select()
      .from(subscriberAffiliateLedger)
      .where(eq(subscriberAffiliateLedger.userId, userRow.id))
      .orderBy(desc(subscriberAffiliateLedger.createdAt))
      .limit(50),
  ]);

  const paidConvertedIds = new Set<number>();
  if (referredRows.length > 0) {
    const refIds = referredRows.map((r) => r.id);
    const paidRows = await db
      .select({ userId: subscriptionPayments.userId })
      .from(subscriptionPayments)
      .where(
        and(
          inArray(subscriptionPayments.userId, refIds),
          eq(subscriptionPayments.status, 'completed'),
          sql`${subscriptionPayments.amountUsd} > 0`
        )
      );
    for (const p of paidRows) paidConvertedIds.add(p.userId);
  }

  const paidConversions = Math.max(
    Number(wallet?.paidConversionsCount || 0),
    paidConvertedIds.size
  );

  // Determine claimed milestone tiers from ledger
  const claimedTiers = new Set<number>();
  for (const row of ledgerRows) {
    if (row.entryType === 'reward_days' && row.referenceType === 'milestone') {
      const n = Number(row.referenceId);
      if (Number.isFinite(n)) claimedTiers.add(n);
    }
  }

  const milestones = config.tierRules.map((t) => ({
    paidCount: t.paidCount,
    freeDays: t.freeDays,
    label: t.label,
    unlocked: paidConversions >= t.paidCount || claimedTiers.has(t.paidCount),
  }));

  const nextMilestone = milestones.find((m) => !m.unlocked) || null;

  return {
    config,
    referralCode,
    referralBonusDays: Number(userRow.referralBonusDays || 0),
    referredByUserId: userRow.referredByUserId ?? null,
    subscriptionExpiresAt: userRow.subscriptionExpiresAt
      ? new Date(userRow.subscriptionExpiresAt).toISOString()
      : null,
    wallet: {
      currency: wallet?.currency || 'USD',
      pendingCommissionUsd: roundUsd(Number(wallet?.pendingCommissionUsd || 0)),
      availableUsd: roundUsd(Number(wallet?.availableUsd || 0)),
      reservedHoldUsd: roundUsd(Number(wallet?.reservedHoldUsd || 0)),
      totalSalesUsd: roundUsd(Number(wallet?.totalSalesUsd || 0)),
      lifetimeEarnedUsd: roundUsd(Number(wallet?.lifetimeEarnedUsd || 0)),
      lifetimePaidUsd: roundUsd(Number(wallet?.lifetimePaidUsd || 0)),
      lifetimeAppliedToSubUsd: roundUsd(Number(wallet?.lifetimeAppliedToSubUsd || 0)),
      linkClicks: Number(wallet?.linkClicks || 0),
      signupsCount: referredRows.length,
      paidConversionsCount: paidConversions,
      payoutMethod: wallet?.payoutMethod || 'usdc',
      payoutAddress: wallet?.payoutAddress || '',
    },
    plans,
    milestones,
    nextMilestone,
    referredMembers: referredRows.map((r) => ({
      id: r.id,
      label: maskEmailLabel(r.displayName, r.email),
      packageSlug: r.packageSlug,
      hasPaidConversion: paidConvertedIds.has(r.id),
      joinedAt: r.createdAt.toISOString(),
    })),
    payoutRequests: payoutRows.map((p) => ({
      id: p.id,
      amountUsd: roundUsd(p.amountUsd),
      payoutMethod: p.payoutMethod,
      payoutAddress: p.payoutAddress,
      note: p.note,
      status: p.status,
      txReference: p.txReference,
      adminNote: p.adminNote,
      processedAt: p.processedAt ? p.processedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
    ledger: ledgerRows.map((l) => ({
      id: l.id,
      entryType: l.entryType,
      amountUsd: roundUsd(l.amountUsd),
      pendingAfterUsd: roundUsd(l.pendingAfterUsd),
      availableAfterUsd: roundUsd(l.availableAfterUsd),
      reservedAfterUsd: roundUsd(l.reservedAfterUsd),
      referenceType: l.referenceType,
      referenceId: l.referenceId,
      status: l.status,
      note: l.note,
      createdAt: l.createdAt.toISOString(),
    })),
  };
}

export async function recordSubscriberReferralCommission(params: {
  buyerUserId: number;
  amountUsd: number;
  packageSlug: string;
  billingCycle: 'monthly' | 'annual';
  txOrSessionRef: string;
}): Promise<{
  credited: boolean;
  reason?: string;
  commissionUsd?: number;
  referrerUserId?: number;
  status?: 'pending' | 'approved';
}> {
  const saleUsd = roundUsd(Number(params.amountUsd || 0));
  if (saleUsd <= 0) {
    return { credited: false, reason: 'zero_amount' };
  }
  const refKey = String(params.txOrSessionRef || '').trim();
  if (!refKey) {
    return { credited: false, reason: 'missing_reference' };
  }

  const config = await getAffiliateProgramConfig();
  if (!config.isEnabled) {
    return { credited: false, reason: 'program_disabled' };
  }

  const [buyer] = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      referredByUserId: users.referredByUserId,
    })
    .from(users)
    .where(eq(users.id, params.buyerUserId))
    .limit(1);

  if (!buyer || !buyer.referredByUserId || buyer.referredByUserId === buyer.id) {
    return { credited: false, reason: 'no_referrer' };
  }

  const referrerId = buyer.referredByUserId;
  const [referrer] = await db
    .select({
      id: users.id,
      email: users.email,
      packageSlug: users.packageSlug,
      subscriptionExpiresAt: users.subscriptionExpiresAt,
      referralBonusDays: users.referralBonusDays,
    })
    .from(users)
    .where(eq(users.id, referrerId))
    .limit(1);

  if (!referrer) {
    return { credited: false, reason: 'referrer_not_found' };
  }

  // Enforce recurringEnabled switch if buyer already has prior commissioned payments
  if (!config.recurringEnabled) {
    const prior = await db
      .select({ id: subscriberAffiliateLedger.id })
      .from(subscriberAffiliateLedger)
      .where(
        and(
          eq(subscriberAffiliateLedger.userId, referrerId),
          eq(subscriberAffiliateLedger.referenceType, `buyer:${buyer.id}`),
          inArray(subscriberAffiliateLedger.entryType, ['commission_pending', 'commission_approved'])
        )
      )
      .limit(1);
    if (prior.length > 0) {
      return { credited: false, reason: 'recurring_disabled' };
    }
  }

  const pct =
    String(params.packageSlug).toLowerCase() === 'vip'
      ? config.commissionPctVip
      : config.commissionPctPro;
  const commissionUsd = roundUsd((saleUsd * pct) / 100);
  if (commissionUsd <= 0) {
    return { credited: false, reason: 'zero_commission' };
  }

  const idempotencyKey = `sub_aff_comm:${referrerId}:${buyer.id}:${refKey}`;

  const outcome = await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: subscriberAffiliateLedger.id })
      .from(subscriberAffiliateLedger)
      .where(eq(subscriberAffiliateLedger.idempotencyKey, idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      return { credited: false as const, reason: 'duplicate' };
    }

    const wallet = await ensureSubscriberWalletInTx(tx, referrerId);
    const autoApprove = config.autoApproveCommissions && config.holdDays === 0;

    // Count unique prior paid conversions for this referrer
    const priorForBuyer = await tx
      .select({ id: subscriberAffiliateLedger.id })
      .from(subscriberAffiliateLedger)
      .where(
        and(
          eq(subscriberAffiliateLedger.userId, referrerId),
          eq(subscriberAffiliateLedger.referenceType, `buyer:${buyer.id}`)
        )
      )
      .limit(1);
    const isFirstPaidByBuyer = priorForBuyer.length === 0;
    const nextPaidCount = wallet.paidConversionsCount + (isFirstPaidByBuyer ? 1 : 0);

    const nextPending = autoApprove
      ? wallet.pendingCommissionUsd
      : roundUsd(wallet.pendingCommissionUsd + commissionUsd);
    const nextAvailable = autoApprove
      ? roundUsd(wallet.availableUsd + commissionUsd)
      : wallet.availableUsd;
    const nextTotalSales = roundUsd(wallet.totalSalesUsd + saleUsd);
    const nextLifetimeEarned = autoApprove
      ? roundUsd(wallet.lifetimeEarnedUsd + commissionUsd)
      : wallet.lifetimeEarnedUsd;

    await tx
      .update(subscriberAffiliateWallets)
      .set({
        pendingCommissionUsd: nextPending,
        availableUsd: nextAvailable,
        totalSalesUsd: nextTotalSales,
        lifetimeEarnedUsd: nextLifetimeEarned,
        paidConversionsCount: nextPaidCount,
        updatedAt: new Date(),
      })
      .where(eq(subscriberAffiliateWallets.userId, referrerId));

    const maskedBuyer = maskEmailLabel(buyer.displayName, buyer.email);
    await tx.insert(subscriberAffiliateLedger).values({
      userId: referrerId,
      entryType: autoApprove ? 'commission_approved' : 'commission_pending',
      amountUsd: commissionUsd,
      pendingAfterUsd: nextPending,
      availableAfterUsd: nextAvailable,
      reservedAfterUsd: wallet.reservedHoldUsd,
      referenceType: `buyer:${buyer.id}`,
      referenceId: refKey.slice(0, 120),
      idempotencyKey,
      status: autoApprove ? 'approved' : 'pending',
      note: `${pct}% commission on ${params.packageSlug.toUpperCase()} (${params.billingCycle}) $${saleUsd.toFixed(2)} by ${maskedBuyer}`,
      actorEmail: 'billing-system',
    });

    // Check & award milestone free-day bonuses idempotently
    let grantedMilestoneDays = 0;
    for (const tier of config.tierRules) {
      if (nextPaidCount >= tier.paidCount) {
        const tierKey = `sub_aff_milestone:${referrerId}:${tier.paidCount}`;
        const existingTier = await tx
          .select({ id: subscriberAffiliateLedger.id })
          .from(subscriberAffiliateLedger)
          .where(eq(subscriberAffiliateLedger.idempotencyKey, tierKey))
          .limit(1);
        if (existingTier.length === 0) {
          grantedMilestoneDays += tier.freeDays;
          await tx.insert(subscriberAffiliateLedger).values({
            userId: referrerId,
            entryType: 'reward_days',
            amountUsd: 0,
            pendingAfterUsd: nextPending,
            availableAfterUsd: nextAvailable,
            reservedAfterUsd: wallet.reservedHoldUsd,
            referenceType: 'milestone',
            referenceId: String(tier.paidCount),
            idempotencyKey: tierKey,
            status: 'posted',
            note: `Milestone unlocked: ${tier.label} (+${tier.freeDays} free days)`,
            actorEmail: 'billing-system',
          });
        }
      }
    }

    if (grantedMilestoneDays > 0) {
      const nowMs = Date.now();
      const baseMs =
        referrer.subscriptionExpiresAt && referrer.subscriptionExpiresAt.getTime() > nowMs
          ? referrer.subscriptionExpiresAt.getTime()
          : nowMs;
      const nextExpiry = new Date(baseMs + grantedMilestoneDays * 86_400_000);
      await tx
        .update(users)
        .set({
          packageSlug: referrer.packageSlug === 'free' ? 'pro' : referrer.packageSlug,
          subscriptionExpiresAt: nextExpiry,
          referralBonusDays: Number(referrer.referralBonusDays || 0) + grantedMilestoneDays,
        })
        .where(eq(users.id, referrerId));
    }

    return {
      credited: true as const,
      commissionUsd,
      referrerUserId: referrerId,
      status: autoApprove ? ('approved' as const) : ('pending' as const),
      grantedMilestoneDays,
    };
  });

  if (outcome.credited && outcome.grantedMilestoneDays > 0) {
    invalidateUserByIdCache(referrerId);
    invalidateAccessControlCaches(referrerId);
  }

  return outcome;
}

export async function requestSubscriberPayoutAtomic(
  userRow: DbUserRow,
  params: {
    amountUsd: number;
    payoutMethod: string;
    payoutAddress: string;
    note?: string;
  }
): Promise<{
  ok: boolean;
  statusCode?: number;
  error?: string;
  payout?: typeof subscriberAffiliatePayouts.$inferSelect;
}> {
  const config = await getAffiliateProgramConfig();
  if (!config.isEnabled) {
    return { ok: false, statusCode: 400, error: 'Affiliate program is currently paused by admin.' };
  }

  const amountUsd = roundUsd(Number(params.amountUsd));
  const method = String(params.payoutMethod || '').trim().toLowerCase();
  const address = String(params.payoutAddress || '').trim().slice(0, 240);
  const note = String(params.note || '').trim().slice(0, 240);

  if (!VALID_PAYOUT_METHODS.has(method)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Select a valid payout method (USDC, Bank, Wise, bKash, or Nagad).',
    };
  }
  if (address.length < 4) {
    return { ok: false, statusCode: 400, error: 'Enter a valid payout wallet address or account.' };
  }
  if (!Number.isFinite(amountUsd) || amountUsd < config.minPayoutUsd) {
    return {
      ok: false,
      statusCode: 400,
      error: `Minimum payout request is $${config.minPayoutUsd.toFixed(2)}.`,
    };
  }

  try {
    const payout = await db.transaction(async (tx) => {
      const wallet = await ensureSubscriberWalletInTx(tx, userRow.id);
      if (wallet.availableUsd < amountUsd) {
        throw new Error(
          `Insufficient approved balance. Available to withdraw: $${wallet.availableUsd.toFixed(2)}.`
        );
      }

      const nextAvailable = roundUsd(wallet.availableUsd - amountUsd);
      const nextReserved = roundUsd(wallet.reservedHoldUsd + amountUsd);

      const [created] = await tx
        .insert(subscriberAffiliatePayouts)
        .values({
          userId: userRow.id,
          amountUsd,
          payoutMethod: method,
          payoutAddress: address,
          note,
          status: 'pending',
        })
        .returning();

      await tx
        .update(subscriberAffiliateWallets)
        .set({
          availableUsd: nextAvailable,
          reservedHoldUsd: nextReserved,
          payoutMethod: method,
          payoutAddress: address,
          updatedAt: new Date(),
        })
        .where(eq(subscriberAffiliateWallets.userId, userRow.id));

      await tx.insert(subscriberAffiliateLedger).values({
        userId: userRow.id,
        entryType: 'payout_hold',
        amountUsd: -amountUsd,
        pendingAfterUsd: wallet.pendingCommissionUsd,
        availableAfterUsd: nextAvailable,
        reservedAfterUsd: nextReserved,
        referenceType: 'payout_request',
        referenceId: String(created.id),
        idempotencyKey: `sub_aff_hold:${created.id}`,
        status: 'posted',
        note: `Payout request #${created.id} (${method.toUpperCase()}) reserved for admin review`,
        actorEmail: userRow.email,
      });

      return created;
    });

    return { ok: true, payout };
  } catch (err) {
    return {
      ok: false,
      statusCode: 400,
      error: err instanceof Error ? err.message : 'Unable to submit payout request.',
    };
  }
}

export async function redeemSubscriberWalletForSubscriptionAtomic(
  userRow: DbUserRow,
  params: {
    packageSlug: 'pro' | 'vip';
    billingCycle: 'monthly' | 'annual';
  }
): Promise<{
  ok: boolean;
  statusCode?: number;
  error?: string;
  amountUsd?: number;
  packageSlug?: PackageSlug;
  grantedUntil?: string;
}> {
  const config = await getAffiliateProgramConfig();
  if (!config.isEnabled || !config.allowWalletToSubscription) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Using affiliate balance for subscriptions is currently turned off by admin.',
    };
  }

  const pkgSlug: 'pro' | 'vip' = params.packageSlug === 'vip' ? 'vip' : 'pro';
  const billingCycle: 'monthly' | 'annual' = params.billingCycle === 'annual' ? 'annual' : 'monthly';
  const durationDays = billingCycle === 'annual' ? 365 : 30;

  const plans = await getLiveSubscriptionPlanPricing();
  const plan = plans.find((p) => p.slug === pkgSlug);
  const priceUsd = billingCycle === 'annual' ? plan?.annualUsd ?? 0 : plan?.monthlyUsd ?? 0;
  if (priceUsd <= 0) {
    return { ok: false, statusCode: 400, error: 'Live plan pricing is unavailable.' };
  }

  const txRef = `AFF-WALLET-${userRow.id}-${Date.now()}`;

  try {
    const out = await db.transaction(async (tx) => {
      const wallet = await ensureSubscriberWalletInTx(tx, userRow.id);
      if (wallet.availableUsd < priceUsd) {
        throw new Error(
          `Insufficient approved wallet balance. Need $${priceUsd.toFixed(2)}, available $${wallet.availableUsd.toFixed(2)}.`
        );
      }

      const nextAvailable = roundUsd(wallet.availableUsd - priceUsd);
      const nextApplied = roundUsd(wallet.lifetimeAppliedToSubUsd + priceUsd);

      const [freshUser] = await tx
        .select()
        .from(users)
        .where(eq(users.id, userRow.id))
        .limit(1);

      const nowMs = Date.now();
      const baseMs =
        freshUser?.subscriptionExpiresAt && freshUser.subscriptionExpiresAt.getTime() > nowMs
          ? freshUser.subscriptionExpiresAt.getTime()
          : nowMs;
      const grantedUntil = new Date(baseMs + durationDays * 86_400_000);

      await tx
        .update(subscriberAffiliateWallets)
        .set({
          availableUsd: nextAvailable,
          lifetimeAppliedToSubUsd: nextApplied,
          updatedAt: new Date(),
        })
        .where(eq(subscriberAffiliateWallets.userId, userRow.id));

      await tx
        .update(users)
        .set({
          packageSlug: pkgSlug,
          subscriptionExpiresAt: grantedUntil,
        })
        .where(eq(users.id, userRow.id));

      await tx.insert(subscriptionPayments).values({
        userId: userRow.id,
        packageSlug: pkgSlug,
        billingCycle,
        paymentMethod: 'affiliate_wallet',
        paymentChannel: 'Affiliate Wallet Credit',
        amountUsd: priceUsd,
        txOrSessionRef: txRef,
        status: 'completed',
        grantedUntil,
        proofNote: `Paid from approved subscriber affiliate earnings ($${priceUsd.toFixed(2)})`,
      });

      await tx.insert(subscriberAffiliateLedger).values({
        userId: userRow.id,
        entryType: 'subscription_credit',
        amountUsd: -priceUsd,
        pendingAfterUsd: wallet.pendingCommissionUsd,
        availableAfterUsd: nextAvailable,
        reservedAfterUsd: wallet.reservedHoldUsd,
        referenceType: 'subscription',
        referenceId: txRef,
        idempotencyKey: `sub_aff_subpay:${txRef}`,
        status: 'posted',
        note: `Redeemed $${priceUsd.toFixed(2)} for ${pkgSlug.toUpperCase()} (${billingCycle}, +${durationDays}d)`,
        actorEmail: userRow.email,
      });

      return { grantedUntil };
    });

    invalidateUserByIdCache(userRow.id);
    invalidateAccessControlCaches(userRow.id);

    return {
      ok: true,
      amountUsd: priceUsd,
      packageSlug: pkgSlug,
      grantedUntil: out.grantedUntil.toISOString(),
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: 400,
      error: err instanceof Error ? err.message : 'Unable to apply affiliate balance.',
    };
  }
}

export async function getAdminSubscriberAffiliateOverview() {
  const [config, walletRows, payoutRows, ledgerRows] = await Promise.all([
    getAffiliateProgramConfig(),
    db
      .select({
        wallet: subscriberAffiliateWallets,
        email: users.email,
        displayName: users.displayName,
        referralCode: users.referralCode,
        packageSlug: users.packageSlug,
      })
      .from(subscriberAffiliateWallets)
      .innerJoin(users, eq(users.id, subscriberAffiliateWallets.userId))
      .orderBy(desc(subscriberAffiliateWallets.updatedAt))
      .limit(100),
    db
      .select({
        payout: subscriberAffiliatePayouts,
        email: users.email,
        displayName: users.displayName,
      })
      .from(subscriberAffiliatePayouts)
      .innerJoin(users, eq(users.id, subscriberAffiliatePayouts.userId))
      .orderBy(desc(subscriberAffiliatePayouts.createdAt))
      .limit(100),
    db
      .select({
        entry: subscriberAffiliateLedger,
        email: users.email,
        displayName: users.displayName,
      })
      .from(subscriberAffiliateLedger)
      .innerJoin(users, eq(users.id, subscriberAffiliateLedger.userId))
      .orderBy(desc(subscriberAffiliateLedger.createdAt))
      .limit(120),
  ]);

  // Count signups per referrer in one grouped query
  const signupCountRows = await db
    .select({
      referredByUserId: users.referredByUserId,
      count: sql<number>`count(*)::int`,
    })
    .from(users)
    .where(sql`${users.referredByUserId} IS NOT NULL`)
    .groupBy(users.referredByUserId);

  const signupMap = new Map<number, number>();
  for (const r of signupCountRows) {
    if (r.referredByUserId) signupMap.set(r.referredByUserId, Number(r.count || 0));
  }

  let totalClicks = 0;
  let totalPendingCommissionUsd = 0;
  let totalAvailableUsd = 0;
  let totalReservedHoldUsd = 0;
  let totalSalesUsd = 0;
  let totalLifetimeEarnedUsd = 0;
  let totalLifetimePaidUsd = 0;
  let totalAppliedToSubUsd = 0;

  const wallets = walletRows.map((r) => {
    totalClicks += Number(r.wallet.linkClicks || 0);
    totalPendingCommissionUsd += Number(r.wallet.pendingCommissionUsd || 0);
    totalAvailableUsd += Number(r.wallet.availableUsd || 0);
    totalReservedHoldUsd += Number(r.wallet.reservedHoldUsd || 0);
    totalSalesUsd += Number(r.wallet.totalSalesUsd || 0);
    totalLifetimeEarnedUsd += Number(r.wallet.lifetimeEarnedUsd || 0);
    totalLifetimePaidUsd += Number(r.wallet.lifetimePaidUsd || 0);
    totalAppliedToSubUsd += Number(r.wallet.lifetimeAppliedToSubUsd || 0);

    return {
      userId: r.wallet.userId,
      email: r.email,
      displayName: r.displayName || '',
      referralCode: r.referralCode || '',
      packageSlug: r.packageSlug,
      linkClicks: Number(r.wallet.linkClicks || 0),
      signupsCount: signupMap.get(r.wallet.userId) || 0,
      paidConversionsCount: Number(r.wallet.paidConversionsCount || 0),
      pendingCommissionUsd: roundUsd(r.wallet.pendingCommissionUsd),
      availableUsd: roundUsd(r.wallet.availableUsd),
      reservedHoldUsd: roundUsd(r.wallet.reservedHoldUsd),
      totalSalesUsd: roundUsd(r.wallet.totalSalesUsd),
      lifetimeEarnedUsd: roundUsd(r.wallet.lifetimeEarnedUsd),
      lifetimePaidUsd: roundUsd(r.wallet.lifetimePaidUsd),
      lifetimeAppliedToSubUsd: roundUsd(r.wallet.lifetimeAppliedToSubUsd),
      payoutMethod: r.wallet.payoutMethod,
      payoutAddress: r.wallet.payoutAddress,
      updatedAt: r.wallet.updatedAt.toISOString(),
    };
  });

  const pendingCommissions = ledgerRows
    .filter((r) => r.entry.entryType === 'commission_pending' && r.entry.status === 'pending')
    .map((r) => ({
      ledgerId: r.entry.id,
      userId: r.entry.userId,
      userEmail: r.email,
      userName: r.displayName || '',
      amountUsd: roundUsd(r.entry.amountUsd),
      referenceId: r.entry.referenceId,
      note: r.entry.note,
      createdAt: r.entry.createdAt.toISOString(),
    }));

  const pendingPayoutsCount = payoutRows.filter((p) =>
    ['pending', 'under_review', 'approved'].includes(p.payout.status)
  ).length;

  return {
    config,
    totals: {
      totalClicks,
      totalSignups: Array.from(signupMap.values()).reduce((a, b) => a + b, 0),
      totalSalesUsd: roundUsd(totalSalesUsd),
      totalPendingCommissionUsd: roundUsd(totalPendingCommissionUsd),
      totalAvailableUsd: roundUsd(totalAvailableUsd),
      totalReservedHoldUsd: roundUsd(totalReservedHoldUsd),
      totalLifetimeEarnedUsd: roundUsd(totalLifetimeEarnedUsd),
      totalLifetimePaidUsd: roundUsd(totalLifetimePaidUsd),
      totalAppliedToSubUsd: roundUsd(totalAppliedToSubUsd),
      pendingCommissionsCount: pendingCommissions.length,
      pendingPayoutsCount,
    },
    wallets,
    pendingCommissions,
    payouts: payoutRows.map((r) => ({
      id: r.payout.id,
      userId: r.payout.userId,
      userEmail: r.email,
      userName: r.displayName || '',
      amountUsd: roundUsd(r.payout.amountUsd),
      payoutMethod: r.payout.payoutMethod,
      payoutAddress: r.payout.payoutAddress,
      note: r.payout.note,
      status: r.payout.status,
      txReference: r.payout.txReference,
      adminNote: r.payout.adminNote,
      processedByEmail: r.payout.processedByEmail,
      processedAt: r.payout.processedAt ? r.payout.processedAt.toISOString() : null,
      createdAt: r.payout.createdAt.toISOString(),
    })),
    ledger: ledgerRows.map((r) => ({
      id: r.entry.id,
      userId: r.entry.userId,
      userEmail: r.email,
      entryType: r.entry.entryType,
      amountUsd: roundUsd(r.entry.amountUsd),
      pendingAfterUsd: roundUsd(r.entry.pendingAfterUsd),
      availableAfterUsd: roundUsd(r.entry.availableAfterUsd),
      reservedAfterUsd: roundUsd(r.entry.reservedAfterUsd),
      referenceType: r.entry.referenceType,
      referenceId: r.entry.referenceId,
      status: r.entry.status,
      note: r.entry.note,
      actorEmail: r.entry.actorEmail,
      createdAt: r.entry.createdAt.toISOString(),
    })),
  };
}

export async function adminReviewSubscriberCommissionAtomic(params: {
  ledgerId: number;
  decision: 'approve' | 'reject';
  note?: string;
  adminEmail: string;
  adminUserId?: number;
}): Promise<{ ok: boolean; statusCode?: number; error?: string }> {
  try {
    await db.transaction(async (tx) => {
      const [orig] = await tx
        .select()
        .from(subscriberAffiliateLedger)
        .where(eq(subscriberAffiliateLedger.id, params.ledgerId))
        .limit(1);

      if (!orig) throw new Error('Commission ledger entry not found.');
      if (orig.entryType !== 'commission_pending' || orig.status !== 'pending') {
        throw new Error('This commission entry has already been reviewed.');
      }

      const wallet = await ensureSubscriberWalletInTx(tx, orig.userId);
      const amt = roundUsd(Math.abs(orig.amountUsd));
      const nextPending = roundUsd(Math.max(0, wallet.pendingCommissionUsd - amt));
      const nextAvailable =
        params.decision === 'approve' ? roundUsd(wallet.availableUsd + amt) : wallet.availableUsd;
      const nextLifetimeEarned =
        params.decision === 'approve'
          ? roundUsd(wallet.lifetimeEarnedUsd + amt)
          : wallet.lifetimeEarnedUsd;

      await tx
        .update(subscriberAffiliateWallets)
        .set({
          pendingCommissionUsd: nextPending,
          availableUsd: nextAvailable,
          lifetimeEarnedUsd: nextLifetimeEarned,
          updatedAt: new Date(),
        })
        .where(eq(subscriberAffiliateWallets.userId, orig.userId));

      await tx
        .update(subscriberAffiliateLedger)
        .set({ status: params.decision === 'approve' ? 'approved' : 'rejected' })
        .where(eq(subscriberAffiliateLedger.id, orig.id));

      await tx.insert(subscriberAffiliateLedger).values({
        userId: orig.userId,
        entryType: params.decision === 'approve' ? 'commission_approved' : 'commission_rejected',
        amountUsd: params.decision === 'approve' ? amt : -amt,
        pendingAfterUsd: nextPending,
        availableAfterUsd: nextAvailable,
        reservedAfterUsd: wallet.reservedHoldUsd,
        referenceType: 'commission_review',
        referenceId: String(orig.id),
        idempotencyKey: `sub_aff_comm_rev:${orig.id}:${params.decision}`,
        status: 'posted',
        note:
          (params.note || '').trim().slice(0, 240) ||
          (params.decision === 'approve'
            ? `Approved pending commission #${orig.id}`
            : `Rejected pending commission #${orig.id}`),
        actorEmail: params.adminEmail,
      });
    });

    await db.insert(adminAuditLogs).values({
      actorUserId: params.adminUserId ?? null,
      actorEmail: params.adminEmail,
      action: `subscriber_affiliate.commission_${params.decision}`,
      target: `ledger#${params.ledgerId}`,
      details: (params.note || '').trim().slice(0, 240),
    });

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      statusCode: 400,
      error: err instanceof Error ? err.message : 'Unable to review commission.',
    };
  }
}

export async function adminProcessSubscriberPayoutAtomic(params: {
  payoutId: number;
  decision: 'under_review' | 'approved' | 'rejected' | 'paid';
  txReference?: string;
  adminNote?: string;
  adminEmail: string;
  adminUserId?: number;
}): Promise<{ ok: boolean; statusCode?: number; error?: string }> {
  try {
    await db.transaction(async (tx) => {
      const [reqRow] = await tx
        .select()
        .from(subscriberAffiliatePayouts)
        .where(eq(subscriberAffiliatePayouts.id, params.payoutId))
        .limit(1);

      if (!reqRow) throw new Error('Payout request not found.');
      if (['paid', 'rejected'].includes(reqRow.status)) {
        throw new Error(`Payout request #${reqRow.id} is already finalized (${reqRow.status}).`);
      }

      const wallet = await ensureSubscriberWalletInTx(tx, reqRow.userId);
      const amt = roundUsd(reqRow.amountUsd);
      const cleanTxRef = String(params.txReference || '').trim().slice(0, 120);
      const cleanNote = String(params.adminNote || '').trim().slice(0, 240);

      if (params.decision === 'paid') {
        const nextReserved = roundUsd(Math.max(0, wallet.reservedHoldUsd - amt));
        const nextPaid = roundUsd(wallet.lifetimePaidUsd + amt);
        await tx
          .update(subscriberAffiliateWallets)
          .set({
            reservedHoldUsd: nextReserved,
            lifetimePaidUsd: nextPaid,
            updatedAt: new Date(),
          })
          .where(eq(subscriberAffiliateWallets.userId, reqRow.userId));

        await tx.insert(subscriberAffiliateLedger).values({
          userId: reqRow.userId,
          entryType: 'payout_paid',
          amountUsd: -amt,
          pendingAfterUsd: wallet.pendingCommissionUsd,
          availableAfterUsd: wallet.availableUsd,
          reservedAfterUsd: nextReserved,
          referenceType: 'payout_request',
          referenceId: String(reqRow.id),
          idempotencyKey: `sub_aff_paid:${reqRow.id}`,
          status: 'posted',
          note: cleanNote || `Payout #${reqRow.id} settled${cleanTxRef ? ` · Ref: ${cleanTxRef}` : ''}`,
          actorEmail: params.adminEmail,
        });
      } else if (params.decision === 'rejected') {
        const nextReserved = roundUsd(Math.max(0, wallet.reservedHoldUsd - amt));
        const nextAvailable = roundUsd(wallet.availableUsd + amt);
        await tx
          .update(subscriberAffiliateWallets)
          .set({
            reservedHoldUsd: nextReserved,
            availableUsd: nextAvailable,
            updatedAt: new Date(),
          })
          .where(eq(subscriberAffiliateWallets.userId, reqRow.userId));

        await tx.insert(subscriberAffiliateLedger).values({
          userId: reqRow.userId,
          entryType: 'payout_release',
          amountUsd: amt,
          pendingAfterUsd: wallet.pendingCommissionUsd,
          availableAfterUsd: nextAvailable,
          reservedAfterUsd: nextReserved,
          referenceType: 'payout_request',
          referenceId: String(reqRow.id),
          idempotencyKey: `sub_aff_release:${reqRow.id}`,
          status: 'posted',
          note: cleanNote || `Payout #${reqRow.id} rejected & hold returned to available balance`,
          actorEmail: params.adminEmail,
        });
      }

      await tx
        .update(subscriberAffiliatePayouts)
        .set({
          status: params.decision,
          txReference: cleanTxRef || reqRow.txReference,
          adminNote: cleanNote || reqRow.adminNote,
          processedByEmail: params.adminEmail,
          processedAt: ['paid', 'rejected'].includes(params.decision) ? new Date() : reqRow.processedAt,
        })
        .where(eq(subscriberAffiliatePayouts.id, reqRow.id));
    });

    await db.insert(adminAuditLogs).values({
      actorUserId: params.adminUserId ?? null,
      actorEmail: params.adminEmail,
      action: `subscriber_affiliate.payout_${params.decision}`,
      target: `payout#${params.payoutId}`,
      details: `${params.txReference ? `tx=${params.txReference} ` : ''}${params.adminNote || ''}`.trim().slice(0, 240),
    });

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      statusCode: 400,
      error: err instanceof Error ? err.message : 'Unable to process payout request.',
    };
  }
}

export async function adminAdjustSubscriberWalletAtomic(params: {
  userId?: number;
  userEmail?: string;
  amountUsd: number;
  mode: 'credit' | 'debit';
  note: string;
  adminEmail: string;
  adminUserId?: number;
}): Promise<{ ok: boolean; statusCode?: number; error?: string }> {
  const amt = roundUsd(Math.abs(Number(params.amountUsd)));
  if (!Number.isFinite(amt) || amt <= 0 || amt > 100000) {
    return { ok: false, statusCode: 400, error: 'Enter a valid adjustment amount between $0.01 and $100,000.' };
  }

  let targetUserId = Number(params.userId || 0);
  if (!targetUserId && params.userEmail) {
    const [matched] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = lower(${params.userEmail.trim()})`)
      .limit(1);
    targetUserId = matched?.id || 0;
  }
  if (!targetUserId) {
    return { ok: false, statusCode: 404, error: 'Subscriber account not found.' };
  }

  const cleanNote = String(params.note || '').trim().slice(0, 240) || `Admin ${params.mode} adjustment`;

  try {
    await db.transaction(async (tx) => {
      const wallet = await ensureSubscriberWalletInTx(tx, targetUserId);
      if (params.mode === 'debit' && wallet.availableUsd < amt) {
        throw new Error(`Cannot debit $${amt.toFixed(2)}: available balance is $${wallet.availableUsd.toFixed(2)}.`);
      }
      const nextAvailable =
        params.mode === 'credit'
          ? roundUsd(wallet.availableUsd + amt)
          : roundUsd(wallet.availableUsd - amt);
      const nextLifetimeEarned =
        params.mode === 'credit'
          ? roundUsd(wallet.lifetimeEarnedUsd + amt)
          : wallet.lifetimeEarnedUsd;

      await tx
        .update(subscriberAffiliateWallets)
        .set({
          availableUsd: nextAvailable,
          lifetimeEarnedUsd: nextLifetimeEarned,
          updatedAt: new Date(),
        })
        .where(eq(subscriberAffiliateWallets.userId, targetUserId));

      await tx.insert(subscriberAffiliateLedger).values({
        userId: targetUserId,
        entryType: 'admin_adjustment',
        amountUsd: params.mode === 'credit' ? amt : -amt,
        pendingAfterUsd: wallet.pendingCommissionUsd,
        availableAfterUsd: nextAvailable,
        reservedAfterUsd: wallet.reservedHoldUsd,
        referenceType: 'admin_adjustment',
        referenceId: String(Date.now()),
        idempotencyKey: `sub_aff_adj:${targetUserId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
        status: 'posted',
        note: cleanNote,
        actorEmail: params.adminEmail,
      });
    });

    await db.insert(adminAuditLogs).values({
      actorUserId: params.adminUserId ?? null,
      actorEmail: params.adminEmail,
      action: `subscriber_affiliate.wallet_${params.mode}`,
      target: `user#${targetUserId}`,
      details: `$${amt.toFixed(2)} · ${cleanNote}`,
    });

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      statusCode: 400,
      error: err instanceof Error ? err.message : 'Wallet adjustment failed.',
    };
  }
}
