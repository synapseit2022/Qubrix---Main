import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { lazyWithRetry as lazy } from '../utils/lazyWithRetry.ts';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bot,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Cpu,
  Crown,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Home,
  KeyRound,
  Layers,
  Link2,
  Mail,
  Megaphone,
  MessageSquareShare,
  Palette,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Server,
  Shield,
  ShieldCheck,
  Sliders,
  Tag,
  Ticket,
  Trash2,
  Unlock,
  UserCheck,
  UserX,
  Users,
  Wallet,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { siteFetch, useSiteAccess } from '../context/SiteAccessContext.tsx';
const TeamPerformanceTab = lazy(() =>
  import('./admin/TeamPerformanceTab.tsx').then((m) => ({ default: m.TeamPerformanceTab }))
);
const SecurityCmsTab = lazy(() =>
  import('./admin/SecurityCmsTab.tsx').then((m) => ({ default: m.SecurityCmsTab }))
);
const GovernanceCommandTab = lazy(() =>
  import('./admin/GovernanceCommandTab.tsx').then((m) => ({ default: m.GovernanceCommandTab }))
);
const RbacAccessTab = lazy(() =>
  import('./admin/RbacAccessTab.tsx').then((m) => ({ default: m.RbacAccessTab }))
);
const ProjectUpgradeTab = lazy(() =>
  import('./admin/ProjectUpgradeTab.tsx').then((m) => ({ default: m.ProjectUpgradeTab }))
);
const ApiIntegrationsTab = lazy(() =>
  import('./admin/ApiIntegrationsTab.tsx').then((m) => ({ default: m.ApiIntegrationsTab }))
);
const PaymentGatewaysTab = lazy(() =>
  import('./admin/PaymentGatewaysTab.tsx').then((m) => ({ default: m.PaymentGatewaysTab }))
);
const GlobalRiskControlsPanel = lazy(() =>
  import('./admin/GlobalRiskControlsPanel.tsx').then((m) => ({ default: m.GlobalRiskControlsPanel }))
);
const JobsCareersTab = lazy(() =>
  import('./admin/JobsCareersTab.tsx').then((m) => ({ default: m.JobsCareersTab }))
);
const TelegramControlCenter = lazy(() =>
  import('./admin/TelegramControlCenter.tsx').then((m) => ({
    default: m.TelegramControlCenter,
  }))
);
const MailMarketingHub = lazy(() =>
  import('./admin/MailMarketingHub.tsx').then((m) => ({
    default: m.MailMarketingHub,
  }))
);
const BrandingManagementView = lazy(() =>
  import('./admin/BrandingManagementView.tsx').then((m) => ({
    default: m.BrandingManagementView,
  }))
);
const WebsiteHealthView = lazy(() =>
  import('./admin/WebsiteHealthView.tsx').then((m) => ({
    default: m.WebsiteHealthView,
  }))
);

const AdminTabFallback: React.FC = () => (
  <div className="p-8 rounded-xl qb-panel flex items-center justify-center gap-3 text-xs text-slate-400">
    <RefreshCw className="w-4 h-4 animate-spin text-sky-400" />
    <span>Loading administration module...</span>
  </div>
);
import {
  AdminAiUsageRecordDto,
  AdminAnalyticsDto,
  AdminAuditLogDto,
  AdminPaymentSummaryDto,
  AdminSystemTelemetryDto,
  AdminUserRecord,
  BannerSeverity,
  CANONICAL_FEATURES,
  CORE_PACKAGE_SLUGS,
  ConfiguredPaymentLinkDto,
  CouponCodeDto,
  EmailCampaignDto,
  FeatureControlDto,
  FeatureKey,
  InviteLinkDto,
  MailAudienceFilter,
  OverrideMode,
  PackageSlug,
  PlatformSettingsDto,
  SmtpSecurityMode,
  SmtpSettingsDto,
  SubscriptionPackageDto,
  UpgradeRequestDto,
  UserRole,
} from '../types/access.ts';
import { formatTimestamp } from '../utils/format.ts';
import type { TelegramSubTab } from '../types/telegram.ts';

export type AdminSubTab =
  | 'global'
  | 'packages'
  | 'gateways'
  | 'users'
  | 'coupons'
  | 'invites'
  | 'mail'
  | 'analytics'
  | 'team'
  | 'governance'
  | 'rbac'
  | 'security'
  | 'system'
  | 'jobs'
  | 'upgrades'
  | 'integrations'
  | 'branding'
  | 'health'
  | TelegramSubTab;

export interface AdminControlViewProps {
  activeSubTab?: AdminSubTab;
  onChangeSubTab?: (next: AdminSubTab) => void;
  hideSubNav?: boolean;
  onOpenSupportDesk?: () => void;
  onOpenFeatureSwitchboard?: () => void;
  onOpenBillingDesk?: () => void;
  initialCustomMailSelection?: { userIds: number[]; nonce: number } | null;
  canGoBack?: boolean;
  previousPageLabel?: string | null;
  onGoBack?: () => void;
  canGoForward?: boolean;
  nextPageLabel?: string | null;
  onGoForward?: () => void;
  onReturnToOverview?: () => void;
}

interface AdminOverviewData {
  features: FeatureControlDto[];
  packages: SubscriptionPackageDto[];
  users: AdminUserRecord[];
  invites: InviteLinkDto[];
  coupons: CouponCodeDto[];
  upgradeRequests: UpgradeRequestDto[];
  platformSettings: PlatformSettingsDto;
  systemTelemetry: AdminSystemTelemetryDto;
  recentAiUsage: AdminAiUsageRecordDto[];
  auditLogs: AdminAuditLogDto[];
  analytics?: AdminAnalyticsDto;
  paymentSummary?: AdminPaymentSummaryDto;
}

function computeEffectiveUserFeatureAccess(
  user: AdminUserRecord,
  feat: FeatureControlDto | undefined,
  packagesBySlug: Record<string, SubscriptionPackageDto>
): { allowed: boolean; reason: string } {
  if (user.isSuspended) {
    return { allowed: false, reason: 'Suspended' };
  }
  if (user.role === 'admin') {
    return { allowed: true, reason: 'Admin' };
  }
  const mode = feat?.globalMode ?? 'package_controlled';
  if (mode === 'global_off') {
    return { allowed: false, reason: 'Global OFF' };
  }
  const override = feat ? user.overrides?.[feat.key] : undefined;
  if (override === 'deny') {
    return { allowed: false, reason: 'Override OFF' };
  }
  if (override === 'allow') {
    return { allowed: true, reason: 'Override ON' };
  }
  if (user.role === 'apptester') {
    return { allowed: true, reason: 'AppTester' };
  }
  if (mode === 'everyone_on') {
    return { allowed: true, reason: 'Everyone ON' };
  }
  const pkgAllowed = Boolean(feat && packagesBySlug[user.packageSlug]?.features?.[feat.key]);
  return {
    allowed: pkgAllowed,
    reason: pkgAllowed ? `${user.packageSlug.toUpperCase()} Plan` : 'Locked by Plan',
  };
}

function getCouponValidity(cpn: CouponCodeDto): {
  key: 'valid' | 'paused' | 'expired' | 'exhausted';
  label: string;
  isValid: boolean;
} {
  const isExpired = Boolean(cpn.expiresAt && new Date(cpn.expiresAt).getTime() <= Date.now());
  const isExhausted = cpn.usedCount >= cpn.maxUses;
  if (!cpn.isActive) {
    return { key: 'paused', label: 'Paused', isValid: false };
  }
  if (isExpired) {
    return { key: 'expired', label: 'Expired', isValid: false };
  }
  if (isExhausted) {
    return { key: 'exhausted', label: 'Limit Reached', isValid: false };
  }
  return { key: 'valid', label: 'Valid', isValid: true };
}

