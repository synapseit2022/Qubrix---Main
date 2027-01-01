import crypto from 'node:crypto';
import { and, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminAuditLogs,
  affiliateProgramConfig,
  alerts,
  apiUsageLogs,
  bullBearCalls,
  couponCodes,
  couponRedemptions,
  emailCampaigns,
  emailDeliveryLogs,
  featureControls,
  forecastSnapshots,
  inviteLinks,
  mlCalibrationState,
  notifications,
  packageFeatureRules,
  paperTrades,
  platformSettings,
  preloginCheckoutOrders,
  subscriptionPackages,
  subscriptionPayments,
  supportNotes,
  upgradeRequests,
  userFeatureOverrides,
  users,
  watchlists,
} from '../../src/db/schema.ts';
import {
  DEFAULT_GATEWAY_SWITCHES,
  activateUserSubscriptionPeriod,
  getConfiguredPaymentRails,
  markPendingUsdcUpgradeReviewed,
  sanitizeConfiguredPaymentLinks,
  sanitizePaymentGatewaysConfig,
  tryVerifyOnChainUsdcTransaction,
  validateCryptoTxSubmission,
  validateManualPaymentSubmission,
} from './billingService.ts';
import { isBootstrapAdminEmail } from '../../src/db/users.ts';
import {
  AdminAiUsageRecordDto,
  AdminAnalyticsDto,
  AdminAuditLogDto,
  AdminPaymentQueueItemDto,
  AdminPaymentSummaryDto,
  AdminSystemTelemetryDto,
  AdminUserRecord,
  BannerSeverity,
  CANONICAL_FEATURES,
  CORE_PACKAGE_SLUGS,
  CorePackageSlug,
  ConfiguredPaymentLinkDto,
  CouponCodeDto,
  CouponRedemptionDto,
  DigestFrequency,
  FEATURE_KEYS,
  FeatureControlDto,
  FeatureKey,
  GlobalFeatureMode,
  InviteLinkDto,
  MemberProfileDto,
  MemberSessionPayload,
  OverrideMode,
  PackageSlug,
  PlatformSettingsDto,
  ResolvedFeatureAccess,
  StoredPaymentGatewaysConfig,
  SubscriptionPackageDto,
  UpgradeRequestDto,
  UserRole,
  isValidPackageSlug,
} from '../../src/types/access.ts';
import {
  evaluateUserFeaturePermissions,
  resolveNormalizedRole,
} from '../../src/utils/accessEvaluator.ts';

const PRIMARY_KEY = 'primary';

const DEFAULT_PACKAGES: Array<{
  slug: PackageSlug;
  name: string;
  tagline: string;
  targetAudience: string;
  priceLabel: string;
  annualPriceLabel: string;
  dailyAiLimit: number;
  sortOrder: number;
}> = [
  {
    slug: 'free',
    name: 'Free Starter',
    tagline: 'Core market discovery, Longs-only signal board & baseline predictions',
    targetAudience: 'For new members exploring live Binance & Bybit market pulse',
    priceLabel: '$0 / mo',
    annualPriceLabel: '$0 / yr',
    dailyAiLimit: 2,
    sortOrder: 1,
  },
  {
    slug: 'pro',
    name: 'Pro Trader',
    tagline: 'Bull/Bear Radar, Coin Intelligence, Short Signals & Full PDF Exports',
    targetAudience: 'For active traders running multi-horizon setups & accuracy audits',
    priceLabel: '$49 / mo',
    annualPriceLabel: '$490 / yr',
    dailyAiLimit: 25,
    sortOrder: 2,
  },
  {
    slug: 'vip',
    name: 'VIP Institutional',
    tagline: 'Full platform suite, AI Research Terminal, Backtesting Lab & priority quotas',
    targetAudience: 'For quant desks & VIP members needing unrestricted AI & ML research',
    priceLabel: '$149 / mo',
    annualPriceLabel: '$1,490 / yr',
    dailyAiLimit: 250,
    sortOrder: 3,
  },
];

const DEFAULT_DISCOUNT_COUPONS: Array<{
  code: string;
  label: string;
  couponType: 'discount';
  discountPct: number;
  appliesToPackage: 'all' | 'pro' | 'vip';
  targetPackageSlug: PackageSlug;
  maxUses: number;
}> = [
  {
    code: 'SAVE25',
    label: '25% Off Launch Discount',
    couponType: 'discount',
    discountPct: 25,
    appliesToPackage: 'all',
    targetPackageSlug: 'pro',
    maxUses: 500,
  },
  {
    code: 'SAVE30',
    label: '30% Off Active Trader Promo',
    couponType: 'discount',
    discountPct: 30,
    appliesToPackage: 'all',
    targetPackageSlug: 'pro',
    maxUses: 300,
  },
  {
    code: 'SAVE35',
    label: '35% Off Institutional Offer',
    couponType: 'discount',
    discountPct: 35,
    appliesToPackage: 'all',
    targetPackageSlug: 'vip',
    maxUses: 200,
  },
];

let seedPromise: Promise<void> | null = null;
const CONFIG_CACHE_TTL_MS = 20_000;
const PERMISSIONS_CACHE_TTL_MS = 15_000;

let platformSettingsCache: { value: PlatformSettingsDto; expiresAt: number } | null = null;
let packagesCache: { value: SubscriptionPackageDto[]; expiresAt: number } | null = null;
let featureControlsCache: { value: FeatureControlDto[]; expiresAt: number } | null = null;
const resolvedPermissionsCache = new Map<
  number,
  {
    fingerprint: string;
    value: {
      isAdmin: boolean;
      isAppTester: boolean;
      isSuspended: boolean;
      package: SubscriptionPackageDto;
      packages: SubscriptionPackageDto[];
      features: Record<FeatureKey, ResolvedFeatureAccess>;
      dailyAiUsed: number;
      dailyAiLimit: number;
    };
    expiresAt: number;
  }
>();

export function invalidateAccessControlCaches(userId?: number): void {
  if (typeof userId === 'number') {
    resolvedPermissionsCache.delete(userId);
    return;
  }
  platformSettingsCache = null;
  packagesCache = null;
  featureControlsCache = null;
  resolvedPermissionsCache.clear();
}

export async function ensureAccessControlSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    try {
      // 1. Seed default subscription packages
      for (const pkg of DEFAULT_PACKAGES) {
        await db
          .insert(subscriptionPackages)
          .values({
            slug: pkg.slug,
            name: pkg.name,
            tagline: pkg.tagline,
            targetAudience: pkg.targetAudience,
            priceLabel: pkg.priceLabel,
            dailyAiLimit: pkg.dailyAiLimit,
            sortOrder: pkg.sortOrder,
            isActive: true,
          })
          .onConflictDoNothing({ target: subscriptionPackages.slug });
      }

      // 2. Seed/sync canonical feature controls (preserves admin-chosen globalMode)
      for (const feat of CANONICAL_FEATURES) {
        await db
          .insert(featureControls)
          .values({
            key: feat.key,
            label: feat.label,
            description: feat.description,
            category: feat.category,
            globalMode: 'package_controlled',
            sortOrder: feat.sortOrder,
          })
          .onConflictDoUpdate({
            target: featureControls.key,
            set: {
              label: feat.label,
              description: feat.description,
              category: feat.category,
              sortOrder: feat.sortOrder,
            },
          });
      }

      // 3. Seed missing package x feature rules
      const existingRules = await db.select().from(packageFeatureRules);
      const existingSet = new Set(existingRules.map((r) => `${r.packageSlug}:${r.featureKey}`));

      const missingRules: Array<{
        packageSlug: string;
        featureKey: string;
        enabled: boolean;
      }> = [];

      for (const pkg of DEFAULT_PACKAGES) {
        for (const feat of CANONICAL_FEATURES) {
          const ruleKey = `${pkg.slug}:${feat.key}`;
          if (!existingSet.has(ruleKey)) {
            missingRules.push({
              packageSlug: pkg.slug,
              featureKey: feat.key,
              enabled: feat.defaultPackages[pkg.slug as CorePackageSlug] ?? false,
            });
          }
        }
      }

      if (missingRules.length > 0) {
        await db.insert(packageFeatureRules).values(missingRules);
      }

      // 4. Seed default platform settings row
      await db
        .insert(platformSettings)
        .values({
          key: PRIMARY_KEY,
          bannerEnabled: false,
          bannerTitle: '',
          bannerMessage: '',
          bannerSeverity: 'info',
          allowNewRegistrations: true,
          requireInviteToJoin: false,
          maintenanceMode: false,
          defaultScanIntervalSec: 45,
          manualPaymentLinksJson: [],
          automaticPaymentLinksJson: [],
          paymentGatewaysJson: { switches: { ...DEFAULT_GATEWAY_SWITCHES }, rails: [] },
          autoPaymentWebhookSecret: `qb_whsec_${crypto.randomBytes(18).toString('hex')}`,
        })
        .onConflictDoNothing({ target: platformSettings.key });

      // 5. Seed starter checkout discount coupons (25% / 30% / 35%) idempotently
      for (const cpn of DEFAULT_DISCOUNT_COUPONS) {
        await db
          .insert(couponCodes)
          .values({
            code: cpn.code,
            label: cpn.label,
            couponType: cpn.couponType,
            discountPct: cpn.discountPct,
            appliesToPackage: cpn.appliesToPackage,
            targetPackageSlug: cpn.targetPackageSlug,
            maxUses: cpn.maxUses,
            expiresAt: null,
            isActive: true,
          })
          .onConflictDoNothing({ target: couponCodes.code });
      }
    } catch (err) {
      seedPromise = null;
      throw err;
    }
  })();
  return seedPromise;
}

export async function getAutoPaymentWebhookSecret(): Promise<string> {
  await ensureAccessControlSeeded();
  const [row] = await db
    .select({ secret: platformSettings.autoPaymentWebhookSecret })
    .from(platformSettings)
    .where(eq(platformSettings.key, PRIMARY_KEY))
    .limit(1);
  if (row?.secret && row.secret.trim()) return row.secret.trim();
  if (process.env.AUTO_PAYMENT_WEBHOOK_SECRET?.trim()) {
    return process.env.AUTO_PAYMENT_WEBHOOK_SECRET.trim();
  }
  const generated = `qb_whsec_${crypto.randomBytes(18).toString('hex')}`;
  await db
    .update(platformSettings)
    .set({ autoPaymentWebhookSecret: generated, updatedAt: new Date() })
    .where(eq(platformSettings.key, PRIMARY_KEY));
  platformSettingsCache = null;
  return generated;
}

export async function rotateAutoPaymentWebhookSecret(): Promise<string> {
  await ensureAccessControlSeeded();
  const nextSecret = `qb_whsec_${crypto.randomBytes(18).toString('hex')}`;
  await db
    .update(platformSettings)
    .set({ autoPaymentWebhookSecret: nextSecret, updatedAt: new Date() })
    .where(eq(platformSettings.key, PRIMARY_KEY));
  platformSettingsCache = null;
  return nextSecret;
}

export async function getPlatformSettings(): Promise<PlatformSettingsDto> {
  const now = Date.now();
  if (platformSettingsCache && platformSettingsCache.expiresAt > now) {
    return platformSettingsCache.value;
  }
  await ensureAccessControlSeeded();
  const [row] = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.key, PRIMARY_KEY))
    .limit(1);

  const dto: PlatformSettingsDto = !row
    ? {
        bannerEnabled: false,
        bannerTitle: '',
        bannerMessage: '',
        bannerSeverity: 'info',
        allowNewRegistrations: true,
        requireInviteToJoin: false,
        maintenanceMode: false,
        siteClosed: false,
        siteClosedTitle: 'Platform Temporarily Closed',
        siteClosedMessage:
          'Qubrix has been temporarily closed by administration. All automated trading signals and alert broadcasts are currently paused.',
        siteClosedEta: '',
        signalsKillSwitch: false,
        signalsPausedReason: '',
        highSecurityMode: false,
        requireSeniorApprovalForChanges: true,
        minApprovalHierarchyLevel: 70,
        requiredApproverCount: 1,
        lastEmergencyActionAt: null,
        lastEmergencyActionBy: '',
        defaultScanIntervalSec: 45,
        manualPaymentLinks: [],
        automaticPaymentLinks: [],
        paymentGateways: { switches: { ...DEFAULT_GATEWAY_SWITCHES }, rails: [] },
        autoLinkWebhookConfigured: Boolean(process.env.AUTO_PAYMENT_WEBHOOK_SECRET?.trim()),
        updatedAt: new Date().toISOString(),
      }
    : {
        bannerEnabled: Boolean(row.bannerEnabled),
        bannerTitle: row.bannerTitle || '',
        bannerMessage: row.bannerMessage || '',
        bannerSeverity: (['info', 'success', 'warning'].includes(row.bannerSeverity)
          ? row.bannerSeverity
          : 'info') as BannerSeverity,
        allowNewRegistrations: Boolean(row.allowNewRegistrations),
        requireInviteToJoin: Boolean(row.requireInviteToJoin),
        maintenanceMode: Boolean(row.maintenanceMode),
        siteClosed: Boolean(row.siteClosed),
        siteClosedTitle: row.siteClosedTitle || 'Platform Temporarily Closed',
        siteClosedMessage:
          row.siteClosedMessage ||
          'Qubrix has been temporarily closed by administration. All automated trading signals and alert broadcasts are currently paused.',
        siteClosedEta: row.siteClosedEta || '',
        signalsKillSwitch: Boolean(row.signalsKillSwitch),
        signalsPausedReason: row.signalsPausedReason || '',
        highSecurityMode: Boolean(row.highSecurityMode),
        requireSeniorApprovalForChanges:
          typeof row.requireSeniorApprovalForChanges === 'boolean'
            ? row.requireSeniorApprovalForChanges
            : true,
        minApprovalHierarchyLevel: Math.max(
          20,
          Math.min(100, Number(row.minApprovalHierarchyLevel || 70))
        ),
        requiredApproverCount: Math.max(1, Math.min(3, Number(row.requiredApproverCount || 1))),
        lastEmergencyActionAt: row.lastEmergencyActionAt
          ? row.lastEmergencyActionAt.toISOString()
          : null,
        lastEmergencyActionBy: row.lastEmergencyActionBy || '',
        defaultScanIntervalSec: Number(row.defaultScanIntervalSec || 45),
        manualPaymentLinks: sanitizeConfiguredPaymentLinks(row.manualPaymentLinksJson, 'manual'),
        automaticPaymentLinks: sanitizeConfiguredPaymentLinks(row.automaticPaymentLinksJson, 'automatic'),
        paymentGateways: sanitizePaymentGatewaysConfig(row.paymentGatewaysJson),
        autoLinkWebhookConfigured: Boolean(
          row.autoPaymentWebhookSecret?.trim() || process.env.AUTO_PAYMENT_WEBHOOK_SECRET?.trim()
        ),
        updatedAt: row.updatedAt.toISOString(),
      };
  platformSettingsCache = { value: dto, expiresAt: now + CONFIG_CACHE_TTL_MS };
  return dto;
}

