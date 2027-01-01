import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  DollarSign,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import type {
  AgencyApprovalStatus,
  AgencyPartnershipMode,
  AgencyPayoutRequestDto,
} from '../../types/agency.ts';
import type {
  AgencyOfferType,
  AgencyPayoutDto,
  MarketingAgencyDto,
} from '../../types/management.ts';

const OFFER_PRESETS: Record<
  AgencyOfferType,
  { label: string; defaultPct: number; defaultRetainer: number; summary: string }
> = {
  offer_a_gross: {
    label: 'Offer A · Gross Monthly Sales Share',
    defaultPct: 30,
    defaultRetainer: 0,
    summary: '30–35% of gross Stripe & USDC sales minus refunds',
  },
  offer_b_net: {
    label: 'Offer B · Net-Profit Share (24m Tail)',
    defaultPct: 35,
    defaultRetainer: 0,
    summary: '35–40% of net profit (after Stripe/AI COGS) with 24-month recurring tail',
  },
  offer_c_hybrid: {
    label: 'Offer C · Hybrid Retainer + Profit Share',
    defaultPct: 20,
    defaultRetainer: 1250,
    summary: '$1,250/mo base retainer + 20% net profit share (scales to 30%)',
  },
  offer_d_tiered: {
    label: 'Offer D · Tiered Volume Accelerator',
    defaultPct: 25,
    defaultRetainer: 0,
    summary: '25% (<50 paid) → 32% (50–149 paid) → 40% (150+ paid/mo)',
  },
};

const ALL_MODES: AgencyPartnershipMode[] = ['affiliate', 'license_key', 'white_label', 'hybrid'];

