import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Briefcase,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe2,
  KeyRound,
  Layers,
  Link2,
  LogOut,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  Wallet,
} from 'lucide-react';
import { useAgencyAuth } from '../context/AgencyAuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { QubrixLogo } from './QubrixLogo.tsx';

type AgencyTabId = 'overview' | 'campaigns' | 'licenses' | 'whitelabel' | 'payouts';

const TABS: Array<{ id: AgencyTabId; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: 'Overview & Terms', icon: <Briefcase className="w-3.5 h-3.5" /> },
  { id: 'campaigns', label: 'Affiliate & Campaigns', icon: <Link2 className="w-3.5 h-3.5" /> },
  { id: 'licenses', label: 'License Key Studio', icon: <KeyRound className="w-3.5 h-3.5" /> },
  { id: 'whitelabel', label: 'White-Label Studio', icon: <Palette className="w-3.5 h-3.5" /> },
  { id: 'payouts', label: 'Customers & Payouts', icon: <Wallet className="w-3.5 h-3.5" /> },
];

export const AgencyPortalView: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const {
    workspace,
    logoutAgency,
    refreshWorkspace,
    updateProfile,
    updateWhiteLabel,
    mintLicenseKeys,
    revokeLicenseKey,
    createCampaign,
    requestPayout,
  } = useAgencyAuth();

  const [activeTab, setActiveTab] = useState<AgencyTabId>('overview');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Overview Profile Form
  const [profileContact, setProfileContact] = useState('');
  const [profileWebsite, setProfileWebsite] = useState('');
  const [profileChannels, setProfileChannels] = useState('');
  const [profilePayoutMethod, setProfilePayoutMethod] = useState<'usdc' | 'bank' | 'wise'>('usdc');
  const [profilePayoutAddress, setProfilePayoutAddress] = useState('');

  // Commission Simulator
  const [simProSeats, setSimProSeats] = useState(25);
  const [simVipSeats, setSimVipSeats] = useState(8);
  const [simLicenseResaleMarkup, setSimLicenseResaleMarkup] = useState(15);

  // Campaigns
  const [campLabel, setCampLabel] = useState('');
  const [campChannel, setCampChannel] = useState('youtube');
  const [campUtm, setCampUtm] = useState('');

  // License Key Mint
  const [mintPkg, setMintPkg] = useState<'pro' | 'vip'>('pro');
  const [mintDays, setMintDays] = useState(30);
  const [mintMaxUses, setMintMaxUses] = useState(1);
  const [mintQty, setMintQty] = useState(1);
  const [mintResaleUsd, setMintResaleUsd] = useState(49);
  const [mintNote, setMintNote] = useState('');
  const [keyFilter, setKeyFilter] = useState<'all' | 'active' | 'exhausted' | 'revoked'>('all');
  const [keySearch, setKeySearch] = useState('');

  // White-label settings
  const [wlEnabled, setWlEnabled] = useState(false);
  const [wlSlug, setWlSlug] = useState('');
  const [wlBrandName, setWlBrandName] = useState('');
  const [wlTagline, setWlTagline] = useState('');
  const [wlLogoUrl, setWlLogoUrl] = useState('');
  const [wlAccentColor, setWlAccentColor] = useState('#0EA5E9');
  const [wlSupportEmail, setWlSupportEmail] = useState('');
  const [wlCtaLabel, setWlCtaLabel] = useState('Launch Quantitative Terminal');
  const [wlHideParent, setWlHideParent] = useState(false);

  // Payout Request
  const [payoutAmt, setPayoutAmt] = useState('50');
  const [payoutMethod, setPayoutMethod] = useState<'usdc' | 'bank' | 'wise'>('usdc');
  const [payoutAddr, setPayoutAddr] = useState('');
  const [payoutNote, setPayoutNote] = useState('');

  useEffect(() => {
    if (!workspace) return;
    const ag = workspace.agency;
    setProfileContact(ag.contactName);
    setProfileWebsite(ag.websiteUrl);
    setProfileChannels(ag.marketingChannels);
    setProfilePayoutMethod(ag.payoutMethod);
    setProfilePayoutAddress(ag.payoutAddress);

    setWlEnabled(ag.whiteLabel.enabled);
    setWlSlug(ag.whiteLabel.slug);
    setWlBrandName(ag.whiteLabel.brandName);
    setWlTagline(ag.whiteLabel.tagline);
    setWlLogoUrl(ag.whiteLabel.logoUrl);
    setWlAccentColor(ag.whiteLabel.accentColor);
    setWlSupportEmail(ag.whiteLabel.supportEmail);
    setWlCtaLabel(ag.whiteLabel.ctaLabel);
    setWlHideParent(ag.whiteLabel.hideParentBranding);

    setPayoutMethod(ag.payoutMethod);
    setPayoutAddr(ag.payoutAddress);
  }, [workspace]);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://qubrix.app';

  const copyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const filteredKeys = useMemo(() => {
    if (!workspace) return [];
    const q = keySearch.trim().toUpperCase();
    return workspace.licenseKeys.filter((k) => {
      if (keyFilter !== 'all' && k.status !== keyFilter) return false;
      if (q && !k.keyCode.includes(q) && !k.customerNote.toUpperCase().includes(q)) return false;
      return true;
    });
  }, [workspace, keyFilter, keySearch]);

  if (!workspace) return null;

  const { agency, metrics, licenseKeys, redemptions, campaigns, customers, payoutStatements, payoutRequests } =
    workspace;

  const isApproved = agency.approvalStatus === 'approved' && agency.status === 'active';
  const effectivePct = agency.fixedCommissionPct;
  const referralUrl = `${origin}/?ref=${encodeURIComponent(agency.referralCode)}`;
  const whiteLabelUrl = `${origin}/?partner=${encodeURIComponent(agency.whiteLabel.slug)}`;

  const simGrossMonthly = simProSeats * 49 + simVipSeats * 149;
  const simCommissionMonthly = (simGrossMonthly * effectivePct) / 100;
  const simLicenseExtraMonthly = (simProSeats + simVipSeats) * simLicenseResaleMarkup;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await updateProfile({
      contactName: profileContact,
      websiteUrl: profileWebsite,
      marketingChannels: profileChannels,
      payoutMethod: profilePayoutMethod,
      payoutAddress: profilePayoutAddress,
    });
    setBusy(false);
    setFeedback(
      res.ok
        ? { type: 'ok', text: 'Partner profile & payout settings saved.' }
        : { type: 'err', text: res.error || 'Failed to save partner profile.' }
    );
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await createCampaign({
      label: campLabel,
      channel: campChannel,
      utmCampaign: campUtm,
    });
    setBusy(false);
    if (res.ok) {
      setCampLabel('');
      setCampUtm('');
      setFeedback({ type: 'ok', text: 'Trackable campaign link created.' });
    } else {
      setFeedback({ type: 'err', text: res.error || 'Failed to create campaign.' });
    }
  };

  const handleMintKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await mintLicenseKeys({
      packageSlug: mintPkg,
      durationDays: mintDays,
      maxUses: mintMaxUses,
      quantity: mintQty,
      resalePriceUsd: mintResaleUsd,
      customerNote: mintNote,
    });
    setBusy(false);
    if (res.ok) {
      setMintNote('');
      setFeedback({
        type: 'ok',
        text: `Minted ${res.count || mintQty} ${mintPkg.toUpperCase()} license key(s).`,
      });
    } else {
      setFeedback({ type: 'err', text: res.error || 'Unable to mint license keys.' });
    }
  };

  const handleRevokeKey = async (keyId: number) => {
    setBusy(true);
    setFeedback(null);
    const res = await revokeLicenseKey(keyId);
    setBusy(false);
    setFeedback(
      res.ok
        ? { type: 'ok', text: 'License key revoked.' }
        : { type: 'err', text: res.error || 'Failed to revoke key.' }
    );
  };

  const handleSaveWhiteLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await updateWhiteLabel({
      enabled: wlEnabled,
      slug: wlSlug,
      brandName: wlBrandName,
      tagline: wlTagline,
      logoUrl: wlLogoUrl,
      accentColor: wlAccentColor,
      supportEmail: wlSupportEmail,
      ctaLabel: wlCtaLabel,
      hideParentBranding: wlHideParent,
    });
    setBusy(false);
    setFeedback(
      res.ok
        ? { type: 'ok', text: 'White-label storefront configuration published.' }
        : { type: 'err', text: res.error || 'Failed to save white-label branding.' }
    );
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await requestPayout({
      amountUsd: Number(payoutAmt),
      payoutMethod,
      payoutAddress: payoutAddr,
      note: payoutNote,
    });
    setBusy(false);
    if (res.ok) {
      setPayoutNote('');
      setFeedback({
        type: 'ok',
        text: `Payout request for $${Number(payoutAmt).toFixed(2)} submitted to Finance/Admin.`,
      });
    } else {
      setFeedback({ type: 'err', text: res.error || 'Payout request failed.' });
    }
  };

  const exportLicenseCsv = () => {
    const header = 'KeyCode,Tier,DurationDays,MaxUses,UsedCount,ResaleUsd,Status,Note,CreatedAt';
    const rows = licenseKeys.map((k) =>
      [
        k.keyCode,
        k.packageSlug.toUpperCase(),
        k.durationDays,
        k.maxUses,
        k.usedCount,
        k.resalePriceUsd.toFixed(2),
        k.status,
        `"${(k.customerNote || '').replace(/"/g, '""')}"`,
        k.createdAt,
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qubrix-agency-keys-${agency.referralCode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#06090F] text-slate-900 dark:text-slate-100 qb-atmosphere flex flex-col">
      {/* Top 3-Zone Partner Portal Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#080C14]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <QubrixLogo variant="compact" />
            <div className="hidden sm:block h-5 w-px bg-slate-200 dark:bg-white/[0.1]" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-50 truncate flex items-center gap-2">
                <span>{agency.name}</span>
                <span
                  className={`font-mono text-[10px] font-bold uppercase ${
                    isApproved
                      ? 'text-emerald-600 dark:text-emerald-300'
                      : agency.approvalStatus === 'pending_review'
                      ? 'text-amber-600 dark:text-amber-300'
                      : 'text-rose-600 dark:text-rose-300'
                  }`}
                >
                  {agency.approvalStatus.replace('_', ' ')}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                Requested {agency.requestedCommissionPct}% · Admin Fixed {effectivePct}%
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => refreshWorkspace()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-white/[0.04] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sync
            </button>
            <button
              type="button"
              onClick={logoutAgency}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Sub-Nav Tab Strip */}
        <div className="border-t border-slate-200 dark:border-white/[0.06] bg-slate-50/70 dark:bg-[#070B12]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto py-1.5">
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white dark:bg-[#141F32] text-slate-900 dark:text-slate-50 border border-slate-200 dark:border-white/[0.12] shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Approval / Review Status Callout */}
        {!isApproved && (
          <section className="p-4 sm:p-5 rounded-xl border border-amber-500/35 bg-amber-500/[0.08] flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 max-w-3xl">
              <div className="text-xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {agency.approvalStatus === 'pending_review'
                  ? 'Application Under Admin Review — Fixed Commission Pending'
                  : `Account Status: ${agency.approvalStatus.toUpperCase()}`}
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                Your mandatory requested rate (<strong className="font-mono">{agency.requestedCommissionPct}%</strong> · Mode:{' '}
                <strong className="font-mono">{agency.partnershipMode}</strong>) and concrete terms are queued for Administrator approval. Once Admin sets and locks your final Fixed Commission %, License Key Quota, and White-Label permissions, all minting and payout withdrawals activate automatically.
              </p>
              {agency.adminDecisionNote && (
                <p className="text-[11px] font-mono text-amber-800 dark:text-amber-200 pt-1">
                  Admin Note: {agency.adminDecisionNote}
                </p>
              )}
            </div>
            <div className="px-3.5 py-2 rounded-lg bg-white/80 dark:bg-[#080C14] border border-amber-500/25 text-xs font-mono tabular-nums">
              <div className="text-[10px] text-slate-500">Submitted Terms</div>
              <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {agency.requestedCommissionPct}% Req · ${agency.requestedRetainerUsd}/mo
              </div>
            </div>
          </section>
        )}

        {feedback && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${
              feedback.type === 'ok'
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* TAB 1: OVERVIEW & TERMS */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* 6 KPI Metric Strip */}
            <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
              {[
                { label: 'Partner Clicks', value: metrics.clicksCount.toLocaleString(), tone: 'text-slate-900 dark:text-slate-50' },
                { label: 'Attributed Signups', value: metrics.attributedSignups.toLocaleString(), tone: 'text-sky-600 dark:text-sky-300' },
                { label: 'Paid Conversions', value: `${metrics.paidConversions} (${metrics.conversionRatePct}%)`, tone: 'text-emerald-600 dark:text-emerald-300' },
                { label: 'License Keys Redeemed', value: `${metrics.licenseKeysRedeemed} / ${metrics.licenseKeysMinted}`, tone: 'text-indigo-600 dark:text-indigo-300' },
                { label: 'Gross Attributed Sales', value: `$${metrics.grossAttributedSalesUsd.toFixed(2)}`, tone: 'text-slate-900 dark:text-slate-50' },
                { label: 'Available Balance', value: `$${metrics.availableBalanceUsd.toFixed(2)}`, tone: 'text-emerald-600 dark:text-emerald-300' },
              ].map((kpi) => (
                <div key={kpi.label} className="p-4 rounded-xl qb-panel space-y-1">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{kpi.label}</div>
                  <div className={`text-lg font-mono font-bold tabular-nums ${kpi.tone}`}>
                    {kpi.value}
                  </div>
                </div>
              ))}
            </section>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Contract & Commission Comparison Card */}
              <section className="xl:col-span-7 p-5 sm:p-6 rounded-xl qb-panel space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-white/[0.08] pb-3">
                  <div>
                    <h3 className="text-sm font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-500" />
                      Locked Partner Agreement &amp; Distribution Rights
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Side-by-side view of your initial requested expectations vs Admin&apos;s locked commercial terms.
                    </p>
                  </div>
                  <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-300">
                    Code: {agency.referralCode}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                    <div className="text-[10px] font-sans text-slate-500">Agency Requested</div>
                    <div className="text-base font-bold text-slate-700 dark:text-slate-200 mt-0.5">
                      {agency.requestedCommissionPct}%
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                    <div className="text-[10px] font-sans text-emerald-700 dark:text-emerald-300">Admin Fixed Rate</div>
                    <div className="text-base font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                      {effectivePct}%
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                    <div className="text-[10px] font-sans text-slate-500">Base Retainer</div>
                    <div className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      ${agency.baseRetainerUsd}/mo
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                    <div className="text-[10px] font-sans text-slate-500">License Key Quota</div>
                    <div className="text-base font-bold text-sky-600 dark:text-sky-300 mt-0.5">
                      {metrics.licenseKeysMinted} / {agency.licenseKeyQuota}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07] space-y-1">
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Enabled Partnership Capabilities
                    </div>
                    <div className="font-mono text-slate-900 dark:text-slate-100">
                      {agency.allowedModes.map((m) => m.replace('_', ' ').toUpperCase()).join(' · ')}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Recurring tail: {agency.tailMonths} months · Wholesale discount: {agency.wholesaleDiscountPct}%
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07] space-y-1">
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Submitted Agency Terms Proposal
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {agency.requestedTermsNote || 'Onboarded directly by Admin.'}
                    </p>
                  </div>
                </div>

                {/* Quick Share URLs */}
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase text-slate-500">Primary Affiliate Link</div>
                      <div className="text-xs font-mono text-sky-600 dark:text-sky-300 truncate">{referralUrl}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText('ref-url', referralUrl)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-semibold hover:bg-slate-200 dark:hover:bg-white/[0.08] whitespace-nowrap shrink-0"
                    >
                      {copiedKey === 'ref-url' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      Copy Affiliate Link
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase text-slate-500">White-Label Branded Portal URL</div>
                      <div className="text-xs font-mono text-emerald-600 dark:text-emerald-300 truncate">{whiteLabelUrl}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText('wl-url', whiteLabelUrl)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-semibold hover:bg-slate-200 dark:hover:bg-white/[0.08] whitespace-nowrap shrink-0"
                    >
                      {copiedKey === 'wl-url' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      Copy Storefront URL
                    </button>
                  </div>
                </div>
              </section>

              {/* Earnings Simulator + Profile Settings */}
              <div className="xl:col-span-5 space-y-6">
                <section className="p-5 rounded-xl qb-panel space-y-3">
                  <div className="border-b border-slate-200 dark:border-white/[0.08] pb-2.5">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Calculator className="w-4 h-4 text-sky-500" />
                      Partner Earnings &amp; License Margin Calculator
                    </h4>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 text-xs">
                    <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                      Pro Seats ($49)
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={simProSeats}
                        onChange={(e) => setSimProSeats(Math.max(0, Number(e.target.value)))}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono tabular-nums text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                      VIP Seats ($149)
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={simVipSeats}
                        onChange={(e) => setSimVipSeats(Math.max(0, Number(e.target.value)))}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono tabular-nums text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                      Resale Markup ($)
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={simLicenseResaleMarkup}
                        onChange={(e) => setSimLicenseResaleMarkup(Math.max(0, Number(e.target.value)))}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono tabular-nums text-slate-900 dark:text-slate-100"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 pt-1 font-mono tabular-nums">
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                      <div className="text-[10px] font-sans text-slate-500">Commission @ {effectivePct}%</div>
                      <div className="text-base font-bold text-emerald-600 dark:text-emerald-300">
                        ${(simCommissionMonthly + agency.baseRetainerUsd).toFixed(2)}/mo
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                      <div className="text-[10px] font-sans text-slate-500">Total w/ License Markup</div>
                      <div className="text-base font-bold text-sky-600 dark:text-sky-300">
                        ${(simCommissionMonthly + simLicenseExtraMonthly + agency.baseRetainerUsd).toFixed(2)}/mo
                      </div>
                    </div>
                  </div>
                </section>

                <form onSubmit={handleSaveProfile} className="p-5 rounded-xl qb-panel space-y-3">
                  <div className="border-b border-slate-200 dark:border-white/[0.08] pb-2">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Partner Profile &amp; Payout Wallet
                    </h4>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <input
                      type="text"
                      value={profileContact}
                      onChange={(e) => setProfileContact(e.target.value)}
                      placeholder="Contact Name"
                      className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                    />
                    <input
                      type="url"
                      value={profileWebsite}
                      onChange={(e) => setProfileWebsite(e.target.value)}
                      placeholder="https://agency.com"
                      className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                    />
                  </div>
                  <input
                    type="text"
                    value={profileChannels}
                    onChange={(e) => setProfileChannels(e.target.value)}
                    placeholder="Marketing channels (YouTube, Discord, X...)"
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-xs"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <select
                      value={profilePayoutMethod}
                      onChange={(e) => setProfilePayoutMethod(e.target.value as 'usdc' | 'bank' | 'wise')}
                      className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                    >
                      <option value="usdc">USDC</option>
                      <option value="wise">Wise</option>
                      <option value="bank">Wire</option>
                    </select>
                    <input
                      type="text"
                      value={profilePayoutAddress}
                      onChange={(e) => setProfilePayoutAddress(e.target.value)}
                      placeholder="0x Wallet or Bank/Wise ID"
                      className="sm:col-span-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2 rounded-lg bg-slate-900 dark:bg-white/[0.08] text-white dark:text-slate-100 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-white/[0.14] disabled:opacity-50"
                  >
                    Save Partner Profile
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: AFFILIATE & CAMPAIGNS */}
        {activeTab === 'campaigns' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <form onSubmit={handleCreateCampaign} className="xl:col-span-5 p-5 rounded-xl qb-panel space-y-3">
                <h3 className="text-sm font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-sky-500" />
                  Create Sub-ID Affiliate Campaign Link
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Track click-through, signup conversion, and channel ROI across YouTube, Telegram, X, or email campaigns.
                </p>
                <div className="space-y-2.5 text-xs">
                  <input
                    type="text"
                    required
                    value={campLabel}
                    onChange={(e) => setCampLabel(e.target.value)}
                    placeholder="Campaign Label (e.g. Q4 Alpha Radar Review)"
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <select
                      value={campChannel}
                      onChange={(e) => setCampChannel(e.target.value)}
                      className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                    >
                      <option value="youtube">YouTube</option>
                      <option value="telegram">Telegram</option>
                      <option value="x">X / Twitter</option>
                      <option value="newsletter">Newsletter</option>
                      <option value="whitelabel">White-Label Site</option>
                      <option value="direct">Direct</option>
                    </select>
                    <input
                      type="text"
                      value={campUtm}
                      onChange={(e) => setCampUtm(e.target.value)}
                      placeholder="UTM tag (optional)"
                      className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || !campLabel.trim()}
                    className="w-full py-2.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50"
                  >
                    Generate Tracking Link
                  </button>
                </div>
              </form>

              <section className="xl:col-span-7 p-5 rounded-xl qb-panel space-y-3">
                <h3 className="text-sm font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-500" />
                  Ready-to-Launch Partner Promo Copy
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] space-y-2">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      Telegram / Discord Desk Post
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      Access live multi-exchange Crypto Alpha, VPVR, and graded Bull/Bear AI accuracy through {agency.whiteLabel.brandName}. Join via our partner portal: {whiteLabelUrl}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          'promo-tg',
                          `Access live multi-exchange Crypto Alpha, VPVR, and graded Bull/Bear AI accuracy through ${agency.whiteLabel.brandName}. Join via our partner portal: ${whiteLabelUrl}`
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-300"
                    >
                      {copiedKey === 'promo-tg' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      Copy Telegram Post
                    </button>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] space-y-2">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      Direct Affiliate Pitch (X / Newsletter)
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      Track 50+ crypto &amp; equity instruments with real-time on-chain whale tape and backtested AI models. Activate instant access with partner link: {referralUrl}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          'promo-x',
                          `Track 50+ crypto & equity instruments with real-time on-chain whale tape and backtested AI models. Activate instant access with partner link: ${referralUrl}`
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-300"
                    >
                      {copiedKey === 'promo-x' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      Copy X / Newsletter Post
                    </button>
                  </div>
                </div>
              </section>
            </div>

            <section className="p-5 rounded-xl qb-panel space-y-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Active Sub-ID Campaign Links ({campaigns.length})
              </h4>
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500">
                      <th className="py-2.5 px-3">Campaign</th>
                      <th className="py-2.5 px-3">Channel</th>
                      <th className="py-2.5 px-3">Trackable URL</th>
                      <th className="py-2.5 px-3 text-right">Clicks</th>
                      <th className="py-2.5 px-3 text-right">Signups</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
                    {campaigns.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500 font-sans">
                          No sub-ID campaign links created yet.
                        </td>
                      </tr>
                    ) : (
                      campaigns.map((c) => {
                        const url = `${origin}/?partner=${encodeURIComponent(
                          agency.whiteLabel.slug
                        )}&campaign=${encodeURIComponent(c.slug)}`;
                        return (
                          <tr key={c.id}>
                            <td className="py-2.5 px-3 font-sans font-semibold text-slate-900 dark:text-slate-100">
                              {c.label}
                            </td>
                            <td className="py-2.5 px-3 uppercase text-slate-500">{c.channel}</td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2">
                                <span className="text-sky-600 dark:text-sky-300 truncate max-w-xs">{url}</span>
                                <button
                                  type="button"
                                  onClick={() => copyText(`camp-${c.id}`, url)}
                                  className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/[0.08]"
                                >
                                  {copiedKey === `camp-${c.id}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                                  )}
                                </button>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right">{c.clicks}</td>
                            <td className="py-2.5 px-3 text-right text-emerald-600 dark:text-emerald-300">
                              {c.signups}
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

        {/* TAB 3: LICENSE KEY STUDIO */}
        {activeTab === 'licenses' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <form onSubmit={handleMintKeys} className="xl:col-span-5 p-5 rounded-xl qb-panel space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-emerald-500" />
                    Mint Branded License Keys
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-sky-600 dark:text-sky-300">
                    {metrics.licenseKeyQuotaRemaining} remaining / {agency.licenseKeyQuota}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Issue single or multi-seat activation keys (QBX-PRO-... / QBX-VIP-...) that your buyers can redeem during signup or inside Subscription Packages.
                </p>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                    Package Tier
                    <select
                      value={mintPkg}
                      onChange={(e) => {
                        const next = e.target.value === 'vip' ? 'vip' : 'pro';
                        setMintPkg(next);
                        setMintResaleUsd(next === 'vip' ? 149 : 49);
                      }}
                      className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                    >
                      <option value="pro">Pro Trader ($49 list)</option>
                      <option value="vip">VIP Institutional ($149 list)</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                    Access Duration (Days)
                    <select
                      value={mintDays}
                      onChange={(e) => setMintDays(Number(e.target.value))}
                      className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100 font-mono"
                    >
                      <option value={7}>7 Days Trial</option>
                      <option value={30}>30 Days (Monthly)</option>
                      <option value={90}>90 Days (Quarterly)</option>
                      <option value={365}>365 Days (Annual)</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                    Quantity (1-25)
                    <input
                      type="number"
                      min={1}
                      max={25}
                      value={mintQty}
                      onChange={(e) => setMintQty(Number(e.target.value))}
                      className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                    Seats / Key
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={mintMaxUses}
                      onChange={(e) => setMintMaxUses(Number(e.target.value))}
                      className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                    Resale Price ($)
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      step="1"
                      value={mintResaleUsd}
                      onChange={(e) => setMintResaleUsd(Number(e.target.value))}
                      className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono"
                    />
                  </label>
                </div>

                <input
                  type="text"
                  value={mintNote}
                  onChange={(e) => setMintNote(e.target.value)}
                  placeholder="Buyer / Group memo (e.g. VIP Discord Cohort)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-xs"
                />

                <button
                  type="submit"
                  disabled={busy || !isApproved || metrics.licenseKeyQuotaRemaining < 1}
                  className="w-full py-2.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold hover:bg-emerald-400 disabled:opacity-40"
                >
                  {isApproved ? 'Mint License Key(s)' : 'Requires Admin Approval & Quota'}
                </button>
              </form>

              <section className="xl:col-span-7 p-5 rounded-xl qb-panel space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Recent License Key Redemptions ({redemptions.length})
                  </h4>
                  <button
                    type="button"
                    onClick={exportLicenseCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Keys CSV
                  </button>
                </div>
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500">
                        <th className="py-2 px-3">Key</th>
                        <th className="py-2 px-3">Member</th>
                        <th className="py-2 px-3">Tier</th>
                        <th className="py-2 px-3 text-right">List Value</th>
                        <th className="py-2 px-3 text-right">Commission</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
                      {redemptions.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-500 font-sans">
                            No license keys redeemed yet.
                          </td>
                        </tr>
                      ) : (
                        redemptions.slice(0, 12).map((r) => (
                          <tr key={r.id}>
                            <td className="py-2 px-3 text-sky-600 dark:text-sky-300">{r.keyCode || `#${r.licenseKeyId}`}</td>
                            <td className="py-2 px-3 font-sans">{r.userEmailMasked}</td>
                            <td className="py-2 px-3 uppercase">{r.packageSlug}</td>
                            <td className="py-2 px-3 text-right">${r.listValueUsd.toFixed(2)}</td>
                            <td className="py-2 px-3 text-right text-emerald-600 dark:text-emerald-300">
                              ${r.commissionEarnedUsd.toFixed(2)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            <section className="p-5 rounded-xl qb-panel space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Minted License Keys Inventory ({filteredKeys.length})
                </h4>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="text"
                    value={keySearch}
                    onChange={(e) => setKeySearch(e.target.value)}
                    placeholder="Search key or memo..."
                    className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                  />
                  <select
                    value={keyFilter}
                    onChange={(e) => setKeyFilter(e.target.value as typeof keyFilter)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                  >
                    <option value="all">All Status</option>
                    <option value="active">Active</option>
                    <option value="exhausted">Exhausted</option>
                    <option value="revoked">Revoked</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500">
                      <th className="py-2.5 px-3">License Key</th>
                      <th className="py-2.5 px-3">Tier &amp; Term</th>
                      <th className="py-2.5 px-3">Memo</th>
                      <th className="py-2.5 px-3 text-right">Uses</th>
                      <th className="py-2.5 px-3 text-right">Resale</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
                    {filteredKeys.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-500 font-sans">
                          No license keys match your filter.
                        </td>
                      </tr>
                    ) : (
                      filteredKeys.map((k) => {
                        const activateUrl = `${origin}/?license=${encodeURIComponent(
                          k.keyCode
                        )}&partner=${encodeURIComponent(agency.whiteLabel.slug)}`;
                        return (
                          <tr key={k.id}>
                            <td className="py-2.5 px-3 font-semibold text-sky-600 dark:text-sky-300">
                              {k.keyCode}
                            </td>
                            <td className="py-2.5 px-3 uppercase">
                              {k.packageSlug} · {k.durationDays}d
                            </td>
                            <td className="py-2.5 px-3 font-sans text-slate-600 dark:text-slate-300">
                              {k.customerNote || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {k.usedCount} / {k.maxUses}
                            </td>
                            <td className="py-2.5 px-3 text-right">${k.resalePriceUsd.toFixed(2)}</td>
                            <td
                              className={`py-2.5 px-3 uppercase font-semibold ${
                                k.status === 'active'
                                  ? 'text-emerald-600 dark:text-emerald-300'
                                  : k.status === 'revoked'
                                  ? 'text-rose-600 dark:text-rose-300'
                                  : 'text-slate-500'
                              }`}
                            >
                              {k.status}
                            </td>
                            <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => copyText(`key-${k.id}`, k.keyCode)}
                                className="px-2 py-1 rounded border border-slate-300 dark:border-white/[0.12] text-[10px] font-sans font-semibold hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                              >
                                {copiedKey === `key-${k.id}` ? 'Copied' : 'Copy Key'}
                              </button>
                              <button
                                type="button"
                                onClick={() => copyText(`url-${k.id}`, activateUrl)}
                                className="px-2 py-1 rounded border border-sky-500/35 bg-sky-500/10 text-[10px] font-sans font-semibold text-sky-700 dark:text-sky-300"
                              >
                                {copiedKey === `url-${k.id}` ? 'Copied URL' : 'Activation Link'}
                              </button>
                              {k.status === 'active' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleRevokeKey(k.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-500/35 bg-rose-500/10 text-[10px] font-sans font-semibold text-rose-700 dark:text-rose-300"
                                >
                                  <Ban className="w-3 h-3" />
                                  Revoke
                                </button>
                              )}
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

        {/* TAB 4: WHITE-LABEL STUDIO */}
        {activeTab === 'whitelabel' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <form onSubmit={handleSaveWhiteLabel} className="xl:col-span-6 p-5 sm:p-6 rounded-xl qb-panel space-y-3.5">
              <div className="border-b border-slate-200 dark:border-white/[0.08] pb-2.5 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                    <Globe2 className="w-4 h-4 text-sky-500" />
                    White-Label Storefront Configuration
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Customize the landing portal and auth gate seen by users visiting ?partner={wlSlug || agency.whiteLabel.slug}.
                  </p>
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wlEnabled}
                    onChange={(e) => setWlEnabled(e.target.checked)}
                    className="rounded border-slate-400"
                  />
                  Enabled
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                  Brand Display Name
                  <input
                    type="text"
                    value={wlBrandName}
                    onChange={(e) => setWlBrandName(e.target.value)}
                    placeholder="Apex Alpha Research"
                    className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                  Custom Portal Slug (?partner=...)
                  <input
                    type="text"
                    value={wlSlug}
                    onChange={(e) => setWlSlug(e.target.value.toLowerCase())}
                    placeholder="apex-quant"
                    className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                Hero Tagline
                <input
                  type="text"
                  value={wlTagline}
                  onChange={(e) => setWlTagline(e.target.value)}
                  placeholder="Institutional Quantitative Markets & AI Research Portal"
                  className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-xs text-slate-900 dark:text-slate-100"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="sm:col-span-2 flex flex-col gap-1 text-[11px] text-slate-500">
                  Logo Image URL (https:// only)
                  <input
                    type="url"
                    value={wlLogoUrl}
                    onChange={(e) => setWlLogoUrl(e.target.value)}
                    placeholder="https://cdn.youragency.com/logo.png"
                    className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                  Accent Color
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={wlAccentColor}
                      onChange={(e) => setWlAccentColor(e.target.value)}
                      className="h-9 w-12 rounded border border-slate-300 dark:border-white/[0.12] bg-transparent cursor-pointer"
                    />
                    <input
                      type="text"
                      value={wlAccentColor}
                      onChange={(e) => setWlAccentColor(e.target.value)}
                      className="w-full px-2 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono text-xs"
                    />
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                  Partner Support Email
                  <input
                    type="email"
                    value={wlSupportEmail}
                    onChange={(e) => setWlSupportEmail(e.target.value)}
                    placeholder="support@youragency.com"
                    className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                  Primary CTA Button Label
                  <input
                    type="text"
                    value={wlCtaLabel}
                    onChange={(e) => setWlCtaLabel(e.target.value)}
                    placeholder="Enter Partner Terminal"
                    className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 pt-1">
                <input
                  type="checkbox"
                  checked={wlHideParent}
                  onChange={(e) => setWlHideParent(e.target.checked)}
                />
                <span>Hide &ldquo;Powered by Qubrix&rdquo; co-branding badge on partner portal</span>
              </label>

              <button
                type="submit"
                disabled={busy || !isApproved}
                className="w-full py-2.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-40"
              >
                {isApproved ? 'Save & Publish White-Label Branding' : 'Awaiting Admin Approval'}
              </button>
            </form>

            {/* Live Storefront Visual Preview */}
            <section className="xl:col-span-6 p-5 sm:p-6 rounded-xl qb-panel space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Live Branded Storefront Preview
                </h4>
                <a
                  href={`/?partner=${encodeURIComponent(wlSlug || agency.whiteLabel.slug)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-300 hover:underline whitespace-nowrap"
                >
                  Open Live Storefront <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div
                className="rounded-2xl border bg-[#06090F] text-slate-100 overflow-hidden shadow-xl"
                style={{ borderColor: `${wlAccentColor}55` }}
              >
                <div
                  className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3"
                  style={{ backgroundColor: `${wlAccentColor}14` }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {wlLogoUrl && /^https?:\/\//i.test(wlLogoUrl) ? (
                      <img
                        src={wlLogoUrl}
                        alt={wlBrandName || agency.name}
                        className="w-8 h-8 rounded-lg object-cover border border-white/15 shrink-0"
                      />
                    ) : (
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center font-display font-bold text-slate-950 shrink-0"
                        style={{ backgroundColor: wlAccentColor }}
                      >
                        {(wlBrandName || agency.name).slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-display font-bold text-white truncate">
                        {wlBrandName || agency.name}
                      </div>
                      {!wlHideParent && (
                        <div className="text-[10px] font-mono text-slate-400">
                          Powered by Qubrix Quant Engine
                        </div>
                      )}
                    </div>
                  </div>
                  <span
                    className="px-2.5 py-1 rounded text-[11px] font-semibold text-slate-950"
                    style={{ backgroundColor: wlAccentColor }}
                  >
                    Sign In
                  </span>
                </div>

                <div className="p-6 space-y-4">
                  <div className="text-[11px] font-mono uppercase tracking-wider" style={{ color: wlAccentColor }}>
                    Partner Edition Terminal
                  </div>
                  <h5 className="text-xl font-display font-extrabold text-white leading-snug">
                    {wlTagline || `Institutional Quantitative Markets & AI Terminal · ${wlBrandName || agency.name}`}
                  </h5>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    All visitors arriving on this white-label portal receive automatic attribution to {agency.name} ({agency.referralCode}) with seamless License Key &amp; Package activation.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <span
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-slate-950"
                      style={{ backgroundColor: wlAccentColor }}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      {wlCtaLabel || 'Enter Partner Terminal'}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Support: {wlSupportEmail || agency.contactEmail}
                    </span>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 5: CUSTOMERS & PAYOUTS */}
        {activeTab === 'payouts' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Submit Payout Request */}
              <form onSubmit={handleRequestPayout} className="xl:col-span-5 p-5 rounded-xl qb-panel space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                    <Send className="w-4 h-4 text-emerald-500" />
                    Request Commission Withdrawal
                  </h3>
                  <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-300 tabular-nums">
                    Avail: ${metrics.availableBalanceUsd.toFixed(2)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                    Amount ($ USD, min $10)
                    <input
                      type="number"
                      min={10}
                      step="0.01"
                      value={payoutAmt}
                      onChange={(e) => setPayoutAmt(e.target.value)}
                      className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                    Rail
                    <select
                      value={payoutMethod}
                      onChange={(e) => setPayoutMethod(e.target.value as 'usdc' | 'bank' | 'wise')}
                      className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                    >
                      <option value="usdc">USDC</option>
                      <option value="wise">Wise</option>
                      <option value="bank">Bank Wire</option>
                    </select>
                  </label>
                </div>
                <input
                  type="text"
                  required
                  value={payoutAddr}
                  onChange={(e) => setPayoutAddr(e.target.value)}
                  placeholder="Destination wallet address or account ID"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-xs font-mono"
                />
                <input
                  type="text"
                  value={payoutNote}
                  onChange={(e) => setPayoutNote(e.target.value)}
                  placeholder="Optional invoice / payout memo"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-xs"
                />
                <button
                  type="submit"
                  disabled={busy || !isApproved || metrics.availableBalanceUsd < 10}
                  className="w-full py-2.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold hover:bg-emerald-400 disabled:opacity-40"
                >
                  Submit Payout Request
                </button>
              </form>

              {/* Payout Requests Ledger */}
              <section className="xl:col-span-7 p-5 rounded-xl qb-panel space-y-3">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Withdrawal Requests &amp; Monthly Statements ({payoutRequests.length + payoutStatements.length})
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500">
                        <th className="py-2 px-3">Date / Type</th>
                        <th className="py-2 px-3">Destination / Period</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3 text-right">Reference</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
                      {payoutRequests.map((r) => (
                        <tr key={`req-${r.id}`}>
                          <td className="py-2 px-3 font-sans">Withdrawal Request</td>
                          <td className="py-2 px-3 truncate max-w-[180px]">
                            {r.payoutMethod.toUpperCase()} · {r.payoutAddress}
                          </td>
                          <td className="py-2 px-3 text-right font-bold">${r.amountUsd.toFixed(2)}</td>
                          <td className="py-2 px-3 uppercase font-semibold text-sky-600 dark:text-sky-300">
                            {r.status}
                          </td>
                          <td className="py-2 px-3 text-right text-slate-500">{r.txReference || 'Pending'}</td>
                        </tr>
                      ))}
                      {payoutStatements.map((p) => (
                        <tr key={`stmt-${p.id}`}>
                          <td className="py-2 px-3 font-sans">Monthly Statement</td>
                          <td className="py-2 px-3">{p.periodMonth}</td>
                          <td className="py-2 px-3 text-right font-bold text-emerald-600 dark:text-emerald-300">
                            ${p.totalPayoutUsd.toFixed(2)}
                          </td>
                          <td className="py-2 px-3 uppercase font-semibold">{p.status}</td>
                          <td className="py-2 px-3 text-right text-slate-500">{p.txReference || '—'}</td>
                        </tr>
                      ))}
                      {payoutRequests.length === 0 && payoutStatements.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-500 font-sans">
                            No payout requests or monthly commission statements yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            {/* Privacy-Safe Attributed Customer Roster */}
            <section className="p-5 rounded-xl qb-panel space-y-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-500" />
                Attributed Customers ({customers.length})
              </h4>
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500">
                      <th className="py-2.5 px-3">Customer (Masked)</th>
                      <th className="py-2.5 px-3">Tier</th>
                      <th className="py-2.5 px-3">Attribution Source</th>
                      <th className="py-2.5 px-3 text-right">Gross Sales</th>
                      <th className="py-2.5 px-3 text-right">Your Commission</th>
                      <th className="py-2.5 px-3 text-right">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
                    {customers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-500 font-sans">
                          No customers attributed yet. Share your affiliate link, white-label storefront, or mint a license key.
                        </td>
                      </tr>
                    ) : (
                      customers.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2.5 px-3 font-sans font-medium text-slate-900 dark:text-slate-100">
                            {c.labelMasked}
                          </td>
                          <td className="py-2.5 px-3 uppercase">{c.packageSlug}</td>
                          <td className="py-2.5 px-3 uppercase text-slate-500">
                            {c.source.replace('_', ' ')}
                          </td>
                          <td className="py-2.5 px-3 text-right">${c.grossSalesUsd.toFixed(2)}</td>
                          <td className="py-2.5 px-3 text-right text-emerald-600 dark:text-emerald-300 font-semibold">
                            ${c.commissionEarnedUsd.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-500">
                            {new Date(c.joinedAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