export async function updatePlatformSettings(
  patch: Partial<{
    bannerEnabled: boolean;
    bannerTitle: string;
    bannerMessage: string;
    bannerSeverity: BannerSeverity;
    allowNewRegistrations: boolean;
    requireInviteToJoin: boolean;
    maintenanceMode: boolean;
    siteClosed: boolean;
    siteClosedTitle: string;
    siteClosedMessage: string;
    siteClosedEta: string;
    signalsKillSwitch: boolean;
    signalsPausedReason: string;
    highSecurityMode: boolean;
    requireSeniorApprovalForChanges: boolean;
    minApprovalHierarchyLevel: number;
    requiredApproverCount: number;
    lastEmergencyActionAt: Date | null;
    lastEmergencyActionBy: string;
    defaultScanIntervalSec: number;
    manualPaymentLinks: ConfiguredPaymentLinkDto[];
    automaticPaymentLinks: ConfiguredPaymentLinkDto[];
    paymentGateways: StoredPaymentGatewaysConfig;
  }>
): Promise<PlatformSettingsDto> {
  await ensureAccessControlSeeded();
  const current = await getPlatformSettings();

  const nextInterval =
    typeof patch.defaultScanIntervalSec === 'number' &&
    Number.isFinite(patch.defaultScanIntervalSec)
      ? Math.max(15, Math.min(300, Math.round(patch.defaultScanIntervalSec)))
      : current.defaultScanIntervalSec;

  const nextSeverity =
    patch.bannerSeverity && ['info', 'success', 'warning'].includes(patch.bannerSeverity)
      ? patch.bannerSeverity
      : current.bannerSeverity;

  const nextManualLinks =
    patch.manualPaymentLinks !== undefined
      ? sanitizeConfiguredPaymentLinks(patch.manualPaymentLinks, 'manual')
      : current.manualPaymentLinks || [];
  const nextAutoLinks =
    patch.automaticPaymentLinks !== undefined
      ? sanitizeConfiguredPaymentLinks(patch.automaticPaymentLinks, 'automatic')
      : current.automaticPaymentLinks || [];
  const nextPaymentGateways =
    patch.paymentGateways !== undefined
      ? sanitizePaymentGatewaysConfig(patch.paymentGateways)
      : current.paymentGateways || { switches: { ...DEFAULT_GATEWAY_SWITCHES }, rails: [] };

  const nextMinApproval =
    typeof patch.minApprovalHierarchyLevel === 'number' &&
    Number.isFinite(patch.minApprovalHierarchyLevel)
      ? Math.max(20, Math.min(100, Math.round(patch.minApprovalHierarchyLevel)))
      : current.minApprovalHierarchyLevel ?? 70;

  const nextApproverCount =
    typeof patch.requiredApproverCount === 'number' &&
    Number.isFinite(patch.requiredApproverCount)
      ? Math.max(1, Math.min(3, Math.round(patch.requiredApproverCount)))
      : current.requiredApproverCount ?? 1;

  const emergencyTouched =
    typeof patch.siteClosed === 'boolean' ||
    typeof patch.signalsKillSwitch === 'boolean' ||
    typeof patch.highSecurityMode === 'boolean' ||
    patch.lastEmergencyActionAt !== undefined ||
    patch.lastEmergencyActionBy !== undefined;

  const [updated] = await db
    .update(platformSettings)
    .set({
      bannerEnabled:
        typeof patch.bannerEnabled === 'boolean' ? patch.bannerEnabled : current.bannerEnabled,
      bannerTitle:
        typeof patch.bannerTitle === 'string'
          ? patch.bannerTitle.trim().slice(0, 140)
          : current.bannerTitle,
      bannerMessage:
        typeof patch.bannerMessage === 'string'
          ? patch.bannerMessage.trim().slice(0, 600)
          : current.bannerMessage,
      bannerSeverity: nextSeverity,
      allowNewRegistrations:
        typeof patch.allowNewRegistrations === 'boolean'
          ? patch.allowNewRegistrations
          : current.allowNewRegistrations,
      requireInviteToJoin:
        typeof patch.requireInviteToJoin === 'boolean'
          ? patch.requireInviteToJoin
          : current.requireInviteToJoin,
      maintenanceMode:
        typeof patch.maintenanceMode === 'boolean'
          ? patch.maintenanceMode
          : current.maintenanceMode,
      siteClosed:
        typeof patch.siteClosed === 'boolean' ? patch.siteClosed : Boolean(current.siteClosed),
      siteClosedTitle:
        typeof patch.siteClosedTitle === 'string'
          ? patch.siteClosedTitle.trim().slice(0, 120) || 'Platform Temporarily Closed'
          : current.siteClosedTitle || 'Platform Temporarily Closed',
      siteClosedMessage:
        typeof patch.siteClosedMessage === 'string'
          ? patch.siteClosedMessage.trim().slice(0, 500)
          : current.siteClosedMessage ||
            'Qubrix has been temporarily closed by administration. All automated trading signals and alert broadcasts are currently paused.',
      siteClosedEta:
        typeof patch.siteClosedEta === 'string'
          ? patch.siteClosedEta.trim().slice(0, 100)
          : current.siteClosedEta || '',
      signalsKillSwitch:
        typeof patch.signalsKillSwitch === 'boolean'
          ? patch.signalsKillSwitch
          : Boolean(current.signalsKillSwitch),
      signalsPausedReason:
        typeof patch.signalsPausedReason === 'string'
          ? patch.signalsPausedReason.trim().slice(0, 300)
          : current.signalsPausedReason || '',
      highSecurityMode:
        typeof patch.highSecurityMode === 'boolean'
          ? patch.highSecurityMode
          : Boolean(current.highSecurityMode),
      requireSeniorApprovalForChanges:
        typeof patch.requireSeniorApprovalForChanges === 'boolean'
          ? patch.requireSeniorApprovalForChanges
          : current.requireSeniorApprovalForChanges ?? true,
      minApprovalHierarchyLevel: nextMinApproval,
      requiredApproverCount: nextApproverCount,
      lastEmergencyActionAt:
        patch.lastEmergencyActionAt !== undefined
          ? patch.lastEmergencyActionAt
          : emergencyTouched
            ? new Date()
            : current.lastEmergencyActionAt
              ? new Date(current.lastEmergencyActionAt)
              : null,
      lastEmergencyActionBy:
        typeof patch.lastEmergencyActionBy === 'string'
          ? patch.lastEmergencyActionBy.trim().slice(0, 160)
          : current.lastEmergencyActionBy || '',
      defaultScanIntervalSec: nextInterval,
      manualPaymentLinksJson: nextManualLinks,
      automaticPaymentLinksJson: nextAutoLinks,
      paymentGatewaysJson: nextPaymentGateways,
      updatedAt: new Date(),
    })
    .where(eq(platformSettings.key, PRIMARY_KEY))
    .returning();

  const nextDto: PlatformSettingsDto = {
    bannerEnabled: Boolean(updated.bannerEnabled),
    bannerTitle: updated.bannerTitle,
    bannerMessage: updated.bannerMessage,
    bannerSeverity: updated.bannerSeverity as BannerSeverity,
    allowNewRegistrations: Boolean(updated.allowNewRegistrations),
    requireInviteToJoin: Boolean(updated.requireInviteToJoin),
    maintenanceMode: Boolean(updated.maintenanceMode),
    siteClosed: Boolean(updated.siteClosed),
    siteClosedTitle: updated.siteClosedTitle,
    siteClosedMessage: updated.siteClosedMessage,
    siteClosedEta: updated.siteClosedEta,
    signalsKillSwitch: Boolean(updated.signalsKillSwitch),
    signalsPausedReason: updated.signalsPausedReason,
    highSecurityMode: Boolean(updated.highSecurityMode),
    requireSeniorApprovalForChanges: Boolean(updated.requireSeniorApprovalForChanges),
    minApprovalHierarchyLevel: Number(updated.minApprovalHierarchyLevel || 70),
    requiredApproverCount: Number(updated.requiredApproverCount || 1),
    lastEmergencyActionAt: updated.lastEmergencyActionAt
      ? updated.lastEmergencyActionAt.toISOString()
      : null,
    lastEmergencyActionBy: updated.lastEmergencyActionBy || '',
    defaultScanIntervalSec: updated.defaultScanIntervalSec,
    manualPaymentLinks: sanitizeConfiguredPaymentLinks(updated.manualPaymentLinksJson, 'manual'),
    automaticPaymentLinks: sanitizeConfiguredPaymentLinks(updated.automaticPaymentLinksJson, 'automatic'),
    paymentGateways: sanitizePaymentGatewaysConfig(updated.paymentGatewaysJson),
    autoLinkWebhookConfigured: Boolean(
      updated.autoPaymentWebhookSecret?.trim() || process.env.AUTO_PAYMENT_WEBHOOK_SECRET?.trim()
    ),
    updatedAt: updated.updatedAt.toISOString(),
  };
  platformSettingsCache = { value: nextDto, expiresAt: Date.now() + CONFIG_CACHE_TTL_MS };
  return nextDto;
}

export async function recordAdminAuditLog(params: {
  actorUserId?: number | null;
  actorEmail: string;
  action: string;
  target: string;
  details?: string;
}): Promise<void> {
  try {
    await db.insert(adminAuditLogs).values({
      actorUserId: params.actorUserId ?? null,
      actorEmail: params.actorEmail.slice(0, 200),
      action: params.action.slice(0, 80),
      target: params.target.slice(0, 120),
      details: (params.details || '').slice(0, 500),
    });
  } catch (err) {
    console.error('Failed to record admin audit log:', err);
  }
}

function emptyFeatureBoolMap(defaultVal = false): Record<FeatureKey, boolean> {
  const map = {} as Record<FeatureKey, boolean>;
  for (const k of FEATURE_KEYS) map[k] = defaultVal;
  return map;
}

export async function listPackagesWithRules(): Promise<SubscriptionPackageDto[]> {
  const now = Date.now();
  if (packagesCache && packagesCache.expiresAt > now) {
    return packagesCache.value;
  }
  await ensureAccessControlSeeded();
  const [pkgRows, ruleRows] = await Promise.all([
    db.select().from(subscriptionPackages).orderBy(subscriptionPackages.sortOrder),
    db.select().from(packageFeatureRules),
  ]);

  const rulesByPkg = new Map<string, Record<FeatureKey, boolean>>();
  for (const r of ruleRows) {
    if (!rulesByPkg.has(r.packageSlug)) {
      rulesByPkg.set(r.packageSlug, emptyFeatureBoolMap(false));
    }
    const target = rulesByPkg.get(r.packageSlug)!;
    if (FEATURE_KEYS.includes(r.featureKey as FeatureKey)) {
      target[r.featureKey as FeatureKey] = Boolean(r.enabled);
    }
  }

  const out = pkgRows.map((p) => ({
    id: p.id,
    slug: p.slug as PackageSlug,
    name: p.name,
    tagline: p.tagline,
    targetAudience: p.targetAudience,
    priceLabel: p.priceLabel,
    annualPriceLabel: p.annualPriceLabel || '',
    dailyAiLimit: p.dailyAiLimit,
    sortOrder: p.sortOrder,
    isActive: p.isActive,
    features: rulesByPkg.get(p.slug) || emptyFeatureBoolMap(false),
  }));
  packagesCache = { value: out, expiresAt: now + CONFIG_CACHE_TTL_MS };
  return out;
}

export async function listFeatureControls(): Promise<FeatureControlDto[]> {
  const now = Date.now();
  if (featureControlsCache && featureControlsCache.expiresAt > now) {
    return featureControlsCache.value;
  }
  await ensureAccessControlSeeded();
  const rows = await db.select().from(featureControls).orderBy(featureControls.sortOrder);
  const out = rows
    .filter((r) => FEATURE_KEYS.includes(r.key as FeatureKey))
    .map((r) => ({
      id: r.id,
      key: r.key as FeatureKey,
      label: r.label,
      description: r.description,
      category: r.category,
      globalMode: (['everyone_on', 'package_controlled', 'global_off'].includes(r.globalMode)
        ? r.globalMode
        : 'package_controlled') as GlobalFeatureMode,
      sortOrder: r.sortOrder,
    }));
  featureControlsCache = { value: out, expiresAt: now + CONFIG_CACHE_TTL_MS };
  return out;
}

export async function getUserDailyAiUsage(userId: number): Promise<number> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(apiUsageLogs)
    .where(and(eq(apiUsageLogs.userId, userId), gte(apiUsageLogs.createdAt, since)));
  return Number(rows[0]?.count || 0);
}

export interface DbUserRow {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: string;
  packageSlug: string;
  isSuspended: boolean;
  emailNotificationsEnabled?: boolean;
  digestFrequency?: string;
  invitedByCode: string | null;
  subscriptionExpiresAt?: Date | null;
  referralCode?: string | null;
  referredByUserId?: number | null;
  referralBonusDays?: number | null;
  personalPasswordHash?: string | null;
  personalPasswordUpdatedAt?: Date | null;
  personalPasswordFailedAttempts?: number | null;
  personalPasswordLockedUntil?: Date | null;
  createdAt: Date;
  lastActiveAt: Date;
}

export function normalizeUserRole(rawRole: string | null | undefined, email?: string | null): UserRole {
  return resolveNormalizedRole(rawRole, isBootstrapAdminEmail(email));
}