export const AgencyPartnersTab: React.FC = () => {
  const { getToken } = useAuth();
  const [agencies, setAgencies] = useState<MarketingAgencyDto[]>([]);
  const [payouts, setPayouts] = useState<AgencyPayoutDto[]>([]);
  const [payoutRequests, setPayoutRequests] = useState<AgencyPayoutRequestDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create Agency Form (Admin Direct Onboard)
  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [offerType, setOfferType] = useState<AgencyOfferType>('offer_b_net');
  const [commissionPct, setCommissionPct] = useState(35);
  const [baseRetainerUsd, setBaseRetainerUsd] = useState(0);
  const [tailMonths, setTailMonths] = useState(24);
  const [referralCode, setReferralCode] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<'usdc' | 'bank' | 'wise'>('usdc');
  const [payoutAddress, setPayoutAddress] = useState('');

  // Generate Statement Form
  const [stmtAgencyId, setStmtAgencyId] = useState<number | ''>('');
  const [stmtMonth, setStmtMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [stmtGrossOverride, setStmtGrossOverride] = useState('');

  // Admin Review / Lock Fixed Terms Modal State
  const [reviewTarget, setReviewTarget] = useState<MarketingAgencyDto | null>(null);
  const [revFixedPct, setRevFixedPct] = useState(25);
  const [revWholesalePct, setRevWholesalePct] = useState(0);
  const [revRetainerUsd, setRevRetainerUsd] = useState(0);
  const [revTailMonths, setRevTailMonths] = useState(24);
  const [revQuota, setRevQuota] = useState(50);
  const [revMode, setRevMode] = useState<AgencyPartnershipMode>('hybrid');
  const [revAllowedModes, setRevAllowedModes] = useState<AgencyPartnershipMode[]>(['affiliate', 'license_key', 'white_label']);
  const [revWhiteLabel, setRevWhiteLabel] = useState(true);
  const [revNote, setRevNote] = useState('');

  // Set Portal Password State
  const [pwTargetId, setPwTargetId] = useState<number | null>(null);
  const [pwInput, setPwInput] = useState('');

  // Tx Ref map for payout requests
  const [txRefMap, setTxRefMap] = useState<Record<number, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/agencies', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load agencies');
      const list = (json.agencies || []) as MarketingAgencyDto[];
      setAgencies(list);
      setPayouts(json.payouts || []);
      setPayoutRequests(json.payoutRequests || []);
      if (list.length > 0 && !stmtAgencyId) setStmtAgencyId(list[0].id);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to load agency partners.');
    } finally {
      setLoading(false);
    }
  }, [getToken, stmtAgencyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openReviewDrawer = (ag: MarketingAgencyDto) => {
    setReviewTarget(ag);
    setRevFixedPct(
      ag.fixedCommissionPct > 0
        ? ag.fixedCommissionPct
        : ag.requestedCommissionPct > 0
        ? ag.requestedCommissionPct
        : ag.commissionPct || 25
    );
    setRevWholesalePct(ag.wholesaleDiscountPct || 0);
    setRevRetainerUsd(ag.baseRetainerUsd || 0);
    setRevTailMonths(ag.tailMonths || 24);
    setRevQuota(ag.licenseKeyQuota > 0 ? ag.licenseKeyQuota : 50);
    setRevMode(ag.partnershipMode || 'hybrid');
    setRevAllowedModes(
      ag.allowedModes && ag.allowedModes.length > 0
        ? ag.allowedModes
        : [ag.partnershipMode || 'affiliate']
    );
    setRevWhiteLabel(Boolean(ag.whiteLabelEnabled || ag.partnershipMode === 'white_label' || ag.partnershipMode === 'hybrid'));
    setRevNote(ag.adminDecisionNote || '');
  };

  const toggleAllowedMode = (m: AgencyPartnershipMode) => {
    setRevAllowedModes((prev) => {
      if (prev.includes(m)) {
        return prev.length > 1 ? prev.filter((x) => x !== m) : prev;
      }
      return [...prev, m];
    });
  };

  const handleSubmitReview = async (decision: AgencyApprovalStatus) => {
    if (!reviewTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/admin/agencies/${reviewTarget.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          decision,
          fixedCommissionPct: Number(revFixedPct),
          wholesaleDiscountPct: Number(revWholesalePct),
          baseRetainerUsd: Number(revRetainerUsd),
          tailMonths: Number(revTailMonths),
          licenseKeyQuota: Number(revQuota),
          partnershipMode: revMode,
          allowedModes: revAllowedModes,
          whiteLabelEnabled: revWhiteLabel,
          adminDecisionNote: revNote,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save review decision.');
      setFeedback(
        `Updated ${reviewTarget.name}: ${decision.toUpperCase()} · Fixed Commission ${revFixedPct}% · Quota ${revQuota} keys.`
      );
      setReviewTarget(null);
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Review failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetPortalPassword = async (agencyId: number) => {
    if (pwInput.trim().length < 8) {
      setFeedback('Agency portal password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/admin/agencies/${agencyId}/set-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ password: pwInput.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to set portal password.');
      setPwTargetId(null);
      setPwInput('');
      setFeedback('Agency portal login password saved.');
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to save password.');
    } finally {
      setBusy(false);
    }
  };

  const handleProcessPayoutRequest = async (
    requestId: number,
    status: 'approved' | 'paid' | 'rejected'
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/admin/agency-payout-requests/${requestId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          status,
          txReference:
            txRefMap[requestId]?.trim() ||
            (status === 'paid' ? `SETTLED-${new Date().toISOString().slice(0, 10)}` : undefined),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update payout request.');
      setFeedback(`Payout request #${requestId} marked ${status.toUpperCase()}.`);
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Payout update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleOfferChange = (next: AgencyOfferType) => {
    setOfferType(next);
    setCommissionPct(OFFER_PRESETS[next].defaultPct);
    setBaseRetainerUsd(OFFER_PRESETS[next].defaultRetainer);
  };

  const handleCreateAgency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/agencies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name,
          contactName,
          contactEmail,
          offerType,
          commissionPct,
          baseRetainerUsd,
          tailMonths,
          referralCode: referralCode || undefined,
          couponCode: couponCode || undefined,
          payoutMethod,
          payoutAddress,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to onboard agency');
      setName('');
      setContactName('');
      setContactEmail('');
      setReferralCode('');
      setCouponCode('');
      setPayoutAddress('');
      setFeedback(`Onboarded ${json.agency.name} (${json.agency.referralCode}).`);
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Error creating agency.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAgencyStatus = async (ag: MarketingAgencyDto) => {
    setBusy(true);
    try {
      const token = await getToken();
      await siteFetch(`/api/admin/agencies/${ag.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: ag.status === 'active' ? 'paused' : 'active' }),
      });
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateStatement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stmtAgencyId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/admin/agencies/${stmtAgencyId}/payouts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          periodMonth: stmtMonth,
          grossSalesOverride: stmtGrossOverride.trim() ? Number(stmtGrossOverride) : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to generate payout statement');
      setStmtGrossOverride('');
      setFeedback(`Generated monthly statement ($${json.payout.totalPayoutUsd.toFixed(2)} payout).`);
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Statement calculation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePayoutStatus = async (
    payoutId: number,
    status: 'pending' | 'approved' | 'paid'
  ) => {
    setBusy(true);
    try {
      const token = await getToken();
      await siteFetch(`/api/admin/agency-payouts/${payoutId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          status,
          txReference: status === 'paid' ? `SETTLED-${new Date().toISOString().slice(0, 10)}` : undefined,
        }),
      });
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const copyReferralLink = (code: string) => {
    const url = `${window.location.origin}/?ref=${encodeURIComponent(code)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(code);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const pendingApplications = agencies.filter((a) => a.approvalStatus === 'pending_review');

  return (
    <div className="space-y-6">
      <section className="p-5 sm:p-6 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            Marketing Agency, License Key &amp; White-Label Control Hub
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Review agency commission proposals, lock Admin fixed commission %, manage license key quotas &amp; white-label portals, and approve withdrawals.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </section>

      {feedback && (
        <div className="px-4 py-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-xs text-sky-700 dark:text-sky-200">
          {feedback}
        </div>
      )}

      {/* Pending Agency Applications Approval Queue */}
      {pendingApplications.length > 0 && (
        <section className="p-5 sm:p-6 rounded-xl border border-amber-500/35 bg-amber-500/[0.06] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-display font-bold text-amber-800 dark:text-amber-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-500" />
              Pending Agency Registrations Awaiting Admin Fixed Commission ({pendingApplications.length})
            </h4>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {pendingApplications.map((ag) => (
              <div
                key={ag.id}
                className="p-4 rounded-xl bg-white dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.1] space-y-2.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-slate-50 text-sm">{ag.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {ag.contactName} · {ag.contactEmail} · Mode:{' '}
                      <span className="font-mono uppercase text-sky-600 dark:text-sky-300">
                        {ag.partnershipMode}
                      </span>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-[10px] text-slate-500">Agency Requested</div>
                    <div className="text-sm font-bold text-amber-600 dark:text-amber-300">
                      {ag.requestedCommissionPct}%
                    </div>
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.06] text-[11px] text-slate-700 dark:text-slate-300 space-y-1">
                  <div>
                    <strong>Terms Proposal:</strong> {ag.requestedTermsNote || '—'}
                  </div>
                  <div className="font-mono text-slate-500">
                    Retainer Req: ${ag.requestedRetainerUsd}/mo · License Target: ${ag.requestedLicensePriceUsd} · Channels: {ag.marketingChannels || '—'}
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openReviewDrawer(ag)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold text-xs hover:bg-emerald-400"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Review &amp; Set Fixed Commission %
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Admin Review & Fixed Terms Editor Drawer */}
      {reviewTarget && (
        <section className="p-5 sm:p-6 rounded-xl border border-sky-500/40 bg-white dark:bg-[#0B111E] space-y-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.08] pb-3">
            <div>
              <h4 className="text-sm font-display font-bold text-slate-900 dark:text-slate-50">
                Set Fixed Commission &amp; Rights — {reviewTarget.name}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Agency requested{' '}
                <strong className="font-mono text-amber-600 dark:text-amber-300">
                  {reviewTarget.requestedCommissionPct}%
                </strong>
                {reviewTarget.requestedTermsNote ? ` · "${reviewTarget.requestedTermsNote}"` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReviewTarget(null)}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-white/[0.12] text-xs"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              Admin Fixed Comm. %
              <input
                type="number"
                min={0}
                max={80}
                step="0.5"
                value={revFixedPct}
                onChange={(e) => setRevFixedPct(Number(e.target.value))}
                className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-emerald-500/40 font-mono text-slate-900 dark:text-slate-50"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-slate-500">
              Wholesale Disc. %
              <input
                type="number"
                min={0}
                max={80}
                step="1"
                value={revWholesalePct}
                onChange={(e) => setRevWholesalePct(Number(e.target.value))}
                className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-slate-500">
              Fixed Retainer ($/mo)
              <input
                type="number"
                min={0}
                value={revRetainerUsd}
                onChange={(e) => setRevRetainerUsd(Number(e.target.value))}
                className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-slate-500">
              License Key Quota
              <input
                type="number"
                min={0}
                max={10000}
                value={revQuota}
                onChange={(e) => setRevQuota(Number(e.target.value))}
                className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-slate-500">
              Tail (Months)
              <input
                type="number"
                min={0}
                max={60}
                value={revTailMonths}
                onChange={(e) => setRevTailMonths(Number(e.target.value))}
                className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs items-center">
            <label className="flex flex-col gap-1 text-[11px] text-slate-500">
              Primary Partnership Mode
              <select
                value={revMode}
                onChange={(e) => setRevMode(e.target.value as AgencyPartnershipMode)}
                className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
              >
                {ALL_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m.replace('_', ' ').toUpperCase()}
                  </option>
                ))}
              </select>
            </label>

            <div className="md:col-span-2 space-y-1">
              <div className="text-[11px] text-slate-500">Allowed Operating Modes</div>
              <div className="flex flex-wrap items-center gap-3">
                {ALL_MODES.map((m) => (
                  <label key={m} className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={revAllowedModes.includes(m)}
                      onChange={() => toggleAllowedMode(m)}
                    />
                    <span className="uppercase font-mono text-[11px]">{m.replace('_', ' ')}</span>
                  </label>
                ))}
                <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer ml-2">
                  <input
                    type="checkbox"
                    checked={revWhiteLabel}
                    onChange={(e) => setRevWhiteLabel(e.target.checked)}
                  />
                  <span className="font-semibold text-sky-600 dark:text-sky-300">White-Label Active</span>
                </label>
              </div>
            </div>
          </div>

          <input
            type="text"
            value={revNote}
            onChange={(e) => setRevNote(e.target.value)}
            placeholder="Admin decision note / locked rate confirmation shown inside Agency Portal..."
            className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-xs"
          />

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSubmitReview('rejected')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-500/35 bg-rose-500/10 text-xs font-semibold text-rose-700 dark:text-rose-300"
            >
              <XCircle className="w-3.5 h-3.5" />
              Reject
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSubmitReview('suspended')}
              className="px-3.5 py-2 rounded-lg border border-amber-500/35 bg-amber-500/10 text-xs font-semibold text-amber-700 dark:text-amber-300"
            >
              Suspend
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSubmitReview('approved')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold hover:bg-emerald-400"
            >
              <Lock className="w-3.5 h-3.5" />
              Approve &amp; Lock Fixed Commission ({revFixedPct}%)
            </button>
          </div>
        </section>
      )}

      {/* Onboard New Agency Partner + Monthly Payout Calculator */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <form onSubmit={handleCreateAgency} className="xl:col-span-7 p-5 rounded-xl qb-panel space-y-3">
          <div className="border-b border-slate-200 dark:border-white/[0.07] pb-2.5">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Admin Direct Onboard Marketing Agency
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {OFFER_PRESETS[offerType].summary}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Agency Name (e.g. Apex Growth)"
              className="px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Partner Contact Name"
              className="px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="partner@agency.com"
              className="px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <select
              value={offerType}
              onChange={(e) => handleOfferChange(e.target.value as AgencyOfferType)}
              className="sm:col-span-2 px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            >
              {Object.entries(OFFER_PRESETS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
            <label className="flex flex-col gap-1 text-[11px] text-slate-500">
              Fixed Share %
              <input
                type="number"
                min={0}
                max={80}
                step={0.5}
                value={commissionPct}
                onChange={(e) => setCommissionPct(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-slate-500">
              Retainer ($/mo)
              <input
                type="number"
                min={0}
                value={baseRetainerUsd}
                onChange={(e) => setBaseRetainerUsd(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <input
              type="text"
              value={referralCode}
              onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
              placeholder="Referral Code (auto)"
              className="px-3 py-2 font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
              placeholder="Partner Coupon Code"
              className="px-3 py-2 font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
            <select
              value={payoutMethod}
              onChange={(e) => setPayoutMethod(e.target.value as 'usdc' | 'bank' | 'wise')}
              className="px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="usdc">Payout: USDC (Base/ETH)</option>
              <option value="wise">Payout: Wise / ACH</option>
              <option value="bank">Payout: Wire Transfer</option>
            </select>
            <input
              type="text"
              value={payoutAddress}
              onChange={(e) => setPayoutAddress(e.target.value)}
              placeholder="0x Wallet or Account ID"
              className="px-3 py-2 font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="text-xs text-slate-500 flex items-center gap-2">
              Recurring Tail (months):
              <input
                type="number"
                min={0}
                max={60}
                value={tailMonths}
                onChange={(e) => setTailMonths(Number(e.target.value))}
                className="w-16 px-2 py-1 font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded text-slate-900 dark:text-slate-100"
              />
            </label>
            <button
              type="submit"
              disabled={busy || !name.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400 disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Agency Partner
            </button>
          </div>
        </form>

        {/* Generate Monthly Payout Statement */}
        <form onSubmit={handleGenerateStatement} className="xl:col-span-5 p-5 rounded-xl qb-panel space-y-3 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="border-b border-slate-200 dark:border-white/[0.07] pb-2.5">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <DollarSign className="w-4 h-4 text-sky-500" />
                Monthly Commission Statement Generator
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aggregates attributed Stripe/USDC &amp; License Key revenue at Admin&apos;s locked rate.
              </p>
            </div>

            <div className="space-y-2.5 text-xs">
              <select
                value={stmtAgencyId}
                onChange={(e) => setStmtAgencyId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="">Select Agency...</option>
                {agencies.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · Fixed {a.fixedCommissionPct || a.commissionPct}%
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                  Billing Month
                  <input
                    type="month"
                    value={stmtMonth}
                    onChange={(e) => setStmtMonth(e.target.value)}
                    className="px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                  Gross Override (Optional $)
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={stmtGrossOverride}
                    onChange={(e) => setStmtGrossOverride(e.target.value)}
                    placeholder="Auto from ledger"
                    className="px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || !stmtAgencyId}
            className="w-full py-2 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400 disabled:opacity-40"
          >
            Calculate &amp; Issue Monthly Statement
          </button>
        </form>
      </div>

      {/* Agencies Directory Table */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Agency Partners Directory ({agencies.length})
        </h4>
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3">Agency &amp; Contact</th>
                <th className="py-2.5 px-3">Requested vs Fixed Rate</th>
                <th className="py-2.5 px-3">Codes &amp; Quota</th>
                <th className="py-2.5 px-3 text-right">Clicks / Signups / Paid</th>
                <th className="py-2.5 px-3 text-right">Gross Sales</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
              {agencies.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500 font-sans">
                    No marketing agencies registered yet.
                  </td>
                </tr>
              ) : (
                agencies.map((ag) => (
                  <React.Fragment key={ag.id}>
                    <tr className="even:bg-slate-50/50 dark:even:bg-white/[0.02]">
                      <td className="py-2.5 px-3 font-sans">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                          <span>{ag.name}</span>
                          <span
                            className={`font-mono text-[10px] uppercase font-bold ${
                              ag.approvalStatus === 'approved'
                                ? 'text-emerald-600 dark:text-emerald-300'
                                : ag.approvalStatus === 'pending_review'
                                ? 'text-amber-600 dark:text-amber-300'
                                : 'text-rose-600 dark:text-rose-300'
                            }`}
                          >
                            {ag.approvalStatus.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {ag.contactName || 'Partner'} · {ag.contactEmail || ag.payoutMethod.toUpperCase()}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-sans">
                        <div className="font-mono text-slate-900 dark:text-slate-100 font-semibold">
                          Req {ag.requestedCommissionPct}% →{' '}
                          <span className="text-emerald-600 dark:text-emerald-300">
                            Fixed {ag.fixedCommissionPct || ag.commissionPct}%
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 uppercase font-mono">
                          {ag.partnershipMode.replace('_', ' ')} · ${ag.baseRetainerUsd}/mo
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sky-600 dark:text-sky-300 font-semibold">{ag.referralCode}</span>
                          <button
                            type="button"
                            onClick={() => copyReferralLink(ag.referralCode)}
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/[0.08]"
                            title="Copy referral link"
                          >
                            {copiedId === ag.referralCode ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3 text-slate-400" />
                            )}
                          </button>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Keys: {ag.licenseKeysUsedCount ?? 0}/{ag.licenseKeyQuota ?? 0}
                          {ag.whiteLabelEnabled ? ` · WL: /?partner=${ag.whiteLabelSlug}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {ag.clicksCount ?? 0} / {ag.attributedSignups} /{' '}
                        <span className="text-emerald-600 dark:text-emerald-300">{ag.paidConversions}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-900 dark:text-slate-100">
                        ${ag.grossSalesUsd.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap font-sans">
                        <button
                          type="button"
                          onClick={() => openReviewDrawer(ag)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-500/35 bg-sky-500/10 text-[10px] font-semibold text-sky-700 dark:text-sky-300"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          Fixed Terms
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPwTargetId(pwTargetId === ag.id ? null : ag.id);
                            setPwInput('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-white/[0.15] text-[10px] font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <KeyRound className="w-3 h-3" />
                          {ag.hasPortalPassword ? 'Reset PW' : 'Set PW'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleAgencyStatus(ag)}
                          className={`px-2 py-1 rounded border text-[10px] font-semibold uppercase ${
                            ag.status === 'active'
                              ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-300 dark:border-white/[0.15] text-slate-500'
                          }`}
                        >
                          {ag.status}
                        </button>
                      </td>
                    </tr>
                    {pwTargetId === ag.id && (
                      <tr>
                        <td colSpan={6} className="px-4 py-2.5 bg-slate-50 dark:bg-[#080C14]">
                          <div className="flex flex-wrap items-center gap-2 font-sans text-xs">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              Set Agency Portal Password for {ag.name} ({ag.contactEmail}):
                            </span>
                            <input
                              type="password"
                              value={pwInput}
                              onChange={(e) => setPwInput(e.target.value)}
                              placeholder="Min 8 characters"
                              className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] font-mono text-xs"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSetPortalPassword(ag.id)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold"
                            >
                              Save Password
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Self-Serve Agency Withdrawal Requests */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Agency Withdrawal Requests ({payoutRequests.length})
        </h4>
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                <th className="py-2 px-3">Agency</th>
                <th className="py-2 px-3">Rail &amp; Destination</th>
                <th className="py-2 px-3 text-right">Amount</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3">Tx Ref</th>
                <th className="py-2 px-3 text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
              {payoutRequests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500 font-sans">
                    No agency payout withdrawal requests submitted yet.
                  </td>
                </tr>
              ) : (
                payoutRequests.map((req) => (
                  <tr key={req.id}>
                    <td className="py-2 px-3 font-sans font-semibold text-slate-900 dark:text-slate-100">
                      {req.agencyName || `Agency #${req.agencyId}`}
                    </td>
                    <td className="py-2 px-3 truncate max-w-[200px]">
                      {req.payoutMethod.toUpperCase()} · {req.payoutAddress}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-emerald-600 dark:text-emerald-300">
                      ${req.amountUsd.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 uppercase font-semibold">{req.status}</td>
                    <td className="py-2 px-3">
                      {req.status === 'paid' || req.status === 'rejected' ? (
                        <span className="text-slate-400">{req.txReference || '—'}</span>
                      ) : (
                        <input
                          type="text"
                          value={txRefMap[req.id] ?? req.txReference}
                          onChange={(e) => setTxRefMap((p) => ({ ...p, [req.id]: e.target.value }))}
                          placeholder="0x Tx / Wire Ref"
                          className="w-36 px-2 py-1 rounded bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-[11px]"
                        />
                      )}
                    </td>
                    <td className="py-2 px-3 text-right space-x-1.5 whitespace-nowrap font-sans">
                      {req.status === 'requested' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleProcessPayoutRequest(req.id, 'approved')}
                          className="px-2 py-1 rounded border border-sky-500/35 bg-sky-500/10 text-[10px] font-semibold text-sky-700 dark:text-sky-300"
                        >
                          Approve
                        </button>
                      )}
                      {(req.status === 'requested' || req.status === 'approved') && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleProcessPayoutRequest(req.id, 'paid')}
                            className="px-2 py-1 rounded border border-emerald-500/35 bg-emerald-500/15 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                          >
                            Mark Paid
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleProcessPayoutRequest(req.id, 'rejected')}
                            className="px-2 py-1 rounded border border-rose-500/35 bg-rose-500/10 text-[10px] font-semibold text-rose-700 dark:text-rose-300"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Monthly Payout Statements Ledger */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Monthly Partner Payout Statements ({payouts.length})
        </h4>
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                <th className="py-2 px-3">Agency &amp; Month</th>
                <th className="py-2 px-3 text-right">Gross Sales</th>
                <th className="py-2 px-3 text-right">Net Profit</th>
                <th className="py-2 px-3 text-right">Commission + Base</th>
                <th className="py-2 px-3 text-right">Total Payout</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 text-right">Settlement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
              {payouts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500 font-sans">
                    No monthly commission statements generated yet.
                  </td>
                </tr>
              ) : (
                payouts.map((p) => (
                  <tr key={p.id} className="even:bg-slate-50/50 dark:even:bg-white/[0.02]">
                    <td className="py-2 px-3 font-sans">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{p.agencyName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{p.periodMonth}</div>
                    </td>
                    <td className="py-2 px-3 text-right">${p.grossSalesUsd.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right text-slate-500">${p.netProfitUsd.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right">
                      ${p.commissionUsd.toFixed(2)} + ${p.retainerUsd.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-emerald-600 dark:text-emerald-300">
                      ${p.totalPayoutUsd.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 uppercase font-semibold">{p.status}</td>
                    <td className="py-2 px-3 text-right space-x-1.5">
                      {p.status === 'pending' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleUpdatePayoutStatus(p.id, 'approved')}
                          className="px-2 py-1 rounded border border-sky-500/35 bg-sky-500/10 text-[10px] font-sans font-semibold text-sky-700 dark:text-sky-300"
                        >
                          Approve
                        </button>
                      )}
                      {p.status !== 'paid' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleUpdatePayoutStatus(p.id, 'paid')}
                          className="px-2 py-1 rounded border border-emerald-500/35 bg-emerald-500/15 text-[10px] font-sans font-semibold text-emerald-700 dark:text-emerald-300"
                        >
                          Mark Paid
                        </button>
                      )}
                      {p.status === 'paid' && (
                        <span className="text-[10px] text-slate-400">{p.txReference || 'Settled'}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