export const AdminControlView: React.FC<AdminControlViewProps> = ({
  activeSubTab,
  onChangeSubTab,
  hideSubNav = false,
  onOpenSupportDesk,
  onOpenFeatureSwitchboard,
  onOpenBillingDesk,
  initialCustomMailSelection,
  canGoBack,
  previousPageLabel,
  onGoBack,
  canGoForward,
  nextPageLabel,
  onGoForward,
  onReturnToOverview,
}) => {
  const { user: currentAdminUser, getToken } = useAuth();
  const { refreshAccess } = useAccessControl();
  const { applyPersonalToken } = useSiteAccess();

  const [internalSubTab, setInternalSubTab] = useState<AdminSubTab>('global');
  const subTab = activeSubTab ?? internalSubTab;
  const setSubTab = useCallback(
    (next: AdminSubTab) => {
      setInternalSubTab(next);
      onChangeSubTab?.(next);
    },
    [onChangeSubTab]
  );
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [systemActionBusy, setSystemActionBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pendingSummary, setPendingSummary] = useState<{
    pendingPayments: number;
    pendingUpgrades: number;
    pendingAiApprovals: number;
    pendingModelChanges: number;
    pendingGovernance: number;
    pendingPayouts: number;
    openSupportTickets: number;
    totalActionable: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getToken();
        if (!token) return;
        const res = await siteFetch('/api/admin/pending-summary', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const json = await res.json();
        if (active && json?.summary) setPendingSummary(json.summary);
      } catch {
        // non-blocking
      }
    })();
    return () => {
      active = false;
    };
  }, [getToken, data]);

  // Tab 1: Global feature search & category filter
  const [featureQuery, setFeatureQuery] = useState('');
  const [featureCategory, setFeatureCategory] = useState<string>('all');

  // Tab 2: Package local edits draft, dirty tracker & custom package creator
  const [pkgDrafts, setPkgDrafts] = useState<Record<string, SubscriptionPackageDto>>({});
  const [dirtyPackages, setDirtyPackages] = useState<Record<string, boolean>>({});
  const [createPkgOpen, setCreatePkgOpen] = useState(false);
  const [confirmDeletePkgSlug, setConfirmDeletePkgSlug] = useState<string | null>(null);
  const [newPkgForm, setNewPkgForm] = useState<{
    name: string;
    slug: string;
    slugEdited: boolean;
    priceLabel: string;
    annualPriceLabel: string;
    dailyAiLimit: number;
    targetAudience: string;
    tagline: string;
    cloneFromSlug: string;
    isActive: boolean;
  }>({
    name: '',
    slug: '',
    slugEdited: false,
    priceLabel: '$29/mo',
    annualPriceLabel: '$290/yr',
    dailyAiLimit: 15,
    targetAudience: 'Active traders & subscribers',
    tagline: '',
    cloneFromSlug: 'pro',
    isActive: true,
  });

  const parsePriceNumber = (raw?: string | null): number => {
    const match = String(raw || '').replace(/,/g, '').match(/\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : 0;
  };

  const formatPricingSummary = (priceLabel: string, annualPriceLabel?: string) => {
    const monthly = parsePriceNumber(priceLabel);
    const customAnnual = parsePriceNumber(annualPriceLabel);
    if (monthly <= 0 && customAnnual <= 0) {
      return 'Free tier · $0/mo · $0/yr';
    }
    const effectiveAnnual = customAnnual > 0 ? customAnnual : monthly * 10;
    const baseline = monthly > 0 ? monthly * 12 : effectiveAnnual;
    const savingsPct = baseline > 0 ? Math.max(0, Math.round(((baseline - effectiveAnnual) / baseline) * 100)) : 0;
    const modeLabel = customAnnual > 0 ? 'custom annual' : 'auto 10× monthly';
    return `$${monthly.toLocaleString()}/mo · $${effectiveAnnual.toLocaleString()}/yr (${modeLabel}${savingsPct > 0 ? ` · save ${savingsPct}%` : ''})`;
  };

  // Tab 3: Users search/filter, bulk selection & overrides inspector
  const [userQuery, setUserQuery] = useState('');
  const [pkgFilter, setPkgFilter] = useState<'all' | PackageSlug>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'apptesters' | 'support' | 'suspended' | 'admins'>('all');
  const [overrideTargetUser, setOverrideTargetUser] = useState<AdminUserRecord | null>(null);
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [bulkTierSlug, setBulkTierSlug] = useState<PackageSlug>('pro');
  const [confirmResetPwUserId, setConfirmResetPwUserId] = useState<number | null>(null);
  const [updatingUserId, setUpdatingUserId] = useState<number | null>(null);
  const [recentlySyncedUserId, setRecentlySyncedUserId] = useState<number | null>(null);
  const [pwEditTargetUser, setPwEditTargetUser] = useState<AdminUserRecord | null>(null);
  const [pwEditValue, setPwEditValue] = useState('');
  const [showPwEditValue, setShowPwEditValue] = useState(false);
  const [bulkSecurityOpen, setBulkSecurityOpen] = useState(false);
  const [bulkSecurityScope, setBulkSecurityScope] = useState<
    'pending' | 'all_non_admin' | 'all_users' | 'selected'
  >('pending');
  const [bulkSecurityPw, setBulkSecurityPw] = useState('');
  const [showBulkSecurityPw, setShowBulkSecurityPw] = useState(false);
  const [auditQuery, setAuditQuery] = useState('');

  // Tab 4: Dedicated Coupon Code Management sub-panel
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [couponType, setCouponType] = useState<'discount' | 'access'>('discount');
  const [couponDiscountPct, setCouponDiscountPct] = useState<number>(25);
  const [couponAppliesTo, setCouponAppliesTo] = useState<'all' | 'pro' | 'vip'>('all');
  const [couponLabel, setCouponLabel] = useState('25% Off Launch Discount');
  const [couponPackage, setCouponPackage] = useState<PackageSlug>('pro');
  const [couponMaxUses, setCouponMaxUses] = useState(50);
  const [couponExpiryMode, setCouponExpiryMode] = useState<
    '7d' | '30d' | '90d' | 'custom_date' | 'never'
  >('30d');
  const [couponExpiryDate, setCouponExpiryDate] = useState(() =>
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [couponQuery, setCouponQuery] = useState('');
  const [couponTierFilter, setCouponTierFilter] = useState<'all' | PackageSlug>('all');
  const [couponValidityFilter, setCouponValidityFilter] = useState<
    'all' | 'valid' | 'paused' | 'inactive_issue'
  >('all');
  const [editingCouponId, setEditingCouponId] = useState<number | null>(null);
  const [editCouponMaxUses, setEditCouponMaxUses] = useState<number>(50);
  const [editCouponExpiryDate, setEditCouponExpiryDate] = useState<string>('');
  const [editCouponDiscountPct, setEditCouponDiscountPct] = useState<number>(25);

  // Tab 5: Invite creator & upgrade requests filter
  const [inviteLabel, setInviteLabel] = useState('VIP Trader Invite');
  const [invitePackage, setInvitePackage] = useState<PackageSlug>('pro');
  const [inviteMaxUses, setInviteMaxUses] = useState(25);
  const [inviteExpiryDays, setInviteExpiryDays] = useState(30);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [requestsFilter, setRequestsFilter] = useState<'pending' | 'all'>('pending');

  // Tab 6: SMTP & Member Mailing System
  const [smtpDraft, setSmtpDraft] = useState<SmtpSettingsDto | null>(null);
  const [smtpPasswordInput, setSmtpPasswordInput] = useState('');
  const [showSmtpPassword, setShowSmtpPassword] = useState(false);
  const [smtpTestEmail, setSmtpTestEmail] = useState('');
  const [smtpBusy, setSmtpBusy] = useState<
    'save' | 'verify' | 'send_test' | 'send_campaign' | 'send_direct' | 'send_digest' | null
  >(null);
  const [mailComposerMode, setMailComposerMode] = useState<'direct' | 'members'>('direct');
  const [directRecipientEmails, setDirectRecipientEmails] = useState('');
  const [directRecipientName, setDirectRecipientName] = useState('');
  const [directReplyTo, setDirectReplyTo] = useState('');
  const [mailCampaigns, setMailCampaigns] = useState<EmailCampaignDto[]>([]);
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');
  const [mailAudience, setMailAudience] = useState<MailAudienceFilter>('all');
  const [customMailUserIds, setCustomMailUserIds] = useState<number[]>([]);
  const [mailRespectOptOut, setMailRespectOptOut] = useState(true);
  const [mailPreviewOpen, setMailPreviewOpen] = useState(false);
  const [expandedCampaignId, setExpandedCampaignId] = useState<number | null>(null);

  useEffect(() => {
    if (initialCustomMailSelection && initialCustomMailSelection.userIds.length > 0) {
      setMailComposerMode('members');
      setMailAudience('custom');
      setCustomMailUserIds(initialCustomMailSelection.userIds);
      setSubTab('mail');
    }
  }, [initialCustomMailSelection, setSubTab]);

  // Tab 7: Analytics refresh state
  const [analyticsData, setAnalyticsData] = useState<AdminAnalyticsDto | null>(null);

  // Tab 8: Website Settings, Announcement Banner & Payment Links drafts
  const [platformDraft, setPlatformDraft] = useState<PlatformSettingsDto>({
    bannerEnabled: false,
    bannerTitle: '',
    bannerMessage: '',
    bannerSeverity: 'info',
    allowNewRegistrations: true,
    requireInviteToJoin: false,
    maintenanceMode: false,
    defaultScanIntervalSec: 45,
    manualPaymentLinks: [],
    automaticPaymentLinks: [],
    paymentGateways: {
      switches: {
        cryptoEnabled: true,
        automaticLinksEnabled: true,
        manualEnabled: true,
        stripeEnabled: true,
        hideSamplePlaceholders: false,
      },
      rails: [],
    },
    autoLinkWebhookConfigured: false,
    updatedAt: new Date().toISOString(),
  });
  const [webhookInfo, setWebhookInfo] = useState<{ webhookUrl: string; webhookSecret: string } | null>(null);
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);
  const [copiedWebhookField, setCopiedWebhookField] = useState<'url' | 'secret' | null>(null);
  const [newAutoLink, setNewAutoLink] = useState({
    label: '',
    provider: 'Stripe / Auto Checkout',
    url: '',
    instructions: '',
  });
  const [newManualLink, setNewManualLink] = useState({
    label: '',
    provider: 'Manual Link / Bank',
    url: '',
    instructions: '',
  });

  const loadAdminOverview = useCallback(
    async (preserveDirtyPackages = false) => {
      setLoading(true);
      try {
        const token = await getToken();
        if (!token) throw new Error('Admin session token missing.');
        const res = await siteFetch('/api/admin/overview', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || `Failed to load admin overview (${res.status})`);
        const overview = json as AdminOverviewData;
        setData(overview);

        setPkgDrafts((prev) => {
          const next: Record<string, SubscriptionPackageDto> = {};
          for (const p of overview.packages) {
            next[p.slug] =
              preserveDirtyPackages && dirtyPackages[p.slug] && prev[p.slug] ? prev[p.slug] : p;
          }
          return next;
        });

        if (overview.platformSettings) {
          setPlatformDraft(overview.platformSettings);
        }
        if (overview.analytics) {
          setAnalyticsData(overview.analytics);
        }

        if (overrideTargetUser) {
          const refreshed = overview.users.find((u) => u.id === overrideTargetUser.id);
          if (refreshed) setOverrideTargetUser(refreshed);
        }
      } catch (err) {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Unable to load admin controls.',
        });
      } finally {
        setLoading(false);
      }
    },
    [getToken, overrideTargetUser, dirtyPackages]
  );

  const loadMailAndSmtp = useCallback(async () => {
    try {
      const token = await getToken();
      if (!token) return;
      const [smtpRes, campaignsRes] = await Promise.all([
        siteFetch('/api/admin/smtp', { headers: { Authorization: `Bearer ${token}` } }),
        siteFetch('/api/admin/mail/campaigns', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (smtpRes.ok) {
        const smtpJson = (await smtpRes.json()) as SmtpSettingsDto;
        setSmtpDraft(smtpJson);
      }
      if (campaignsRes.ok) {
        const campJson = (await campaignsRes.json()) as { campaigns?: EmailCampaignDto[] };
        if (Array.isArray(campJson.campaigns)) setMailCampaigns(campJson.campaigns);
      }
    } catch {
      // non-fatal mail settings preload failure
    }
  }, [getToken]);

  const loadWebhookInfo = useCallback(async () => {
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/admin/payment-links/webhook-info', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = (await res.json()) as { webhookUrl: string; webhookSecret: string };
        setWebhookInfo(json);
      }
    } catch {
      // ignore webhook info preload error
    }
  }, [getToken]);

  useEffect(() => {
    loadAdminOverview(false);
    loadMailAndSmtp();
  }, []);

  useEffect(() => {
    if (currentAdminUser?.email && !smtpTestEmail) {
      setSmtpTestEmail(currentAdminUser.email);
    }
  }, [currentAdminUser?.email, smtpTestEmail]);

  useEffect(() => {
    if (subTab === 'mail') {
      loadMailAndSmtp();
    }
    if (subTab === 'system' || subTab === 'gateways') {
      loadWebhookInfo();
    }
  }, [subTab, loadMailAndSmtp, loadWebhookInfo]);

  const authedJsonFetch = useCallback(
    async (url: string, method: string, body?: unknown) => {
      const token = await getToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await siteFetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Request failed (${res.status})`);
      }
      return json;
    },
    [getToken]
  );

  const handleResetMemberPersonalPassword = async (userId: number, email: string) => {
    setSaving(true);
    setFeedback(null);
    try {
      await authedJsonFetch(`/api/admin/users/${userId}/reset-personal-password`, 'POST');
      setConfirmResetPwUserId(null);
      await loadAdminOverview(true);
      setFeedback({
        type: 'ok',
        text: `Reset personal security password for ${email}. They must create a new personal password on next login.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Personal password reset failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUnlockMemberPersonalPassword = async (userId: number, email: string) => {
    setUpdatingUserId(userId);
    setFeedback(null);
    try {
      await authedJsonFetch(`/api/admin/users/${userId}/unlock-personal-password`, 'POST');
      setData((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) =>
                u.id === userId
                  ? { ...u, personalPasswordFailedAttempts: 0, personalPasswordLockedUntil: null }
                  : u
              ),
            }
          : prev
      );
      setRecentlySyncedUserId(userId);
      setTimeout(() => setRecentlySyncedUserId((curr) => (curr === userId ? null : curr)), 2200);
      setFeedback({
        type: 'ok',
        text: `Cleared security lockout attempts for ${email}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to clear lockout.',
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleAdminSetUserPersonalPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwEditTargetUser) return;
    const cleanPw = pwEditValue.trim();
    if (cleanPw.length < 8) {
      setFeedback({
        type: 'err',
        text: 'Personal security password must be at least 8 characters long.',
      });
      return;
    }
    const targetId = pwEditTargetUser.id;
    const targetEmail = pwEditTargetUser.email;
    setUpdatingUserId(targetId);
    setFeedback(null);
    try {
      const res = (await authedJsonFetch(`/api/admin/users/${targetId}/set-personal-password`, 'POST', {
        newPassword: cleanPw,
      })) as {
        personalPasswordUpdatedAt?: string;
        tokenIfSelf?: string;
      };
      if (res.tokenIfSelf) {
        applyPersonalToken(res.tokenIfSelf);
      }
      const nextUpdatedAt = res.personalPasswordUpdatedAt || new Date().toISOString();
      setData((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) =>
                u.id === targetId
                  ? {
                      ...u,
                      personalPasswordConfigured: true,
                      personalPasswordUpdatedAt: nextUpdatedAt,
                      personalPasswordFailedAttempts: 0,
                      personalPasswordLockedUntil: null,
                    }
                  : u
              ),
            }
          : prev
      );
      setPwEditValue('');
      setPwEditTargetUser(null);
      setRecentlySyncedUserId(targetId);
      setTimeout(() => setRecentlySyncedUserId((curr) => (curr === targetId ? null : curr)), 2200);
      void refreshAccess();
      setFeedback({
        type: 'ok',
        text: `Fixed & saved personal security password for ${targetEmail} (salted scrypt verified, prior sessions rotated).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save user personal security password.',
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleBulkFixUsersPasswords = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPw = bulkSecurityPw.trim();
    if (cleanPw.length < 8) {
      setFeedback({
        type: 'err',
        text: 'Security password must be at least 8 characters long.',
      });
      return;
    }
    if (bulkSecurityScope === 'selected' && selectedUserIds.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Select at least one member row first, or switch scope to Pending / All Users.',
      });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = (await authedJsonFetch('/api/admin/users/security/bulk-fix-passwords', 'POST', {
        scope: bulkSecurityScope,
        userIds: bulkSecurityScope === 'selected' ? selectedUserIds : undefined,
        newPassword: cleanPw,
      })) as {
        updatedCount?: number;
        updatedEmails?: string[];
        tokenIfSelf?: string;
      };
      if (res.tokenIfSelf) {
        applyPersonalToken(res.tokenIfSelf);
      }
      setBulkSecurityPw('');
      setBulkSecurityOpen(false);
      await Promise.all([loadAdminOverview(true), refreshAccess()]);
      setFeedback({
        type: 'ok',
        text: `Fixed & encrypted personal security passwords for ${res.updatedCount ?? 0} account(s). Each account received a unique salted scrypt hash.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Bulk password fix failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUnlockAllUsersPasswords = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = (await authedJsonFetch('/api/admin/users/security/unlock-all', 'POST')) as {
        unlockedCount?: number;
      };
      await loadAdminOverview(true);
      setFeedback({
        type: 'ok',
        text: `Cleared failed password lockouts across ${res.unlockedCount ?? 0} account(s).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to clear lockouts.',
      });
    } finally {
      setSaving(false);
    }
  };

  const updatePkgDraft = (
    slug: PackageSlug,
    updater: (curr: SubscriptionPackageDto) => SubscriptionPackageDto
  ) => {
    setPkgDrafts((prev) => ({
      ...prev,
      [slug]: updater(prev[slug]),
    }));
    setDirtyPackages((prev) => ({ ...prev, [slug]: true }));
  };

  const handleSavePackage = async (slug: PackageSlug) => {
    const draft = pkgDrafts[slug];
    if (!draft) return;
    setSaving(true);
    setFeedback(null);
    try {
      await authedJsonFetch(`/api/admin/packages/${slug}`, 'PUT', {
        name: draft.name,
        tagline: draft.tagline,
        targetAudience: draft.targetAudience,
        priceLabel: draft.priceLabel,
        annualPriceLabel: draft.annualPriceLabel || '',
        dailyAiLimit: Number(draft.dailyAiLimit),
        isActive: draft.isActive,
        features: draft.features,
      });
      setDirtyPackages((prev) => ({ ...prev, [slug]: false }));
      await Promise.all([loadAdminOverview(true), refreshAccess()]);
      setFeedback({ type: 'ok', text: `Saved ${draft.name} package settings & feature matrix.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const orderedPackageSlugs = useMemo<PackageSlug[]>(() => {
    const list = Object.values(pkgDrafts);
    if (list.length === 0 && data?.packages?.length) {
      return [...data.packages].sort((a, b) => a.sortOrder - b.sortOrder).map((p) => p.slug);
    }
    if (list.length === 0) return ['free', 'pro', 'vip'];
    return [...list].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).map((p) => p.slug);
  }, [pkgDrafts, data?.packages]);

  const toPkgSlugDraft = (raw: string) =>
    raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^[^a-z]+/, '')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);

  const openCreatePackageModal = (cloneFrom?: SubscriptionPackageDto) => {
    if (cloneFrom) {
      const nextName = `${cloneFrom.name} Plus`;
      setNewPkgForm({
        name: nextName,
        slug: toPkgSlugDraft(nextName),
        slugEdited: false,
        priceLabel: cloneFrom.priceLabel,
        annualPriceLabel: cloneFrom.annualPriceLabel || '',
        dailyAiLimit: cloneFrom.dailyAiLimit,
        targetAudience: cloneFrom.targetAudience,
        tagline: cloneFrom.tagline,
        cloneFromSlug: cloneFrom.slug,
        isActive: true,
      });
    } else {
      setNewPkgForm({
        name: '',
        slug: '',
        slugEdited: false,
        priceLabel: '$29/mo',
        annualPriceLabel: '$290/yr',
        dailyAiLimit: 15,
        targetAudience: 'Active traders & subscribers',
        tagline: '',
        cloneFromSlug: orderedPackageSlugs.includes('pro') ? 'pro' : orderedPackageSlugs[0] || '',
        isActive: true,
      });
    }
    setCreatePkgOpen(true);
  };

  const applyPackagePreset = (preset: {
    name: string;
    slug: string;
    priceLabel: string;
    annualPriceLabel: string;
    dailyAiLimit: number;
    targetAudience: string;
    tagline: string;
    cloneFromSlug: string;
  }) => {
    setNewPkgForm({
      ...preset,
      slugEdited: true,
      isActive: true,
    });
  };

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPkgForm.name.trim()) {
      setFeedback({ type: 'err', text: 'Please enter a display name for the new package.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const created = (await authedJsonFetch('/api/admin/packages', 'POST', {
        name: newPkgForm.name.trim(),
        slug: (newPkgForm.slug || toPkgSlugDraft(newPkgForm.name)).trim(),
        priceLabel: newPkgForm.priceLabel.trim() || '$0/mo',
        annualPriceLabel: newPkgForm.annualPriceLabel.trim(),
        dailyAiLimit: Math.max(0, Math.min(10000, Number(newPkgForm.dailyAiLimit) || 0)),
        targetAudience: newPkgForm.targetAudience.trim() || 'Active traders & subscribers',
        tagline: newPkgForm.tagline.trim() || `Custom ${newPkgForm.name.trim()} tier`,
        cloneFromSlug: newPkgForm.cloneFromSlug || undefined,
        isActive: newPkgForm.isActive,
      })) as SubscriptionPackageDto;
      setCreatePkgOpen(false);
      await Promise.all([loadAdminOverview(true), refreshAccess()]);
      setFeedback({
        type: 'ok',
        text: `Created package "${created.name}" (${created.priceLabel}${created.annualPriceLabel ? ` · ${created.annualPriceLabel}` : ''}). You can now fine-tune its features in the matrix below.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to create package.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePackage = async (slug: string) => {
    setSaving(true);
    setFeedback(null);
    try {
      await authedJsonFetch(`/api/admin/packages/${encodeURIComponent(slug)}`, 'DELETE');
      setConfirmDeletePkgSlug(null);
      setDirtyPackages((prev) => {
        const next = { ...prev };
        delete next[slug];
        return next;
      });
      await Promise.all([loadAdminOverview(true), refreshAccess()]);
      setFeedback({ type: 'ok', text: `Deleted custom package "${slug}".` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAllPackages = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      for (const slug of orderedPackageSlugs) {
        const draft = pkgDrafts[slug];
        if (!draft) continue;
        await authedJsonFetch(`/api/admin/packages/${encodeURIComponent(slug)}`, 'PUT', {
          name: draft.name,
          tagline: draft.tagline,
          targetAudience: draft.targetAudience,
          priceLabel: draft.priceLabel,
          annualPriceLabel: draft.annualPriceLabel || '',
          dailyAiLimit: Number(draft.dailyAiLimit),
          isActive: draft.isActive,
          features: draft.features,
        });
      }
      setDirtyPackages({});
      await Promise.all([loadAdminOverview(false), refreshAccess()]);
      setFeedback({
        type: 'ok',
        text: `Saved all ${orderedPackageSlugs.length} package configurations.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Bulk save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleColumnBulkFeature = (slug: PackageSlug, enabled: boolean) => {
    updatePkgDraft(slug, (curr) => {
      const updatedFeatures = { ...curr.features };
      for (const f of CANONICAL_FEATURES) {
        updatedFeatures[f.key] = enabled;
      }
      return { ...curr, features: updatedFeatures };
    });
  };

  const handleUpdateUser = async (
    userId: number,
    patch: { role?: UserRole; packageSlug?: PackageSlug; isSuspended?: boolean; extendDays?: number }
  ) => {
    const previousUser = data?.users.find((u) => u.id === userId);
    if (!previousUser) return;

    // Real-time optimistic update for instantaneous UI feedback
    const optimisticPatch: Partial<AdminUserRecord> = {
      ...(patch.role !== undefined ? { role: patch.role } : {}),
      ...(patch.role === 'admin'
        ? { packageSlug: 'vip' }
        : patch.packageSlug !== undefined
        ? { packageSlug: patch.packageSlug }
        : {}),
      ...(patch.isSuspended !== undefined ? { isSuspended: patch.isSuspended } : {}),
    };

    setData((prev) =>
      prev
        ? {
            ...prev,
            users: prev.users.map((u) => (u.id === userId ? { ...u, ...optimisticPatch } : u)),
          }
        : prev
    );
    setOverrideTargetUser((prev) =>
      prev && prev.id === userId ? { ...prev, ...optimisticPatch } : prev
    );

    setUpdatingUserId(userId);
    setFeedback(null);
    try {
      const updatedDto = (await authedJsonFetch(`/api/admin/users/${userId}`, 'PATCH', patch)) as {
        role?: UserRole;
        packageSlug?: PackageSlug;
        isSuspended?: boolean;
        subscriptionExpiresAt?: string | null;
        personalPasswordConfigured?: boolean;
        personalPasswordUpdatedAt?: string | null;
        personalPasswordLockedUntil?: string | null;
        enabledFeatureCount?: number;
      };

      const confirmedPatch: Partial<AdminUserRecord> = {
        ...(updatedDto.role ? { role: updatedDto.role } : {}),
        ...(updatedDto.packageSlug ? { packageSlug: updatedDto.packageSlug } : {}),
        ...(typeof updatedDto.isSuspended === 'boolean'
          ? { isSuspended: updatedDto.isSuspended }
          : {}),
        ...(updatedDto.subscriptionExpiresAt !== undefined
          ? { subscriptionExpiresAt: updatedDto.subscriptionExpiresAt }
          : {}),
        ...(typeof updatedDto.personalPasswordConfigured === 'boolean'
          ? { personalPasswordConfigured: updatedDto.personalPasswordConfigured }
          : {}),
        ...(updatedDto.personalPasswordUpdatedAt !== undefined
          ? { personalPasswordUpdatedAt: updatedDto.personalPasswordUpdatedAt }
          : {}),
        ...(updatedDto.personalPasswordLockedUntil !== undefined
          ? { personalPasswordLockedUntil: updatedDto.personalPasswordLockedUntil }
          : {}),
      };

      setData((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) => (u.id === userId ? { ...u, ...confirmedPatch } : u)),
            }
          : prev
      );
      setOverrideTargetUser((prev) =>
        prev && prev.id === userId ? { ...prev, ...confirmedPatch } : prev
      );
      setRecentlySyncedUserId(userId);
      setTimeout(() => setRecentlySyncedUserId((curr) => (curr === userId ? null : curr)), 2200);
      void refreshAccess();

      const syncedRole = (updatedDto.role || patch.role || previousUser.role).toUpperCase();
      const featSuffix =
        typeof updatedDto.enabledFeatureCount === 'number'
          ? ` (${updatedDto.enabledFeatureCount} modules synced)`
          : '';
      if (patch.role) {
        const roleDetail =
          patch.role === 'admin'
            ? `Full Admin Control Center & VIP permissions active${featSuffix}.`
            : patch.role === 'support'
            ? `Support Desk ticket queues & member diagnostics active${featSuffix}.`
            : patch.role === 'apptester'
            ? `QA AppTester access across terminal modules active${featSuffix}.`
            : `Standard Member permissions synchronized${featSuffix}.`;
        setFeedback({
          type: 'ok',
          text: `${previousUser.email} switched to ${syncedRole} — ${roleDetail}`,
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `Updated ${previousUser.email} (${syncedRole} · ${(updatedDto.packageSlug || previousUser.packageSlug).toUpperCase()})${featSuffix}.`,
        });
      }
    } catch (err) {
      // Revert optimistic UI state on server error
      setData((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) => (u.id === userId ? previousUser : u)),
            }
          : prev
      );
      setOverrideTargetUser((prev) =>
        prev && prev.id === userId ? previousUser : prev
      );
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleUserOverride = async (
    userId: number,
    action: 'set' | 'grant_all' | 'reset',
    overrides?: Partial<Record<FeatureKey, OverrideMode>>
  ) => {
    setSaving(true);
    setFeedback(null);
    try {
      await authedJsonFetch(`/api/admin/users/${userId}/overrides`, 'PUT', {
        action,
        overrides,
      });
      await Promise.all([loadAdminOverview(true), refreshAccess()]);
      setFeedback({ type: 'ok', text: 'Updated per-user feature overrides.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Override update failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await authedJsonFetch('/api/admin/invites', 'POST', {
        label: inviteLabel,
        assignedPackageSlug: invitePackage,
        maxUses: inviteMaxUses,
        expiresInDays: inviteExpiryDays > 0 ? inviteExpiryDays : null,
      });
      await loadAdminOverview(true);
      setFeedback({ type: 'ok', text: 'Created new shareable Firebase invite link.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Invite failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleInvite = async (inviteId: number, isActive: boolean) => {
    setSaving(true);
    try {
      await authedJsonFetch(`/api/admin/invites/${inviteId}`, 'PATCH', { isActive });
      await loadAdminOverview(true);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Invite toggle failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteInvite = async (inviteId: number, label: string) => {
    setSaving(true);
    setFeedback(null);
    try {
      await authedJsonFetch(`/api/admin/invites/${inviteId}`, 'DELETE');
      await loadAdminOverview(true);
      setFeedback({ type: 'ok', text: `Deleted invite link "${label}".` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (couponExpiryMode === 'custom_date' && !couponExpiryDate) {
      setFeedback({ type: 'err', text: 'Select an expiration date or choose another expiry option.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const expiresInDays =
        couponExpiryMode === '7d'
          ? 7
          : couponExpiryMode === '30d'
          ? 30
          : couponExpiryMode === '90d'
          ? 90
          : null;
      const clampedPct = Math.max(1, Math.min(100, Math.round(Number(couponDiscountPct) || 25)));
      const created = (await authedJsonFetch('/api/admin/coupons', 'POST', {
        code: couponCodeInput.trim() ? couponCodeInput.trim().toUpperCase() : undefined,
        label:
          couponLabel.trim() ||
          (couponType === 'discount'
            ? `${clampedPct}% Off ${couponAppliesTo === 'all' ? 'All Plans' : couponAppliesTo.toUpperCase()}`
            : 'Tier Access Coupon'),
        couponType,
        discountPct: couponType === 'discount' ? clampedPct : 0,
        appliesToPackage: couponType === 'discount' ? couponAppliesTo : 'all',
        targetPackageSlug: couponType === 'discount' && couponAppliesTo !== 'all' ? couponAppliesTo : couponPackage,
        maxUses: couponMaxUses,
        expiresInDays,
        expiresAt: couponExpiryMode === 'custom_date' ? couponExpiryDate : undefined,
      })) as CouponCodeDto;
      setCouponCodeInput('');
      await loadAdminOverview(true);
      setFeedback({
        type: 'ok',
        text:
          created.couponType === 'discount'
            ? `Created discount coupon ${created.code} (${created.discountPct}% off · max ${created.maxUses} uses).`
            : `Created access coupon ${created.code} (${created.targetPackageSlug.toUpperCase()} tier · max ${created.maxUses} uses).`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Coupon creation failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCoupon = async (couponId: number, isActive: boolean) => {
    setSaving(true);
    setFeedback(null);
    try {
      await authedJsonFetch(`/api/admin/coupons/${couponId}`, 'PATCH', { isActive });
      await loadAdminOverview(true);
      setFeedback({
        type: 'ok',
        text: isActive ? 'Coupon code activated.' : 'Coupon code paused.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Coupon toggle failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleStartEditCoupon = (cpn: CouponCodeDto) => {
    setEditingCouponId(cpn.id);
    setEditCouponMaxUses(cpn.maxUses);
    setEditCouponExpiryDate(cpn.expiresAt ? cpn.expiresAt.slice(0, 10) : '');
    setEditCouponDiscountPct(cpn.discountPct || 25);
  };

  const handleSaveCouponEdits = async (couponId: number) => {
    const targetCpn = (data?.coupons || []).find((c) => c.id === couponId);
    setSaving(true);
    setFeedback(null);
    try {
      await authedJsonFetch(`/api/admin/coupons/${couponId}`, 'PATCH', {
        maxUses: Number(editCouponMaxUses) || 1,
        expiresAt: editCouponExpiryDate.trim() ? editCouponExpiryDate.trim() : null,
        ...(targetCpn?.couponType === 'discount'
          ? { discountPct: Math.max(1, Math.min(100, Math.round(Number(editCouponDiscountPct) || 25))) }
          : {}),
      });
      setEditingCouponId(null);
      await loadAdminOverview(true);
      setFeedback({ type: 'ok', text: 'Updated coupon settings.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Coupon update failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCoupon = async (couponId: number, code: string) => {
    setSaving(true);
    setFeedback(null);
    try {
      await authedJsonFetch(`/api/admin/coupons/${couponId}`, 'DELETE');
      if (editingCouponId === couponId) setEditingCouponId(null);
      await loadAdminOverview(true);
      setFeedback({ type: 'ok', text: `Deleted coupon code ${code}.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Coupon delete failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReviewUpgrade = async (reqId: number, decision: 'approved' | 'declined') => {
    setSaving(true);
    setFeedback(null);
    try {
      await authedJsonFetch(`/api/admin/upgrade-requests/${reqId}/review`, 'POST', { decision });
      await Promise.all([loadAdminOverview(true), refreshAccess()]);
      setFeedback({
        type: 'ok',
        text:
          decision === 'approved'
            ? 'Upgrade request approved and member package upgraded.'
            : 'Upgrade request declined.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Review failed.' });
    } finally {
      setSaving(false);
    }
  };

  const isSafeHttpsLinkUrl = (raw: string): boolean => {
    try {
      const parsed = new URL(raw.trim());
      return (
        parsed.protocol === 'https:' ||
        (parsed.protocol === 'http:' &&
          (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))
      );
    } catch {
      return false;
    }
  };

  const handleSavePlatformSettings = async (patch?: Partial<PlatformSettingsDto>) => {
    const nextPayload = patch ? { ...platformDraft, ...patch } : platformDraft;
    if (patch) setPlatformDraft(nextPayload);
    setSaving(true);
    setFeedback(null);
    try {
      await authedJsonFetch('/api/admin/platform-settings', 'PUT', {
        bannerEnabled: nextPayload.bannerEnabled,
        bannerTitle: nextPayload.bannerTitle,
        bannerMessage: nextPayload.bannerMessage,
        bannerSeverity: nextPayload.bannerSeverity,
        allowNewRegistrations: nextPayload.allowNewRegistrations,
        requireInviteToJoin: nextPayload.requireInviteToJoin,
        maintenanceMode: nextPayload.maintenanceMode,
        defaultScanIntervalSec: Number(nextPayload.defaultScanIntervalSec),
        manualPaymentLinks: nextPayload.manualPaymentLinks || [],
        automaticPaymentLinks: nextPayload.automaticPaymentLinks || [],
        paymentGateways: nextPayload.paymentGateways,
      });
      await Promise.all([loadAdminOverview(true), refreshAccess()]);
      setFeedback({ type: 'ok', text: 'Website policy, global settings & payment gateways saved.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save platform settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRotateWebhookSecret = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = (await authedJsonFetch('/api/admin/payment-links/rotate-secret', 'POST')) as {
        webhookUrl: string;
        webhookSecret: string;
      };
      setWebhookInfo(res);
      setShowWebhookSecret(true);
      setFeedback({ type: 'ok', text: 'Rotated automatic payment link webhook secret.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to rotate webhook secret.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddPaymentLink = async (kind: 'automatic' | 'manual') => {
    const draft = kind === 'automatic' ? newAutoLink : newManualLink;
    if (!draft.label.trim() || !isSafeHttpsLinkUrl(draft.url)) {
      setFeedback({
        type: 'err',
        text: 'Enter a label and a valid https:// payment URL.',
      });
      return;
    }
    const newItem: ConfiguredPaymentLinkDto = {
      id: `${kind}_${Date.now().toString(36)}`,
      label: draft.label.trim().slice(0, 64),
      provider: draft.provider.trim().slice(0, 48) || (kind === 'automatic' ? 'Auto Gateway' : 'Manual Link'),
      url: draft.url.trim(),
      instructions: draft.instructions.trim().slice(0, 220),
      mode: kind,
      enabled: true,
      autoEmailLoginDetails: kind === 'automatic',
    };
    const nextPatch: Partial<PlatformSettingsDto> =
      kind === 'automatic'
        ? { automaticPaymentLinks: [...(platformDraft.automaticPaymentLinks || []), newItem] }
        : { manualPaymentLinks: [...(platformDraft.manualPaymentLinks || []), newItem] };

    if (kind === 'automatic') {
      setNewAutoLink({ label: '', provider: 'Stripe / Auto Checkout', url: '', instructions: '' });
    } else {
      setNewManualLink({ label: '', provider: 'Manual Link / Bank', url: '', instructions: '' });
    }
    await handleSavePlatformSettings(nextPatch);
  };

  const handleTogglePaymentLink = async (kind: 'automatic' | 'manual', id: string) => {
    const list =
      kind === 'automatic'
        ? platformDraft.automaticPaymentLinks || []
        : platformDraft.manualPaymentLinks || [];
    const nextList = list.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item));
    await handleSavePlatformSettings(
      kind === 'automatic'
        ? { automaticPaymentLinks: nextList }
        : { manualPaymentLinks: nextList }
    );
  };

  const handleDeletePaymentLink = async (kind: 'automatic' | 'manual', id: string) => {
    const list =
      kind === 'automatic'
        ? platformDraft.automaticPaymentLinks || []
        : platformDraft.manualPaymentLinks || [];
    const nextList = list.filter((item) => item.id !== id);
    await handleSavePlatformSettings(
      kind === 'automatic'
        ? { automaticPaymentLinks: nextList }
        : { manualPaymentLinks: nextList }
    );
  };

  const handleSystemAction = async (
    action: 'rescan_market' | 'grade_all' | 'snapshot_radar' | 'retrain_ml'
  ) => {
    setSystemActionBusy(action);
    setFeedback(null);
    try {
      const res = (await authedJsonFetch('/api/admin/system/action', 'POST', { action })) as {
        message?: string;
      };
      await loadAdminOverview(true);
      setFeedback({ type: 'ok', text: res.message || 'System action completed.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'System action failed.',
      });
    } finally {
      setSystemActionBusy(null);
    }
  };

  const handleBulkUsersAction = async (
    action: 'set_package' | 'suspend' | 'unsuspend' | 'set_apptester' | 'set_support' | 'set_member',
    packageSlug?: PackageSlug
  ) => {
    if (selectedUserIds.length === 0) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = (await authedJsonFetch('/api/admin/users/bulk', 'POST', {
        userIds: selectedUserIds,
        action,
        packageSlug,
      })) as { updatedCount?: number; skippedProtectedCount?: number };
      setSelectedUserIds([]);
      await Promise.all([loadAdminOverview(true), refreshAccess()]);
      setFeedback({
        type: 'ok',
        text: `Updated ${res.updatedCount ?? 0} member(s)${
          res.skippedProtectedCount ? ` (${res.skippedProtectedCount} protected admin account(s) skipped)` : ''
        }.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Bulk update failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleResetUserAiQuota = async (userId: number, email: string) => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = (await authedJsonFetch(`/api/admin/users/${userId}/reset-quota`, 'POST')) as {
        cleared?: number;
      };
      await loadAdminOverview(true);
      setFeedback({
        type: 'ok',
        text: `Reset 24H AI quota for ${email} (cleared ${res.cleared ?? 0} request log(s)).`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Quota reset failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleExportMembersCsv = (rows: AdminUserRecord[]) => {
    const csvEscape = (v: string | number | boolean) => `"${String(v).replace(/"/g, '""')}"`;
    const header = [
      'ID',
      'Email',
      'DisplayName',
      'Role',
      'Package',
      'Status',
      'EmailOptIn',
      'DailyAiUsed',
      'AlertsCount',
      'WatchlistsCount',
      'InvitedByCode',
      'LastActiveAt',
      'CreatedAt',
    ].join(',');
    const lines = rows.map((u) =>
      [
        u.id,
        csvEscape(u.email),
        csvEscape(u.displayName || ''),
        u.role,
        u.packageSlug,
        u.isSuspended ? 'suspended' : 'active',
        u.emailNotificationsEnabled !== false ? 'yes' : 'no',
        u.dailyAiUsed,
        u.alertsCount || 0,
        u.watchlistsCount || 0,
        csvEscape(u.invitedByCode || ''),
        u.lastActiveAt,
        u.createdAt,
      ].join(',')
    );
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `qubrix-members-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleOpenMailForMembers = (userIds: number[]) => {
    setMailAudience('custom');
    setCustomMailUserIds(userIds);
    setSubTab('mail');
  };

  const handleApplySmtpPreset = (preset: 'resend' | 'sendgrid' | 'mailgun' | 'ses' | 'gmail') => {
    setSmtpDraft((prev) => {
      const base: SmtpSettingsDto = prev || {
        enabled: true,
        host: '',
        port: 587,
        securityMode: 'starttls',
        username: '',
        hasPassword: false,
        envManaged: false,
        fromName: 'Qubrix Quantitative Terminal',
        fromEmail: '',
        replyTo: '',
        autoWelcomeEmail: false,
        autoUpgradeEmail: true,
        lastVerifiedAt: null,
        lastTestStatus: 'untested',
        lastTestError: '',
        updatedAt: new Date().toISOString(),
      };
      if (preset === 'resend') {
        return { ...base, host: 'smtp.resend.com', port: 465, securityMode: 'smtps', username: 'resend' };
      }
      if (preset === 'sendgrid') {
        return { ...base, host: 'smtp.sendgrid.net', port: 587, securityMode: 'starttls', username: 'apikey' };
      }
      if (preset === 'mailgun') {
        return { ...base, host: 'smtp.mailgun.org', port: 587, securityMode: 'starttls' };
      }
      if (preset === 'ses') {
        return { ...base, host: 'email-smtp.us-east-1.amazonaws.com', port: 587, securityMode: 'starttls' };
      }
      return { ...base, host: 'smtp.gmail.com', port: 465, securityMode: 'smtps' };
    });
  };

  const handleSaveSmtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!smtpDraft) return;
    setSmtpBusy('save');
    setFeedback(null);
    try {
      const updated = (await authedJsonFetch('/api/admin/smtp', 'PUT', {
        enabled: smtpDraft.enabled,
        host: smtpDraft.host,
        port: Number(smtpDraft.port),
        securityMode: smtpDraft.securityMode,
        username: smtpDraft.username,
        ...(smtpPasswordInput ? { password: smtpPasswordInput } : {}),
        fromName: smtpDraft.fromName,
        fromEmail: smtpDraft.fromEmail,
        replyTo: smtpDraft.replyTo,
        autoWelcomeEmail: smtpDraft.autoWelcomeEmail,
        autoUpgradeEmail: smtpDraft.autoUpgradeEmail,
      })) as SmtpSettingsDto;
      setSmtpDraft(updated);
      setSmtpPasswordInput('');
      setFeedback({ type: 'ok', text: 'SMTP settings saved & credentials encrypted.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'SMTP save failed.' });
    } finally {
      setSmtpBusy(null);
    }
  };

  const handleTestSmtp = async (sendEmail: boolean) => {
    setSmtpBusy(sendEmail ? 'send_test' : 'verify');
    setFeedback(null);
    try {
      const res = (await authedJsonFetch('/api/admin/smtp/test', 'POST', {
        testEmail: sendEmail ? smtpTestEmail.trim() : undefined,
      })) as { message?: string; settings?: SmtpSettingsDto };
      if (res.settings) setSmtpDraft(res.settings);
      setFeedback({ type: 'ok', text: res.message || 'SMTP connection verified.' });
    } catch (err) {
      await loadMailAndSmtp();
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'SMTP test failed.' });
    } finally {
      setSmtpBusy(null);
    }
  };

  const handleSendCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mailSubject.trim() || !mailBody.trim()) {
      setFeedback({ type: 'err', text: 'Enter both an email subject and message body.' });
      return;
    }
    setSmtpBusy('send_campaign');
    setFeedback(null);
    try {
      const res = (await authedJsonFetch('/api/admin/mail/send', 'POST', {
        subject: mailSubject.trim(),
        bodyText: mailBody.trim(),
        audienceFilter: mailAudience,
        customUserIds: mailAudience === 'custom' ? customMailUserIds : undefined,
        respectOptOut: mailRespectOptOut,
      })) as { ok?: boolean; campaign?: EmailCampaignDto; error?: string };
      await Promise.all([loadMailAndSmtp(), loadAdminOverview(true)]);
      if (res.campaign) {
        setExpandedCampaignId(res.campaign.id);
        setFeedback({
          type: res.campaign.status === 'failed' ? 'err' : 'ok',
          text:
            res.campaign.status === 'failed'
              ? res.error || 'Campaign delivery failed.'
              : `Email campaign dispatched: ${res.campaign.sentCount}/${res.campaign.recipientCount} delivered.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to send campaign.',
      });
    } finally {
      setSmtpBusy(null);
    }
  };

  const handleSendDirectMail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directRecipientEmails.trim()) {
      setFeedback({ type: 'err', text: 'Type at least one recipient email address.' });
      return;
    }
    if (!mailSubject.trim() || !mailBody.trim()) {
      setFeedback({ type: 'err', text: 'Enter both an email subject and message body.' });
      return;
    }
    setSmtpBusy('send_direct');
    setFeedback(null);
    try {
      const res = (await authedJsonFetch('/api/admin/mail/send-direct', 'POST', {
        toEmails: directRecipientEmails.trim(),
        recipientName: directRecipientName.trim() || undefined,
        replyTo: directReplyTo.trim() || undefined,
        subject: mailSubject.trim(),
        bodyText: mailBody.trim(),
      })) as { ok?: boolean; campaign?: EmailCampaignDto; error?: string };
      await Promise.all([loadMailAndSmtp(), loadAdminOverview(true)]);
      if (res.campaign) {
        setExpandedCampaignId(res.campaign.id);
        if (res.campaign.status === 'sent') {
          setDirectRecipientEmails('');
          setDirectRecipientName('');
        }
        setFeedback({
          type: res.campaign.status === 'failed' ? 'err' : 'ok',
          text:
            res.campaign.status === 'failed'
              ? res.error || 'Direct email delivery failed.'
              : `Direct email dispatched: ${res.campaign.sentCount}/${res.campaign.recipientCount} delivered.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to send direct email.',
      });
    } finally {
      setSmtpBusy(null);
    }
  };

  const handleSendMarketDigest = async () => {
    setSmtpBusy('send_digest');
    setFeedback(null);
    try {
      const res = (await authedJsonFetch('/api/admin/mail/send-digest', 'POST', {})) as {
        ok?: boolean;
        sentCount?: number;
        recipientCount?: number;
        error?: string;
      };
      await Promise.all([loadMailAndSmtp(), loadAdminOverview(true)]);
      setFeedback({
        type: 'ok',
        text: `Market digest sent to ${res.sentCount ?? 0}/${res.recipientCount ?? 0} subscribed members.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to send market digest.',
      });
    } finally {
      setSmtpBusy(null);
    }
  };

  const handleRunRetentionCleanup = async () => {
    setSystemActionBusy('retention_cleanup');
    setFeedback(null);
    try {
      const res = (await authedJsonFetch('/api/admin/system/cleanup', 'POST', {})) as {
        ok?: boolean;
        summary?: {
          deletedNotifications: number;
          deletedEmailLogs: number;
          deactivatedExpiredInvites: number;
          deactivatedExpiredCoupons: number;
        };
      };
      await loadAdminOverview(true);
      const s = res.summary;
      setFeedback({
        type: 'ok',
        text: s
          ? `Maintenance complete: cleaned ${s.deletedNotifications} notifications, ${s.deletedEmailLogs} mail logs, archived ${s.deactivatedExpiredInvites} expired invites & ${s.deactivatedExpiredCoupons} expired coupons.`
          : 'Retention cleanup completed.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to run retention cleanup.',
      });
    } finally {
      setSystemActionBusy(null);
    }
  };

  const copyInviteUrl = (code: string) => {
    const url = `${window.location.origin}/?invite=${encodeURIComponent(code)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 2500);
  };

  const copyInviteShareMessage = (inv: InviteLinkDto) => {
    const url = `${window.location.origin}/?invite=${encodeURIComponent(inv.code)}`;
    const msg = `You are invited to Qubrix Quantitative Terminal (${inv.assignedPackageSlug.toUpperCase()} Tier · ${inv.label}). Open this link and sign in with Google or Email/Password to activate: ${url}`;
    navigator.clipboard?.writeText(msg).catch(() => {});
    setCopiedCode(`msg:${inv.code}`);
    setTimeout(() => setCopiedCode((prev) => (prev === `msg:${inv.code}` ? null : prev)), 2500);
  };

  const copyCouponCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(`cpn:${code}`);
    setTimeout(() => setCopiedCode((prev) => (prev === `cpn:${code}` ? null : prev)), 2500);
  };

  const copyCouponShareUrl = (code: string) => {
    const url = `${window.location.origin}/?coupon=${encodeURIComponent(code)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedCode(`cpnurl:${code}`);
    setTimeout(() => setCopiedCode((prev) => (prev === `cpnurl:${code}` ? null : prev)), 2500);
  };

  const packagesBySlug = useMemo(() => {
    const map: Record<string, SubscriptionPackageDto> = {};
    for (const p of data?.packages || []) {
      map[p.slug] = p;
    }
    return map;
  }, [data?.packages]);

  const featuresByKey = useMemo(() => {
    const map: Record<string, FeatureControlDto> = {};
    for (const f of data?.features || []) {
      map[f.key] = f;
    }
    return map;
  }, [data?.features]);

  const featureCategories = useMemo(() => {
    const cats = new Set<string>();
    for (const f of data?.features || []) cats.add(f.category);
    return ['all', ...Array.from(cats)];
  }, [data?.features]);

  const filteredFeatures = useMemo(() => {
    const q = featureQuery.trim().toLowerCase();
    return (data?.features || []).filter((f) => {
      if (featureCategory !== 'all' && f.category !== featureCategory) return false;
      if (!q) return true;
      return (
        f.label.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.key.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
      );
    });
  }, [data?.features, featureQuery, featureCategory]);

  const overrideCountsByFeature = useMemo(() => {
    const counts: Record<string, { allow: number; deny: number }> = {};
    for (const u of data?.users || []) {
      for (const [k, v] of Object.entries(u.overrides || {})) {
        if (!counts[k]) counts[k] = { allow: 0, deny: 0 };
        if (v === 'allow') counts[k].allow += 1;
        if (v === 'deny') counts[k].deny += 1;
      }
    }
    return counts;
  }, [data?.users]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = userQuery.trim().toLowerCase();
    return data.users.filter((u) => {
      if (pkgFilter !== 'all' && u.packageSlug !== pkgFilter) return false;
      if (statusFilter === 'active' && u.isSuspended) return false;
      if (statusFilter === 'apptesters' && u.role !== 'apptester') return false;
      if (statusFilter === 'support' && u.role !== 'support') return false;
      if (statusFilter === 'suspended' && !u.isSuspended) return false;
      if (statusFilter === 'admins' && u.role !== 'admin') return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.invitedByCode || '').toLowerCase().includes(q)
      );
    });
  }, [data, userQuery, pkgFilter, statusFilter]);

  const filteredUpgradeRequests = useMemo(() => {
    const list = data?.upgradeRequests || [];
    if (requestsFilter === 'pending') return list.filter((r) => r.status === 'pending');
    return list;
  }, [data?.upgradeRequests, requestsFilter]);

  const tierBreakdown = useMemo(() => {
    const counts = { free: 0, pro: 0, vip: 0, suspended: 0, admins: 0, apptesters: 0 };
    for (const u of data?.users || []) {
      if (u.packageSlug === 'free') counts.free += 1;
      else if (u.packageSlug === 'pro') counts.pro += 1;
      else if (u.packageSlug === 'vip') counts.vip += 1;
      if (u.isSuspended) counts.suspended += 1;
      if (u.role === 'admin') counts.admins += 1;
      if (u.role === 'apptester') counts.apptesters += 1;
    }
    return counts;
  }, [data?.users]);

  const pendingRequestsCount = useMemo(
    () => (data?.upgradeRequests || []).filter((r) => r.status === 'pending').length,
    [data]
  );

  const everyoneOnCount = useMemo(
    () => (data?.features || []).filter((f) => f.globalMode === 'everyone_on').length,
    [data]
  );

  const couponSummary = useMemo(() => {
    const list = data?.coupons || [];
    let valid = 0;
    let paused = 0;
    let expiredOrFull = 0;
    let totalRedemptions = 0;
    for (const c of list) {
      totalRedemptions += c.usedCount || 0;
      const v = getCouponValidity(c);
      if (v.key === 'valid') valid += 1;
      else if (v.key === 'paused') paused += 1;
      else expiredOrFull += 1;
    }
    return { total: list.length, valid, paused, expiredOrFull, totalRedemptions };
  }, [data?.coupons]);

  const filteredCoupons = useMemo(() => {
    const list = data?.coupons || [];
    const q = couponQuery.trim().toLowerCase();
    return list.filter((c) => {
      if (couponTierFilter !== 'all' && c.targetPackageSlug !== couponTierFilter) return false;
      const v = getCouponValidity(c);
      if (couponValidityFilter === 'valid' && !v.isValid) return false;
      if (couponValidityFilter === 'paused' && v.key !== 'paused') return false;
      if (
        couponValidityFilter === 'inactive_issue' &&
        v.key !== 'expired' &&
        v.key !== 'exhausted'
      ) {
        return false;
      }
      if (!q) return true;
      return c.code.toLowerCase().includes(q) || c.label.toLowerCase().includes(q);
    });
  }, [data?.coupons, couponQuery, couponTierFilter, couponValidityFilter]);

  const totalFeaturesCount = data?.features?.length || CANONICAL_FEATURES.length;
  const anyDirtyPackage = Object.values(dirtyPackages).some(Boolean);

  if (subTab.startsWith('tg_')) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl qb-panel">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            {onGoBack && (
              <button
                type="button"
                onClick={onGoBack}
                disabled={!canGoBack}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300/60 dark:border-white/[0.09] text-slate-700 dark:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-white/[0.06] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{previousPageLabel ? `Back · ${previousPageLabel}` : 'Back'}</span>
              </button>
            )}
            {onGoForward && (
              <button
                type="button"
                onClick={onGoForward}
                disabled={!canGoForward}
                aria-label="Forward"
                className="inline-flex items-center px-2 py-1 rounded-md border border-slate-300/60 dark:border-white/[0.09] text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-white/[0.06] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
              Admin · Telegram Control Center
            </span>
          </div>
          {onReturnToOverview && (
            <button
              type="button"
              onClick={onReturnToOverview}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300/60 dark:border-white/[0.09] text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-white/[0.06] text-xs transition-colors"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Overview</span>
            </button>
          )}
        </div>
        <Suspense fallback={<AdminTabFallback />}>
          <TelegramControlCenter
            activeSubTab={subTab as TelegramSubTab}
            onChangeSubTab={(next) => setSubTab(next)}
          />
        </Suspense>
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="p-8 rounded-xl qb-panel text-center text-xs text-slate-400">
        Loading Admin Control Center...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-8 rounded-xl qb-panel text-center space-y-3">
        <div className="text-xs text-rose-300">
          {feedback?.text || 'Unable to load Admin Control.'}
        </div>
        <button
          onClick={() => loadAdminOverview(false)}
          className="px-4 py-2 rounded-lg bg-sky-500 text-white text-xs font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  const telemetry = data.systemTelemetry;
  const showOwnerBanner = subTab === 'global' || subTab === 'analytics';

  return (
    <div className="space-y-6">
      {/* Compact utility bar for dedicated admin pages (Careers, Mail, Security, System, Packages, etc.) */}
      {!showOwnerBanner && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#080C14]/80 border border-white/[0.07]">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            {onGoBack && (
              <button
                type="button"
                onClick={onGoBack}
                disabled={!canGoBack}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/[0.09] text-slate-200 hover:bg-white/[0.06] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{previousPageLabel ? `Back · ${previousPageLabel}` : 'Back'}</span>
              </button>
            )}
            {onGoForward && (
              <button
                type="button"
                onClick={onGoForward}
                disabled={!canGoForward}
                aria-label="Forward"
                className="inline-flex items-center px-2 py-1 rounded-md border border-white/[0.09] text-slate-300 hover:bg-white/[0.06] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {data.platformSettings?.maintenanceMode && (
              <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10.5px] font-mono text-amber-300 font-semibold">
                MAINTENANCE ON
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {onReturnToOverview && (
              <button
                type="button"
                onClick={onReturnToOverview}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/[0.09] text-slate-300 hover:text-white hover:bg-white/[0.06] text-xs transition-colors"
              >
                <Home className="w-3.5 h-3.5 text-slate-400" />
                <span>Exit Admin</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => loadAdminOverview(false)}
              disabled={loading || saving}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/[0.09] text-slate-300 hover:text-white text-xs transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      )}

      {/* Executive Admin Command Center Header + KPI Telemetry Strip (shown only on Admin Overview & Analytics) */}
      {showOwnerBanner && (
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] pb-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
              <Crown className="w-3.5 h-3.5 text-amber-400" />
              <span>Owner Administration Center</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-300 tabular-nums">
                {data.users.length} members
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-amber-300 tabular-nums">
                {pendingRequestsCount} pending upgrades
              </span>
              {data.platformSettings?.maintenanceMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-amber-300 font-semibold">MAINTENANCE ON</span>
                </>
              )}
            </div>
            <h2 className="text-xl font-display font-bold text-slate-50">
              Website Administration, Features &amp; Subscription Control
            </h2>
            <p className="text-xs text-slate-400">
              Control all {totalFeaturesCount} website modules globally, configure Free / Pro / VIP packages, manage member overrides &amp; invites, and run live Quant/ML operations.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(onGoBack || onGoForward) && (
              <div
                className="inline-flex items-center rounded-lg border border-sky-400/35 bg-[#080C14] overflow-hidden shrink-0"
                role="group"
                aria-label="Admin page switch"
              >
                {onGoBack && (
                  <button
                    type="button"
                    onClick={onGoBack}
                    disabled={!canGoBack}
                    title={
                      previousPageLabel
                        ? `Back to ${previousPageLabel}`
                        : 'Return to previous page'
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/15 disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{previousPageLabel ? `Back · ${previousPageLabel}` : 'Back'}</span>
                  </button>
                )}
                {onGoForward && (
                  <>
                    <span className="w-px h-5 bg-white/[0.1]" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={onGoForward}
                      disabled={!canGoForward}
                      title={nextPageLabel ? `Forward to ${nextPageLabel}` : 'No forward page'}
                      aria-label={nextPageLabel ? `Forward to ${nextPageLabel}` : 'Forward'}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            )}
            {onReturnToOverview && (
              <button
                type="button"
                onClick={onReturnToOverview}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-300 hover:text-white hover:bg-white/[0.07] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Home className="w-3.5 h-3.5 text-slate-400" />
                <span>Exit Admin</span>
              </button>
            )}
            {onOpenFeatureSwitchboard && (
              <button
                type="button"
                onClick={onOpenFeatureSwitchboard}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Sliders className="w-3.5 h-3.5" />
                Open Feature Switchboard
              </button>
            )}
            <button
              onClick={() => loadAdminOverview(false)}
              disabled={loading || saving}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* 4-Card Executive Telemetry Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-px bg-white/[0.06] rounded-lg overflow-hidden border border-white/[0.08]">
          <div className="p-4 bg-[#080C14] space-y-1">
            <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
              <span>Registered Members</span>
              <Users className="w-3.5 h-3.5 text-sky-400" />
            </div>
            <div className="text-xl font-mono font-bold text-slate-50 tabular-nums">
              {data.users.length}
            </div>
            <div className="text-[11px] font-mono text-slate-400 tabular-nums">
              Free {tierBreakdown.free} · Pro {tierBreakdown.pro} · VIP {tierBreakdown.vip}
              {tierBreakdown.apptesters > 0 ? ` · ${tierBreakdown.apptesters} Tester` : ''}
              {tierBreakdown.suspended > 0 ? ` · ${tierBreakdown.suspended} Susp.` : ''}
            </div>
          </div>

          <div className="p-4 bg-[#080C14] space-y-1">
            <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
              <span>Website Module Access</span>
              <Globe className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="text-xl font-mono font-bold text-slate-50 tabular-nums">
              {everyoneOnCount} / {totalFeaturesCount}
            </div>
            <div className="text-[11px] font-mono text-slate-400 tabular-nums">
              Everyone ON · {totalFeaturesCount - everyoneOnCount} Package/Restricted
            </div>
          </div>

          <div className="p-4 bg-[#080C14] space-y-1">
            <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
              <span>Quant &amp; ML Engine</span>
              <Cpu className="w-3.5 h-3.5 text-indigo-400" />
            </div>
            <div className="text-xl font-mono font-bold text-slate-50 tabular-nums">
              {telemetry.trackedCoinsCount} Coins{' '}
              <span className="text-xs font-semibold text-emerald-300">
                {telemetry.wsLive ? 'WS LIVE' : 'POLL'}
              </span>
            </div>
            <div className="text-[11px] font-mono text-slate-400 tabular-nums">
              {telemetry.mlEngineVersion} ·{' '}
              {telemetry.mlGoalHitRatePct !== null
                ? `${telemetry.mlGoalHitRatePct.toFixed(1)}% Hit`
                : `${telemetry.mlSampleCount} samples`}{' '}
              · {telemetry.bullBearTotalCalls} calls
            </div>
          </div>

          <div className="p-4 bg-[#080C14] space-y-1">
            <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
              <span>24H Gemini AI Spend</span>
              <Bot className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <div className="text-xl font-mono font-bold text-slate-50 tabular-nums">
              ${telemetry.aiCostUsd24h.toFixed(4)}
            </div>
            <div className="text-[11px] font-mono text-slate-400 tabular-nums">
              {telemetry.aiCalls24h} calls · {telemetry.aiTokens24h.toLocaleString()} tok (24H)
            </div>
          </div>
        </div>

        {/* Read-Only Global Market Suite Status Overview */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              {
                key: 'crypto_market_suite' as FeatureKey,
                title: 'Crypto Market Features (Global Status)',
                desc: 'Crypto screener, scanner, on-chain whales, forecasts, and crypto APIs.',
              },
              {
                key: 'stock_market_suite' as FeatureKey,
                title: 'Stock Market Features (Global Status)',
                desc: 'US equities explorer, stock charts, stock Bull/Bear accuracy, and equity APIs.',
              },
              {
                key: 'alpha_zone_suite' as FeatureKey,
                title: 'Alpha Zone Features (Global Status)',
                desc: 'Binance & Bybit Alpha Explorer, Price Predictor, Long Radar, and Alpha Accuracy.',
              },
            ] as const
          ).map((suite) => {
            const ctrl = featuresByKey[suite.key];
            const mode = ctrl?.globalMode ?? 'package_controlled';
            const isOff = mode === 'global_off';
            return (
              <div
                key={suite.key}
                className={`p-3.5 rounded-lg border flex items-center justify-between gap-4 ${
                  isOff
                    ? 'bg-rose-500/[0.06] border-rose-400/35'
                    : 'bg-[#080C14] border-white/[0.08]'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                    <Eye className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>{suite.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">{suite.desc}</p>
                </div>
                <span
                  className={`font-mono text-[11px] font-bold px-2.5 py-1 rounded border whitespace-nowrap shrink-0 ${
                    isOff
                      ? 'border-rose-400/35 bg-rose-500/20 text-rose-200'
                      : mode === 'everyone_on'
                        ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                        : 'border-sky-400/35 bg-sky-500/15 text-sky-200'
                  }`}
                >
                  {isOff ? 'GLOBAL OFF' : mode === 'everyone_on' ? 'EVERYONE ON' : 'BY PACKAGE'}
                </span>
              </div>
            );
          })}
        </div>

        {/* Crypto Payment Gateway & Manual Verification Queue Summary */}
        {(() => {
          const paymentSummary = data.paymentSummary;
          const formatUsd = (val: number) =>
            `$${(Number.isFinite(val) ? val : 0).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}`;
          const formatQueueAge = (iso: string | null) => {
            if (!iso) return 'None waiting';
            const ms = Date.now() - new Date(iso).getTime();
            if (!Number.isFinite(ms) || ms < 0) return 'Just now';
            const mins = Math.floor(ms / 60_000);
            if (mins < 60) return `${Math.max(1, mins)}m waiting`;
            const hrs = Math.floor(mins / 60);
            if (hrs < 24) return `${hrs}h waiting`;
            const days = Math.floor(hrs / 24);
            return `${days}d ${hrs % 24}h waiting`;
          };
          const qStatus = paymentSummary?.queueStatus ?? 'clear';
          const pendingCount = paymentSummary?.manualPendingCount ?? 0;
          const statusMeta =
            qStatus === 'elevated'
              ? {
                  label: 'ATTENTION NEEDED',
                  tone: 'border-rose-400/35 bg-rose-500/15 text-rose-200',
                  Icon: AlertCircle,
                }
              : qStatus === 'pending_review'
                ? {
                    label: 'PENDING REVIEW',
                    tone: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
                    Icon: Clock,
                  }
                : {
                    label: 'QUEUE CLEAR',
                    tone: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300',
                    Icon: CheckCircle2,
                  };
          const StatusIcon = statusMeta.Icon;

          return (
            <div className="rounded-xl bg-[#080C14] border border-white/[0.08] overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100 flex items-center gap-2">
                    <Coins className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>Crypto Payment Gateway &amp; Manual Verification Summary</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Unified checkout settlement across logged-in member subscriptions and pre-login package purchases.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-bold px-2.5 py-1 rounded border whitespace-nowrap ${statusMeta.tone}`}
                  >
                    <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>{statusMeta.label}</span>
                  </span>
                  {onOpenBillingDesk && (
                    <button
                      type="button"
                      onClick={onOpenBillingDesk}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Open Billing Verification Desk</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-px bg-white/[0.06]">
                {/* Left Column: Crypto Payment Gateway Purchases */}
                <div className="p-4 bg-[#080C14] space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-medium text-slate-400">
                        Total Crypto Payment Gateway Purchases
                      </div>
                      <div className="mt-1 flex items-baseline gap-2.5 flex-wrap">
                        <span className="text-2xl font-mono font-bold text-slate-50 tabular-nums">
                          {paymentSummary ? paymentSummary.cryptoCompletedCount : 0}
                        </span>
                        <span className="text-sm font-mono font-semibold text-emerald-300 tabular-nums">
                          {formatUsd(paymentSummary?.cryptoCompletedVolumeUsd ?? 0)} settled
                        </span>
                      </div>
                    </div>
                    <div className="text-right font-mono text-[11px] text-slate-400 tabular-nums">
                      <div>
                        Total submitted:{' '}
                        <span className="text-slate-200 font-semibold">
                          {paymentSummary?.cryptoTotalCount ?? 0}
                        </span>
                      </div>
                      <div>
                        Pending confirm:{' '}
                        <span
                          className={
                            (paymentSummary?.cryptoPendingCount ?? 0) > 0
                              ? 'text-amber-300 font-semibold'
                              : 'text-slate-300'
                          }
                        >
                          {paymentSummary?.cryptoPendingCount ?? 0} (
                          {formatUsd(paymentSummary?.cryptoPendingVolumeUsd ?? 0)})
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-px bg-white/[0.06] rounded-lg overflow-hidden border border-white/[0.07]">
                    <div className="p-2.5 bg-[#0A101B]">
                      <div className="text-[11px] text-slate-400">Auto On-Chain (USDC)</div>
                      <div className="mt-0.5 text-sm font-mono font-semibold text-slate-100 tabular-nums">
                        {paymentSummary?.cryptoAutoCount ?? 0} ·{' '}
                        <span className="text-sky-300">
                          {formatUsd(paymentSummary?.cryptoAutoVolumeUsd ?? 0)}
                        </span>
                      </div>
                    </div>
                    <div className="p-2.5 bg-[#0A101B]">
                      <div className="text-[11px] text-slate-400">Manual Crypto TX</div>
                      <div className="mt-0.5 text-sm font-mono font-semibold text-slate-100 tabular-nums">
                        {paymentSummary?.cryptoManualCount ?? 0} ·{' '}
                        <span className="text-indigo-300">
                          {formatUsd(paymentSummary?.cryptoManualVolumeUsd ?? 0)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-[11px] font-mono text-slate-400 tabular-nums flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      Member checkouts:{' '}
                      <strong className="text-slate-200">
                        {paymentSummary?.cryptoMemberCount ?? 0}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Pre-login Buy Package:{' '}
                      <strong className="text-slate-200">
                        {paymentSummary?.cryptoPreloginCount ?? 0}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Right Column: Manual Payment Verification Queue Status */}
                <div className="p-4 bg-[#080C14] space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-medium text-slate-400">
                        Manual Payment Verification Queue
                      </div>
                      <div className="mt-1 flex items-baseline gap-2.5 flex-wrap">
                        <span
                          className={`text-2xl font-mono font-bold tabular-nums ${
                            pendingCount > 0 ? 'text-amber-300' : 'text-emerald-300'
                          }`}
                        >
                          {pendingCount} pending
                        </span>
                        <span className="text-sm font-mono font-semibold text-slate-300 tabular-nums">
                          {formatUsd(paymentSummary?.manualPendingUsd ?? 0)} awaiting review
                        </span>
                      </div>
                    </div>
                    <div className="text-right font-mono text-[11px] text-slate-400 tabular-nums">
                      <div>
                        Oldest item:{' '}
                        <span className="text-slate-200 font-semibold">
                          {formatQueueAge(paymentSummary?.oldestPendingCreatedAt ?? null)}
                        </span>
                      </div>
                      <div>
                        Verified:{' '}
                        <span className="text-emerald-300 font-semibold">
                          {paymentSummary?.manualApprovedCount ?? 0}
                        </span>{' '}
                        · Rejected:{' '}
                        <span className="text-rose-300 font-semibold">
                          {paymentSummary?.manualRejectedCount ?? 0}
                        </span>
                      </div>
                    </div>
                  </div>

                  {pendingCount === 0 ? (
                    <div className="p-3 rounded-lg bg-[#0A101B] border border-white/[0.07] text-[11px] text-slate-400 flex items-center justify-between gap-2">
                      <span>
                        All manual transfer, manual link, and manual crypto proof submissions are verified.
                      </span>
                      <span className="font-mono text-emerald-300 font-semibold shrink-0 tabular-nums">
                        {formatUsd(paymentSummary?.manualApprovedUsd ?? 0)} approved
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-lg bg-[#0A101B] border border-white/[0.07] divide-y divide-white/[0.06]">
                      {(paymentSummary?.recentPendingItems || []).slice(0, 3).map((item) => (
                        <div
                          key={`${item.source}-${item.id}`}
                          className="px-3 py-2 flex items-center justify-between gap-3 text-[11px]"
                        >
                          <div className="min-w-0">
                            <div className="text-slate-100 font-medium truncate">
                              {item.payerEmail}{' '}
                              <span className="text-slate-400 font-mono">
                                · {item.packageSlug.toUpperCase()} ({item.billingCycle})
                              </span>
                            </div>
                            <div className="text-slate-400 font-mono truncate">
                              {item.source === 'prelogin' ? 'Pre-login' : 'Member'} · {item.channel} ·{' '}
                              {item.reference}
                            </div>
                          </div>
                          <div className="text-right font-mono shrink-0 tabular-nums">
                            <div className="text-amber-300 font-semibold">
                              {formatUsd(item.amountUsd)}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {formatQueueAge(item.createdAt)}
                            </div>
                          </div>
                        </div>
                      ))}
                      {pendingCount > 3 && (
                        <div className="px-3 py-1.5 text-[11px] font-mono text-slate-400 tabular-nums">
                          +{pendingCount - 3} more waiting in Member ({paymentSummary?.manualMemberPendingCount ?? 0}) / Pre-login ({paymentSummary?.manualPreloginPendingCount ?? 0}) queues
                        </div>
                      )}
                    </div>
                  )}

                  <div className="text-[11px] font-mono text-slate-400 tabular-nums flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      Member queue:{' '}
                      <strong className="text-slate-200">
                        {paymentSummary?.manualMemberPendingCount ?? 0}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Pre-login queue:{' '}
                      <strong className="text-slate-200">
                        {paymentSummary?.manualPreloginPendingCount ?? 0}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Approved total:{' '}
                      <strong className="text-emerald-300">
                        {formatUsd(paymentSummary?.manualApprovedUsd ?? 0)}
                      </strong>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Executive Investor & Marketing Agency PPTX Downloads */}
        <div className="p-3.5 rounded-xl bg-[#080C14] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-100 flex items-center gap-2">
              <FileText className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Executive PowerPoint Decks (.pptx Ready)</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Download editable widescreen presentations for Investor Panels (13 slides) and Marketing Agency Rev-Share Proposals (12 slides · 4 offers).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/decks/Qubrix_Investor_Pitch_Deck.pptx"
              download="Qubrix_Investor_Pitch_Deck.pptx"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/15 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Investor Pitch Deck (.pptx)</span>
            </a>
            <a
              href="/decks/Qubrix_Marketing_Agency_RevShare_Offers.pptx"
              download="Qubrix_Marketing_Agency_RevShare_Offers.pptx"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Agency Profit-Share Offers (.pptx)</span>
            </a>
          </div>
        </div>

        {!hideSubNav && (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#080C14] border border-white/[0.07]">
              {(
                [
                  {
                    id: 'global',
                    label: `All Features (${everyoneOnCount}/${totalFeaturesCount} ON)`,
                    icon: Globe,
                  },
                  {
                    id: 'packages',
                    label: `Packages${anyDirtyPackage ? ' *' : ''}`,
                    icon: Layers,
                  },
                  {
                    id: 'gateways',
                    label: 'Payment Gateways',
                    icon: Wallet,
                  },
                  {
                    id: 'users',
                    label: `Members (${data.users.length})`,
                    icon: Users,
                  },
                  {
                    id: 'coupons',
                    label: `Coupon Codes (${couponSummary.valid}/${couponSummary.total})`,
                    icon: Tag,
                  },
                  {
                    id: 'invites',
                    label: `Invites & Requests${pendingRequestsCount > 0 ? ` (${pendingRequestsCount})` : ''}`,
                    icon: Ticket,
                  },
                  {
                    id: 'mail',
                    label: 'Mail & SMTP',
                    icon: Mail,
                  },
                  {
                    id: 'analytics',
                    label: 'Usage & Revenue',
                    icon: BarChart3,
                  },
                  {
                    id: 'team',
                    label: 'Team Performance',
                    icon: ShieldCheck,
                  },
                  {
                    id: 'governance',
                    label: 'Kill-Switch & Approvals',
                    icon: Zap,
                  },
                  {
                    id: 'rbac',
                    label: 'RBAC & Departments',
                    icon: Users,
                  },
                  {
                    id: 'security',
                    label: 'Security & CMS',
                    icon: Shield,
                  },
                  {
                    id: 'system',
                    label: 'Website & System',
                    icon: Server,
                  },
                  {
                    id: 'jobs',
                    label: 'Careers & Jobs',
                    icon: Briefcase,
                  },
                  {
                    id: 'upgrades',
                    label: 'Upgrades & Migrations',
                    icon: Layers,
                  },
                  {
                    id: 'integrations',
                    label: 'API Integrations',
                    icon: Link2,
                  },
                  {
                    id: 'branding',
                    label: 'Branding',
                    icon: Palette,
                  },
                  {
                    id: 'health',
                    label: 'Website Health',
                    icon: Activity,
                  },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setSubTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      subTab === t.id
                        ? 'bg-[#141E30] text-sky-300 shadow-sm'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.08] text-xs">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-slate-300 font-medium">Per-Account Security</span>
              <span className="text-emerald-300 font-mono text-[11px]">Mandatory for All</span>
            </div>
          </div>
        )}
      </section>
      )}

      {/* Pending Tasks & Approvals Bar */}
      <div className="rounded-xl bg-[#080C14] border border-white/[0.08] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-300 font-semibold">
          <Clock className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Pending Tasks &amp; Approvals</span>
          {(pendingSummary?.totalActionable ?? 0) > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono text-[10px] tabular-nums">
              {pendingSummary?.totalActionable} open
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
          <button
            type="button"
            onClick={() => setSubTab('gateways')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
              (pendingSummary?.pendingPayments ?? data?.paymentSummary?.manualPendingCount ?? 0) > 0
                ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                : 'border-white/[0.08] bg-white/[0.03] text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>Payments:</span>
            <strong>{pendingSummary?.pendingPayments ?? data?.paymentSummary?.manualPendingCount ?? 0}</strong>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('users')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
              (pendingSummary?.pendingUpgrades ?? pendingRequestsCount) > 0
                ? 'border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                : 'border-white/[0.08] bg-white/[0.03] text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>Upgrades:</span>
            <strong>{pendingSummary?.pendingUpgrades ?? pendingRequestsCount}</strong>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('governance')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
              (pendingSummary?.pendingGovernance ?? 0) > 0
                ? 'border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                : 'border-white/[0.08] bg-white/[0.03] text-slate-300 hover:border-sky-400/40 hover:text-sky-200'
            }`}
          >
            <span>Governance:</span>
            <strong>{pendingSummary?.pendingGovernance ?? 0}</strong>
          </button>
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] ${
            (pendingSummary?.pendingAiApprovals ?? 0) > 0
              ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
              : 'border-white/[0.08] bg-white/[0.03] text-slate-400'
          }`}>
            <span>AI Approvals:</span>
            <strong>{pendingSummary?.pendingAiApprovals ?? 0}</strong>
          </span>
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] ${
            (pendingSummary?.pendingPayouts ?? 0) > 0
              ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
              : 'border-white/[0.08] bg-white/[0.03] text-slate-400'
          }`}>
            <span>Payouts:</span>
            <strong>{pendingSummary?.pendingPayouts ?? 0}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/[0.08] bg-white/[0.03] text-slate-300 text-[11px]">
            <span>Tickets:</span>
            <strong>{pendingSummary?.openSupportTickets ?? 0}</strong>
          </span>
          <button
            type="button"
            onClick={() => setSubTab('health')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:border-emerald-400/40 hover:text-emerald-200 text-[11px] transition-colors"
          >
            <span>Website Health</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs flex items-center justify-between ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: READ-ONLY FEATURE STATUS INSPECTOR */}
      {subTab === 'global' && (
        <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Eye className="w-4 h-4 text-sky-400" />
                Feature Status Inspector ({totalFeaturesCount} Modules · Read-Only)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Inspect live website-wide feature states, subscription tier entitlements, and per-user overrides. Use Feature Switchboard in the sidebar menu to turn features ON or OFF.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={featureQuery}
                  onChange={(e) => setFeatureQuery(e.target.value)}
                  placeholder="Inspect modules..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                />
              </div>
              {onOpenFeatureSwitchboard && (
                <button
                  type="button"
                  onClick={onOpenFeatureSwitchboard}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 whitespace-nowrap"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  Toggle in Switchboard
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {featureCategories.map((cat) => (
              <button
                key={cat}
                onClick={() => setFeatureCategory(cat)}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                  featureCategory === cat
                    ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                    : 'border-white/[0.08] bg-[#080C14] text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat === 'all' ? `All Categories (${data.features.length})` : cat}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                  <th className="py-2.5 px-3.5 font-medium">Website Module &amp; Scope</th>
                  <th className="py-2.5 px-3.5 font-medium">Category</th>
                  <th className="py-2.5 px-3.5 font-medium">Package Tiers</th>
                  <th className="py-2.5 px-3.5 font-medium">Overrides</th>
                  <th className="py-2.5 px-3.5 font-medium">Global Policy</th>
                  <th className="py-2.5 px-3.5 font-medium text-right">Inspected State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredFeatures.map((feat) => {
                  const ov = overrideCountsByFeature[feat.key];
                  const tierLabels = orderedPackageSlugs.filter((slug) =>
                    Boolean(packagesBySlug[slug]?.features?.[feat.key])
                  );
                  return (
                    <tr
                      key={feat.key}
                      className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors duration-150"
                    >
                      <td className="py-3 px-3.5">
                        <div className="font-semibold text-slate-100 flex items-center gap-2">
                          <span>{feat.label}</span>
                          <span className="text-[10px] font-mono text-slate-500">{feat.key}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{feat.description}</div>
                      </td>
                      <td className="py-3 px-3.5 font-mono text-slate-400 whitespace-nowrap">
                        {feat.category}
                      </td>
                      <td className="py-3 px-3.5 font-mono tabular-nums whitespace-nowrap">
                        {tierLabels.length === 0 ? (
                          <span className="text-slate-500">None</span>
                        ) : (
                          <span className="text-slate-300">
                            {tierLabels.map((s) => s.toUpperCase()).join(' · ')}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3.5 font-mono tabular-nums whitespace-nowrap text-[11px]">
                        {!ov ? (
                          <span className="text-slate-600">—</span>
                        ) : (
                          <span className="space-x-1.5">
                            {ov.allow > 0 && <span className="text-emerald-300">+{ov.allow}</span>}
                            {ov.deny > 0 && <span className="text-rose-300">-{ov.deny}</span>}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3.5 font-mono whitespace-nowrap">
                        {feat.globalMode === 'everyone_on' ? (
                          <span className="text-emerald-300 font-semibold">Everyone ON</span>
                        ) : feat.globalMode === 'global_off' ? (
                          <span className="text-rose-300 font-semibold">Global OFF</span>
                        ) : (
                          <span className="text-sky-300 font-semibold">By Package</span>
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-mono ${
                            feat.globalMode === 'everyone_on'
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                              : feat.globalMode === 'global_off'
                                ? 'border-rose-500/35 bg-rose-500/10 text-rose-300'
                                : 'border-sky-500/35 bg-sky-500/10 text-sky-300'
                          }`}
                        >
                          {feat.globalMode === 'everyone_on'
                            ? 'Active Globally'
                            : feat.globalMode === 'global_off'
                              ? 'Paused Globally'
                              : `Tier-Gated (${tierLabels.length} Tiers)`}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: SUBSCRIPTION PACKAGES & 14-FEATURE MATRIX */}
      {subTab === 'packages' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl qb-panel">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Subscription Tier Builder &amp; Daily AI Quotas
              </h3>
              <p className="text-xs text-slate-400">
                Create custom subscription packages, duplicate existing tiers, and edit prices, AI limits, visibility, and module entitlements ({orderedPackageSlugs.length} total packages).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openCreatePackageModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-200 text-xs font-semibold hover:bg-emerald-500/25 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Create New Package
              </button>
              <button
                onClick={handleSaveAllPackages}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                {anyDirtyPackage
                  ? 'Save All Unsaved Package Changes'
                  : `Save All ${orderedPackageSlugs.length} Packages`}
              </button>
            </div>
          </div>

          {createPkgOpen && (
            <form
              onSubmit={handleCreatePackage}
              className="p-5 rounded-xl border border-emerald-500/35 bg-[#091220] space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                <div>
                  <h4 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                    <Plus className="w-4 h-4 text-emerald-400" />
                    Create Custom Subscription Package
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Fill in your new tier details or pick a quick preset below. All modules can be fine-tuned in the matrix afterward.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreatePkgOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06]"
                  aria-label="Close create package form"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="text-slate-400 font-medium">Quick Presets:</span>
                {[
                  {
                    name: 'Trader',
                    slug: 'trader',
                    priceLabel: '$29/mo',
                    annualPriceLabel: '$290/yr',
                    dailyAiLimit: 10,
                    targetAudience: 'Retail swing & spot traders',
                    tagline: 'Essential scanners, real-time ticks, alerts & paper journal.',
                    cloneFromSlug: 'free',
                  },
                  {
                    name: 'Pro Quant',
                    slug: 'pro_quant',
                    priceLabel: '$79/mo',
                    annualPriceLabel: '$790/yr',
                    dailyAiLimit: 50,
                    targetAudience: 'Active traders seeking automated signals',
                    tagline: 'Bull/Bear Radar, Alpha Zone, ML forecasts & live Telegram alerts.',
                    cloneFromSlug: 'pro',
                  },
                  {
                    name: 'Elite',
                    slug: 'elite',
                    priceLabel: '$199/mo',
                    annualPriceLabel: '$1,990/yr',
                    dailyAiLimit: 250,
                    targetAudience: 'High-volume traders, desks & power quants',
                    tagline: 'Full institutional suite with backtesting, whale flow & webhooks.',
                    cloneFromSlug: 'vip',
                  },
                  {
                    name: 'Telegram Pass',
                    slug: 'telegram_pass',
                    priceLabel: '$39/mo',
                    annualPriceLabel: '$390/yr',
                    dailyAiLimit: 5,
                    targetAudience: 'Mobile-first signal subscribers',
                    tagline: 'Automated 24/7 Telegram chart alerts & verified scorecard access.',
                    cloneFromSlug: 'free',
                  },
                ].map((preset) => (
                  <button
                    key={preset.slug}
                    type="button"
                    onClick={() => applyPackagePreset(preset)}
                    className="px-2.5 py-1 rounded-md border border-sky-400/30 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 font-mono"
                  >
                    {preset.name} ({preset.priceLabel} · {preset.annualPriceLabel})
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">Display Name *</label>
                  <input
                    type="text"
                    required
                    value={newPkgForm.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewPkgForm((prev) => ({
                        ...prev,
                        name: val,
                        slug: prev.slugEdited ? prev.slug : toPkgSlugDraft(val),
                      }));
                    }}
                    placeholder="e.g. Trader or Pro Quant"
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Package Slug *</label>
                  <input
                    type="text"
                    required
                    value={newPkgForm.slug}
                    onChange={(e) =>
                      setNewPkgForm((prev) => ({
                        ...prev,
                        slug: toPkgSlugDraft(e.target.value),
                        slugEdited: true,
                      }))
                    }
                    placeholder="e.g. trader"
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Monthly Price</label>
                  <input
                    type="text"
                    value={newPkgForm.priceLabel}
                    onChange={(e) => setNewPkgForm((prev) => ({ ...prev, priceLabel: e.target.value }))}
                    placeholder="$29/mo"
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Annual Fee (Custom)</label>
                  <input
                    type="text"
                    value={newPkgForm.annualPriceLabel}
                    onChange={(e) => setNewPkgForm((prev) => ({ ...prev, annualPriceLabel: e.target.value }))}
                    placeholder="Auto (10× mo) or $290/yr"
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Daily AI Limit</label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={newPkgForm.dailyAiLimit}
                    onChange={(e) =>
                      setNewPkgForm((prev) => ({
                        ...prev,
                        dailyAiLimit: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                  />
                </div>
                <div className="md:col-span-2 lg:col-span-5 text-[11px] font-mono tabular-nums text-sky-300/90 -mt-1">
                  Pricing preview: {formatPricingSummary(newPkgForm.priceLabel, newPkgForm.annualPriceLabel)}
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Clone Features From</label>
                  <select
                    value={newPkgForm.cloneFromSlug}
                    onChange={(e) =>
                      setNewPkgForm((prev) => ({ ...prev, cloneFromSlug: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                  >
                    <option value="">Blank (All modules locked)</option>
                    {orderedPackageSlugs.map((s) => (
                      <option key={s} value={s}>
                        {pkgDrafts[s]?.name || s.toUpperCase()} ({s})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Target Audience</label>
                  <input
                    type="text"
                    value={newPkgForm.targetAudience}
                    onChange={(e) =>
                      setNewPkgForm((prev) => ({ ...prev, targetAudience: e.target.value }))
                    }
                    placeholder="Active swing traders"
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-slate-400 mb-1">Tagline</label>
                  <input
                    type="text"
                    value={newPkgForm.tagline}
                    onChange={(e) => setNewPkgForm((prev) => ({ ...prev, tagline: e.target.value }))}
                    placeholder="Short value summary shown on pricing card"
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setNewPkgForm((prev) => ({ ...prev, isActive: !prev.isActive }))}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-mono ${
                    newPkgForm.isActive
                      ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-500/35 bg-slate-500/15 text-slate-300'
                  }`}
                >
                  Upgrade Plans Visibility: {newPkgForm.isActive ? 'ACTIVE' : 'HIDDEN'}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCreatePkgOpen(false)}
                    className="px-3.5 py-2 rounded-lg border border-white/[0.12] text-xs text-slate-300 hover:bg-white/[0.05]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {saving ? 'Creating...' : 'Create Package'}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div
            className={`grid grid-cols-1 gap-5 ${
              orderedPackageSlugs.length >= 4 ? 'md:grid-cols-2 xl:grid-cols-4' : 'lg:grid-cols-3'
            }`}
          >
            {orderedPackageSlugs.map((slug) => {
              const draft = pkgDrafts[slug];
              if (!draft) return null;
              const isDirty = Boolean(dirtyPackages[slug]);
              const isCore = (CORE_PACKAGE_SLUGS as readonly string[]).includes(slug);
              const includedCount = CANONICAL_FEATURES.filter((f) => draft.features?.[f.key]).length;
              return (
                <div
                  key={slug}
                  className={`p-5 rounded-xl qb-panel space-y-4 ${
                    isDirty ? 'border-amber-400/40' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 border-b border-white/[0.07] pb-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-mono font-semibold text-sky-300 truncate">
                          TIER: {slug.toUpperCase()}
                        </span>
                        <span
                          className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded ${
                            isCore
                              ? 'bg-sky-500/15 text-sky-300 border border-sky-400/25'
                              : 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/25'
                          }`}
                        >
                          {isCore ? 'Core' : 'Custom'}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                        {includedCount}/{CANONICAL_FEATURES.length} modules
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openCreatePackageModal(draft)}
                        title={`Duplicate ${draft.name}`}
                        className="p-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {!isCore &&
                        (confirmDeletePkgSlug === slug ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleDeletePackage(slug)}
                              className="px-2 py-1 rounded bg-rose-500/90 text-white text-[10px] font-semibold hover:bg-rose-400"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePkgSlug(null)}
                              className="px-1.5 py-1 rounded border border-white/[0.12] text-slate-300 text-[10px]"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePkgSlug(slug)}
                            title={`Delete ${draft.name}`}
                            className="p-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ))}
                      <button
                        onClick={() => handleSavePackage(slug)}
                        disabled={saving}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {isDirty ? 'Save*' : 'Save'}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.07]">
                      <span className="text-slate-300">Visible in Upgrade Plans</span>
                      <button
                        type="button"
                        onClick={() =>
                          updatePkgDraft(slug, (curr) => ({ ...curr, isActive: !curr.isActive }))
                        }
                        className={`px-2.5 py-0.5 rounded border text-[11px] font-mono ${
                          draft.isActive
                            ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                            : 'border-rose-500/35 bg-rose-500/15 text-rose-200'
                        }`}
                      >
                        {draft.isActive ? 'ACTIVE' : 'HIDDEN'}
                      </button>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Display Name</label>
                      <input
                        type="text"
                        value={draft.name}
                        onChange={(e) =>
                          updatePkgDraft(slug, (curr) => ({ ...curr, name: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                      />
                    </div>
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-slate-400 mb-1">Monthly Price</label>
                          <input
                            type="text"
                            value={draft.priceLabel}
                            onChange={(e) =>
                              updatePkgDraft(slug, (curr) => ({
                                ...curr,
                                priceLabel: e.target.value,
                              }))
                            }
                            placeholder="$49/mo"
                            className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Annual Fee (Custom)</label>
                          <input
                            type="text"
                            value={draft.annualPriceLabel || ''}
                            onChange={(e) =>
                              updatePkgDraft(slug, (curr) => ({
                                ...curr,
                                annualPriceLabel: e.target.value,
                              }))
                            }
                            placeholder="Auto (10× mo) or $490/yr"
                            className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono tabular-nums"
                          />
                        </div>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-sky-300/85">
                        {formatPricingSummary(draft.priceLabel, draft.annualPriceLabel)}
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">Daily AI Limit</label>
                        <input
                          type="number"
                          min={0}
                          max={10000}
                          value={draft.dailyAiLimit}
                          onChange={(e) =>
                            updatePkgDraft(slug, (curr) => ({
                              ...curr,
                              dailyAiLimit: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono tabular-nums"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Target Audience</label>
                      <input
                        type="text"
                        value={draft.targetAudience}
                        onChange={(e) =>
                          updatePkgDraft(slug, (curr) => ({
                            ...curr,
                            targetAudience: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Tagline</label>
                      <input
                        type="text"
                        value={draft.tagline}
                        onChange={(e) =>
                          updatePkgDraft(slug, (curr) => ({ ...curr, tagline: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Package Feature Entitlement Matrix ({CANONICAL_FEATURES.length} Modules)
                </h3>
                <p className="text-xs text-slate-400">
                  Toggle individual module permissions per subscription tier, or use quick Allow All / Lock All shortcuts.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {orderedPackageSlugs.map((slug) => (
                  <button
                    key={slug}
                    onClick={() => handleSavePackage(slug)}
                    disabled={saving}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-mono whitespace-nowrap ${
                      dirtyPackages[slug]
                        ? 'border-amber-400/45 bg-amber-500/15 text-amber-200'
                        : 'border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-slate-200'
                    }`}
                  >
                    Save {slug.toUpperCase()}
                    {dirtyPackages[slug] ? '*' : ''}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                    <th className="py-2.5 px-3.5 font-medium">Website Module</th>
                    {orderedPackageSlugs.map((slug) => (
                      <th key={slug} className="py-2.5 px-3.5 font-medium font-mono">
                        <div className="flex items-center gap-2">
                          <span>{pkgDrafts[slug]?.name || slug.toUpperCase()}</span>
                          <button
                            type="button"
                            onClick={() => handleColumnBulkFeature(slug, true)}
                            className="text-[10px] text-emerald-300 hover:underline"
                          >
                            All
                          </button>
                          <button
                            type="button"
                            onClick={() => handleColumnBulkFeature(slug, false)}
                            className="text-[10px] text-rose-300 hover:underline"
                          >
                            None
                          </button>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                  {CANONICAL_FEATURES.map((feat) => (
                    <tr
                      key={feat.key}
                      className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors duration-150"
                    >
                      <td className="py-2.5 px-3.5 font-sans">
                        <div className="font-medium text-slate-100">{feat.label}</div>
                        <div className="text-[11px] text-slate-500">{feat.category}</div>
                      </td>
                      {orderedPackageSlugs.map((slug) => {
                        const checked = Boolean(pkgDrafts[slug]?.features?.[feat.key]);
                        return (
                          <td key={slug} className="py-2.5 px-3.5">
                            <button
                              type="button"
                              onClick={() =>
                                updatePkgDraft(slug, (curr) => ({
                                  ...curr,
                                  features: {
                                    ...curr.features,
                                    [feat.key]: !checked,
                                  },
                                }))
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border text-[11px] font-semibold transition-colors ${
                                checked
                                  ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                                  : 'border-white/[0.1] bg-[#080C14] text-slate-500 hover:text-slate-300'
                              }`}
                            >
                              {checked ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                              {checked ? 'Allowed' : 'Locked'}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: MEMBERS & EFFECTIVE PER-USER OVERRIDES */}
      {subTab === 'users' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <section
            className={`${
              overrideTargetUser ? 'xl:col-span-7' : 'xl:col-span-12'
            } p-5 sm:p-6 rounded-xl qb-panel space-y-4`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="Search members by email, name, or invite code..."
                  className="w-full pl-9 pr-3.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#080C14] border border-white/[0.07] overflow-x-auto">
                  {(['all', ...orderedPackageSlugs] as string[]).map((tier) => (
                    <button
                      key={tier}
                      onClick={() => setPkgFilter(tier)}
                      className={`px-2.5 py-1 rounded text-xs font-mono transition-colors ${
                        pkgFilter === tier
                          ? 'bg-[#141E30] text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tier.toUpperCase()}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#080C14] border border-white/[0.07]">
                  {(
                    [
                      { id: 'all', label: 'ALL' },
                      { id: 'active', label: 'ACTIVE' },
                      { id: 'apptesters', label: 'APPTESTER' },
                      { id: 'support', label: 'SUPPORT' },
                      { id: 'suspended', label: 'SUSPENDED' },
                      { id: 'admins', label: 'ADMINS' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      onClick={() => setStatusFilter(st.id)}
                      className={`px-2.5 py-1 rounded text-xs font-mono transition-colors ${
                        statusFilter === st.id
                          ? 'bg-[#141E30] text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => handleExportMembersCsv(filteredUsers)}
                  disabled={filteredUsers.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#080C14] text-xs font-medium text-slate-200 hover:bg-white/[0.06] disabled:opacity-40 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-sky-300" />
                  Export CSV ({filteredUsers.length})
                </button>
              </div>
            </div>

            {/* Account Security Password Remediation Bar (Admin Fix All / Unlock All) */}
            {(() => {
              const configuredCount = data.users.filter((u) => u.personalPasswordConfigured).length;
              const pendingCount = data.users.length - configuredCount;
              const lockedCount = data.users.filter(
                (u) =>
                  (u.personalPasswordLockedUntil &&
                    new Date(u.personalPasswordLockedUntil).getTime() > Date.now()) ||
                  Number(u.personalPasswordFailedAttempts || 0) > 0
              ).length;
              return (
                <div className="rounded-lg bg-[#080C14] border border-white/[0.08] p-3 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="font-semibold text-slate-100">
                        Account Security Passwords
                      </span>
                      <span className="font-mono text-[11px] text-emerald-300">
                        {configuredCount} Set
                      </span>
                      <span className="text-slate-600">·</span>
                      <span
                        className={`font-mono text-[11px] ${
                          pendingCount > 0 ? 'text-amber-300 font-semibold' : 'text-slate-400'
                        }`}
                      >
                        {pendingCount} Pending
                      </span>
                      {lockedCount > 0 && (
                        <>
                          <span className="text-slate-600">·</span>
                          <span className="font-mono text-[11px] text-rose-300 font-semibold">
                            {lockedCount} Locked
                          </span>
                        </>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {lockedCount > 0 && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleUnlockAllUsersPasswords}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 font-medium whitespace-nowrap"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          Unlock All ({lockedCount})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setBulkSecurityOpen((v) => !v)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded border font-medium whitespace-nowrap transition-colors ${
                          bulkSecurityOpen
                            ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                            : 'border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                        }`}
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Fix Users Passwords
                      </button>
                    </div>
                  </div>

                  {bulkSecurityOpen && (
                    <form
                      onSubmit={handleBulkFixUsersPasswords}
                      className="pt-2.5 border-t border-white/[0.07] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                    >
                      <select
                        value={bulkSecurityScope}
                        onChange={(e) =>
                          setBulkSecurityScope(
                            e.target.value as 'pending' | 'all_non_admin' | 'all_users' | 'selected'
                          )
                        }
                        aria-label="Bulk security password target scope"
                        className="sm:col-span-4 px-2.5 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 text-xs"
                      >
                        <option value="pending">
                          Pending Accounts Only ({pendingCount})
                        </option>
                        <option value="all_non_admin">
                          All Non-Admin Accounts ({data.users.filter((u) => u.role !== 'admin').length})
                        </option>
                        <option value="all_users">
                          All Accounts Including Admins ({data.users.length})
                        </option>
                        <option value="selected">
                          Selected Rows Only ({selectedUserIds.length})
                        </option>
                      </select>

                      <div className="sm:col-span-5 relative">
                        <input
                          type={showBulkSecurityPw ? 'text' : 'password'}
                          value={bulkSecurityPw}
                          onChange={(e) => setBulkSecurityPw(e.target.value)}
                          placeholder="Set security password (min 8 chars)"
                          aria-label="Bulk security password value"
                          className="w-full pl-3 pr-9 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                        />
                        <button
                          type="button"
                          onClick={() => setShowBulkSecurityPw((v) => !v)}
                          aria-label={showBulkSecurityPw ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                        >
                          {showBulkSecurityPw ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="sm:col-span-3 flex items-center justify-end gap-1.5">
                        <button
                          type="submit"
                          disabled={saving}
                          className="flex-1 sm:flex-none px-3 py-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 whitespace-nowrap"
                        >
                          {saving ? 'Applying...' : 'Apply & Encrypt'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setBulkSecurityOpen(false)}
                          aria-label="Close bulk security password drawer"
                          className="p-1.5 rounded-lg border border-white/[0.1] text-slate-400 hover:text-slate-200"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })()}

            {/* Inline Single-Member Security Password Fixer */}
            {pwEditTargetUser && (
              <div className="rounded-lg bg-[#080C14] border border-sky-400/35 p-3.5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-sky-300 uppercase">
                      Member Personal Security Password Manager
                    </div>
                    <div className="text-sm font-semibold text-slate-100">
                      {pwEditTargetUser.email}{' '}
                      <span className="text-[11px] font-mono text-slate-400">
                        ({pwEditTargetUser.role.toUpperCase()})
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPwEditTargetUser(null);
                      setPwEditValue('');
                    }}
                    className="p-1 rounded border border-white/[0.1] text-slate-400 hover:text-slate-200"
                    aria-label="Close member password manager"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form
                  onSubmit={handleAdminSetUserPersonalPassword}
                  className="flex flex-wrap items-center gap-2"
                >
                  <div className="relative flex-1 min-w-[220px]">
                    <input
                      type={showPwEditValue ? 'text' : 'password'}
                      autoFocus
                      value={pwEditValue}
                      onChange={(e) => setPwEditValue(e.target.value)}
                      placeholder="Enter new personal security password (8+ chars)"
                      aria-label={`New personal password for ${pwEditTargetUser.email}`}
                      className="w-full pl-3 pr-9 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwEditValue((v) => !v)}
                      aria-label={showPwEditValue ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                    >
                      {showPwEditValue ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={updatingUserId === pwEditTargetUser.id}
                    className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 whitespace-nowrap"
                  >
                    {updatingUserId === pwEditTargetUser.id
                      ? 'Saving...'
                      : 'Save & Sync Password'}
                  </button>

                  {pwEditTargetUser.personalPasswordConfigured &&
                    pwEditTargetUser.email.toLowerCase() !==
                      (currentAdminUser?.email || '').toLowerCase() && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          void handleResetMemberPersonalPassword(
                            pwEditTargetUser.id,
                            pwEditTargetUser.email
                          );
                          setPwEditTargetUser(null);
                        }}
                        className="px-3 py-2 rounded-lg border border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 font-medium whitespace-nowrap"
                      >
                        Force User Setup Next Login
                      </button>
                    )}
                </form>
              </div>
            )}

            {selectedUserIds.length > 0 && (
              <div className="p-3 rounded-lg bg-[#080C14] border border-sky-400/30 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-sky-300 tabular-nums">
                    {selectedUserIds.length} selected
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedUserIds([])}
                    className="text-slate-400 hover:text-slate-200 underline"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={bulkTierSlug}
                    onChange={(e) => setBulkTierSlug(e.target.value as PackageSlug)}
                    aria-label="Bulk target package tier"
                    className="px-2 py-1 rounded bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono text-xs"
                  >
                    {orderedPackageSlugs.map((slug) => (
                      <option key={slug} value={slug}>
                        {pkgDrafts[slug]?.name || slug.toUpperCase()}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleBulkUsersAction('set_package', bulkTierSlug)}
                    className="px-2.5 py-1 rounded bg-sky-500/15 border border-sky-400/35 text-sky-200 hover:bg-sky-500/25 font-medium whitespace-nowrap"
                  >
                    Apply Tier
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleBulkUsersAction('set_apptester')}
                    className="px-2.5 py-1 rounded bg-indigo-500/15 border border-indigo-400/35 text-indigo-200 hover:bg-indigo-500/25 font-medium whitespace-nowrap"
                  >
                    Set AppTester
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleBulkUsersAction('set_support')}
                    className="px-2.5 py-1 rounded bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 hover:bg-cyan-500/25 font-medium whitespace-nowrap"
                  >
                    Set Support
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleBulkUsersAction('set_member')}
                    className="px-2.5 py-1 rounded border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] font-medium whitespace-nowrap"
                  >
                    Set Member
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleBulkUsersAction('suspend')}
                    className="px-2.5 py-1 rounded bg-rose-500/15 border border-rose-400/35 text-rose-200 hover:bg-rose-500/25 font-medium whitespace-nowrap"
                  >
                    Suspend
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleBulkUsersAction('unsuspend')}
                    className="px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/25 font-medium whitespace-nowrap"
                  >
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenMailForMembers(selectedUserIds)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-semibold hover:from-sky-400 hover:to-indigo-500 whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Email Selected
                  </button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                    <th className="py-2.5 px-3 w-8">
                      <input
                        type="checkbox"
                        aria-label="Select all visible members"
                        checked={
                          filteredUsers.length > 0 &&
                          filteredUsers.every((u) => selectedUserIds.includes(u.id))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedUserIds(filteredUsers.map((u) => u.id));
                          } else {
                            setSelectedUserIds([]);
                          }
                        }}
                        className="rounded border-white/20 bg-[#06090F] accent-sky-500"
                      />
                    </th>
                    <th className="py-2.5 px-3.5 font-medium">Member</th>
                    <th className="py-2.5 px-3.5 font-medium">Role</th>
                    <th className="py-2.5 px-3.5 font-medium">Package</th>
                    <th className="py-2.5 px-3.5 font-medium">Plan Expiry</th>
                    <th className="py-2.5 px-3.5 font-medium">24H AI</th>
                    <th className="py-2.5 px-3.5 font-medium">Engagement</th>
                    <th className="py-2.5 px-3.5 font-medium">Status</th>
                    <th className="py-2.5 px-3.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-500 font-sans">
                        No members match your filter. Share an invite link so users appear here after signing in with Firebase.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const overrideCount = Object.keys(u.overrides || {}).length;
                      const isSelected = overrideTargetUser?.id === u.id;
                      const isChecked = selectedUserIds.includes(u.id);
                      const dailyLimit =
                        u.role === 'admin'
                          ? '∞'
                          : u.role === 'apptester'
                          ? String(Math.max(999, packagesBySlug[u.packageSlug]?.dailyAiLimit ?? 0))
                          : String(packagesBySlug[u.packageSlug]?.dailyAiLimit ?? 0);
                      return (
                        <tr
                          key={u.id}
                          className={`transition-colors duration-150 ${
                            isSelected
                              ? 'bg-sky-500/[0.12] hover:bg-sky-500/[0.16]'
                              : isChecked
                              ? 'bg-indigo-500/[0.08] hover:bg-indigo-500/[0.12]'
                              : 'even:bg-white/[0.022] hover:bg-sky-400/[0.06]'
                          }`}
                        >
                          <td className="py-2.5 px-3">
                            <input
                              type="checkbox"
                              aria-label={`Select ${u.email}`}
                              checked={isChecked}
                              onChange={(e) => {
                                setSelectedUserIds((prev) =>
                                  e.target.checked
                                    ? Array.from(new Set([...prev, u.id]))
                                    : prev.filter((id) => id !== u.id)
                                );
                              }}
                              className="rounded border-white/20 bg-[#06090F] accent-sky-500"
                            />
                          </td>
                          <td className="py-2.5 px-3.5 font-sans">
                            <div className="font-semibold text-slate-100">
                              {u.displayName || u.email.split('@')[0]}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400">{u.email}</div>
                            <div className="text-[10px] font-mono text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                              <span>Seen {formatTimestamp(u.lastActiveAt)}</span>
                              {u.invitedByCode && (
                                <span className="text-emerald-400">· Invite: {u.invitedByCode}</span>
                              )}
                              <span
                                className={
                                  u.emailNotificationsEnabled !== false
                                    ? 'text-slate-400'
                                    : 'text-amber-400/80'
                                }
                              >
                                · {u.emailNotificationsEnabled !== false ? 'Mail ON' : 'Mail Opt-Out'}
                              </span>
                              <span
                                className={
                                  u.personalPasswordLockedUntil &&
                                  new Date(u.personalPasswordLockedUntil).getTime() > Date.now()
                                    ? 'text-rose-400 font-semibold'
                                    : u.personalPasswordConfigured
                                    ? 'text-emerald-400'
                                    : 'text-amber-300'
                                }
                              >
                                ·{' '}
                                {u.personalPasswordLockedUntil &&
                                new Date(u.personalPasswordLockedUntil).getTime() > Date.now()
                                  ? 'PW Locked Out'
                                  : u.personalPasswordConfigured
                                  ? 'Personal PW Set'
                                  : 'PW Setup Pending'}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5">
                            {(() => {
                              const isSelfOrRoot =
                                u.email.toLowerCase() === 'sashadab06@gmail.com' ||
                                u.email.toLowerCase() ===
                                  (currentAdminUser?.email || '').toLowerCase();
                              const isRowSyncing = updatingUserId === u.id;
                              const isRowSynced = recentlySyncedUserId === u.id;
                              return (
                                <div className="space-y-1">
                                  <div
                                    role="group"
                                    aria-label={`Role toggle for ${u.email}`}
                                    className="inline-flex items-center rounded-md bg-[#080C14] border border-white/[0.1] p-0.5 gap-0.5"
                                  >
                                    {(
                                      [
                                        {
                                          id: 'member' as UserRole,
                                          label: 'Member',
                                          activeClass:
                                            'bg-slate-600/40 text-white border-slate-400/40',
                                        },
                                        {
                                          id: 'apptester' as UserRole,
                                          label: 'Tester',
                                          activeClass:
                                            'bg-indigo-500/30 text-indigo-200 border-indigo-400/45',
                                        },
                                        {
                                          id: 'support' as UserRole,
                                          label: 'Support',
                                          activeClass:
                                            'bg-cyan-500/30 text-cyan-200 border-cyan-400/45',
                                        },
                                        {
                                          id: 'admin' as UserRole,
                                          label: 'Admin',
                                          activeClass:
                                            'bg-amber-500/30 text-amber-200 border-amber-400/45',
                                        },
                                      ] as const
                                    ).map((opt) => {
                                      const active = u.role === opt.id;
                                      const disabled =
                                        isRowSyncing || (isSelfOrRoot && opt.id !== 'admin');
                                      return (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          disabled={disabled}
                                          aria-pressed={active}
                                          title={
                                            isSelfOrRoot && opt.id !== 'admin'
                                              ? 'Root Admin & active Admin session cannot be demoted'
                                              : `Switch ${u.email} to ${opt.label}`
                                          }
                                          onClick={() => {
                                            if (u.role !== opt.id) {
                                              void handleUpdateUser(u.id, { role: opt.id });
                                            }
                                          }}
                                          className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-all whitespace-nowrap ${
                                            active
                                              ? `${opt.activeClass} font-semibold shadow-sm`
                                              : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                                          } ${disabled && !active ? 'opacity-35 cursor-not-allowed' : ''}`}
                                        >
                                          {opt.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                  {isRowSyncing && (
                                    <div className="text-[10px] font-mono text-sky-300 flex items-center gap-1">
                                      <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                                      Syncing role...
                                    </div>
                                  )}
                                  {!isRowSyncing && isRowSynced && (
                                    <div className="text-[10px] font-mono text-emerald-300 flex items-center gap-1">
                                      <CheckCircle2 className="w-2.5 h-2.5" />
                                      Permissions synced
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td className="py-2.5 px-3.5">
                            <select
                              value={u.packageSlug}
                              disabled={saving || u.role === 'admin'}
                              onChange={(e) =>
                                handleUpdateUser(u.id, {
                                  packageSlug: e.target.value as PackageSlug,
                                })
                              }
                              aria-label={`Package for ${u.email}`}
                              className="px-2 py-1 rounded bg-[#080C14] border border-white/[0.12] text-slate-200 text-xs disabled:opacity-60"
                            >
                              {orderedPackageSlugs.map((slug) => (
                                <option key={slug} value={slug}>
                                  {pkgDrafts[slug]?.name || slug.toUpperCase()}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] text-slate-300">
                                {u.role === 'admin'
                                  ? 'Lifetime'
                                  : u.subscriptionExpiresAt
                                  ? new Date(u.subscriptionExpiresAt).toLocaleDateString()
                                  : 'No Expiry'}
                              </span>
                              {u.role !== 'admin' && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => handleUpdateUser(u.id, { extendDays: 30 })}
                                  title="Extend subscription expiry by 30 days"
                                  className="px-1.5 py-0.5 rounded border border-sky-400/30 bg-sky-500/10 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/20 whitespace-nowrap"
                                >
                                  +30d
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-300">
                            <div className="flex items-center gap-1.5 whitespace-nowrap">
                              <span>
                                {u.dailyAiUsed} / {dailyLimit}
                              </span>
                              {u.dailyAiUsed > 0 && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => handleResetUserAiQuota(u.id, u.email)}
                                  title="Reset 24H AI quota to 0"
                                  aria-label={`Reset 24H AI quota for ${u.email}`}
                                  className="p-1 rounded border border-white/[0.1] text-slate-400 hover:text-sky-300 hover:border-sky-400/40 transition-colors"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5 text-[11px] text-slate-400 whitespace-nowrap">
                            {u.watchlistsCount || 0} WL · {u.alertsCount || 0} Alerts
                          </td>
                          <td className="py-2.5 px-3.5">
                            <button
                              disabled={saving}
                              onClick={() =>
                                handleUpdateUser(u.id, { isSuspended: !u.isSuspended })
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                u.isSuspended
                                  ? 'border-rose-500/35 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                                  : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                              }`}
                            >
                              {u.isSuspended ? (
                                <>
                                  <UserX className="w-3 h-3" />
                                  Suspended
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3 h-3" />
                                  Active
                                </>
                              )}
                            </button>
                          </td>
                          <td className="py-2.5 px-3.5 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {u.personalPasswordLockedUntil &&
                                new Date(u.personalPasswordLockedUntil).getTime() > Date.now() && (
                                  <button
                                    type="button"
                                    disabled={updatingUserId === u.id}
                                    onClick={() => handleUnlockMemberPersonalPassword(u.id, u.email)}
                                    title={`Clear password lockout for ${u.email}`}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 text-[11px] whitespace-nowrap"
                                  >
                                    <Unlock className="w-3 h-3" />
                                    Unlock
                                  </button>
                                )}
                              <button
                                type="button"
                                disabled={updatingUserId === u.id}
                                onClick={() => {
                                  setPwEditTargetUser(u);
                                  setPwEditValue('');
                                }}
                                title={`Set or fix personal security password for ${u.email}`}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] whitespace-nowrap ${
                                  u.personalPasswordConfigured
                                    ? 'border-sky-400/30 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20'
                                    : 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 font-semibold'
                                }`}
                              >
                                <KeyRound className="w-3 h-3" />
                                {u.personalPasswordConfigured ? 'Set / Fix PW' : 'Fix Pending PW'}
                              </button>
                              {u.personalPasswordConfigured &&
                                u.email.toLowerCase() !==
                                  (currentAdminUser?.email || '').toLowerCase() &&
                                (confirmResetPwUserId === u.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() => handleResetMemberPersonalPassword(u.id, u.email)}
                                      className="px-2 py-1 rounded border border-rose-400/50 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30 text-[11px] font-semibold whitespace-nowrap"
                                    >
                                      Confirm Reset
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmResetPwUserId(null)}
                                      className="p-1 rounded border border-white/[0.1] text-slate-400 hover:text-slate-200"
                                      aria-label="Cancel password reset"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => setConfirmResetPwUserId(u.id)}
                                    title={`Clear password so ${u.email} sets a new one on next login`}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/[0.1] bg-white/[0.03] text-slate-300 hover:text-amber-200 hover:border-amber-400/35 text-[11px] whitespace-nowrap"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    Reset
                                  </button>
                                ))}
                              <button
                                type="button"
                                onClick={() => handleOpenMailForMembers([u.id])}
                                title={`Email ${u.email}`}
                                aria-label={`Email ${u.email}`}
                                className="p-1.5 rounded border border-white/[0.1] bg-white/[0.03] text-slate-300 hover:text-sky-300 hover:border-sky-400/40 transition-colors"
                              >
                                <Mail className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() =>
                                  setOverrideTargetUser((prev) => (prev?.id === u.id ? null : u))
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] text-[11px] whitespace-nowrap"
                              >
                                <Shield className="w-3 h-3 text-sky-400" />
                                Overrides{overrideCount > 0 ? ` (${overrideCount})` : ''}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Per-User Feature Override & Effective Access Inspector */}
          {overrideTargetUser && (
            <section className="xl:col-span-5 p-5 rounded-xl qb-panel border-sky-400/35 space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-white/[0.07] pb-3">
                <div>
                  <div className="text-[11px] font-mono text-sky-300">
                    EFFECTIVE ACCESS &amp; OVERRIDE INSPECTOR
                  </div>
                  <h4 className="text-sm font-semibold text-slate-100 mt-0.5">
                    {overrideTargetUser.email}
                  </h4>
                  <div className="text-xs text-slate-400 mt-0.5 font-mono">
                    Role: {overrideTargetUser.role.toUpperCase()} · Tier:{' '}
                    {overrideTargetUser.packageSlug.toUpperCase()} · 24H AI:{' '}
                    {overrideTargetUser.dailyAiUsed}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setOverrideTargetUser(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/[0.1] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] text-xs font-medium whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    Back to Members
                  </button>
                  <button
                    onClick={() => setOverrideTargetUser(null)}
                    aria-label="Close member overrides inspector"
                    className="p-1 text-slate-400 hover:text-slate-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-mono font-semibold text-slate-300 uppercase tracking-wider">
                    Real-Time Role &amp; Profile Switches
                  </div>
                  <div className="inline-flex items-center rounded-md bg-[#06090F] border border-white/[0.1] p-0.5 gap-0.5">
                    {(['member', 'apptester', 'support', 'admin'] as UserRole[]).map((roleOpt) => {
                      const active = overrideTargetUser.role === roleOpt;
                      const isSelfOrRoot =
                        overrideTargetUser.email.toLowerCase() === 'sashadab06@gmail.com' ||
                        overrideTargetUser.email.toLowerCase() ===
                          (currentAdminUser?.email || '').toLowerCase();
                      const disabled =
                        updatingUserId === overrideTargetUser.id ||
                        (isSelfOrRoot && roleOpt !== 'admin');
                      return (
                        <button
                          key={roleOpt}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            if (overrideTargetUser.role !== roleOpt) {
                              void handleUpdateUser(overrideTargetUser.id, { role: roleOpt });
                            }
                          }}
                          className={`px-2 py-0.5 rounded text-[10px] font-mono transition-colors ${
                            active
                              ? 'bg-sky-500/25 text-sky-200 border border-sky-400/45 font-semibold'
                              : 'text-slate-400 hover:text-slate-200'
                          } ${disabled && !active ? 'opacity-35 cursor-not-allowed' : ''}`}
                        >
                          {roleOpt.toUpperCase()}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Role & Status Switches */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-[#06090F] border border-white/[0.07] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-100">Account Active</div>
                      <div className="text-[10px] text-slate-400">
                        {overrideTargetUser.isSuspended ? 'Suspended from login' : 'Member can sign in'}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={!overrideTargetUser.isSuspended}
                      disabled={saving || overrideTargetUser.role === 'admin'}
                      onClick={() =>
                        handleUpdateUser(overrideTargetUser.id, {
                          isSuspended: !overrideTargetUser.isSuspended,
                        })
                      }
                      className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:opacity-40 ${
                        !overrideTargetUser.isSuspended
                          ? 'bg-emerald-500 border-emerald-400'
                          : 'bg-rose-500/25 border-rose-400/40'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          !overrideTargetUser.isSuspended ? 'translate-x-5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="p-2.5 rounded-lg bg-[#06090F] border border-white/[0.07] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-indigo-200">AppTester Mode</div>
                      <div className="text-[10px] text-slate-400">All features &amp; modes except Admin</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={overrideTargetUser.role === 'apptester'}
                      disabled={saving || overrideTargetUser.role === 'admin'}
                      onClick={() =>
                        handleUpdateUser(overrideTargetUser.id, {
                          role: overrideTargetUser.role === 'apptester' ? 'member' : 'apptester',
                        })
                      }
                      className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:opacity-40 ${
                        overrideTargetUser.role === 'apptester'
                          ? 'bg-indigo-500 border-indigo-400'
                          : 'bg-white/[0.08] border-white/[0.15]'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          overrideTargetUser.role === 'apptester' ? 'translate-x-5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Quick Suite & Mode Switches on Member Profile */}
                <div className="space-y-1.5">
                  {(
                    [
                      { key: 'crypto_market_suite' as FeatureKey, label: 'Crypto Market Features' },
                      { key: 'stock_market_suite' as FeatureKey, label: 'Stock Market Features' },
                      { key: 'alpha_zone_suite' as FeatureKey, label: 'Alpha Zone Features' },
                      { key: 'short_signals_access' as FeatureKey, label: 'Short Mode (Long & Short)' },
                    ] as const
                  ).map((item) => {
                    const currentMode: OverrideMode =
                      overrideTargetUser.overrides?.[item.key] || 'inherit';
                    const eff = computeEffectiveUserFeatureAccess(
                      overrideTargetUser,
                      featuresByKey[item.key],
                      packagesBySlug
                    );
                    const isEnabledForMember = eff.allowed;
                    return (
                      <div
                        key={item.key}
                        className="px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.07] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-100">{item.label}</div>
                          <div className="text-[10px] font-mono text-slate-400">
                            <span className={isEnabledForMember ? 'text-emerald-300' : 'text-rose-300'}>
                              {isEnabledForMember ? 'ON' : 'OFF'}
                            </span>{' '}
                            · {eff.reason}
                          </div>
                        </div>
                        <div className="inline-flex items-center gap-1 p-0.5 rounded bg-[#080C14] border border-white/[0.08] shrink-0">
                          {(['inherit', 'allow', 'deny'] as OverrideMode[]).map((m) => (
                            <button
                              key={m}
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                handleUserOverride(overrideTargetUser.id, 'set', { [item.key]: m })
                              }
                              className={`px-2 py-0.5 rounded text-[10px] font-mono transition-colors ${
                                currentMode === m
                                  ? m === 'allow'
                                    ? 'bg-emerald-500/25 text-emerald-200'
                                    : m === 'deny'
                                    ? 'bg-rose-500/25 text-rose-200'
                                    : 'bg-sky-500/25 text-sky-200'
                                  : 'text-slate-500 hover:text-slate-200'
                              }`}
                            >
                              {m === 'inherit' ? 'Default' : m === 'allow' ? 'ON' : 'OFF'}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  disabled={saving}
                  onClick={() => handleUserOverride(overrideTargetUser.id, 'grant_all')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs font-semibold hover:bg-emerald-500/25"
                >
                  Unlock All {CANONICAL_FEATURES.length} Modules
                </button>
                <button
                  disabled={saving}
                  onClick={() => handleUserOverride(overrideTargetUser.id, 'reset')}
                  className="px-3 py-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-300 text-xs font-medium hover:bg-white/[0.08]"
                >
                  Reset to Package Defaults
                </button>
              </div>

              <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#080C14] max-h-[520px] overflow-y-auto">
                {CANONICAL_FEATURES.map((feat) => {
                  const currentMode: OverrideMode =
                    overrideTargetUser.overrides?.[feat.key] || 'inherit';
                  const eff = computeEffectiveUserFeatureAccess(
                    overrideTargetUser,
                    featuresByKey[feat.key],
                    packagesBySlug
                  );
                  return (
                    <div
                      key={feat.key}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="text-slate-200 font-medium truncate">{feat.label}</div>
                        <div className="text-[10px] font-mono mt-0.5 flex items-center gap-1.5">
                          <span className={eff.allowed ? 'text-emerald-300' : 'text-rose-300'}>
                            {eff.allowed ? 'ALLOWED' : 'LOCKED'}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="text-slate-400">{eff.reason}</span>
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1 p-0.5 rounded bg-[#06090F] border border-white/[0.08] shrink-0">
                        {(['inherit', 'allow', 'deny'] as OverrideMode[]).map((m) => (
                          <button
                            key={m}
                            disabled={saving}
                            onClick={() =>
                              handleUserOverride(overrideTargetUser.id, 'set', { [feat.key]: m })
                            }
                            className={`px-2 py-1 rounded text-[11px] font-mono transition-colors ${
                              currentMode === m
                                ? m === 'allow'
                                  ? 'bg-emerald-500/25 text-emerald-200'
                                  : m === 'deny'
                                  ? 'bg-rose-500/25 text-rose-200'
                                  : 'bg-sky-500/25 text-sky-200'
                                : 'text-slate-500 hover:text-slate-200'
                            }`}
                          >
                            {m === 'inherit' ? 'Pkg' : m === 'allow' ? 'Allow' : 'Block'}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 4: DEDICATED COUPON CODES MANAGEMENT SUB-PANEL */}
      {subTab === 'coupons' && (
        <div className="space-y-6">
          <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Tag className="w-4 h-4 text-sky-400" />
                  Subscription Tier Coupon Code Manager
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Create, list, filter, edit, and toggle valid coupon codes for Free, Pro, and VIP tiers with expiration dates and usage caps.
                </p>
              </div>
              <div className="text-xs font-mono text-slate-400 tabular-nums whitespace-nowrap">
                {couponSummary.valid} valid · {couponSummary.total} total coupons
              </div>
            </div>

            {/* 4-Metric Hairline Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-white/[0.06] rounded-lg overflow-hidden border border-white/[0.08]">
              <div className="p-3.5 bg-[#080C14]">
                <div className="text-[11px] text-slate-400">Valid &amp; Active</div>
                <div className="text-lg font-mono font-bold text-emerald-300 tabular-nums mt-0.5">
                  {couponSummary.valid}
                </div>
              </div>
              <div className="p-3.5 bg-[#080C14]">
                <div className="text-[11px] text-slate-400">Paused by Admin</div>
                <div className="text-lg font-mono font-bold text-amber-300 tabular-nums mt-0.5">
                  {couponSummary.paused}
                </div>
              </div>
              <div className="p-3.5 bg-[#080C14]">
                <div className="text-[11px] text-slate-400">Expired / Limit Reached</div>
                <div className="text-lg font-mono font-bold text-rose-300 tabular-nums mt-0.5">
                  {couponSummary.expiredOrFull}
                </div>
              </div>
              <div className="p-3.5 bg-[#080C14]">
                <div className="text-[11px] text-slate-400">Total Redemptions</div>
                <div className="text-lg font-mono font-bold text-sky-300 tabular-nums mt-0.5">
                  {couponSummary.totalRedemptions}
                </div>
              </div>
            </div>

            {/* Create Coupon Form */}
            <form
              onSubmit={handleCreateCoupon}
              className="p-4 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="text-xs font-semibold text-slate-200">
                  Create Promo Discount or Access Coupon
                </div>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#06090F] border border-white/[0.09] gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCouponType('discount');
                      setCouponLabel(`${couponDiscountPct}% Off Checkout Promo`);
                    }}
                    className={`px-3 py-1 rounded-md text-[11px] font-medium transition-colors ${
                      couponType === 'discount'
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Billing Discount (%)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCouponType('access');
                      setCouponLabel('Pro Trader Access Coupon');
                    }}
                    className={`px-3 py-1 rounded-md text-[11px] font-medium transition-colors ${
                      couponType === 'access'
                        ? 'bg-sky-500/20 text-sky-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Free Access Pass
                  </button>
                </div>
              </div>

              {couponType === 'discount' && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span className="text-[11px] text-slate-400">Quick Presets:</span>
                  {[25, 30, 35].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setCouponDiscountPct(pct);
                        setCouponCodeInput(`SAVE${pct}`);
                        setCouponLabel(`${pct}% Off Billing Promo`);
                      }}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-mono tabular-nums transition-colors ${
                        couponDiscountPct === pct
                          ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                          : 'border-white/[0.1] bg-[#06090F] text-slate-300 hover:border-white/[0.2]'
                      }`}
                    >
                      {pct}% Off
                    </button>
                  ))}
                  <span className="text-[11px] text-slate-500">
                    Or enter any custom discount from 1% to 100%.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
                <div className="lg:col-span-2">
                  <label className="block text-slate-400 mb-1 whitespace-nowrap">
                    Code <span className="text-slate-600">(blank = auto)</span>
                  </label>
                  <input
                    type="text"
                    value={couponCodeInput}
                    onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase())}
                    placeholder={couponType === 'discount' ? 'SAVE25' : 'PRO2026'}
                    maxLength={32}
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono uppercase placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                  />
                </div>
                <div className={couponExpiryMode === 'custom_date' ? 'lg:col-span-2' : 'lg:col-span-3'}>
                  <label className="block text-slate-400 mb-1">Campaign / Note Label</label>
                  <input
                    type="text"
                    value={couponLabel}
                    onChange={(e) => setCouponLabel(e.target.value)}
                    placeholder={couponType === 'discount' ? '25% Off Launch Offer' : 'Pro Launch Pass'}
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 focus:outline-none focus:border-sky-400/70"
                  />
                </div>

                {couponType === 'discount' ? (
                  <>
                    <div className="lg:col-span-2">
                      <label className="block text-slate-400 mb-1">Discount %</label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={couponDiscountPct}
                        onChange={(e) =>
                          setCouponDiscountPct(Math.max(1, Math.min(100, Number(e.target.value) || 25)))
                        }
                        className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-emerald-400/35 text-emerald-200 font-mono tabular-nums focus:outline-none focus:border-emerald-400/70"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label className="block text-slate-400 mb-1">Applies To</label>
                      <select
                        value={couponAppliesTo}
                        onChange={(e) => setCouponAppliesTo(e.target.value as 'all' | 'pro' | 'vip')}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                      >
                        <option value="all">All Paid Plans</option>
                        <option value="pro">Pro Only</option>
                        <option value="vip">VIP Only</option>
                      </select>
                    </div>
                  </>
                ) : (
                  <div className="lg:col-span-3">
                    <label className="block text-slate-400 mb-1">Target Tier</label>
                    <select
                      value={couponPackage}
                      onChange={(e) => setCouponPackage(e.target.value as PackageSlug)}
                      className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                    >
                      {orderedPackageSlugs.map((slug) => (
                        <option key={slug} value={slug}>
                          {pkgDrafts[slug]?.name || slug.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="lg:col-span-1">
                  <label className="block text-slate-400 mb-1">Max Uses</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={couponMaxUses}
                    onChange={(e) => setCouponMaxUses(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono tabular-nums"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-slate-400 mb-1">Expiration Window</label>
                  <select
                    value={couponExpiryMode}
                    onChange={(e) =>
                      setCouponExpiryMode(
                        e.target.value as '7d' | '30d' | '90d' | 'custom_date' | 'never'
                      )
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                  >
                    <option value="7d">7 Days</option>
                    <option value="30d">30 Days</option>
                    <option value="90d">90 Days</option>
                    <option value="custom_date">Specific Date</option>
                    <option value="never">No Expiration</option>
                  </select>
                </div>
                {couponExpiryMode === 'custom_date' && (
                  <div className="lg:col-span-2">
                    <label className="block text-slate-400 mb-1">Expiration Date</label>
                    <input
                      type="date"
                      value={couponExpiryDate}
                      min={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => setCouponExpiryDate(e.target.value)}
                      required
                      className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-slate-500">
                  {couponType === 'discount'
                    ? 'Discount codes apply server-side in Buy Plan checkout across card, links, crypto, and bank transfers.'
                    : 'Free access passes are redeemed during Sign-In or inside the Packages view.'}
                </span>
                <button
                  type="submit"
                  disabled={saving}
                  className="py-2 px-4 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {couponType === 'discount' ? `Create ${couponDiscountPct}% Coupon` : 'Create Access Coupon'}
                </button>
              </div>
            </form>

            {/* Search & Segmented Filters */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={couponQuery}
                  onChange={(e) => setCouponQuery(e.target.value)}
                  placeholder="Search coupon codes or labels..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#080C14] border border-white/[0.07] overflow-x-auto">
                  {(['all', ...orderedPackageSlugs] as string[]).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setCouponTierFilter(tier)}
                      className={`px-2.5 py-1 rounded text-xs font-mono transition-colors whitespace-nowrap ${
                        couponTierFilter === tier
                          ? 'bg-[#141E30] text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tier.toUpperCase()}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#080C14] border border-white/[0.07]">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'valid', label: 'Valid' },
                      { id: 'paused', label: 'Paused' },
                      { id: 'inactive_issue', label: 'Expired / Full' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setCouponValidityFilter(st.id)}
                      className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                        couponValidityFilter === st.id
                          ? 'bg-[#141E30] text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Coupon List Table */}
            <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                    <th className="py-2.5 px-3.5 font-medium">Coupon Code &amp; Label</th>
                    <th className="py-2.5 px-3.5 font-medium">Benefit / Tier</th>
                    <th className="py-2.5 px-3.5 font-medium">Usage Limit</th>
                    <th className="py-2.5 px-3.5 font-medium">Expiration Date</th>
                    <th className="py-2.5 px-3.5 font-medium">Validity</th>
                    <th className="py-2.5 px-3.5 font-medium">Active Toggle</th>
                    <th className="py-2.5 px-3.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                  {filteredCoupons.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500 font-sans">
                        {(data.coupons || []).length === 0
                          ? 'No coupon codes created yet. Use the form above to create a discount or access coupon.'
                          : 'No coupon codes match your active search or filters.'}
                      </td>
                    </tr>
                  ) : (
                    filteredCoupons.map((cpn) => {
                      const validity = getCouponValidity(cpn);
                      const isEditing = editingCouponId === cpn.id;
                      const usagePct =
                        cpn.maxUses > 0 ? Math.min(100, (cpn.usedCount / cpn.maxUses) * 100) : 0;

                      return (
                        <tr
                          key={cpn.id}
                          className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors duration-150"
                        >
                          <td className="py-2.5 px-3.5">
                            <div className="font-semibold text-slate-100 tracking-wide">
                              {cpn.code}
                            </div>
                            <div className="text-[11px] font-sans text-slate-400 mt-0.5">
                              {cpn.label}
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            {cpn.couponType === 'discount' ? (
                              <div className="space-y-0.5">
                                {isEditing ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min={1}
                                      max={100}
                                      value={editCouponDiscountPct}
                                      onChange={(e) =>
                                        setEditCouponDiscountPct(
                                          Math.max(1, Math.min(100, Number(e.target.value) || 25))
                                        )
                                      }
                                      aria-label={`Discount percent for ${cpn.code}`}
                                      className="w-16 px-1.5 py-0.5 rounded bg-[#06090F] border border-emerald-400/50 text-emerald-200 text-xs"
                                    />
                                    <span className="text-emerald-300 text-xs">%</span>
                                  </div>
                                ) : (
                                  <div className="font-semibold text-emerald-300">
                                    {cpn.discountPct || 0}% Off
                                  </div>
                                )}
                                <div className="text-[10px] font-sans text-slate-400">
                                  {cpn.appliesToPackage === 'pro'
                                    ? 'Pro Plan'
                                    : cpn.appliesToPackage === 'vip'
                                    ? 'VIP Plan'
                                    : 'All Plans'}
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-0.5">
                                <div className="font-semibold text-sky-300">
                                  {cpn.targetPackageSlug.toUpperCase()}
                                </div>
                                <div className="text-[10px] font-sans text-slate-400">
                                  Access Pass
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-300">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5">
                                <span className="text-slate-500">{cpn.usedCount} /</span>
                                <input
                                  type="number"
                                  min={Math.max(1, cpn.usedCount)}
                                  max={10000}
                                  value={editCouponMaxUses}
                                  onChange={(e) =>
                                    setEditCouponMaxUses(Math.max(1, Number(e.target.value) || 1))
                                  }
                                  aria-label={`Usage limit for ${cpn.code}`}
                                  className="w-20 px-2 py-1 rounded bg-[#06090F] border border-sky-400/50 text-slate-100 text-xs"
                                />
                              </div>
                            ) : (
                              <div className="space-y-1 min-w-[92px]">
                                <div>
                                  {cpn.usedCount} / {cpn.maxUses}
                                </div>
                                <div className="h-1 w-24 rounded-full bg-white/[0.08] overflow-hidden">
                                  <div
                                    className={`h-full ${
                                      cpn.usedCount >= cpn.maxUses ? 'bg-rose-400' : 'bg-sky-400'
                                    }`}
                                    style={{ width: `${usagePct}%` }}
                                  />
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 text-[11px] text-slate-300 whitespace-nowrap">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="date"
                                  value={editCouponExpiryDate}
                                  onChange={(e) => setEditCouponExpiryDate(e.target.value)}
                                  aria-label={`Expiration date for ${cpn.code}`}
                                  className="px-2 py-1 rounded bg-[#06090F] border border-sky-400/50 text-slate-100 text-xs"
                                />
                                {editCouponExpiryDate && (
                                  <button
                                    type="button"
                                    onClick={() => setEditCouponExpiryDate('')}
                                    className="text-[10px] text-slate-400 hover:text-slate-200 underline"
                                  >
                                    Clear
                                  </button>
                                )}
                              </div>
                            ) : cpn.expiresAt ? (
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar className="w-3 h-3 text-slate-500" />
                                {new Date(cpn.expiresAt).toLocaleDateString()}
                              </span>
                            ) : (
                              <span className="text-slate-500">No Expiration</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap font-sans">
                            <span
                              className={`inline-flex items-center gap-1.5 font-medium ${
                                validity.key === 'valid'
                                  ? 'text-emerald-300'
                                  : validity.key === 'paused'
                                  ? 'text-amber-300'
                                  : 'text-rose-300'
                              }`}
                            >
                              {validity.key === 'valid' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : validity.key === 'paused' ? (
                                <Clock className="w-3.5 h-3.5" />
                              ) : (
                                <AlertCircle className="w-3.5 h-3.5" />
                              )}
                              {validity.label}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={cpn.isActive}
                              aria-label={`Toggle coupon ${cpn.code}`}
                              disabled={saving}
                              onClick={() => handleToggleCoupon(cpn.id, !cpn.isActive)}
                              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:opacity-40 ${
                                cpn.isActive
                                  ? 'bg-emerald-500 border-emerald-400'
                                  : 'bg-white/[0.08] border-white/[0.15]'
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                  cpn.isActive ? 'translate-x-4' : 'translate-x-0.5'
                                }`}
                              />
                            </button>
                          </td>
                          <td className="py-2.5 px-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {isEditing ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => handleSaveCouponEdits(cpn.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 text-[11px] whitespace-nowrap"
                                  >
                                    <Save className="w-3 h-3" />
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingCouponId(null)}
                                    className="px-2 py-1 rounded border border-white/[0.12] bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] text-[11px] whitespace-nowrap"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => copyCouponCode(cpn.code)}
                                    title="Copy Coupon Code"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-400/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 text-[11px] whitespace-nowrap"
                                  >
                                    <Copy className="w-3 h-3" />
                                    {copiedCode === `cpn:${cpn.code}` ? 'Copied' : 'Code'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => copyCouponShareUrl(cpn.code)}
                                    title="Copy Pre-Filled Sign-In Link (?coupon=...)"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] text-[11px] whitespace-nowrap"
                                  >
                                    <Link2 className="w-3 h-3" />
                                    {copiedCode === `cpnurl:${cpn.code}` ? 'Copied' : 'URL'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditCoupon(cpn)}
                                    disabled={saving}
                                    title="Edit usage limit & expiration date"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] text-[11px] whitespace-nowrap"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCoupon(cpn.id, cpn.code)}
                                    disabled={saving}
                                    aria-label={`Delete coupon ${cpn.code}`}
                                    title="Delete coupon code"
                                    className="p-1.5 rounded border border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: INVITE LINKS & UPGRADE REQUEST QUEUE */}
      {subTab === 'invites' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 p-5 sm:p-6 rounded-xl qb-panel space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Link2 className="w-4 h-4 text-sky-400" />
                Shareable Firebase Member Invite Links
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Send an invite link or copy a ready-to-share message. Invited members receive the assigned tier automatically on Firebase Sign-In.
              </p>
            </div>

            <form
              onSubmit={handleCreateInvite}
              className="p-4 rounded-lg bg-[#080C14] border border-white/[0.08] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end text-xs"
            >
              <div className="sm:col-span-4">
                <label className="block text-slate-400 mb-1">Invite Label</label>
                <input
                  type="text"
                  value={inviteLabel}
                  onChange={(e) => setInviteLabel(e.target.value)}
                  placeholder="VIP Partner Invite"
                  className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1">Tier</label>
                <select
                  value={invitePackage}
                  onChange={(e) => setInvitePackage(e.target.value as PackageSlug)}
                  className="w-full px-2 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                >
                  {orderedPackageSlugs.map((slug) => (
                    <option key={slug} value={slug}>
                      {pkgDrafts[slug]?.name || slug.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1">Max Uses</label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={inviteMaxUses}
                  onChange={(e) => setInviteMaxUses(Number(e.target.value) || 1)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1">Expiry</label>
                <select
                  value={inviteExpiryDays}
                  onChange={(e) => setInviteExpiryDays(Number(e.target.value))}
                  className="w-full px-2 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                >
                  <option value={7}>7 Days</option>
                  <option value={30}>30 Days</option>
                  <option value={90}>90 Days</option>
                  <option value={0}>No Expiry</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-2 px-3 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 inline-flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create
                </button>
              </div>
            </form>

            <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                    <th className="py-2.5 px-3 font-medium">Invite</th>
                    <th className="py-2.5 px-3 font-medium">Tier</th>
                    <th className="py-2.5 px-3 font-medium">Uses</th>
                    <th className="py-2.5 px-3 font-medium">Expires</th>
                    <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                  {data.invites.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500 font-sans">
                        No invite links created yet. Use the form above to generate one.
                      </td>
                    </tr>
                  ) : (
                    data.invites.map((inv) => (
                      <tr
                        key={inv.id}
                        className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors duration-150"
                      >
                        <td className="py-2.5 px-3 font-sans">
                          <div className="font-semibold text-slate-100">{inv.label}</div>
                          <div className="text-[11px] font-mono text-slate-400">{inv.code}</div>
                        </td>
                        <td className="py-2.5 px-3 text-sky-300">
                          {inv.assignedPackageSlug.toUpperCase()}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">
                          {inv.usedCount} / {inv.maxUses}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-400 whitespace-nowrap">
                          {inv.expiresAt ? new Date(inv.expiresAt).toLocaleDateString() : 'Never'}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => copyInviteUrl(inv.code)}
                              title="Copy Invite URL"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-400/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 text-[11px] whitespace-nowrap"
                            >
                              <Copy className="w-3 h-3" />
                              {copiedCode === inv.code ? 'Copied' : 'URL'}
                            </button>
                            <button
                              onClick={() => copyInviteShareMessage(inv)}
                              title="Copy ready-to-send invite message"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] text-[11px] whitespace-nowrap"
                            >
                              <MessageSquareShare className="w-3 h-3" />
                              {copiedCode === `msg:${inv.code}` ? 'Copied' : 'Msg'}
                            </button>
                            <button
                              onClick={() => handleToggleInvite(inv.id, !inv.isActive)}
                              disabled={saving}
                              className={`px-2 py-1 rounded border text-[11px] ${
                                inv.isActive
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                  : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                              }`}
                            >
                              {inv.isActive ? 'Active' : 'Paused'}
                            </button>
                            <button
                              onClick={() => handleDeleteInvite(inv.id, inv.label)}
                              disabled={saving}
                              aria-label={`Delete invite ${inv.label}`}
                              title="Delete invite link"
                              className="p-1.5 rounded border border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="lg:col-span-5 p-5 sm:p-6 rounded-xl qb-panel space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Package Upgrade Requests Queue
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Approve requests to upgrade member tier immediately.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#080C14] border border-white/[0.07] text-[11px] font-mono">
                <button
                  onClick={() => setRequestsFilter('pending')}
                  className={`px-2 py-1 rounded ${
                    requestsFilter === 'pending'
                      ? 'bg-[#141E30] text-amber-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Pending ({pendingRequestsCount})
                </button>
                <button
                  onClick={() => setRequestsFilter('all')}
                  className={`px-2 py-1 rounded ${
                    requestsFilter === 'all'
                      ? 'bg-[#141E30] text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  All ({data.upgradeRequests.length})
                </button>
              </div>
            </div>

            <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
              {filteredUpgradeRequests.length === 0 ? (
                <div className="p-6 rounded-lg bg-[#080C14] border border-white/[0.07] text-center text-xs text-slate-500">
                  {requestsFilter === 'pending'
                    ? 'No pending upgrade requests right now.'
                    : 'No package upgrade requests yet.'}
                </div>
              ) : (
                filteredUpgradeRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-100">
                          {req.userDisplayName || req.userEmail}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {req.userEmail} ·{' '}
                          <span className="text-slate-300">
                            {(req.currentPackageSlug || 'free').toUpperCase()} -&gt;{' '}
                            <span className="text-sky-300 font-semibold">
                              {req.requestedPackageSlug.toUpperCase()}
                            </span>
                          </span>
                        </div>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          req.status === 'approved'
                            ? 'text-emerald-300'
                            : req.status === 'declined'
                            ? 'text-rose-300'
                            : 'text-amber-300'
                        }`}
                      >
                        {req.status.toUpperCase()}
                      </span>
                    </div>

                    {req.note && <p className="text-slate-300 text-[11px]">{req.note}</p>}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[10px] font-mono text-slate-500">
                        {formatTimestamp(req.createdAt)}
                      </span>
                      {req.status === 'pending' && (
                        <div className="flex items-center gap-1.5">
                          <button
                            disabled={saving}
                            onClick={() => handleReviewUpgrade(req.id, 'approved')}
                            className="px-2.5 py-1 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/30 font-semibold text-[11px]"
                          >
                            Approve &amp; Upgrade
                          </button>
                          <button
                            disabled={saving}
                            onClick={() => handleReviewUpgrade(req.id, 'declined')}
                            className="px-2.5 py-1 rounded bg-rose-500/15 border border-rose-400/35 text-rose-200 hover:bg-rose-500/25 text-[11px]"
                          >
                            Decline
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 6: SMTP SERVER CONFIGURATION & MEMBER MAILING SYSTEM */}
      {subTab === 'mail' && (() => {
        const eligibleRecipients = (data.users || []).filter((u) => {
          if (mailAudience !== 'custom' && mailRespectOptOut && u.emailNotificationsEnabled === false) {
            return false;
          }
          switch (mailAudience) {
            case 'all':
            case 'active':
              return !u.isSuspended;
            case 'free':
            case 'pro':
            case 'vip':
              return !u.isSuspended && u.packageSlug === mailAudience;
            case 'apptesters':
              return !u.isSuspended && u.role === 'apptester';
            case 'admins':
              return u.role === 'admin';
            case 'custom':
              return customMailUserIds.includes(u.id);
            default:
              return false;
          }
        });
        const sampleRecipient = eligibleRecipients[0] || data.users[0];
        const directTokens = directRecipientEmails
          .split(/[\s,;]+/)
          .map((t) => t.trim())
          .filter(Boolean);
        const directEmailRegex = /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/;
        const directValidEmails = Array.from(
          new Set(directTokens.filter((t) => directEmailRegex.test(t)).map((t) => t.toLowerCase()))
        );
        const directInvalidTokens = directTokens.filter((t) => !directEmailRegex.test(t));

        const previewInterpolated = (text: string) => {
          const isDirect = mailComposerMode === 'direct';
          const fallbackDirectEmail = directValidEmails[0] || 'recipient@company.com';
          const name = isDirect
            ? directRecipientName.trim() || fallbackDirectEmail.split('@')[0] || 'Recipient'
            : sampleRecipient?.displayName || sampleRecipient?.email.split('@')[0] || 'Trader';
          const email = isDirect ? fallbackDirectEmail : sampleRecipient?.email || 'trader@example.com';
          const pkg = isDirect ? 'EXTERNAL' : (sampleRecipient?.packageSlug || 'pro').toUpperCase();
          return text
            .replace(/\{\{\s*name\s*\}\}/gi, name)
            .replace(/\{\{\s*email\s*\}\}/gi, email)
            .replace(/\{\{\s*package\s*\}\}/gi, pkg)
            .replace(/\{\{\s*app_url\s*\}\}/gi, window.location.origin);
        };

        const smtpServerCard = (
          <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                      <Server className="w-4 h-4 text-sky-400" />
                      Outbound SMTP Server Setup
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Configure SMTP credentials (password encrypted with AES-256-GCM at rest).
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-mono font-semibold whitespace-nowrap ${
                      smtpDraft?.lastTestStatus === 'ok'
                        ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                        : smtpDraft?.lastTestStatus === 'error'
                        ? 'border-rose-400/35 bg-rose-500/15 text-rose-300'
                        : 'border-white/[0.12] bg-white/[0.04] text-slate-400'
                    }`}
                  >
                    {smtpDraft?.lastTestStatus === 'ok'
                      ? 'VERIFIED'
                      : smtpDraft?.lastTestStatus === 'error'
                      ? 'TEST ERROR'
                      : 'UNTESTED'}
                  </span>
                </div>

                {/* Provider Quick Presets */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-mono text-slate-400">Quick Provider Presets</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'resend', label: 'Resend' },
                        { id: 'sendgrid', label: 'SendGrid' },
                        { id: 'mailgun', label: 'Mailgun' },
                        { id: 'ses', label: 'Amazon SES' },
                        { id: 'gmail', label: 'Gmail App PW' },
                      ] as const
                    ).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleApplySmtpPreset(preset.id)}
                        className="px-2.5 py-1 rounded-md border border-white/[0.1] bg-[#080C14] text-[11px] font-medium text-slate-300 hover:text-sky-300 hover:border-sky-400/35 transition-colors whitespace-nowrap"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {smtpDraft && (
                  <form onSubmit={handleSaveSmtp} className="space-y-3 text-xs">
                    <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08] flex items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold text-slate-100">Enable Outbound Mail</div>
                        <div className="text-[11px] text-slate-400">
                          Allow broadcasts and automated upgrade emails
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={smtpDraft.enabled}
                        onClick={() =>
                          setSmtpDraft((p) => (p ? { ...p, enabled: !p.enabled } : p))
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                          smtpDraft.enabled
                            ? 'bg-emerald-500 border-emerald-400'
                            : 'bg-white/[0.08] border-white/[0.15]'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                            smtpDraft.enabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-8">
                        <label className="block text-slate-400 mb-1">SMTP Host</label>
                        <input
                          type="text"
                          value={smtpDraft.host}
                          onChange={(e) =>
                            setSmtpDraft((p) => (p ? { ...p, host: e.target.value } : p))
                          }
                          placeholder="smtp.resend.com"
                          className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-slate-400 mb-1">Port</label>
                        <input
                          type="number"
                          min={1}
                          max={65535}
                          value={smtpDraft.port}
                          onChange={(e) =>
                            setSmtpDraft((p) =>
                              p ? { ...p, port: Number(e.target.value) || 587 } : p
                            )
                          }
                          className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-slate-400 mb-1">Encryption Mode</label>
                        <select
                          value={smtpDraft.securityMode}
                          onChange={(e) =>
                            setSmtpDraft((p) =>
                              p
                                ? { ...p, securityMode: e.target.value as SmtpSecurityMode }
                                : p
                            )
                          }
                          className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
                        >
                          <option value="starttls">STARTTLS (587)</option>
                          <option value="smtps">SMTPS / SSL (465)</option>
                          <option value="plain">Plain (Relay)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">SMTP Username</label>
                        <input
                          type="text"
                          value={smtpDraft.username}
                          onChange={(e) =>
                            setSmtpDraft((p) => (p ? { ...p, username: e.target.value } : p))
                          }
                          placeholder="apikey or user@domain"
                          className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 placeholder:text-slate-600"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1">
                        SMTP Password / API Key{' '}
                        {smtpDraft.hasPassword && (
                          <span className="text-emerald-400 font-mono text-[10px]">
                            (encrypted credential saved)
                          </span>
                        )}
                      </label>
                      <div className="relative">
                        <input
                          type={showSmtpPassword ? 'text' : 'password'}
                          value={smtpPasswordInput}
                          onChange={(e) => setSmtpPasswordInput(e.target.value)}
                          placeholder={
                            smtpDraft.hasPassword
                              ? 'Leave blank to keep saved password'
                              : 'Enter SMTP password or API token'
                          }
                          className="w-full pl-3 pr-9 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 placeholder:text-slate-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowSmtpPassword((v) => !v)}
                          aria-label={showSmtpPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                        >
                          {showSmtpPassword ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-slate-400 mb-1">From Display Name</label>
                        <input
                          type="text"
                          value={smtpDraft.fromName}
                          onChange={(e) =>
                            setSmtpDraft((p) => (p ? { ...p, fromName: e.target.value } : p))
                          }
                          className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">From Email Address</label>
                        <input
                          type="email"
                          value={smtpDraft.fromEmail}
                          onChange={(e) =>
                            setSmtpDraft((p) => (p ? { ...p, fromEmail: e.target.value } : p))
                          }
                          placeholder="alerts@yourdomain.com"
                          className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 placeholder:text-slate-600"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1">Reply-To Address (optional)</label>
                      <input
                        type="email"
                        value={smtpDraft.replyTo}
                        onChange={(e) =>
                          setSmtpDraft((p) => (p ? { ...p, replyTo: e.target.value } : p))
                        }
                        placeholder="support@yourdomain.com"
                        className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 placeholder:text-slate-600"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#080C14] border border-white/[0.08] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={smtpDraft.autoWelcomeEmail}
                          onChange={(e) =>
                            setSmtpDraft((p) =>
                              p ? { ...p, autoWelcomeEmail: e.target.checked } : p
                            )
                          }
                          className="accent-sky-500"
                        />
                        <span className="text-[11px] text-slate-200">Auto-Welcome New Members</span>
                      </label>
                      <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#080C14] border border-white/[0.08] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={smtpDraft.autoUpgradeEmail}
                          onChange={(e) =>
                            setSmtpDraft((p) =>
                              p ? { ...p, autoUpgradeEmail: e.target.checked } : p
                            )
                          }
                          className="accent-sky-500"
                        />
                        <span className="text-[11px] text-slate-200">Auto-Email on Upgrade</span>
                      </label>
                    </div>

                    {smtpDraft.lastTestError && (
                      <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[11px] font-mono text-rose-300">
                        Last error: {smtpDraft.lastTestError}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="submit"
                        disabled={Boolean(smtpBusy)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 whitespace-nowrap"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {smtpBusy === 'save' ? 'Saving...' : 'Save SMTP Settings'}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(smtpBusy)}
                        onClick={() => handleTestSmtp(false)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] disabled:opacity-50 whitespace-nowrap"
                      >
                        {smtpBusy === 'verify' ? 'Verifying...' : 'Verify Connection'}
                      </button>
                    </div>
                  </form>
                )}

                <div className="pt-3 border-t border-white/[0.07] space-y-2 text-xs">
                  <label className="block text-slate-400">Send Test Email</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="email"
                      value={smtpTestEmail}
                      onChange={(e) => setSmtpTestEmail(e.target.value)}
                      placeholder="recipient@domain.com"
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 placeholder:text-slate-600"
                    />
                    <button
                      type="button"
                      disabled={Boolean(smtpBusy) || !smtpTestEmail.trim()}
                      onClick={() => handleTestSmtp(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 font-semibold whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {smtpBusy === 'send_test' ? 'Sending...' : 'Send Test'}
                    </button>
                  </div>
                </div>
              </section>
        );

        return (
          <Suspense fallback={<AdminTabFallback />}>
            <MailMarketingHub
              packages={orderedPackageSlugs.map((slug) => data.packages.find((p) => p.slug === slug)!).filter(Boolean)}
              users={data.users}
              campaigns={mailCampaigns}
              smtpDraft={smtpDraft}
              smtpBusy={smtpBusy}
              onRefreshCampaigns={loadMailAndSmtp}
              onSendDigest={handleSendMarketDigest}
              onFeedback={setFeedback}
              smtpPanelSlot={smtpServerCard}
              initialCustomUserIds={mailAudience === 'custom' && customMailUserIds.length > 0 ? customMailUserIds : undefined}
            />
          </Suspense>
        );
      })()}

      {/* TAB 7: USAGE, ENGAGEMENT & SUBSCRIPTION ANALYTICS */}
      {subTab === 'analytics' && (() => {
        const analytics = analyticsData || data.analytics;
        if (!analytics) {
          return (
            <div className="p-8 rounded-xl qb-panel text-center text-xs text-slate-400">
              Loading analytics metrics...
            </div>
          );
        }
        const optInPct =
          analytics.totalMembers > 0
            ? Math.round((analytics.emailOptInCount / analytics.totalMembers) * 100)
            : 0;

        return (
          <div className="space-y-6">
            {/* 4-Card KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-px bg-white/[0.06] rounded-xl overflow-hidden border border-white/[0.08]">
              <div className="p-4 bg-[#080C14] space-y-1">
                <div className="text-[11px] text-slate-400">Active / Suspended Members</div>
                <div className="text-xl font-mono font-bold text-emerald-300 tabular-nums">
                  {analytics.activeMembers}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    / {analytics.suspendedMembers} susp.
                  </span>
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  {analytics.totalMembers} total accounts
                </div>
              </div>

              <div className="p-4 bg-[#080C14] space-y-1">
                <div className="text-[11px] text-slate-400">7-Day Member Growth</div>
                <div className="text-xl font-mono font-bold text-sky-300 tabular-nums">
                  +{analytics.subscribedMembers7d}
                </div>
                <div className="text-[11px] font-mono text-slate-500">New signups last 7 days</div>
              </div>

              <div className="p-4 bg-[#080C14] space-y-1">
                <div className="text-[11px] text-slate-400">Alerts &amp; Watchlists</div>
                <div className="text-xl font-mono font-bold text-slate-50 tabular-nums">
                  {analytics.totalAlertsCount}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    · {analytics.totalWatchlistsCount} lists
                  </span>
                </div>
                <div className="text-[11px] font-mono text-slate-500">Active platform engagement</div>
              </div>

              <div className="p-4 bg-[#080C14] space-y-1">
                <div className="text-[11px] text-slate-400">Outbound Mail &amp; Opt-In</div>
                <div className="text-xl font-mono font-bold text-indigo-300 tabular-nums">
                  {analytics.totalEmailsSent}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    ({optInPct}% opt-in)
                  </span>
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  Across {analytics.totalCampaigns} campaign(s)
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Tier Distribution */}
              <section className="lg:col-span-5 p-5 sm:p-6 rounded-xl qb-panel space-y-4">
                <div className="border-b border-white/[0.07] pb-3">
                  <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-sky-400" />
                    Subscription Tier Breakdown
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Share of registered accounts across Free, Pro, and VIP packages
                  </p>
                </div>
                <div className="space-y-4">
                  {analytics.tierBreakdown.map((tier) => (
                    <div key={tier.slug} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-200">{tier.name}</span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {tier.count} members ({tier.pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          style={{ width: `${tier.pct}%` }}
                          className={`h-full transition-all duration-500 ${
                            tier.slug === 'vip'
                              ? 'bg-amber-400'
                              : tier.slug === 'pro'
                              ? 'bg-sky-400'
                              : 'bg-slate-400'
                          }`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Invite Attribution Leaderboard */}
              <section className="lg:col-span-7 p-5 sm:p-6 rounded-xl qb-panel space-y-3">
                <div className="border-b border-white/[0.07] pb-3">
                  <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                    <Ticket className="w-4 h-4 text-emerald-400" />
                    Invite Attribution Leaderboard
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Highest-converting Firebase invite links by total redemptions
                  </p>
                </div>
                <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                        <th className="py-2 px-3 font-medium">Code &amp; Label</th>
                        <th className="py-2 px-3 font-medium">Assigned Tier</th>
                        <th className="py-2 px-3 font-medium">Redemptions</th>
                        <th className="py-2 px-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                      {analytics.inviteLeaderboard.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-500 font-sans">
                            No invite links created yet.
                          </td>
                        </tr>
                      ) : (
                        analytics.inviteLeaderboard.map((inv) => (
                          <tr key={inv.code} className="even:bg-white/[0.022]">
                            <td className="py-2 px-3 font-sans">
                              <div className="font-mono font-semibold text-sky-300">{inv.code}</div>
                              <div className="text-[11px] text-slate-400">{inv.label}</div>
                            </td>
                            <td className="py-2 px-3 text-slate-200">
                              {inv.assignedPackageSlug.toUpperCase()}
                            </td>
                            <td className="py-2 px-3 text-slate-200">
                              {inv.usedCount} / {inv.maxUses}
                            </td>
                            <td className="py-2 px-3">
                              <span
                                className={
                                  inv.isActive ? 'text-emerald-300' : 'text-slate-500'
                                }
                              >
                                {inv.isActive ? 'ACTIVE' : 'PAUSED'}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            {/* Top Engaged Power Users */}
            <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
              <div className="border-b border-white/[0.07] pb-3 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                    <Users className="w-4 h-4 text-indigo-400" />
                    Top Engaged Power Users
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Ranked by 24H Gemini AI usage, active alerts, and saved watchlists
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                      <th className="py-2.5 px-3.5 font-medium">Member</th>
                      <th className="py-2.5 px-3.5 font-medium">Package</th>
                      <th className="py-2.5 px-3.5 font-medium">24H AI Calls</th>
                      <th className="py-2.5 px-3.5 font-medium">Alerts</th>
                      <th className="py-2.5 px-3.5 font-medium">Watchlists</th>
                      <th className="py-2.5 px-3.5 font-medium">Last Active</th>
                      <th className="py-2.5 px-3.5 font-medium text-right">Quick Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                    {analytics.topPowerUsers.map((u) => (
                      <tr key={u.id} className="even:bg-white/[0.022] hover:bg-sky-400/[0.06]">
                        <td className="py-2.5 px-3.5 font-sans">
                          <div className="font-semibold text-slate-100">
                            {u.displayName || u.email.split('@')[0]}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">{u.email}</div>
                        </td>
                        <td className="py-2.5 px-3.5 text-sky-300">
                          {u.packageSlug.toUpperCase()}
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-200">{u.dailyAiUsed}</td>
                        <td className="py-2.5 px-3.5 text-slate-300">{u.alertsCount}</td>
                        <td className="py-2.5 px-3.5 text-slate-300">{u.watchlistsCount}</td>
                        <td className="py-2.5 px-3.5 text-slate-400 whitespace-nowrap">
                          {formatTimestamp(u.lastActiveAt)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleOpenMailForMembers([u.id])}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:text-sky-300 text-[11px] whitespace-nowrap"
                          >
                            <Mail className="w-3 h-3" />
                            Email
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        );
      })()}

      {/* TAB 5: WEBSITE POLICY, ANNOUNCEMENTS, PASSWORD LOCK, LIVE ENGINE, AI LEDGER & AUDIT LOG */}
      {subTab === 'system' && (
        <div className="space-y-6">
          <Suspense fallback={<AdminTabFallback />}>
            <GlobalRiskControlsPanel />
          </Suspense>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Website Access & Maintenance Policy */}
            <section className="lg:col-span-6 p-5 sm:p-6 rounded-xl qb-panel space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-amber-400" />
                    Website Access, Registration &amp; Maintenance Policy
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Control who can register via Firebase and toggle website-wide maintenance mode.
                  </p>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-100">Maintenance Mode</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Non-admin members see a scheduled maintenance notice. Admins always retain full access.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={platformDraft.maintenanceMode}
                    onClick={() =>
                      setPlatformDraft((p) => ({ ...p, maintenanceMode: !p.maintenanceMode }))
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                      platformDraft.maintenanceMode
                        ? 'bg-amber-500 border-amber-400'
                        : 'bg-white/[0.08] border-white/[0.15]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        platformDraft.maintenanceMode ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-100">Allow New Firebase Sign-Ups</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      When OFF, only existing member records and Root Admin can enter the workspace.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={platformDraft.allowNewRegistrations}
                    onClick={() =>
                      setPlatformDraft((p) => ({
                        ...p,
                        allowNewRegistrations: !p.allowNewRegistrations,
                      }))
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                      platformDraft.allowNewRegistrations
                        ? 'bg-emerald-500 border-emerald-400'
                        : 'bg-white/[0.08] border-white/[0.15]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        platformDraft.allowNewRegistrations ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-100">Require Valid Invite Link to Join</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      When ON, brand-new users must open a valid <span className="font-mono">/?invite=</span> link to register.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={platformDraft.requireInviteToJoin}
                    onClick={() =>
                      setPlatformDraft((p) => ({
                        ...p,
                        requireInviteToJoin: !p.requireInviteToJoin,
                      }))
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                      platformDraft.requireInviteToJoin
                        ? 'bg-sky-500 border-sky-400'
                        : 'bg-white/[0.08] border-white/[0.15]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        platformDraft.requireInviteToJoin ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-100">Default Auto-Scan Cadence</div>
                    <div className="text-[11px] text-slate-400">
                      Default market refresh interval pushed to newly loaded sessions
                    </div>
                  </div>
                  <select
                    value={platformDraft.defaultScanIntervalSec}
                    onChange={(e) =>
                      setPlatformDraft((p) => ({
                        ...p,
                        defaultScanIntervalSec: Number(e.target.value),
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                  >
                    <option value={15}>15s (Ultra-Fast)</option>
                    <option value={30}>30s</option>
                    <option value={45}>45s (Default)</option>
                    <option value={60}>60s</option>
                    <option value={120}>120s</option>
                    <option value={300}>300s</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  onClick={() => handleSavePlatformSettings()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  Save Website Policy
                </button>
              </div>
            </section>

            {/* Site-Wide Announcement Banner + Master Website Password */}
            <div className="lg:col-span-6 space-y-6">
              <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-sky-400" />
                      Site-Wide Announcement Banner
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Broadcast live updates, release notes, or market alerts across the top of every member&apos;s workspace.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={platformDraft.bannerEnabled}
                    onClick={() =>
                      setPlatformDraft((p) => ({ ...p, bannerEnabled: !p.bannerEnabled }))
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                      platformDraft.bannerEnabled
                        ? 'bg-sky-500 border-sky-400'
                        : 'bg-white/[0.08] border-white/[0.15]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        platformDraft.bannerEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
                  <div className="sm:col-span-8">
                    <label className="block text-slate-400 mb-1">Banner Title</label>
                    <input
                      type="text"
                      value={platformDraft.bannerTitle}
                      onChange={(e) =>
                        setPlatformDraft((p) => ({ ...p, bannerTitle: e.target.value }))
                      }
                      placeholder="Qubrix v2.7.0 Live Calibration Update"
                      className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-slate-400 mb-1">Severity Style</label>
                    <select
                      value={platformDraft.bannerSeverity}
                      onChange={(e) =>
                        setPlatformDraft((p) => ({
                          ...p,
                          bannerSeverity: e.target.value as BannerSeverity,
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 font-mono"
                    >
                      <option value="info">Info (Sky)</option>
                      <option value="success">Success (Emerald)</option>
                      <option value="warning">Warning (Amber)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-12">
                    <label className="block text-slate-400 mb-1">Banner Message</label>
                    <input
                      type="text"
                      value={platformDraft.bannerMessage}
                      onChange={(e) =>
                        setPlatformDraft((p) => ({ ...p, bannerMessage: e.target.value }))
                      }
                      placeholder="Pro & VIP tiers now include automated 1D/2D/3D settlement proof exports."
                      className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] font-mono text-slate-400">
                    Status: {platformDraft.bannerEnabled ? 'LIVE TO ALL USERS' : 'HIDDEN'}
                  </span>
                  <button
                    onClick={() => handleSavePlatformSettings()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Publish Banner Settings
                  </button>
                </div>
              </section>

              {/* Mandatory Per-User Security Policy Summary */}
              <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-emerald-400" />
                      Mandatory Per-User Personal Password Policy
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Every Member, Support Agent, AppTester, and Admin verifies with their own salted scrypt personal password.
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-emerald-300">
                    ALWAYS ENFORCED
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Shared website master passwords are retired. Rotate your own personal password in Settings, or reset/unlock any member&apos;s personal password from the Members tab.
                </p>
              </section>
            </div>
          </div>

          {/* Manual & Automatic Payment Links Gateway Manager */}
          <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-emerald-400" />
                  Pre-Login &amp; Terminal Payment Links Gateway (Manual &amp; Automatic)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Configure the checkout links visitors see on the Login Buy Package screen. Automatic payments send login details immediately upon completion; manual payments send an instant confirmation email and enter the Billing Review queue.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleSavePlatformSettings()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-emerald-500 to-sky-600 text-white text-xs font-semibold hover:from-emerald-400 hover:to-sky-500 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                Save Payment Links
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Automatic Payment Links */}
              <div className="p-4 rounded-xl bg-[#080C14] border border-white/[0.08] space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-sky-400" />
                    <h4 className="text-xs font-semibold text-slate-100">
                      Automatic Payment Links (Instant Activation)
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono text-sky-300">
                    {(platformDraft.automaticPaymentLinks || []).length} configured
                  </span>
                </div>

                <div className="space-y-2">
                  {(platformDraft.automaticPaymentLinks || []).length === 0 ? (
                    <div className="p-3 rounded-lg border border-dashed border-white/[0.1] text-[11px] text-slate-500">
                      No custom automatic payment links added yet. Add Stripe Payment Links, LemonSqueezy, Paddle, or automated gateway URLs below.
                    </div>
                  ) : (
                    (platformDraft.automaticPaymentLinks || []).map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-lg bg-[#06090F] border border-white/[0.08] flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-semibold text-slate-100 flex items-center gap-2">
                            <span className="truncate">{item.label}</span>
                            <span className="text-[10px] font-mono text-slate-400">{item.provider}</span>
                          </div>
                          {isSafeHttpsLinkUrl(item.url) && (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-mono text-sky-400 hover:underline break-all"
                            >
                              {item.url}
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          )}
                          {item.instructions && (
                            <div className="text-[11px] text-slate-400">{item.instructions}</div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleTogglePaymentLink('automatic', item.id)}
                            className={`px-2 py-1 rounded text-[10px] font-mono font-semibold border whitespace-nowrap ${
                              item.enabled
                                ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                                : 'border-white/[0.12] bg-white/[0.04] text-slate-400'
                            }`}
                          >
                            {item.enabled ? 'ENABLED' : 'PAUSED'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePaymentLink('automatic', item.id)}
                            className="p-1.5 rounded border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                            aria-label={`Delete ${item.label}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Add Automatic Payment Link */}
                <div className="p-3 rounded-lg bg-[#06090F] border border-white/[0.08] space-y-2.5 text-xs">
                  <div className="text-[11px] font-semibold text-slate-300">Add Automatic Payment Link</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newAutoLink.label}
                      onChange={(e) => setNewAutoLink((s) => ({ ...s, label: e.target.value }))}
                      placeholder="Label (e.g. Stripe Instant Checkout)"
                      className="px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
                    />
                    <input
                      type="text"
                      value={newAutoLink.provider}
                      onChange={(e) => setNewAutoLink((s) => ({ ...s, provider: e.target.value }))}
                      placeholder="Provider (e.g. Stripe / LemonSqueezy)"
                      className="px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
                    />
                  </div>
                  <input
                    type="url"
                    value={newAutoLink.url}
                    onChange={(e) => setNewAutoLink((s) => ({ ...s, url: e.target.value }))}
                    placeholder="https://buy.stripe.com/..."
                    className="w-full px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] font-mono text-slate-100"
                  />
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={newAutoLink.instructions}
                      onChange={(e) => setNewAutoLink((s) => ({ ...s, instructions: e.target.value }))}
                      placeholder="Optional buyer instructions..."
                      className="flex-1 px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleAddPaymentLink('automatic')}
                      className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-200 font-semibold hover:bg-sky-500/30 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Auto Link
                    </button>
                  </div>
                </div>

                {/* Webhook Endpoint & Secret for External Automatic Gateways */}
                {webhookInfo && (
                  <div className="p-3 rounded-lg bg-sky-500/[0.06] border border-sky-500/25 space-y-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sky-200">
                        Automatic Payment Webhook Callback
                      </span>
                      <button
                        type="button"
                        onClick={handleRotateWebhookSecret}
                        disabled={saving}
                        className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 font-mono whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Rotate Secret
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 px-2 py-1.5 rounded bg-[#06090F] border border-white/[0.08] font-mono text-slate-200 truncate">
                        {webhookInfo.webhookUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(webhookInfo.webhookUrl).catch(() => {});
                          setCopiedWebhookField('url');
                          setTimeout(() => setCopiedWebhookField(null), 1500);
                        }}
                        className="px-2 py-1 rounded border border-white/[0.12] text-slate-200 hover:bg-white/[0.06] whitespace-nowrap shrink-0"
                      >
                        {copiedWebhookField === 'url' ? 'Copied' : 'Copy URL'}
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 px-2 py-1.5 rounded bg-[#06090F] border border-white/[0.08] font-mono text-slate-200 truncate">
                        {showWebhookSecret
                          ? webhookInfo.webhookSecret
                          : '••••••••••••••••••••••••••••••••'}
                      </code>
                      <button
                        type="button"
                        onClick={() => setShowWebhookSecret((s) => !s)}
                        className="px-2 py-1 rounded border border-white/[0.12] text-slate-300 whitespace-nowrap shrink-0"
                      >
                        {showWebhookSecret ? 'Hide' : 'Reveal'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(webhookInfo.webhookSecret).catch(() => {});
                          setCopiedWebhookField('secret');
                          setTimeout(() => setCopiedWebhookField(null), 1500);
                        }}
                        className="px-2 py-1 rounded border border-white/[0.12] text-slate-200 hover:bg-white/[0.06] whitespace-nowrap shrink-0"
                      >
                        {copiedWebhookField === 'secret' ? 'Copied' : 'Copy Secret'}
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-400">
                      Send header <span className="font-mono text-slate-300">x-qubrix-webhook-secret</span> (or HMAC-SHA256 in <span className="font-mono text-slate-300">x-qubrix-signature</span>) with <span className="font-mono text-slate-300">{`{ orderRef, paid: true, txRef }`}</span> to trigger automatic email delivery of login details.
                    </p>
                  </div>
                )}
              </div>

              {/* Manual Payment Links */}
              <div className="p-4 rounded-xl bg-[#080C14] border border-white/[0.08] space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-amber-400" />
                    <h4 className="text-xs font-semibold text-slate-100">
                      Manual Payment Links (Confirmation Email + Review Queue)
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono text-amber-300">
                    {(platformDraft.manualPaymentLinks || []).length} configured
                  </span>
                </div>

                <div className="space-y-2">
                  {(platformDraft.manualPaymentLinks || []).length === 0 ? (
                    <div className="p-3 rounded-lg border border-dashed border-white/[0.1] text-[11px] text-slate-500">
                      No manual payment links added yet. Add Wise Pay Links, PayPal.me, Revolut, Payoneer, or regional transfer portal URLs below.
                    </div>
                  ) : (
                    (platformDraft.manualPaymentLinks || []).map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-lg bg-[#06090F] border border-white/[0.08] flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-semibold text-slate-100 flex items-center gap-2">
                            <span className="truncate">{item.label}</span>
                            <span className="text-[10px] font-mono text-slate-400">{item.provider}</span>
                          </div>
                          {isSafeHttpsLinkUrl(item.url) && (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-300 hover:underline break-all"
                            >
                              {item.url}
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          )}
                          {item.instructions && (
                            <div className="text-[11px] text-slate-400">{item.instructions}</div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleTogglePaymentLink('manual', item.id)}
                            className={`px-2 py-1 rounded text-[10px] font-mono font-semibold border whitespace-nowrap ${
                              item.enabled
                                ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                                : 'border-white/[0.12] bg-white/[0.04] text-slate-400'
                            }`}
                          >
                            {item.enabled ? 'ENABLED' : 'PAUSED'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePaymentLink('manual', item.id)}
                            className="p-1.5 rounded border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                            aria-label={`Delete ${item.label}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Add Manual Payment Link */}
                <div className="p-3 rounded-lg bg-[#06090F] border border-white/[0.08] space-y-2.5 text-xs">
                  <div className="text-[11px] font-semibold text-slate-300">Add Manual Payment Link</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newManualLink.label}
                      onChange={(e) => setNewManualLink((s) => ({ ...s, label: e.target.value }))}
                      placeholder="Label (e.g. Wise Direct Pay Link)"
                      className="px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
                    />
                    <input
                      type="text"
                      value={newManualLink.provider}
                      onChange={(e) => setNewManualLink((s) => ({ ...s, provider: e.target.value }))}
                      placeholder="Provider (e.g. Wise / PayPal.me)"
                      className="px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
                    />
                  </div>
                  <input
                    type="url"
                    value={newManualLink.url}
                    onChange={(e) => setNewManualLink((s) => ({ ...s, url: e.target.value }))}
                    placeholder="https://wise.com/pay/..."
                    className="w-full px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] font-mono text-slate-100"
                  />
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={newManualLink.instructions}
                      onChange={(e) => setNewManualLink((s) => ({ ...s, instructions: e.target.value }))}
                      placeholder="Instructions shown to buyer before submitting reference..."
                      className="flex-1 px-2.5 py-2 rounded-lg bg-[#0B1019] border border-white/[0.12] text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleAddPaymentLink('manual')}
                      className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 font-semibold hover:bg-amber-500/30 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Manual Link
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Live Quant & ML Engine Operations */}
          <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-indigo-400" />
                  Live Quant, Radar &amp; ML Calibration Operations
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Trigger immediate Binance/Bybit rescans, settle due 1D/2D/3D forecasts &amp; Bull/Bear calls, or retrain the closed-loop ML model.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'rescan_market', label: 'Force Market Rescan' },
                    { id: 'grade_all', label: 'Grade Calls & Forecasts' },
                    { id: 'snapshot_radar', label: 'Snapshot Radar Leaders' },
                    { id: 'retrain_ml', label: 'Retrain ML Calibration' },
                  ] as const
                ).map((op) => (
                  <button
                    key={op.id}
                    disabled={Boolean(systemActionBusy)}
                    onClick={() => handleSystemAction(op.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-slate-200 disabled:opacity-50 whitespace-nowrap"
                  >
                    {systemActionBusy === op.id ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-sky-400" />
                    )}
                    {op.label}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={Boolean(systemActionBusy)}
                  onClick={handleRunRetentionCleanup}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 hover:bg-amber-500/20 text-xs font-medium text-amber-200 disabled:opacity-50 whitespace-nowrap"
                >
                  {systemActionBusy === 'retention_cleanup' ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-300" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
                  )}
                  Run Retention Cleanup
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-px bg-white/[0.06] rounded-lg overflow-hidden border border-white/[0.08] text-xs">
              <div className="p-3 bg-[#080C14]">
                <div className="text-slate-400">ML Version</div>
                <div className="font-mono font-semibold text-slate-100 mt-0.5">
                  {telemetry.mlEngineVersion}
                </div>
              </div>
              <div className="p-3 bg-[#080C14]">
                <div className="text-slate-400">Calibrated Samples</div>
                <div className="font-mono font-semibold text-slate-100 mt-0.5 tabular-nums">
                  {telemetry.mlSampleCount}
                </div>
              </div>
              <div className="p-3 bg-[#080C14]">
                <div className="text-slate-400">Goal Hit Rate</div>
                <div className="font-mono font-semibold text-emerald-300 mt-0.5 tabular-nums">
                  {telemetry.mlGoalHitRatePct !== null
                    ? `${telemetry.mlGoalHitRatePct.toFixed(1)}%`
                    : '—'}
                </div>
              </div>
              <div className="p-3 bg-[#080C14]">
                <div className="text-slate-400">Directional Acc</div>
                <div className="font-mono font-semibold text-sky-300 mt-0.5 tabular-nums">
                  {telemetry.mlDirectionalAccPct !== null
                    ? `${telemetry.mlDirectionalAccPct.toFixed(1)}%`
                    : '—'}
                </div>
              </div>
              <div className="p-3 bg-[#080C14]">
                <div className="text-slate-400">Bull/Bear Ledger</div>
                <div className="font-mono font-semibold text-slate-100 mt-0.5 tabular-nums">
                  {telemetry.bullBearTotalCalls} ({telemetry.bullBearPendingCalls} open)
                </div>
              </div>
              <div className="p-3 bg-[#080C14]">
                <div className="text-slate-400">Forecast Snapshots</div>
                <div className="font-mono font-semibold text-slate-100 mt-0.5 tabular-nums">
                  {telemetry.forecastSnapshotsCount}
                </div>
              </div>
            </div>

            {/* Live Infrastructure & Provider Health Telemetry */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
              <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] flex items-center justify-between text-xs font-mono">
                <span className="text-slate-400">Active WS Subscribers</span>
                <span className="font-bold text-sky-300 tabular-nums">
                  {telemetry.activeWsClients ?? 0} live
                </span>
              </div>
              <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] flex items-center justify-between text-xs font-mono">
                <span className="text-slate-400">Open Paper Trades</span>
                <span className="font-bold text-emerald-300 tabular-nums">
                  {telemetry.paperOpenCount ?? 0} positions
                </span>
              </div>
              <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] flex items-center justify-between text-xs font-mono">
                <span className="text-slate-400">Providers Online</span>
                <span className="font-bold text-slate-100 tabular-nums">
                  {(telemetry.providerHealth || []).filter((p) => p.ok).length} /{' '}
                  {(telemetry.providerHealth || []).length}
                </span>
              </div>
            </div>

            {Array.isArray(telemetry.providerHealth) && telemetry.providerHealth.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                {telemetry.providerHealth.map((ph) => (
                  <div
                    key={ph.name}
                    className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                      ph.ok
                        ? 'bg-emerald-500/[0.06] border-emerald-500/25'
                        : 'bg-rose-500/[0.08] border-rose-500/30'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-100 truncate">{ph.name}</div>
                      <div className="text-[10px] font-mono text-slate-400 truncate">
                        {ph.detail || (ph.ok ? 'Connected' : 'Degraded')}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className={ph.ok ? 'text-emerald-300 font-semibold' : 'text-rose-300 font-semibold'}>
                        {ph.ok ? 'OK' : 'DOWN'}
                      </div>
                      <div className="text-[10px] text-slate-400">{ph.latencyMs}ms</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* AI Spend Ledger + Admin Audit Trail */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Bot className="w-4 h-4 text-indigo-400" />
                  Recent Gemini AI Usage Ledger ({data.recentAiUsage.length})
                </h3>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  All-time: {telemetry.aiCallsTotal} calls
                </span>
              </div>
              <div className="overflow-x-auto rounded-lg border border-white/[0.08] max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                      <th className="py-2 px-3 font-medium">Member</th>
                      <th className="py-2 px-3 font-medium">Endpoint</th>
                      <th className="py-2 px-3 font-medium">Tokens</th>
                      <th className="py-2 px-3 font-medium">Cost</th>
                      <th className="py-2 px-3 font-medium">When</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums text-[11px]">
                    {data.recentAiUsage.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500 font-sans">
                          No Gemini AI requests recorded yet.
                        </td>
                      </tr>
                    ) : (
                      data.recentAiUsage.map((row) => (
                        <tr
                          key={row.id}
                          className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors"
                        >
                          <td className="py-2 px-3 text-slate-200 max-w-[140px] truncate">
                            {row.userEmail}
                          </td>
                          <td className="py-2 px-3 text-slate-400">{row.endpoint}</td>
                          <td className="py-2 px-3 text-slate-300">
                            {row.promptTokens + row.completionTokens}
                          </td>
                          <td className="py-2 px-3 text-sky-300">
                            ${row.estimatedCostUsd.toFixed(5)}
                          </td>
                          <td className="py-2 px-3 text-slate-500 whitespace-nowrap">
                            {formatTimestamp(row.createdAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-emerald-400" />
                  Admin Audit Trail ({data.auditLogs.length})
                </h3>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={auditQuery}
                    onChange={(e) => setAuditQuery(e.target.value)}
                    placeholder="Filter action, target, details..."
                    className="w-48 sm:w-56 pl-8 pr-2.5 py-1 text-[11px] bg-[#06090F] border border-white/[0.1] rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                  />
                </div>
              </div>
              <div className="overflow-x-auto rounded-lg border border-white/[0.08] max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                      <th className="py-2 px-3 font-medium">Action</th>
                      <th className="py-2 px-3 font-medium">Target</th>
                      <th className="py-2 px-3 font-medium">Details</th>
                      <th className="py-2 px-3 font-medium">When</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums text-[11px]">
                    {(() => {
                      const q = auditQuery.trim().toLowerCase();
                      const filteredAudit = q
                        ? data.auditLogs.filter(
                            (l) =>
                              l.action.toLowerCase().includes(q) ||
                              l.target.toLowerCase().includes(q) ||
                              l.details.toLowerCase().includes(q) ||
                              l.actorEmail.toLowerCase().includes(q)
                          )
                        : data.auditLogs;
                      if (filteredAudit.length === 0) {
                        return (
                          <tr>
                            <td colSpan={4} className="py-6 text-center text-slate-500 font-sans">
                              {q ? 'No audit events match this filter.' : 'No administrative changes logged yet.'}
                            </td>
                          </tr>
                        );
                      }
                      return filteredAudit.map((log) => (
                        <tr
                          key={log.id}
                          className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors"
                        >
                          <td className="py-2 px-3 text-sky-300 whitespace-nowrap">{log.action}</td>
                          <td className="py-2 px-3 text-slate-200 whitespace-nowrap">{log.target}</td>
                          <td className="py-2 px-3 text-slate-400 font-sans max-w-[220px] truncate" title={log.details}>
                            {log.details}
                          </td>
                          <td className="py-2 px-3 text-slate-500 whitespace-nowrap">
                            {formatTimestamp(log.createdAt)}
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {subTab === 'team' && (
        <Suspense fallback={<AdminTabFallback />}>
          <TeamPerformanceTab onNavigateToTickets={onOpenSupportDesk} />
        </Suspense>
      )}
      {subTab === 'governance' && (
        <Suspense fallback={<AdminTabFallback />}>
          <GovernanceCommandTab
            onControlsUpdated={() => {
              refreshAccess().catch(() => undefined);
              loadAdminOverview().catch(() => undefined);
            }}
          />
        </Suspense>
      )}
      {subTab === 'rbac' && (
        <Suspense fallback={<AdminTabFallback />}>
          <RbacAccessTab />
        </Suspense>
      )}
      {subTab === 'security' && (
        <div className="space-y-6">
          <Suspense fallback={<AdminTabFallback />}>
            <SecurityCmsTab />
          </Suspense>
        </div>
      )}
      {subTab === 'upgrades' && (
        <Suspense fallback={<AdminTabFallback />}>
          <ProjectUpgradeTab
            onMaintenanceChanged={() => {
              refreshAccess().catch(() => undefined);
              loadAdminOverview().catch(() => undefined);
            }}
          />
        </Suspense>
      )}
      {subTab === 'gateways' && (
        <Suspense fallback={<AdminTabFallback />}>
          <PaymentGatewaysTab
            platformDraft={platformDraft}
            saving={saving}
            webhookInfo={webhookInfo}
            showWebhookSecret={showWebhookSecret}
            onToggleShowWebhookSecret={() => setShowWebhookSecret((s) => !s)}
            onSavePlatformDraft={handleSavePlatformSettings}
            onRotateWebhookSecret={handleRotateWebhookSecret}
            onOpenAllFeatures={() => setSubTab('global')}
            onOpenPackages={() => setSubTab('packages')}
            getToken={getToken}
          />
        </Suspense>
      )}
      {subTab === 'jobs' && (
        <Suspense fallback={<AdminTabFallback />}>
          <JobsCareersTab />
        </Suspense>
      )}
      {subTab === 'integrations' && (
        <Suspense fallback={<AdminTabFallback />}>
          <ApiIntegrationsTab />
        </Suspense>
      )}
      {subTab === 'branding' && (
        <Suspense fallback={<AdminTabFallback />}>
          <BrandingManagementView />
        </Suspense>
      )}
      {subTab === 'health' && (
        <Suspense fallback={<AdminTabFallback />}>
          <WebsiteHealthView onOpenSubTab={(tab) => setSubTab(tab as AdminSubTab)} />
        </Suspense>
      )}
    </div>
  );
};