export async function ensureUserReferralCode(userRow: DbUserRow): Promise<string> {
  if (userRow.referralCode && userRow.referralCode.trim().length >= 6) {
    return userRow.referralCode.trim();
  }
  const suffix = crypto
    .createHash('sha256')
    .update(`${userRow.id}:${userRow.uid}:${userRow.email}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  const code = `QB-REF-${suffix}`;
  try {
    await db.update(users).set({ referralCode: code }).where(eq(users.id, userRow.id));
  } catch {
    // non-fatal race safety
  }
  return code;
}

export async function resolveUserPermissions(
  userRow: DbUserRow
): Promise<{
  isAdmin: boolean;
  isAppTester: boolean;
  isSuspended: boolean;
  package: SubscriptionPackageDto;
  packages: SubscriptionPackageDto[];
  features: Record<FeatureKey, ResolvedFeatureAccess>;
  dailyAiUsed: number;
  dailyAiLimit: number;
}> {
  await ensureAccessControlSeeded();

  const now = Date.now();
  let effectivePackageSlug = userRow.packageSlug;
  if (
    userRow.role !== 'admin' &&
    userRow.role !== 'apptester' &&
    effectivePackageSlug !== 'free' &&
    userRow.subscriptionExpiresAt &&
    new Date(userRow.subscriptionExpiresAt).getTime() < now
  ) {
    effectivePackageSlug = 'free';
    db.update(users)
      .set({ packageSlug: 'free' })
      .where(eq(users.id, userRow.id))
      .catch(() => {});
  }

  const fingerprint = `${userRow.role}|${effectivePackageSlug}|${userRow.isSuspended ? 1 : 0}|${isBootstrapAdminEmail(userRow.email) ? 1 : 0}`;
  const cached = resolvedPermissionsCache.get(userRow.id);
  if (cached && cached.expiresAt > now && cached.fingerprint === fingerprint) {
    return cached.value;
  }

  const [packages, controls, overrides, dailyAiUsed] = await Promise.all([
    listPackagesWithRules(),
    listFeatureControls(),
    db.select().from(userFeatureOverrides).where(eq(userFeatureOverrides.userId, userRow.id)),
    getUserDailyAiUsage(userRow.id),
  ]);

  const evaluated = evaluateUserFeaturePermissions({
    rawRole: userRow.role,
    isBootstrapAdmin: isBootstrapAdminEmail(userRow.email),
    isSuspended: Boolean(userRow.isSuspended),
    packageSlug: effectivePackageSlug,
    packages,
    controls,
    overrides,
  });

  const value = {
    isAdmin: evaluated.isAdmin,
    isAppTester: evaluated.isAppTester,
    isSuspended: evaluated.isSuspended,
    package: evaluated.activePackage,
    packages,
    features: evaluated.features,
    dailyAiUsed,
    dailyAiLimit: evaluated.dailyAiLimit,
  };
  resolvedPermissionsCache.set(userRow.id, {
    fingerprint,
    value,
    expiresAt: now + PERMISSIONS_CACHE_TTL_MS,
  });
  return value;
}

export function serializeMemberProfile(row: DbUserRow): MemberProfileDto {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    displayName: row.displayName,
    role: normalizeUserRole(row.role, row.email),
    packageSlug: (row.packageSlug || 'free') as PackageSlug,
    isSuspended: Boolean(row.isSuspended),
    emailNotificationsEnabled: row.emailNotificationsEnabled !== false,
    digestFrequency: (['off', 'daily', 'weekly'].includes(row.digestFrequency || '')
      ? row.digestFrequency
      : 'off') as DigestFrequency,
    invitedByCode: row.invitedByCode ?? null,
    subscriptionExpiresAt: row.subscriptionExpiresAt ? new Date(row.subscriptionExpiresAt).toISOString() : null,
    referralCode: row.referralCode ?? null,
    referralBonusDays: Number(row.referralBonusDays || 0),
    personalPasswordConfigured: Boolean(row.personalPasswordHash),
    personalPasswordUpdatedAt: row.personalPasswordUpdatedAt
      ? new Date(row.personalPasswordUpdatedAt).toISOString()
      : null,
    personalPasswordLockedUntil: row.personalPasswordLockedUntil
      ? new Date(row.personalPasswordLockedUntil).toISOString()
      : null,
    createdAt: row.createdAt.toISOString(),
    lastActiveAt: row.lastActiveAt.toISOString(),
  };
}

export async function buildMemberSessionPayload(
  userRow: DbUserRow,
  redeemedInvite?: { code: string; assignedPackageSlug: PackageSlug } | null,
  redeemedCoupon?: { code: string; grantedPackageSlug: PackageSlug } | null
): Promise<MemberSessionPayload> {
  const [resolved, reqRows, redemptionRows, platSettings, rbacSummary] = await Promise.all([
    resolveUserPermissions(userRow),
    db
      .select()
      .from(upgradeRequests)
      .where(eq(upgradeRequests.userId, userRow.id))
      .orderBy(desc(upgradeRequests.createdAt))
      .limit(10),
    db
      .select()
      .from(couponRedemptions)
      .where(eq(couponRedemptions.userId, userRow.id))
      .orderBy(desc(couponRedemptions.redeemedAt))
      .limit(20),
    getPlatformSettings(),
    import('./rbacService.ts')
      .then((m) => m.getRbacSessionForUser(userRow))
      .catch(() => undefined),
  ]);

  const couponHistory: CouponRedemptionDto[] = redemptionRows.map((c) => ({
    id: c.id,
    code: c.codeSnapshot,
    grantedPackageSlug: (c.grantedPackageSlug || 'free') as PackageSlug,
    redeemedAt: c.redeemedAt.toISOString(),
  }));

  return {
    user: serializeMemberProfile(userRow),
    isAdmin: resolved.isAdmin,
    isSuspended: resolved.isSuspended,
    package: resolved.package,
    packages: resolved.packages,
    features: resolved.features,
    dailyAiUsed: resolved.dailyAiUsed,
    dailyAiLimit: resolved.dailyAiLimit,
    upgradeRequests: reqRows.map((r) => ({
      id: r.id,
      userId: r.userId,
      requestedPackageSlug: r.requestedPackageSlug as PackageSlug,
      note: r.note,
      status: r.status as 'pending' | 'approved' | 'declined',
      reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    })),
    platformSettings: platSettings,
    couponRedemptions: couponHistory,
    rbac: rbacSummary,
    redeemedInvite: redeemedInvite ?? null,
    redeemedCoupon: redeemedCoupon ?? null,
  };
}

export async function previewInviteCode(rawCode: string): Promise<{
  valid: boolean;
  code?: string;
  label?: string;
  assignedPackageSlug?: PackageSlug;
  assignedPackageName?: string;
  reason?: string;
}> {
  await ensureAccessControlSeeded();
  const code = rawCode.trim();
  if (!code) return { valid: false, reason: 'Invalid invite code.' };

  const [inv] = await db.select().from(inviteLinks).where(eq(inviteLinks.code, code)).limit(1);
  if (!inv) return { valid: false, reason: 'Invite link was not found.' };
  if (!inv.isActive) return { valid: false, reason: 'This invite link has been deactivated.' };
  if (inv.expiresAt && inv.expiresAt.getTime() < Date.now()) {
    return { valid: false, reason: 'This invite link has expired.' };
  }
  if (inv.usedCount >= inv.maxUses) {
    return { valid: false, reason: 'This invite link has reached its maximum member limit.' };
  }

  const [pkg] = await db
    .select()
    .from(subscriptionPackages)
    .where(eq(subscriptionPackages.slug, inv.assignedPackageSlug))
    .limit(1);

  return {
    valid: true,
    code: inv.code,
    label: inv.label,
    assignedPackageSlug: inv.assignedPackageSlug as PackageSlug,
    assignedPackageName: pkg?.name || inv.assignedPackageSlug.toUpperCase(),
  };
}

const DEFAULT_PKG_RANK: Record<string, number> = { free: 1, pro: 2, vip: 3 };
function resolvePkgRank(slug: string, pkgMap?: Map<string, { sortOrder: number }>): number {
  const fromDb = pkgMap?.get(slug)?.sortOrder;
  if (typeof fromDb === 'number' && Number.isFinite(fromDb)) return fromDb;
  return DEFAULT_PKG_RANK[slug] ?? 2;
}

export async function redeemInviteCodeForUser(
  userRow: DbUserRow,
  rawCode: string
): Promise<{
  redeemed: boolean;
  updatedUser: DbUserRow;
  assignedPackageSlug?: PackageSlug;
  error?: string;
}> {
  const code = rawCode.trim();
  if (!code) return { redeemed: false, updatedUser: userRow };

  if (userRow.invitedByCode === code) {
    return { redeemed: false, updatedUser: userRow };
  }

  return db.transaction(async (tx) => {
    const [inv] = await tx.select().from(inviteLinks).where(eq(inviteLinks.code, code)).limit(1);
    if (!inv || !inv.isActive) {
      return { redeemed: false, updatedUser: userRow, error: 'Invite link is inactive or not found.' };
    }
    if (inv.expiresAt && inv.expiresAt.getTime() < Date.now()) {
      return { redeemed: false, updatedUser: userRow, error: 'Invite link has expired.' };
    }
    if (inv.usedCount >= inv.maxUses) {
      return { redeemed: false, updatedUser: userRow, error: 'Invite link usage limit reached.' };
    }

    const updatedInv = await tx
      .update(inviteLinks)
      .set({ usedCount: sql`${inviteLinks.usedCount} + 1` })
      .where(and(eq(inviteLinks.id, inv.id), sql`${inviteLinks.usedCount} < ${inviteLinks.maxUses}`))
      .returning();

    if (updatedInv.length === 0) {
      return { redeemed: false, updatedUser: userRow, error: 'Invite link usage limit reached.' };
    }

    const targetSlug = (inv.assignedPackageSlug || 'free') as PackageSlug;
    const currentSlug = (userRow.packageSlug || 'free') as PackageSlug;
    const allPkgs = await tx.select({ slug: subscriptionPackages.slug, sortOrder: subscriptionPackages.sortOrder }).from(subscriptionPackages);
    const pkgOrderMap = new Map(allPkgs.map((p) => [p.slug, p]));

    const finalPkg =
      userRow.role === 'admin'
        ? 'vip'
        : resolvePkgRank(targetSlug, pkgOrderMap) > resolvePkgRank(currentSlug, pkgOrderMap) || !userRow.invitedByCode
        ? targetSlug
        : currentSlug;

    const [nextUser] = await tx
      .update(users)
      .set({
        packageSlug: finalPkg,
        invitedByCode: userRow.invitedByCode || code,
      })
      .where(eq(users.id, userRow.id))
      .returning();

    resolvedPermissionsCache.delete(userRow.id);
    return {
      redeemed: true,
      updatedUser: nextUser as DbUserRow,
      assignedPackageSlug: targetSlug,
    };
  });
}

export async function createInviteLink(params: {
  label: string;
  assignedPackageSlug: PackageSlug;
  maxUses: number;
  expiresInDays?: number | null;
  createdByUserId: number;
}): Promise<InviteLinkDto> {
  const code = `QB-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const expiresAt =
    typeof params.expiresInDays === 'number' && params.expiresInDays > 0
      ? new Date(Date.now() + params.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

  const [created] = await db
    .insert(inviteLinks)
    .values({
      code,
      label: params.label.trim() || 'Member Invite',
      assignedPackageSlug: params.assignedPackageSlug,
      maxUses: Math.max(1, Math.min(1000, Math.round(params.maxUses || 25))),
      expiresAt,
      isActive: true,
      createdByUserId: params.createdByUserId,
    })
    .returning();

  return {
    id: created.id,
    code: created.code,
    label: created.label,
    assignedPackageSlug: created.assignedPackageSlug as PackageSlug,
    maxUses: created.maxUses,
    usedCount: created.usedCount,
    expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
    isActive: created.isActive,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function deleteInviteLink(id: number): Promise<boolean> {
  const deleted = await db.delete(inviteLinks).where(eq(inviteLinks.id, id)).returning();
  return deleted.length > 0;
}

export function normalizeCouponCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '-');
}

export async function previewCouponCode(
  rawCode: string,
  opts?: {
    packageSlug?: 'pro' | 'vip';
    billingCycle?: 'monthly' | 'annual';
  }
): Promise<{
  valid: boolean;
  code?: string;
  label?: string;
  couponType?: 'access' | 'discount';
  discountPct?: number;
  appliesToPackage?: 'all' | 'pro' | 'vip';
  targetPackageSlug?: PackageSlug;
  targetPackageName?: string;
  originalAmountUsd?: number;
  discountAmountUsd?: number;
  finalAmountUsd?: number;
  reason?: string;
}> {
  await ensureAccessControlSeeded();
  const code = normalizeCouponCode(rawCode);
  if (!code || !/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)) {
    return { valid: false, reason: 'Coupon code must be 3–32 letters, numbers, or dashes.' };
  }

  const [coupon] = await db
    .select()
    .from(couponCodes)
    .where(eq(couponCodes.code, code))
    .limit(1);
  if (!coupon) return { valid: false, reason: 'Coupon code not found.' };
  if (!coupon.isActive) return { valid: false, reason: 'This coupon code is currently paused.' };
  if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) {
    return { valid: false, reason: 'This coupon code has expired.' };
  }
  if (coupon.usedCount >= coupon.maxUses) {
    return { valid: false, reason: 'This coupon code has reached its redemption limit.' };
  }

  const couponType: 'access' | 'discount' = coupon.couponType === 'discount' ? 'discount' : 'access';
  const discountPct = couponType === 'discount' ? Math.max(0, Math.min(100, Math.round(coupon.discountPct || 0))) : 0;
  const appliesToPackage: 'all' | 'pro' | 'vip' =
    coupon.appliesToPackage === 'pro' || coupon.appliesToPackage === 'vip'
      ? coupon.appliesToPackage
      : 'all';

  if (couponType === 'discount' && discountPct <= 0) {
    return { valid: false, reason: 'This discount coupon is not configured with a valid percentage.' };
  }

  const [pkg] = await db
    .select()
    .from(subscriptionPackages)
    .where(eq(subscriptionPackages.slug, coupon.targetPackageSlug))
    .limit(1);

  let originalAmountUsd: number | undefined;
  let discountAmountUsd: number | undefined;
  let finalAmountUsd: number | undefined;

  if (couponType === 'discount' && opts?.packageSlug) {
    if (appliesToPackage !== 'all' && appliesToPackage !== opts.packageSlug) {
      return {
        valid: false,
        reason: `Code ${coupon.code} (${discountPct}% off) applies only to the ${appliesToPackage.toUpperCase()} plan.`,
      };
    }
    const billingCycle = opts.billingCycle === 'annual' ? 'annual' : 'monthly';
    const [selectedPkg] = await db
      .select()
      .from(subscriptionPackages)
      .where(eq(subscriptionPackages.slug, opts.packageSlug))
      .limit(1);
    const numericMonthly =
      Number(String(selectedPkg?.priceLabel || '').replace(/[^0-9.]/g, '')) ||
      (opts.packageSlug === 'vip' ? 149 : 49);
    originalAmountUsd =
      billingCycle === 'annual'
        ? Number((numericMonthly * 10).toFixed(2))
        : Number(numericMonthly.toFixed(2));
    discountAmountUsd = Number(((originalAmountUsd * discountPct) / 100).toFixed(2));
    finalAmountUsd = Number(Math.max(0, originalAmountUsd - discountAmountUsd).toFixed(2));
  }

  return {
    valid: true,
    code: coupon.code,
    label: coupon.label,
    couponType,
    discountPct,
    appliesToPackage,
    targetPackageSlug: coupon.targetPackageSlug as PackageSlug,
    targetPackageName: pkg?.name || coupon.targetPackageSlug.toUpperCase(),
    ...(originalAmountUsd !== undefined ? { originalAmountUsd, discountAmountUsd, finalAmountUsd } : {}),
  };
}

export async function redeemCouponCodeForUser(
  userRow: DbUserRow,
  rawCode: string
): Promise<{
  redeemed: boolean;
  updatedUser: DbUserRow;
  grantedPackageSlug?: PackageSlug;
  code?: string;
  error?: string;
}> {
  await ensureAccessControlSeeded();
  const code = normalizeCouponCode(rawCode);
  if (!code || !/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)) {
    return {
      redeemed: false,
      updatedUser: userRow,
      error: 'Enter a valid coupon code (3–32 characters: letters, numbers, or dashes).',
    };
  }

  if (userRow.role === 'admin' || isBootstrapAdminEmail(userRow.email)) {
    return {
      redeemed: false,
      updatedUser: userRow,
      error: 'Administrator accounts already have unrestricted VIP access.',
    };
  }

  return db.transaction(async (tx) => {
    const [coupon] = await tx
      .select()
      .from(couponCodes)
      .where(eq(couponCodes.code, code))
      .limit(1);

    if (!coupon) {
      return { redeemed: false, updatedUser: userRow, error: 'Coupon code not found.' };
    }
    if (!coupon.isActive) {
      return {
        redeemed: false,
        updatedUser: userRow,
        error: 'This coupon code has been paused by the administrator.',
      };
    }
    if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) {
      return { redeemed: false, updatedUser: userRow, error: 'This coupon code has expired.' };
    }
    if (coupon.usedCount >= coupon.maxUses) {
      return {
        redeemed: false,
        updatedUser: userRow,
        error: 'This coupon code has reached its maximum redemptions.',
      };
    }
    if (coupon.couponType === 'discount') {
      return {
        redeemed: false,
        updatedUser: userRow,
        error: `${coupon.code} is a ${coupon.discountPct || 0}% billing discount coupon. Apply it in Buy Plan checkout instead of free access redemption.`,
      };
    }

    const existingUse = await tx
      .select({ id: couponRedemptions.id })
      .from(couponRedemptions)
      .where(
        and(eq(couponRedemptions.couponId, coupon.id), eq(couponRedemptions.userId, userRow.id))
      )
      .limit(1);

    if (existingUse.length > 0) {
      return {
        redeemed: false,
        updatedUser: userRow,
        error: `You have already redeemed coupon code ${coupon.code}.`,
      };
    }

    const targetSlug = (coupon.targetPackageSlug || 'pro') as PackageSlug;
    const currentSlug = (userRow.packageSlug || 'free') as PackageSlug;
    const allPkgs = await tx.select({ slug: subscriptionPackages.slug, sortOrder: subscriptionPackages.sortOrder }).from(subscriptionPackages);
    const pkgOrderMap = new Map(allPkgs.map((p) => [p.slug, p]));

    if (
      targetSlug !== currentSlug &&
      resolvePkgRank(targetSlug, pkgOrderMap) < resolvePkgRank(currentSlug, pkgOrderMap) &&
      currentSlug !== 'free'
    ) {
      return {
        redeemed: false,
        updatedUser: userRow,
        error: `Your account already has ${currentSlug.toUpperCase()} tier access (higher than ${targetSlug.toUpperCase()}).`,
      };
    }
    if (targetSlug === currentSlug && currentSlug !== 'free') {
      return {
        redeemed: false,
        updatedUser: userRow,
        error: `Your account already has ${currentSlug.toUpperCase()} tier access.`,
      };
    }

    const updatedCoupon = await tx
      .update(couponCodes)
      .set({ usedCount: sql`${couponCodes.usedCount} + 1` })
      .where(
        and(eq(couponCodes.id, coupon.id), sql`${couponCodes.usedCount} < ${couponCodes.maxUses}`)
      )
      .returning();

    if (updatedCoupon.length === 0) {
      return {
        redeemed: false,
        updatedUser: userRow,
        error: 'This coupon code has reached its maximum redemptions.',
      };
    }

    await tx.insert(couponRedemptions).values({
      couponId: coupon.id,
      userId: userRow.id,
      codeSnapshot: coupon.code,
      grantedPackageSlug: targetSlug,
    });

    const [nextUser] = await tx
      .update(users)
      .set({ packageSlug: targetSlug })
      .where(eq(users.id, userRow.id))
      .returning();

    resolvedPermissionsCache.delete(userRow.id);
    return {
      redeemed: true,
      updatedUser: nextUser as DbUserRow,
      grantedPackageSlug: targetSlug,
      code: coupon.code,
    };
  });
}

export async function createCouponCode(params: {
  code?: string;
  label: string;
  couponType?: 'access' | 'discount';
  discountPct?: number;
  appliesToPackage?: 'all' | 'pro' | 'vip';
  targetPackageSlug: PackageSlug;
  maxUses: number;
  expiresInDays?: number | null;
  expiresAt?: string | null;
  createdByUserId: number;
}): Promise<{ ok: boolean; coupon?: CouponCodeDto; error?: string; statusCode?: number }> {
  const couponType: 'access' | 'discount' = params.couponType === 'discount' ? 'discount' : 'access';
  const rawPct = typeof params.discountPct === 'number' && Number.isFinite(params.discountPct)
    ? Math.round(params.discountPct)
    : 25;
  const discountPct = couponType === 'discount' ? Math.max(1, Math.min(100, rawPct)) : 0;
  const appliesToPackage: 'all' | 'pro' | 'vip' =
    params.appliesToPackage === 'pro' || params.appliesToPackage === 'vip'
      ? params.appliesToPackage
      : 'all';

  if (couponType === 'discount' && (rawPct < 1 || rawPct > 100)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Discount percentage must be between 1% and 100%.',
    };
  }

  const custom = params.code ? normalizeCouponCode(params.code) : '';
  const code =
    custom ||
    (couponType === 'discount'
      ? `SAVE${discountPct}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`
      : `QB-${params.targetPackageSlug.toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`);

  if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Coupon code must be 3–32 characters using A-Z, 0-9, dashes (-), or underscores (_).',
    };
  }

  const [existing] = await db
    .select({ id: couponCodes.id })
    .from(couponCodes)
    .where(eq(couponCodes.code, code))
    .limit(1);

  if (existing) {
    return {
      ok: false,
      statusCode: 409,
      error: `Coupon code "${code}" already exists. Choose a different code.`,
    };
  }

  let resolvedExpiresAt: Date | null = null;
  if (typeof params.expiresAt === 'string' && params.expiresAt.trim()) {
    const raw = params.expiresAt.trim();
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T23:59:59.999Z`) : new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Invalid expiration date format.',
      };
    }
    if (parsed.getTime() <= Date.now()) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Expiration date must be in the future.',
      };
    }
    resolvedExpiresAt = parsed;
  } else if (typeof params.expiresInDays === 'number' && params.expiresInDays > 0) {
    resolvedExpiresAt = new Date(Date.now() + params.expiresInDays * 24 * 60 * 60 * 1000);
  }

  const defaultLabel =
    couponType === 'discount'
      ? `${discountPct}% Off ${appliesToPackage === 'all' ? 'All Plans' : appliesToPackage.toUpperCase()}`
      : `${params.targetPackageSlug.toUpperCase()} Access Pass`;

  const [created] = await db
    .insert(couponCodes)
    .values({
      code,
      label: params.label.trim().slice(0, 120) || defaultLabel,
      couponType,
      discountPct,
      appliesToPackage,
      targetPackageSlug: params.targetPackageSlug,
      maxUses: Math.max(1, Math.min(10000, Math.round(params.maxUses || 50))),
      expiresAt: resolvedExpiresAt,
      isActive: true,
      createdByUserId: params.createdByUserId,
    })
    .returning();

  return {
    ok: true,
    coupon: {
      id: created.id,
      code: created.code,
      label: created.label,
      couponType: created.couponType === 'discount' ? 'discount' : 'access',
      discountPct: Number(created.discountPct || 0),
      appliesToPackage:
        created.appliesToPackage === 'pro' || created.appliesToPackage === 'vip'
          ? created.appliesToPackage
          : 'all',
      targetPackageSlug: created.targetPackageSlug as PackageSlug,
      maxUses: created.maxUses,
      usedCount: created.usedCount,
      expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
      isActive: created.isActive,
      createdAt: created.createdAt.toISOString(),
    },
  };
}

export async function updateCouponCode(
  id: number,
  patch: {
    isActive?: boolean;
    maxUses?: number;
    expiresAt?: string | null;
    label?: string;
    couponType?: 'access' | 'discount';
    discountPct?: number;
    appliesToPackage?: 'all' | 'pro' | 'vip';
  }
): Promise<{ ok: boolean; coupon?: CouponCodeDto; error?: string; statusCode?: number }> {
  const [existing] = await db
    .select()
    .from(couponCodes)
    .where(eq(couponCodes.id, id))
    .limit(1);

  if (!existing) {
    return { ok: false, statusCode: 404, error: 'Coupon code not found.' };
  }

  const updates: {
    isActive?: boolean;
    maxUses?: number;
    expiresAt?: Date | null;
    label?: string;
    couponType?: string;
    discountPct?: number;
    appliesToPackage?: string;
  } = {};

  if (typeof patch.isActive === 'boolean') {
    updates.isActive = patch.isActive;
  }

  if (typeof patch.label === 'string' && patch.label.trim()) {
    updates.label = patch.label.trim().slice(0, 120);
  }

  const nextType: 'access' | 'discount' =
    patch.couponType === 'discount' || patch.couponType === 'access'
      ? patch.couponType
      : existing.couponType === 'discount'
      ? 'discount'
      : 'access';

  if (patch.couponType === 'discount' || patch.couponType === 'access') {
    updates.couponType = nextType;
    if (nextType === 'access') {
      updates.discountPct = 0;
    }
  }

  if (typeof patch.discountPct === 'number' && Number.isFinite(patch.discountPct)) {
    const pct = Math.round(patch.discountPct);
    if (nextType === 'discount' && (pct < 1 || pct > 100)) {
      return { ok: false, statusCode: 400, error: 'Discount percentage must be between 1% and 100%.' };
    }
    updates.discountPct = nextType === 'discount' ? pct : 0;
  }

  if (
    patch.appliesToPackage === 'all' ||
    patch.appliesToPackage === 'pro' ||
    patch.appliesToPackage === 'vip'
  ) {
    updates.appliesToPackage = patch.appliesToPackage;
  }

  if (typeof patch.maxUses === 'number' && Number.isFinite(patch.maxUses)) {
    const nextMax = Math.max(1, Math.min(10000, Math.round(patch.maxUses)));
    if (nextMax < existing.usedCount) {
      return {
        ok: false,
        statusCode: 400,
        error: `Usage limit cannot be lower than current redemptions (${existing.usedCount}).`,
      };
    }
    updates.maxUses = nextMax;
  }

  if (patch.expiresAt !== undefined) {
    if (patch.expiresAt === null || patch.expiresAt === '') {
      updates.expiresAt = null;
    } else {
      const raw = String(patch.expiresAt).trim();
      const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T23:59:59.999Z`) : new Date(raw);
      if (Number.isNaN(parsed.getTime())) {
        return { ok: false, statusCode: 400, error: 'Invalid expiration date format.' };
      }
      updates.expiresAt = parsed;
    }
  }

  if (Object.keys(updates).length === 0) {
    return { ok: false, statusCode: 400, error: 'No valid coupon fields provided.' };
  }

  const [updated] = await db
    .update(couponCodes)
    .set(updates)
    .where(eq(couponCodes.id, id))
    .returning();

  return {
    ok: true,
    coupon: {
      id: updated.id,
      code: updated.code,
      label: updated.label,
      couponType: updated.couponType === 'discount' ? 'discount' : 'access',
      discountPct: Number(updated.discountPct || 0),
      appliesToPackage:
        updated.appliesToPackage === 'pro' || updated.appliesToPackage === 'vip'
          ? updated.appliesToPackage
          : 'all',
      targetPackageSlug: updated.targetPackageSlug as PackageSlug,
      maxUses: updated.maxUses,
      usedCount: updated.usedCount,
      expiresAt: updated.expiresAt ? updated.expiresAt.toISOString() : null,
      isActive: updated.isActive,
      createdAt: updated.createdAt.toISOString(),
    },
  };
}

export async function deleteCouponCode(id: number): Promise<boolean> {
  const deleted = await db.delete(couponCodes).where(eq(couponCodes.id, id)).returning();
  return deleted.length > 0;
}

export async function updateGlobalFeatureMode(
  featureKey: FeatureKey,
  globalMode: GlobalFeatureMode
): Promise<FeatureControlDto | null> {
  await ensureAccessControlSeeded();
  const [updated] = await db
    .update(featureControls)
    .set({ globalMode, updatedAt: new Date() })
    .where(eq(featureControls.key, featureKey))
    .returning();

  featureControlsCache = null;
  resolvedPermissionsCache.clear();

  if (!updated) return null;
  return {
    id: updated.id,
    key: updated.key as FeatureKey,
    label: updated.label,
    description: updated.description,
    category: updated.category,
    globalMode: updated.globalMode as GlobalFeatureMode,
    sortOrder: updated.sortOrder,
  };
}

export async function applyBulkGlobalFeatureMode(
  globalMode: GlobalFeatureMode
): Promise<FeatureControlDto[]> {
  await ensureAccessControlSeeded();
  await db.update(featureControls).set({ globalMode, updatedAt: new Date() });
  featureControlsCache = null;
  resolvedPermissionsCache.clear();
  return listFeatureControls();
}

function slugifyPackageName(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^[^a-z]+/, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

export async function createSubscriptionPackage(payload: {
  slug?: string;
  name: string;
  tagline?: string;
  targetAudience?: string;
  priceLabel?: string;
  annualPriceLabel?: string;
  dailyAiLimit?: number;
  sortOrder?: number;
  isActive?: boolean;
  cloneFromSlug?: string;
  features?: Partial<Record<FeatureKey, boolean>>;
}): Promise<{ ok: true; pkg: SubscriptionPackageDto } | { ok: false; status: number; error: string }> {
  await ensureAccessControlSeeded();
  const cleanName = String(payload.name || '').trim().slice(0, 64);
  if (!cleanName) {
    return { ok: false, status: 400, error: 'Package display name is required.' };
  }

  const candidateSlug = slugifyPackageName(payload.slug?.trim() || cleanName);
  if (!isValidPackageSlug(candidateSlug)) {
    return {
      ok: false,
      status: 400,
      error: 'Package slug must start with a letter and use 2–32 lowercase letters, numbers, _ or -.',
    };
  }

  const existing = await db
    .select({ id: subscriptionPackages.id })
    .from(subscriptionPackages)
    .where(eq(subscriptionPackages.slug, candidateSlug))
    .limit(1);
  if (existing.length > 0) {
    return { ok: false, status: 409, error: `A package with slug "${candidateSlug}" already exists.` };
  }

  const existingAll = await listPackagesWithRules();
  const maxOrder = existingAll.reduce((m, p) => Math.max(m, Number(p.sortOrder) || 0), 0);
  const sortOrder =
    typeof payload.sortOrder === 'number' && Number.isFinite(payload.sortOrder)
      ? Math.max(0, Math.min(999, Math.round(payload.sortOrder)))
      : maxOrder + 1;

  const baseFeatures = emptyFeatureBoolMap(false);
  if (payload.cloneFromSlug) {
    const sourcePkg = existingAll.find((p) => p.slug === payload.cloneFromSlug);
    if (sourcePkg) {
      for (const fKey of FEATURE_KEYS) {
        baseFeatures[fKey] = Boolean(sourcePkg.features?.[fKey]);
      }
    }
  }
  if (payload.features) {
    for (const [fKey, enabled] of Object.entries(payload.features)) {
      if (FEATURE_KEYS.includes(fKey as FeatureKey) && typeof enabled === 'boolean') {
        baseFeatures[fKey as FeatureKey] = enabled;
      }
    }
  }

  const dailyAiLimit =
    typeof payload.dailyAiLimit === 'number' && Number.isFinite(payload.dailyAiLimit)
      ? Math.max(0, Math.min(10000, Math.round(payload.dailyAiLimit)))
      : 10;

  await db.transaction(async (tx) => {
    await tx.insert(subscriptionPackages).values({
      slug: candidateSlug,
      name: cleanName,
      tagline: String(payload.tagline || `Custom ${cleanName} plan`).trim().slice(0, 180),
      targetAudience: String(payload.targetAudience || 'Active traders & subscribers').trim().slice(0, 140),
      priceLabel: String(payload.priceLabel || '$0/mo').trim().slice(0, 48),
      annualPriceLabel: String(payload.annualPriceLabel || '').trim().slice(0, 48),
      dailyAiLimit,
      sortOrder,
      isActive: payload.isActive !== false,
      updatedAt: new Date(),
    });

    await tx.insert(packageFeatureRules).values(
      FEATURE_KEYS.map((fKey) => ({
        packageSlug: candidateSlug,
        featureKey: fKey,
        enabled: Boolean(baseFeatures[fKey]),
      }))
    );
  });

  packagesCache = null;
  resolvedPermissionsCache.clear();
  const refreshed = await listPackagesWithRules();
  const created = refreshed.find((p) => p.slug === candidateSlug);
  if (!created) {
    return { ok: false, status: 500, error: 'Package created but could not be reloaded.' };
  }
  return { ok: true, pkg: created };
}

export async function deleteSubscriptionPackage(
  slug: string
): Promise<{ ok: true; deletedSlug: string; deletedName: string } | { ok: false; status: number; error: string }> {
  await ensureAccessControlSeeded();
  const cleanSlug = String(slug || '').trim().toLowerCase();
  if ((CORE_PACKAGE_SLUGS as readonly string[]).includes(cleanSlug)) {
    return {
      ok: false,
      status: 400,
      error: `Core package "${cleanSlug}" cannot be deleted. You can toggle it to HIDDEN instead.`,
    };
  }

  const [existing] = await db
    .select()
    .from(subscriptionPackages)
    .where(eq(subscriptionPackages.slug, cleanSlug))
    .limit(1);
  if (!existing) {
    return { ok: false, status: 404, error: 'Subscription package not found.' };
  }

  const assignedUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.packageSlug, cleanSlug));
  if (assignedUsers.length > 0) {
    return {
      ok: false,
      status: 409,
      error: `Cannot delete "${existing.name}" because ${assignedUsers.length} member(s) are currently assigned to it. Reassign them first or hide the package.`,
    };
  }

  await db.transaction(async (tx) => {
    await tx.delete(packageFeatureRules).where(eq(packageFeatureRules.packageSlug, cleanSlug));
    await tx.delete(subscriptionPackages).where(eq(subscriptionPackages.slug, cleanSlug));
  });

  packagesCache = null;
  resolvedPermissionsCache.clear();
  return { ok: true, deletedSlug: cleanSlug, deletedName: existing.name };
}

export async function updatePackageConfigAndRules(
  slug: PackageSlug,
  payload: {
    name?: string;
    tagline?: string;
    targetAudience?: string;
    priceLabel?: string;
    annualPriceLabel?: string;
    dailyAiLimit?: number;
    sortOrder?: number;
    isActive?: boolean;
    features?: Partial<Record<FeatureKey, boolean>>;
  }
): Promise<SubscriptionPackageDto | null> {
  await ensureAccessControlSeeded();
  const [existing] = await db
    .select()
    .from(subscriptionPackages)
    .where(eq(subscriptionPackages.slug, slug))
    .limit(1);
  if (!existing) return null;

  await db
    .update(subscriptionPackages)
    .set({
      ...(typeof payload.name === 'string' && payload.name.trim() ? { name: payload.name.trim().slice(0, 64) } : {}),
      ...(typeof payload.tagline === 'string' && payload.tagline.trim()
        ? { tagline: payload.tagline.trim().slice(0, 180) }
        : {}),
      ...(typeof payload.targetAudience === 'string' && payload.targetAudience.trim()
        ? { targetAudience: payload.targetAudience.trim().slice(0, 140) }
        : {}),
      ...(typeof payload.priceLabel === 'string' && payload.priceLabel.trim()
        ? { priceLabel: payload.priceLabel.trim().slice(0, 48) }
        : {}),
      ...(typeof payload.annualPriceLabel === 'string'
        ? { annualPriceLabel: payload.annualPriceLabel.trim().slice(0, 48) }
        : {}),
      ...(typeof payload.dailyAiLimit === 'number' && Number.isFinite(payload.dailyAiLimit)
        ? { dailyAiLimit: Math.max(0, Math.min(10000, Math.round(payload.dailyAiLimit))) }
        : {}),
      ...(typeof payload.sortOrder === 'number' && Number.isFinite(payload.sortOrder)
        ? { sortOrder: Math.max(0, Math.min(999, Math.round(payload.sortOrder))) }
        : {}),
      ...(typeof payload.isActive === 'boolean' ? { isActive: payload.isActive } : {}),
      updatedAt: new Date(),
    })
    .where(eq(subscriptionPackages.slug, slug));

  if (payload.features) {
    for (const [fKey, enabled] of Object.entries(payload.features)) {
      if (!FEATURE_KEYS.includes(fKey as FeatureKey) || typeof enabled !== 'boolean') continue;
      const existingRule = await db
        .select()
        .from(packageFeatureRules)
        .where(
          and(eq(packageFeatureRules.packageSlug, slug), eq(packageFeatureRules.featureKey, fKey))
        )
        .limit(1);

      if (existingRule.length > 0) {
        await db
          .update(packageFeatureRules)
          .set({ enabled, updatedAt: new Date() })
          .where(eq(packageFeatureRules.id, existingRule[0].id));
      } else {
        await db.insert(packageFeatureRules).values({
          packageSlug: slug,
          featureKey: fKey,
          enabled,
        });
      }
    }
  }

  packagesCache = null;
  resolvedPermissionsCache.clear();
  const all = await listPackagesWithRules();
  return all.find((p) => p.slug === slug) || null;
}

export async function getAdminOverviewPayload(runtimeContext?: {
  wsLive?: boolean;
  trackedCoinsCount?: number;
  activeWsClients?: number;
  providerHealth?: Array<{ name: string; ok: boolean; latencyMs: number; detail?: string }>;
}) {
  await ensureAccessControlSeeded();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [
    features,
    packages,
    userRows,
    overrideRows,
    inviteRows,
    couponRows,
    reqRows,
    usageRows,
    recentUsageRows,
    aiStats24hRows,
    aiStatsTotalRows,
    mlRows,
    bbTotals,
    bbPending,
    snapshotTotals,
    auditRows,
    platSettings,
    alertCountRows,
    watchlistCountRows,
    campaignSummaryRows,
    paperOpenRows,
    paymentRows,
    preloginOrderRows,
  ] = await Promise.all([
    listFeatureControls(),
    listPackagesWithRules(),
    db.select().from(users).orderBy(desc(users.lastActiveAt)),
    db.select().from(userFeatureOverrides),
    db.select().from(inviteLinks).orderBy(desc(inviteLinks.createdAt)),
    db.select().from(couponCodes).orderBy(desc(couponCodes.createdAt)),
    db.select().from(upgradeRequests).orderBy(desc(upgradeRequests.createdAt)).limit(60),
    db
      .select({
        userId: apiUsageLogs.userId,
        count: sql<number>`count(*)::int`,
      })
      .from(apiUsageLogs)
      .where(gte(apiUsageLogs.createdAt, since))
      .groupBy(apiUsageLogs.userId),
    db.select().from(apiUsageLogs).orderBy(desc(apiUsageLogs.createdAt)).limit(25),
    db
      .select({
        calls: sql<number>`count(*)::int`,
        tokens: sql<number>`coalesce(sum(${apiUsageLogs.promptTokens} + ${apiUsageLogs.completionTokens}), 0)::int`,
        costUsd: sql<number>`coalesce(sum(${apiUsageLogs.estimatedCostUsd}), 0)::float8`,
      })
      .from(apiUsageLogs)
      .where(gte(apiUsageLogs.createdAt, since)),
    db
      .select({
        calls: sql<number>`count(*)::int`,
      })
      .from(apiUsageLogs),
    db.select().from(mlCalibrationState).orderBy(desc(mlCalibrationState.updatedAt)).limit(1),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(bullBearCalls),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(bullBearCalls)
      .where(eq(bullBearCalls.status, 'PENDING')),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(forecastSnapshots),
    db.select().from(adminAuditLogs).orderBy(desc(adminAuditLogs.createdAt)).limit(40),
    getPlatformSettings(),
    db
      .select({
        userId: alerts.userId,
        count: sql<number>`count(*)::int`,
      })
      .from(alerts)
      .groupBy(alerts.userId),
    db
      .select({
        userId: watchlists.userId,
        count: sql<number>`count(*)::int`,
      })
      .from(watchlists)
      .groupBy(watchlists.userId),
    db
      .select({
        campaignsCount: sql<number>`count(*)::int`,
        emailsSent: sql<number>`coalesce(sum(${emailCampaigns.sentCount}), 0)::int`,
      })
      .from(emailCampaigns),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(paperTrades)
      .where(eq(paperTrades.status, 'open')),
    db
      .select({
        id: subscriptionPayments.id,
        userId: subscriptionPayments.userId,
        packageSlug: subscriptionPayments.packageSlug,
        billingCycle: subscriptionPayments.billingCycle,
        paymentMethod: subscriptionPayments.paymentMethod,
        paymentChannel: subscriptionPayments.paymentChannel,
        amountUsd: subscriptionPayments.amountUsd,
        txOrSessionRef: subscriptionPayments.txOrSessionRef,
        invoiceNumber: subscriptionPayments.invoiceNumber,
        status: subscriptionPayments.status,
        createdAt: subscriptionPayments.createdAt,
      })
      .from(subscriptionPayments)
      .orderBy(desc(subscriptionPayments.createdAt)),
    db
      .select({
        id: preloginCheckoutOrders.id,
        orderRef: preloginCheckoutOrders.orderRef,
        buyerEmail: preloginCheckoutOrders.buyerEmail,
        packageSlug: preloginCheckoutOrders.packageSlug,
        billingCycle: preloginCheckoutOrders.billingCycle,
        paymentMode: preloginCheckoutOrders.paymentMode,
        paymentChannel: preloginCheckoutOrders.paymentChannel,
        txOrSessionRef: preloginCheckoutOrders.txOrSessionRef,
        amountUsd: preloginCheckoutOrders.amountUsd,
        status: preloginCheckoutOrders.status,
        claimedByUserId: preloginCheckoutOrders.claimedByUserId,
        createdAt: preloginCheckoutOrders.createdAt,
      })
      .from(preloginCheckoutOrders)
      .orderBy(desc(preloginCheckoutOrders.createdAt)),
  ]);

  const overridesByUser = new Map<number, Partial<Record<FeatureKey, 'allow' | 'deny'>>>();
  for (const ov of overrideRows) {
    if (!overridesByUser.has(ov.userId)) overridesByUser.set(ov.userId, {});
    const target = overridesByUser.get(ov.userId)!;
    if (FEATURE_KEYS.includes(ov.featureKey as FeatureKey) && (ov.mode === 'allow' || ov.mode === 'deny')) {
      target[ov.featureKey as FeatureKey] = ov.mode;
    }
  }

  const usageByUser = new Map<number, number>();
  for (const u of usageRows) {
    if (u.userId) usageByUser.set(u.userId, Number(u.count || 0));
  }

  const alertsByUser = new Map<number, number>();
  for (const a of alertCountRows) {
    alertsByUser.set(a.userId, Number(a.count || 0));
  }

  const watchlistsByUser = new Map<number, number>();
  for (const w of watchlistCountRows) {
    watchlistsByUser.set(w.userId, Number(w.count || 0));
  }

  const userById = new Map(userRows.map((u) => [u.id, u]));

  const adminUsers: AdminUserRecord[] = userRows.map((u) => ({
    id: u.id,
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    role: normalizeUserRole(u.role, u.email),
    packageSlug: (u.packageSlug || 'free') as PackageSlug,
    isSuspended: Boolean(u.isSuspended),
    emailNotificationsEnabled: u.emailNotificationsEnabled !== false,
    digestFrequency: (['off', 'daily', 'weekly'].includes(u.digestFrequency || '')
      ? u.digestFrequency
      : 'off') as DigestFrequency,
    invitedByCode: u.invitedByCode ?? null,
    subscriptionExpiresAt: u.subscriptionExpiresAt ? u.subscriptionExpiresAt.toISOString() : null,
    referralCode: u.referralCode ?? null,
    referralBonusDays: Number(u.referralBonusDays || 0),
    personalPasswordConfigured: Boolean(u.personalPasswordHash),
    personalPasswordUpdatedAt: u.personalPasswordUpdatedAt
      ? u.personalPasswordUpdatedAt.toISOString()
      : null,
    personalPasswordFailedAttempts: Number(u.personalPasswordFailedAttempts || 0),
    personalPasswordLockedUntil: u.personalPasswordLockedUntil
      ? u.personalPasswordLockedUntil.toISOString()
      : null,
    createdAt: u.createdAt.toISOString(),
    lastActiveAt: u.lastActiveAt.toISOString(),
    overrides: overridesByUser.get(u.id) || {},
    dailyAiUsed: usageByUser.get(u.id) || 0,
    alertsCount: alertsByUser.get(u.id) || 0,
    watchlistsCount: watchlistsByUser.get(u.id) || 0,
  }));

  const invites: InviteLinkDto[] = inviteRows.map((i) => ({
    id: i.id,
    code: i.code,
    label: i.label,
    assignedPackageSlug: i.assignedPackageSlug as PackageSlug,
    maxUses: i.maxUses,
    usedCount: i.usedCount,
    expiresAt: i.expiresAt ? i.expiresAt.toISOString() : null,
    isActive: i.isActive,
    createdAt: i.createdAt.toISOString(),
  }));

  const coupons: CouponCodeDto[] = couponRows.map((c) => ({
    id: c.id,
    code: c.code,
    label: c.label,
    couponType: c.couponType === 'discount' ? 'discount' : 'access',
    discountPct: Number(c.discountPct || 0),
    appliesToPackage:
      c.appliesToPackage === 'pro' || c.appliesToPackage === 'vip'
        ? c.appliesToPackage
        : 'all',
    targetPackageSlug: (c.targetPackageSlug || 'pro') as PackageSlug,
    maxUses: c.maxUses,
    usedCount: c.usedCount,
    expiresAt: c.expiresAt ? c.expiresAt.toISOString() : null,
    isActive: c.isActive,
    createdAt: c.createdAt.toISOString(),
  }));

  const requests: UpgradeRequestDto[] = reqRows.map((r) => {
    const owner = userById.get(r.userId);
    return {
      id: r.id,
      userId: r.userId,
      userEmail: owner?.email,
      userDisplayName: owner?.displayName,
      currentPackageSlug: (owner?.packageSlug || 'free') as PackageSlug,
      requestedPackageSlug: r.requestedPackageSlug as PackageSlug,
      note: r.note,
      status: r.status as 'pending' | 'approved' | 'declined',
      reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    };
  });

  const recentAiUsage: AdminAiUsageRecordDto[] = recentUsageRows.map((row) => ({
    id: row.id,
    userEmail: (row.userId ? userById.get(row.userId)?.email : null) || 'system',
    endpoint: row.endpoint,
    modelName: row.modelName,
    promptTokens: row.promptTokens,
    completionTokens: row.completionTokens,
    estimatedCostUsd: row.estimatedCostUsd,
    latencyMs: row.latencyMs,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  }));

  const auditLogs: AdminAuditLogDto[] = auditRows.map((a) => ({
    id: a.id,
    actorEmail: a.actorEmail,
    action: a.action,
    target: a.target,
    details: a.details,
    createdAt: a.createdAt.toISOString(),
  }));

  const mlRow = mlRows[0];
  const systemTelemetry: AdminSystemTelemetryDto = {
    wsLive: Boolean(runtimeContext?.wsLive),
    trackedCoinsCount: Number(runtimeContext?.trackedCoinsCount || 0),
    mlEngineVersion: mlRow?.engineVersion || 'v2.7.0',
    mlSampleCount: Number(mlRow?.sampleCount || 0),
    mlGoalHitRatePct: mlRow?.goalHitRatePct ?? null,
    mlDirectionalAccPct: mlRow?.directionalAccPct ?? null,
    bullBearTotalCalls: Number(bbTotals[0]?.count || 0),
    bullBearPendingCalls: Number(bbPending[0]?.count || 0),
    forecastSnapshotsCount: Number(snapshotTotals[0]?.count || 0),
    aiCalls24h: Number(aiStats24hRows[0]?.calls || 0),
    aiTokens24h: Number(aiStats24hRows[0]?.tokens || 0),
    aiCostUsd24h: Number(aiStats24hRows[0]?.costUsd || 0),
    aiCallsTotal: Number(aiStatsTotalRows[0]?.calls || 0),
    activeWsClients: Number(runtimeContext?.activeWsClients || 0),
    paperOpenCount: Number(paperOpenRows[0]?.count || 0),
    providerHealth: runtimeContext?.providerHealth || [],
  };

  const analytics = computeAdminAnalytics({
    adminUsers,
    packages,
    invites,
    totalEmailsSent: Number(campaignSummaryRows[0]?.emailsSent || 0),
    totalCampaigns: Number(campaignSummaryRows[0]?.campaignsCount || 0),
  });

  const userEmailById = new Map(userRows.map((u) => [u.id, u.email]));
  const paymentSummary = computeAdminPaymentSummary({
    subscriptionPayments: paymentRows,
    preloginOrders: preloginOrderRows,
    userEmailById,
  });

  return {
    features,
    packages,
    users: adminUsers,
    invites,
    coupons,
    upgradeRequests: requests,
    platformSettings: platSettings,
    systemTelemetry,
    recentAiUsage,
    auditLogs,
    analytics,
    paymentSummary,
  };
}

export async function updateUserOverrides(
  userId: number,
  action: 'set' | 'grant_all' | 'reset',
  overridesMap?: Partial<Record<FeatureKey, OverrideMode>>
): Promise<Partial<Record<FeatureKey, 'allow' | 'deny'>>> {
  await ensureAccessControlSeeded();

  if (action === 'reset') {
    await db.delete(userFeatureOverrides).where(eq(userFeatureOverrides.userId, userId));
    return {};
  }

  if (action === 'grant_all') {
    await db.delete(userFeatureOverrides).where(eq(userFeatureOverrides.userId, userId));
    await db.insert(userFeatureOverrides).values(
      FEATURE_KEYS.map((featureKey) => ({
        userId,
        featureKey,
        mode: 'allow',
      }))
    );
  } else if (action === 'set' && overridesMap) {
    for (const [fKey, mode] of Object.entries(overridesMap)) {
      if (!FEATURE_KEYS.includes(fKey as FeatureKey)) continue;
      if (mode === 'inherit') {
        await db
          .delete(userFeatureOverrides)
          .where(
            and(eq(userFeatureOverrides.userId, userId), eq(userFeatureOverrides.featureKey, fKey))
          );
      } else if (mode === 'allow' || mode === 'deny') {
        const existing = await db
          .select()
          .from(userFeatureOverrides)
          .where(
            and(eq(userFeatureOverrides.userId, userId), eq(userFeatureOverrides.featureKey, fKey))
          )
          .limit(1);

        if (existing.length > 0) {
          await db
            .update(userFeatureOverrides)
            .set({ mode, updatedAt: new Date() })
            .where(eq(userFeatureOverrides.id, existing[0].id));
        } else {
          await db.insert(userFeatureOverrides).values({
            userId,
            featureKey: fKey,
            mode,
          });
        }
      }
    }
  }

  const rows = await db
    .select()
    .from(userFeatureOverrides)
    .where(eq(userFeatureOverrides.userId, userId));
  const out: Partial<Record<FeatureKey, 'allow' | 'deny'>> = {};
  for (const r of rows) {
    if (FEATURE_KEYS.includes(r.featureKey as FeatureKey) && (r.mode === 'allow' || r.mode === 'deny')) {
      out[r.featureKey as FeatureKey] = r.mode;
    }
  }
  resolvedPermissionsCache.delete(userId);
  return out;
}

function computeAdminAnalytics(params: {
  adminUsers: AdminUserRecord[];
  packages: SubscriptionPackageDto[];
  invites: InviteLinkDto[];
  totalEmailsSent: number;
  totalCampaigns: number;
}): AdminAnalyticsDto {
  const { adminUsers, packages, invites, totalEmailsSent, totalCampaigns } = params;
  const totalMembers = adminUsers.length;
  const suspendedMembers = adminUsers.filter((u) => u.isSuspended).length;
  const activeMembers = totalMembers - suspendedMembers;
  const appTestersCount = adminUsers.filter((u) => u.role === 'apptester').length;
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const subscribedMembers7d = adminUsers.filter(
    (u) => new Date(u.createdAt).getTime() >= sevenDaysAgo
  ).length;
  const emailOptInCount = adminUsers.filter((u) => u.emailNotificationsEnabled !== false).length;

  const pkgBySlug = new Map(packages.map((p) => [p.slug, p]));
  const tierCounts: Record<string, number> = {};
  for (const p of packages) tierCounts[p.slug] = 0;
  for (const u of adminUsers) {
    tierCounts[u.packageSlug] = (tierCounts[u.packageSlug] || 0) + 1;
  }

  const tierBreakdown = packages.map((p) => ({
    slug: p.slug,
    name: pkgBySlug.get(p.slug)?.name || p.slug.toUpperCase(),
    count: tierCounts[p.slug] || 0,
    pct: totalMembers > 0 ? Math.round(((tierCounts[p.slug] || 0) / totalMembers) * 100) : 0,
  }));

  const inviteLeaderboard = [...invites]
    .sort((a, b) => b.usedCount - a.usedCount)
    .slice(0, 8)
    .map((i) => ({
      code: i.code,
      label: i.label,
      assignedPackageSlug: i.assignedPackageSlug,
      usedCount: i.usedCount,
      maxUses: i.maxUses,
      isActive: i.isActive,
    }));

  const topPowerUsers = [...adminUsers]
    .sort(
      (a, b) =>
        b.dailyAiUsed * 10 +
        (b.alertsCount || 0) * 3 +
        (b.watchlistsCount || 0) -
        (a.dailyAiUsed * 10 + (a.alertsCount || 0) * 3 + (a.watchlistsCount || 0))
    )
    .slice(0, 8)
    .map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      packageSlug: u.packageSlug,
      dailyAiUsed: u.dailyAiUsed,
      alertsCount: u.alertsCount || 0,
      watchlistsCount: u.watchlistsCount || 0,
      lastActiveAt: u.lastActiveAt,
    }));

  const totalAlertsCount = adminUsers.reduce((acc, u) => acc + (u.alertsCount || 0), 0);
  const totalWatchlistsCount = adminUsers.reduce((acc, u) => acc + (u.watchlistsCount || 0), 0);

  return {
    totalMembers,
    activeMembers,
    suspendedMembers,
    appTestersCount,
    subscribedMembers7d,
    emailOptInCount,
    tierBreakdown,
    inviteLeaderboard,
    topPowerUsers,
    totalAlertsCount,
    totalWatchlistsCount,
    totalEmailsSent,
    totalCampaigns,
  };
}

export interface PaymentSummarySubscriptionRow {
  id: number;
  userId: number;
  packageSlug: string;
  billingCycle: string;
  paymentMethod: string;
  paymentChannel: string;
  amountUsd: number;
  txOrSessionRef: string;
  invoiceNumber?: string;
  status: string;
  createdAt: Date | string;
}

export interface PaymentSummaryPreloginRow {
  id: number;
  orderRef: string;
  buyerEmail: string;
  packageSlug: string;
  billingCycle: string;
  paymentMode: string;
  paymentChannel: string;
  txOrSessionRef: string;
  amountUsd: number;
  status: string;
  claimedByUserId?: number | null;
  createdAt: Date | string;
}

function toIsoTimestamp(value: Date | string | null | undefined): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date(0).toISOString();
}

function roundUsd(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export function computeAdminPaymentSummary(params: {
  subscriptionPayments: PaymentSummarySubscriptionRow[];
  preloginOrders: PaymentSummaryPreloginRow[];
  userEmailById?: Map<number, string>;
  nowMs?: number;
}): AdminPaymentSummaryDto {
  const {
    subscriptionPayments: paymentRows,
    preloginOrders,
    userEmailById = new Map<number, string>(),
    nowMs = Date.now(),
  } = params;

  const preloginByRef = new Map<string, PaymentSummaryPreloginRow>();
  for (const ord of preloginOrders) {
    const txRef = String(ord.txOrSessionRef || '').trim();
    const orderRef = String(ord.orderRef || '').trim();
    if (txRef) preloginByRef.set(txRef, ord);
    if (orderRef) preloginByRef.set(orderRef, ord);
  }

  const seenPreloginIds = new Set<number>();

  let cryptoCompletedCount = 0;
  let cryptoCompletedVolumeUsd = 0;
  let cryptoAutoCount = 0;
  let cryptoAutoVolumeUsd = 0;
  let cryptoManualCount = 0;
  let cryptoManualVolumeUsd = 0;
  let cryptoPendingCount = 0;
  let cryptoPendingVolumeUsd = 0;
  let cryptoPreloginCount = 0;
  let cryptoMemberCount = 0;

  let manualPendingCount = 0;
  let manualPendingUsd = 0;
  let manualMemberPendingCount = 0;
  let manualPreloginPendingCount = 0;
  let manualApprovedCount = 0;
  let manualApprovedUsd = 0;
  let manualRejectedCount = 0;

  const pendingItems: Array<AdminPaymentQueueItemDto & { _ts: number }> = [];

  const recordOrder = (entry: {
    id: number;
    source: 'member' | 'prelogin';
    isCrypto: boolean;
    cryptoKind: 'auto' | 'manual' | null;
    isManualVerification: boolean;
    status: string;
    amountUsd: number;
    reference: string;
    payerEmail: string;
    packageSlug: string;
    billingCycle: string;
    channel: string;
    createdAt: Date | string;
  }) => {
    const amount = Number.isFinite(entry.amountUsd) ? Math.max(0, entry.amountUsd) : 0;
    const normStatus = String(entry.status || '').toLowerCase();
    const isCompleted = normStatus === 'completed';
    const isPending = normStatus === 'pending';
    const isRejected = normStatus === 'failed' || normStatus === 'rejected' || normStatus === 'void';

    if (entry.isCrypto) {
      if (isCompleted) {
        cryptoCompletedCount += 1;
        cryptoCompletedVolumeUsd += amount;
        if (entry.cryptoKind === 'auto') {
          cryptoAutoCount += 1;
          cryptoAutoVolumeUsd += amount;
        } else {
          cryptoManualCount += 1;
          cryptoManualVolumeUsd += amount;
        }
        if (entry.source === 'prelogin') {
          cryptoPreloginCount += 1;
        } else {
          cryptoMemberCount += 1;
        }
      } else if (isPending) {
        cryptoPendingCount += 1;
        cryptoPendingVolumeUsd += amount;
      }
    }

    if (entry.isManualVerification) {
      if (isPending) {
        manualPendingCount += 1;
        manualPendingUsd += amount;
        if (entry.source === 'prelogin') {
          manualPreloginPendingCount += 1;
        } else {
          manualMemberPendingCount += 1;
        }
        const iso = toIsoTimestamp(entry.createdAt);
        const ts = new Date(iso).getTime();
        pendingItems.push({
          id: entry.id,
          source: entry.source,
          reference: entry.reference,
          payerEmail: entry.payerEmail,
          packageSlug: (entry.packageSlug || 'pro') as PackageSlug,
          billingCycle: entry.billingCycle || 'monthly',
          channel: entry.channel || 'Manual Review',
          amountUsd: roundUsd(amount),
          status: normStatus,
          createdAt: iso,
          _ts: Number.isFinite(ts) ? ts : 0,
        });
      } else if (isCompleted) {
        manualApprovedCount += 1;
        manualApprovedUsd += amount;
      } else if (isRejected) {
        manualRejectedCount += 1;
      }
    }
  };

  for (const row of paymentRows) {
    const txRef = String(row.txOrSessionRef || '').trim();
    const matchedPrelogin = txRef ? preloginByRef.get(txRef) : undefined;
    if (matchedPrelogin) {
      seenPreloginIds.add(matchedPrelogin.id);
    }

    const method = String(row.paymentMethod || '').toLowerCase();
    const preloginMode = matchedPrelogin ? String(matchedPrelogin.paymentMode || '').toLowerCase() : '';
    const isAutoCrypto = method === 'usdc' || preloginMode === 'crypto_auto';
    const isManualCrypto = method === 'crypto_manual' || preloginMode === 'crypto_manual';
    const isCrypto = isAutoCrypto || isManualCrypto;
    const isManualVerification =
      method === 'manual_transfer' ||
      isManualCrypto ||
      preloginMode === 'manual_transfer' ||
      preloginMode === 'manual_link';

    const fallbackEmail =
      matchedPrelogin?.buyerEmail || userEmailById.get(row.userId) || `member#${row.userId}`;
    const reference =
      String(row.invoiceNumber || '').trim() ||
      matchedPrelogin?.orderRef ||
      txRef ||
      `PAY-${row.id}`;
    const channel =
      String(row.paymentChannel || '').trim() ||
      matchedPrelogin?.paymentChannel ||
      (isAutoCrypto ? 'USDC On-Chain' : isManualCrypto ? 'Crypto Manual' : 'Manual Transfer');

    recordOrder({
      id: row.id,
      source: matchedPrelogin ? 'prelogin' : 'member',
      isCrypto,
      cryptoKind: isAutoCrypto ? 'auto' : isManualCrypto ? 'manual' : null,
      isManualVerification,
      status: row.status,
      amountUsd: Number(row.amountUsd || 0),
      reference,
      payerEmail: fallbackEmail,
      packageSlug: row.packageSlug,
      billingCycle: row.billingCycle,
      channel,
      createdAt: row.createdAt,
    });
  }

  for (const ord of preloginOrders) {
    if (seenPreloginIds.has(ord.id)) continue;
    const mode = String(ord.paymentMode || '').toLowerCase();
    const isAutoCrypto = mode === 'crypto_auto';
    const isManualCrypto = mode === 'crypto_manual';
    const isCrypto = isAutoCrypto || isManualCrypto;
    const isManualVerification =
      mode === 'manual_transfer' || mode === 'manual_link' || isManualCrypto;

    recordOrder({
      id: ord.id,
      source: 'prelogin',
      isCrypto,
      cryptoKind: isAutoCrypto ? 'auto' : isManualCrypto ? 'manual' : null,
      isManualVerification,
      status: ord.status,
      amountUsd: Number(ord.amountUsd || 0),
      reference: String(ord.orderRef || '').trim() || `PRE-${ord.id}`,
      payerEmail: String(ord.buyerEmail || '').trim() || 'guest',
      packageSlug: ord.packageSlug,
      billingCycle: ord.billingCycle,
      channel:
        String(ord.paymentChannel || '').trim() ||
        (isAutoCrypto ? 'USDC On-Chain' : isManualCrypto ? 'Crypto Manual' : 'Manual Payment'),
      createdAt: ord.createdAt,
    });
  }

  pendingItems.sort((a, b) => a._ts - b._ts);
  const oldestPendingCreatedAt = pendingItems.length > 0 ? pendingItems[0].createdAt : null;
  const oldestPendingAgeMs =
    pendingItems.length > 0 && pendingItems[0]._ts > 0 ? nowMs - pendingItems[0]._ts : 0;

  let queueStatus: 'clear' | 'pending_review' | 'elevated' = 'clear';
  if (manualPendingCount >= 5 || (manualPendingCount > 0 && oldestPendingAgeMs >= 24 * 60 * 60 * 1000)) {
    queueStatus = 'elevated';
  } else if (manualPendingCount > 0) {
    queueStatus = 'pending_review';
  }

  const recentPendingItems: AdminPaymentQueueItemDto[] = pendingItems
    .slice(0, 5)
    .map(({ _ts: _unused, ...item }) => item);

  return {
    cryptoCompletedCount,
    cryptoCompletedVolumeUsd: roundUsd(cryptoCompletedVolumeUsd),
    cryptoAutoCount,
    cryptoAutoVolumeUsd: roundUsd(cryptoAutoVolumeUsd),
    cryptoManualCount,
    cryptoManualVolumeUsd: roundUsd(cryptoManualVolumeUsd),
    cryptoPendingCount,
    cryptoPendingVolumeUsd: roundUsd(cryptoPendingVolumeUsd),
    cryptoTotalCount: cryptoCompletedCount + cryptoPendingCount,
    cryptoTotalVolumeUsd: roundUsd(cryptoCompletedVolumeUsd + cryptoPendingVolumeUsd),
    cryptoPreloginCount,
    cryptoMemberCount,
    manualPendingCount,
    manualPendingUsd: roundUsd(manualPendingUsd),
    manualMemberPendingCount,
    manualPreloginPendingCount,
    manualApprovedCount,
    manualApprovedUsd: roundUsd(manualApprovedUsd),
    manualRejectedCount,
    oldestPendingCreatedAt,
    queueStatus,
    recentPendingItems,
  };
}

export async function getAdminAnalyticsPayload(): Promise<AdminAnalyticsDto> {
  const overview = await getAdminOverviewPayload();
  return overview.analytics;
}

export async function resetUserDailyAiQuota(userId: number): Promise<number> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const deleted = await db
    .delete(apiUsageLogs)
    .where(and(eq(apiUsageLogs.userId, userId), gte(apiUsageLogs.createdAt, since)))
    .returning({ id: apiUsageLogs.id });
  resolvedPermissionsCache.delete(userId);
  return deleted.length;
}

export async function bulkUpdateUsersAccess(params: {
  userIds: number[];
  action: 'set_package' | 'suspend' | 'unsuspend' | 'set_apptester' | 'set_support' | 'set_member';
  packageSlug?: PackageSlug;
  actorUserId: number;
}): Promise<{ updatedCount: number; skippedProtectedCount: number }> {
  const uniqueIds = Array.from(new Set(params.userIds.map(Number).filter((n) => Number.isFinite(n) && n > 0)));
  if (uniqueIds.length === 0) {
    return { updatedCount: 0, skippedProtectedCount: 0 };
  }

  const targetRows = await db.select().from(users).where(inArray(users.id, uniqueIds));
  let updatedCount = 0;
  let skippedProtectedCount = 0;

  for (const target of targetRows) {
    const isProtected =
      target.id === params.actorUserId ||
      isBootstrapAdminEmail(target.email) ||
      target.role === 'admin';

    if (params.action === 'suspend') {
      if (isProtected) {
        skippedProtectedCount += 1;
        continue;
      }
      await db.update(users).set({ isSuspended: true }).where(eq(users.id, target.id));
      updatedCount += 1;
    } else if (params.action === 'unsuspend') {
      await db.update(users).set({ isSuspended: false }).where(eq(users.id, target.id));
      updatedCount += 1;
    } else if (params.action === 'set_package' && params.packageSlug) {
      if (target.role === 'admin') {
        skippedProtectedCount += 1;
        continue;
      }
      await db
        .update(users)
        .set({ packageSlug: params.packageSlug })
        .where(eq(users.id, target.id));
      updatedCount += 1;
    } else if (params.action === 'set_apptester') {
      if (isProtected) {
        skippedProtectedCount += 1;
        continue;
      }
      await db.update(users).set({ role: 'apptester' }).where(eq(users.id, target.id));
      updatedCount += 1;
    } else if (params.action === 'set_support') {
      if (isProtected) {
        skippedProtectedCount += 1;
        continue;
      }
      await db.update(users).set({ role: 'support' }).where(eq(users.id, target.id));
      updatedCount += 1;
    } else if (params.action === 'set_member') {
      if (isProtected) {
        skippedProtectedCount += 1;
        continue;
      }
      await db.update(users).set({ role: 'member' }).where(eq(users.id, target.id));
      updatedCount += 1;
    }
  }

  resolvedPermissionsCache.clear();
  return { updatedCount, skippedProtectedCount };
}

export async function runSystemMaintenanceCleanup(params?: {
  actorUserId?: number | null;
  actorEmail?: string;
}): Promise<{
  deletedNotifications: number;
  deletedEmailLogs: number;
  deactivatedExpiredInvites: number;
  deactivatedExpiredCoupons: number;
}> {
  const now = new Date();
  const notifCutoff = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
  const mailLogCutoff = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000);

  const [delNotifs, delMailLogs, expiredInvites, expiredCoupons] = await Promise.all([
    db
      .delete(notifications)
      .where(and(eq(notifications.isRead, true), lt(notifications.createdAt, notifCutoff)))
      .returning({ id: notifications.id }),
    db
      .delete(emailDeliveryLogs)
      .where(lt(emailDeliveryLogs.createdAt, mailLogCutoff))
      .returning({ id: emailDeliveryLogs.id }),
    db
      .update(inviteLinks)
      .set({ isActive: false })
      .where(and(eq(inviteLinks.isActive, true), lt(inviteLinks.expiresAt, now)))
      .returning({ id: inviteLinks.id }),
    db
      .update(couponCodes)
      .set({ isActive: false })
      .where(and(eq(couponCodes.isActive, true), lt(couponCodes.expiresAt, now)))
      .returning({ id: couponCodes.id }),
  ]);

  const result = {
    deletedNotifications: delNotifs.length,
    deletedEmailLogs: delMailLogs.length,
    deactivatedExpiredInvites: expiredInvites.length,
    deactivatedExpiredCoupons: expiredCoupons.length,
  };

  if (params?.actorEmail) {
    await recordAdminAuditLog({
      actorUserId: params.actorUserId ?? null,
      actorEmail: params.actorEmail,
      action: 'system.maintenance_cleanup',
      target: 'retention_policy',
      details: `Cleaned ${result.deletedNotifications} read notifications, ${result.deletedEmailLogs} old mail logs, archived ${result.deactivatedExpiredInvites} expired invites & ${result.deactivatedExpiredCoupons} expired coupons.`,
    });
  }

  return result;
}

export async function getUserReferralSummary(userRow: DbUserRow) {
  const referralCode = await ensureUserReferralCode(userRow);
  const referredRows = await db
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
    .limit(25);

  const paymentRows = await db
    .select()
    .from(subscriptionPayments)
    .where(eq(subscriptionPayments.userId, userRow.id))
    .orderBy(desc(subscriptionPayments.createdAt))
    .limit(15);

  return {
    referralCode,
    referralBonusDays: Number(userRow.referralBonusDays || 0),
    referredByUserId: userRow.referredByUserId ?? null,
    subscriptionExpiresAt: userRow.subscriptionExpiresAt ? new Date(userRow.subscriptionExpiresAt).toISOString() : null,
    referredMembersCount: referredRows.length,
    referredMembers: referredRows.map((r) => ({
      id: r.id,
      label: r.displayName || `${r.email.slice(0, 2)}***@${r.email.split('@')[1] || 'member'}`,
      packageSlug: r.packageSlug,
      joinedAt: r.createdAt.toISOString(),
    })),
    payments: paymentRows.map((p) => ({
      id: p.id,
      invoiceNumber: p.invoiceNumber || `INV-${p.createdAt.toISOString().slice(0, 7).replace('-', '')}-${String(p.id).padStart(5, '0')}`,
      packageSlug: p.packageSlug,
      billingCycle: p.billingCycle,
      paymentMethod: p.paymentMethod,
      paymentChannel: p.paymentChannel || '',
      network: p.network || '',
      senderWalletOrPayer: p.senderWalletOrPayer || '',
      proofNote: p.proofNote || '',
      rejectionReason: p.rejectionReason || '',
      amountUsd: p.amountUsd,
      txOrSessionRef: p.txOrSessionRef,
      status: p.status,
      grantedUntil: p.grantedUntil ? p.grantedUntil.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}

export async function applyReferralCodeForUser(
  userRow: DbUserRow,
  rawCode: string
): Promise<{ ok: boolean; error?: string; statusCode?: number; bonusDaysGranted?: number }> {
  const code = rawCode.trim().toUpperCase();
  if (!code || !/^QB-REF-[A-F0-9]{6}$/.test(code)) {
    return { ok: false, statusCode: 400, error: 'Enter a valid Qubrix referral code (e.g. QB-REF-XXXXXX).' };
  }
  if (userRow.referredByUserId) {
    return { ok: false, statusCode: 400, error: 'A referral partner code has already been applied to your account.' };
  }

  const [referrer] = await db.select().from(users).where(eq(users.referralCode, code)).limit(1);
  if (!referrer) {
    return { ok: false, statusCode: 404, error: 'Referral partner code not found.' };
  }
  if (referrer.id === userRow.id) {
    return { ok: false, statusCode: 400, error: 'Self-referrals cannot be claimed.' };
  }

  const [cfgRow] = await db
    .select({
      isEnabled: affiliateProgramConfig.isEnabled,
      refereeBonusDays: affiliateProgramConfig.refereeBonusDays,
      referrerBonusDays: affiliateProgramConfig.referrerBonusDays,
    })
    .from(affiliateProgramConfig)
    .where(eq(affiliateProgramConfig.id, 1))
    .limit(1);

  if (cfgRow && !cfgRow.isEnabled) {
    return { ok: false, statusCode: 400, error: 'The referral & affiliate program is currently paused by admin.' };
  }
  const refereeDays = Math.max(0, Number(cfgRow?.refereeBonusDays ?? 7));
  const referrerDays = Math.max(0, Number(cfgRow?.referrerBonusDays ?? 14));

  const refereeUntil = new Date(Date.now() + refereeDays * 24 * 60 * 60 * 1000);
  const referrerBase =
    referrer.subscriptionExpiresAt && referrer.subscriptionExpiresAt.getTime() > Date.now()
      ? referrer.subscriptionExpiresAt.getTime()
      : Date.now();
  const referrerUntil = new Date(referrerBase + referrerDays * 24 * 60 * 60 * 1000);

  await db.transaction(async (tx) => {
    const nextPkg =
      refereeDays > 0 && userRow.packageSlug === 'free' ? 'pro' : userRow.packageSlug;
    await tx
      .update(users)
      .set({
        referredByUserId: referrer.id,
        packageSlug: nextPkg,
        subscriptionExpiresAt:
          userRow.subscriptionExpiresAt && userRow.subscriptionExpiresAt.getTime() > refereeUntil.getTime()
            ? userRow.subscriptionExpiresAt
            : refereeUntil,
      })
      .where(eq(users.id, userRow.id));

    if (referrerDays > 0) {
      await tx
        .update(users)
        .set({
          referralBonusDays: Number(referrer.referralBonusDays || 0) + referrerDays,
          packageSlug: referrer.packageSlug === 'free' ? 'pro' : referrer.packageSlug,
          subscriptionExpiresAt: referrerUntil,
        })
        .where(eq(users.id, referrer.id));
    }

    await tx.insert(subscriptionPayments).values({
      userId: userRow.id,
      packageSlug: nextPkg,
      billingCycle: 'monthly',
      paymentMethod: 'referral',
      amountUsd: 0,
      txOrSessionRef: code,
      status: 'completed',
      grantedUntil: refereeUntil,
    });
  });

  resolvedPermissionsCache.delete(userRow.id);
  resolvedPermissionsCache.delete(referrer.id);
  return { ok: true, bonusDaysGranted: refereeDays };
}

export async function processSelfServeCheckout(params: {
  userRow: DbUserRow;
  targetPackageSlug: PackageSlug;
  billingCycle: 'monthly' | 'annual';
  provider: 'stripe' | 'usdc' | 'crypto_manual' | 'manual_transfer';
  railId?: string;
  txHash?: string;
  referenceCode?: string;
  senderNameOrWallet?: string;
  proofNote?: string;
  origin: string;
}): Promise<{
  ok: boolean;
  mode?: 'stripe_redirect' | 'usdc_verified' | 'usdc_quote' | 'pending_review';
  checkoutUrl?: string;
  treasuryAddress?: string;
  amountUsd?: number;
  grantedUntil?: string;
  message?: string;
  error?: string;
  statusCode?: number;
}> {
  if (params.targetPackageSlug === 'free') {
    return { ok: false, statusCode: 400, error: 'Select Pro or VIP tier to check out.' };
  }

  const pkgRows = await listPackagesWithRules();
  const targetPkg = pkgRows.find((p) => p.slug === params.targetPackageSlug);
  const numericMonthly =
    Number(String(targetPkg?.priceLabel || '').replace(/[^0-9.]/g, '')) ||
    (params.targetPackageSlug === 'vip' ? 149 : 49);
  const durationDays = params.billingCycle === 'annual' ? 365 : 30;
  const amountUsd =
    params.billingCycle === 'annual'
      ? Number((numericMonthly * 10).toFixed(2))
      : Number(numericMonthly.toFixed(2));

  const plat = await getPlatformSettings();
  const catalog = getConfiguredPaymentRails({
    manualLinks: plat.manualPaymentLinks,
    automaticLinks: plat.automaticPaymentLinks,
    paymentGateways: plat.paymentGateways,
  });

  if (params.provider === 'stripe') {
    if (!catalog.stripeEnabled) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Stripe checkout is currently turned off by Admin.',
      };
    }
    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim() || '';
    if (!stripeKey) {
      return {
        ok: false,
        statusCode: 503,
        error:
          'Card billing via Stripe is not configured on this server. Use Crypto Transfer or Manual Payment instead.',
      };
    }

    const body = new URLSearchParams({
      mode: 'payment',
      'success_url': `${params.origin}/?checkout=success&pkg=${params.targetPackageSlug}`,
      'cancel_url': `${params.origin}/?checkout=cancelled`,
      customer_email: params.userRow.email,
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(Math.round(amountUsd * 100)),
      'line_items[0][price_data][product_data][name]': `Qubrix ${targetPkg?.name || params.targetPackageSlug.toUpperCase()} (${params.billingCycle})`,
      'line_items[0][quantity]': '1',
      'metadata[userId]': String(params.userRow.id),
      'metadata[packageSlug]': params.targetPackageSlug,
      'metadata[durationDays]': String(durationDays),
    });

    const resp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    const sessionJson = (await resp.json().catch(() => null)) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    } | null;
    if (!resp.ok || !sessionJson?.url) {
      return {
        ok: false,
        statusCode: 502,
        error: sessionJson?.error?.message || 'Unable to initialize Stripe Checkout session.',
      };
    }

    await db.insert(subscriptionPayments).values({
      userId: params.userRow.id,
      packageSlug: params.targetPackageSlug,
      billingCycle: params.billingCycle,
      paymentMethod: 'stripe',
      paymentChannel: 'Stripe Card',
      network: 'Card / Apple Pay / Google Pay',
      amountUsd,
      txOrSessionRef: sessionJson.id || '',
      status: 'pending',
    });

    return {
      ok: true,
      mode: 'stripe_redirect',
      checkoutUrl: sessionJson.url,
      amountUsd,
    };
  }

  // Manual Payment Rail (Bank Wire / ACH / Wise / Zelle / Local Wallet / Custom)
  if (params.provider === 'manual_transfer') {
    if (!catalog.switches?.manualEnabled || catalog.manualRails.length === 0) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Manual payment gateways are currently turned off by Admin.',
      };
    }
    const rail =
      catalog.manualRails.find((r) => r.id === params.railId) || catalog.manualRails[0];
    const cleanRefInput = String(params.referenceCode || params.txHash || '').trim();
    const cleanSender = String(params.senderNameOrWallet || '').trim();
    const cleanProofNote = String(params.proofNote || '').trim().slice(0, 400);

    if (!cleanRefInput) {
      return {
        ok: true,
        mode: 'usdc_quote',
        treasuryAddress: rail.destination,
        amountUsd,
        message: `Transfer $${amountUsd.toFixed(2)} via ${rail.label}, then submit your reference code and payer name below.`,
      };
    }

    const validation = validateManualPaymentSubmission({
      referenceCode: cleanRefInput,
      senderName: cleanSender,
    });
    if (!validation.ok) {
      return { ok: false, statusCode: 400, error: validation.error };
    }

    const duplicateRef = await db
      .select({ id: subscriptionPayments.id })
      .from(subscriptionPayments)
      .where(eq(subscriptionPayments.txOrSessionRef, validation.normalizedRef))
      .limit(1);
    if (duplicateRef.length > 0) {
      return {
        ok: false,
        statusCode: 409,
        error: 'This payment reference code has already been submitted.',
      };
    }

    await db.insert(subscriptionPayments).values({
      userId: params.userRow.id,
      packageSlug: params.targetPackageSlug,
      billingCycle: params.billingCycle,
      paymentMethod: 'manual_transfer',
      paymentChannel: rail.label,
      network: rail.network,
      senderWalletOrPayer: cleanSender.slice(0, 140),
      proofNote: cleanProofNote,
      amountUsd,
      txOrSessionRef: validation.normalizedRef,
      status: 'pending',
    });

    await db.insert(upgradeRequests).values({
      userId: params.userRow.id,
      requestedPackageSlug: params.targetPackageSlug,
      note: `MANUAL (${rail.label}) · ${params.billingCycle.toUpperCase()} $${amountUsd.toFixed(2)} · Payer: ${cleanSender} · Ref: ${validation.normalizedRef}${cleanProofNote ? ` · ${cleanProofNote}` : ''}`,
      status: 'pending',
    });

    return {
      ok: true,
      mode: 'pending_review',
      treasuryAddress: rail.destination,
      amountUsd,
      message: `${rail.label} payment reference (${validation.normalizedRef}) submitted. Admin will verify receipt and activate ${params.targetPackageSlug.toUpperCase()} shortly.`,
    };
  }

  // Crypto Transfer Rail (USDC On-Chain EVM auto-check OR USDT/BTC/ETH/SOL/Custom pending verification)
  if (!catalog.switches?.cryptoEnabled || catalog.cryptoRails.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Crypto Gateway is currently turned off by Admin.',
    };
  }
  const selectedRail =
    catalog.cryptoRails.find((r) => r.id === params.railId) || catalog.cryptoRails[0];
  const treasuryAddress =
    selectedRail.destination ||
    process.env.USDC_TREASURY_ADDRESS?.trim() ||
    '0x742d35Cc6634C0532925a3b844Bc454e4438f44e';
  const cleanHashRaw = String(params.txHash || params.referenceCode || '').trim();
  const cleanSenderWallet = String(params.senderNameOrWallet || '').trim().slice(0, 140);
  const cleanProofNote = String(params.proofNote || '').trim().slice(0, 400);

  if (!cleanHashRaw) {
    return {
      ok: true,
      mode: 'usdc_quote',
      treasuryAddress,
      amountUsd,
      message: `Send $${amountUsd.toFixed(2)} (${selectedRail.label}) to ${treasuryAddress}, then submit the transaction hash below.`,
    };
  }

  const txCheck = validateCryptoTxSubmission({
    railId: selectedRail.id,
    txHash: cleanHashRaw,
  });
  if (!txCheck.ok) {
    return {
      ok: false,
      statusCode: 400,
      error: txCheck.error,
    };
  }
  const cleanHash = txCheck.normalizedRef;

  const duplicateTx = await db
    .select({ id: subscriptionPayments.id })
    .from(subscriptionPayments)
    .where(eq(subscriptionPayments.txOrSessionRef, cleanHash))
    .limit(1);
  if (duplicateTx.length > 0) {
    return { ok: false, statusCode: 409, error: 'This transaction hash has already been submitted.' };
  }

  // Only USDC EVM with autoVerifySupported supports automated ERC-20 transfer receipt verification on-chain
  if (selectedRail.id === 'usdc_evm' && selectedRail.autoVerifySupported) {
    const onChain = await tryVerifyOnChainUsdcTransaction({
      txHash: cleanHash,
      treasuryAddress,
      expectedAmountUsd: amountUsd,
    });

    if (onChain.verified) {
      const activated = await activateUserSubscriptionPeriod({
        userId: params.userRow.id,
        packageSlug: params.targetPackageSlug,
        durationDays,
        paymentMethod: 'usdc',
        txOrSessionRef: cleanHash,
        amountUsd,
      });
      await db
        .update(subscriptionPayments)
        .set({
          paymentChannel: selectedRail.label,
          network: onChain.chain || selectedRail.network,
          senderWalletOrPayer: cleanSenderWallet,
          proofNote: cleanProofNote,
        })
        .where(eq(subscriptionPayments.txOrSessionRef, cleanHash));
      await markPendingUsdcUpgradeReviewed(params.userRow.id, cleanHash);

      return {
        ok: true,
        mode: 'usdc_verified',
        treasuryAddress,
        amountUsd,
        grantedUntil: activated.grantedUntil.toISOString(),
        message: `On-chain USDC settlement verified (${onChain.chain || 'EVM'} · $${
          onChain.paidUsd ?? amountUsd
        }). ${params.targetPackageSlug.toUpperCase()} active through ${activated.grantedUntil
          .toISOString()
          .slice(0, 10)}.`,
      };
    }
  }

  const storedMethod = selectedRail.id === 'usdc_evm' ? 'usdc' : 'crypto_manual';
  await db.insert(subscriptionPayments).values({
    userId: params.userRow.id,
    packageSlug: params.targetPackageSlug,
    billingCycle: params.billingCycle,
    paymentMethod: storedMethod,
    paymentChannel: selectedRail.label,
    network: selectedRail.network,
    senderWalletOrPayer: cleanSenderWallet,
    proofNote: cleanProofNote,
    amountUsd,
    txOrSessionRef: cleanHash,
    status: 'pending',
  });

  await db.insert(upgradeRequests).values({
    userId: params.userRow.id,
    requestedPackageSlug: params.targetPackageSlug,
    note: `CRYPTO (${selectedRail.label}) · ${params.billingCycle.toUpperCase()} $${amountUsd.toFixed(2)} · Tx: ${cleanHash}${cleanSenderWallet ? ` · From: ${cleanSenderWallet}` : ''}`,
    status: 'pending',
  });

  return {
    ok: true,
    mode: 'pending_review',
    treasuryAddress,
    amountUsd,
    message: `${selectedRail.label} transaction (${cleanHash.slice(0, 14)}...) logged as Pending verification. Admin will confirm on treasury and activate your account.`,
  };
}

export async function listSupportMemberDiagnostics() {
  const [userRows, reqRows, noteRows, paymentRows] = await Promise.all([
    db.select().from(users).orderBy(desc(users.lastActiveAt)).limit(150),
    db.select().from(upgradeRequests).orderBy(desc(upgradeRequests.createdAt)).limit(50),
    db.select().from(supportNotes).orderBy(desc(supportNotes.updatedAt)).limit(100),
    db.select().from(subscriptionPayments).orderBy(desc(subscriptionPayments.createdAt)).limit(50),
  ]);
  return {
    members: userRows.map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      role: normalizeUserRole(u.role, u.email),
      packageSlug: u.packageSlug,
      isSuspended: u.isSuspended,
      subscriptionExpiresAt: u.subscriptionExpiresAt ? u.subscriptionExpiresAt.toISOString() : null,
      referralBonusDays: u.referralBonusDays,
      lastActiveAt: u.lastActiveAt.toISOString(),
      createdAt: u.createdAt.toISOString(),
    })),
    upgradeRequests: reqRows.map((r) => ({
      id: r.id,
      userId: r.userId,
      requestedPackageSlug: r.requestedPackageSlug,
      note: r.note,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    })),
    supportNotes: noteRows.map((n) => ({
      id: n.id,
      targetUserId: n.targetUserId,
      authorUserId: n.authorUserId,
      authorEmail: n.authorEmail,
      category: n.category,
      status: n.status,
      note: n.note,
      createdAt: n.createdAt.toISOString(),
      updatedAt: n.updatedAt.toISOString(),
    })),
    recentPayments: paymentRows.map((p) => ({
      id: p.id,
      userId: p.userId,
      packageSlug: p.packageSlug,
      billingCycle: p.billingCycle,
      paymentMethod: p.paymentMethod,
      amountUsd: p.amountUsd,
      txOrSessionRef: p.txOrSessionRef,
      status: p.status,
      grantedUntil: p.grantedUntil ? p.grantedUntil.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}

export async function createSupportNoteRecord(params: {
  targetUserId: number;
  authorUserId: number;
  authorEmail: string;
  category: 'billing' | 'access' | 'technical' | 'general';
  note: string;
}) {
  const [targetUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, params.targetUserId))
    .limit(1);
  if (!targetUser) return null;

  const [created] = await db
    .insert(supportNotes)
    .values({
      targetUserId: params.targetUserId,
      authorUserId: params.authorUserId,
      authorEmail: params.authorEmail,
      category: params.category,
      status: 'open',
      note: params.note.trim().slice(0, 600),
    })
    .returning();

  return {
    id: created.id,
    targetUserId: created.targetUserId,
    authorUserId: created.authorUserId,
    authorEmail: created.authorEmail,
    category: created.category,
    status: created.status,
    note: created.note,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function updateSupportNoteStatusRecord(
  noteId: number,
  status: 'open' | 'resolved'
) {
  const [updated] = await db
    .update(supportNotes)
    .set({ status, updatedAt: new Date() })
    .where(eq(supportNotes.id, noteId))
    .returning();
  if (!updated) return null;
  return {
    id: updated.id,
    targetUserId: updated.targetUserId,
    authorUserId: updated.authorUserId,
    authorEmail: updated.authorEmail,
    category: updated.category,
    status: updated.status,
    note: updated.note,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}
