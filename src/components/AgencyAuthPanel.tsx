import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Eye,
  EyeOff,
  Globe2,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  Percent,
  ShieldCheck,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { useAgencyAuth } from '../context/AgencyAuthContext.tsx';
import type { AgencyPartnershipMode } from '../types/agency.ts';
import { QubrixLoginLoader } from './QubrixLoginLoader.tsx';

const AMBIGUOUS_CLIENT_PATTERN =
  /\b(negotia\w*|tbd|to\s+be\s+decided|to\s+be\s+discussed|flexible|open\s+to|depends|ask\s+me|let'?s\s+talk|let\s+us\s+talk|discuss\s+later|any\s+rate|whatever|custom\s+quote|dm\s+for|call\s+to\s+discuss|n\/a)\b/i;

const MODE_OPTIONS: Array<{
  id: AgencyPartnershipMode;
  title: string;
  desc: string;
}> = [
  {
    id: 'affiliate',
    title: 'Affiliate Links',
    desc: 'Referral and campaign links with a fixed admin-set commission %.',
  },
  {
    id: 'license_key',
    title: 'License Reseller',
    desc: 'Mint and sell Pro or VIP activation keys under your seat quota.',
  },
  {
    id: 'white_label',
    title: 'White-Label Portal',
    desc: 'Custom branded portal slug, accent color, and storefront copy.',
  },
  {
    id: 'hybrid',
    title: 'Hybrid Suite',
    desc: 'Affiliate tracking, license keys, and white-label branding combined.',
  },
];

interface AgencyAuthPanelProps {
  initialTab?: 'login' | 'register';
  onBackToMemberAuth?: () => void;
}

export const AgencyAuthPanel: React.FC<AgencyAuthPanelProps> = ({
  initialTab = 'login',
  onBackToMemberAuth,
}) => {
  const { loginAgency, registerAgency, loading, error, clearError } = useAgencyAuth();

  const [tab, setTab] = useState<'login' | 'register'>(initialTab);
  const [localError, setLocalError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Registration fields
  const [agencyName, setAgencyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [marketingChannels, setMarketingChannels] = useState('');
  const [partnershipMode, setPartnershipMode] = useState<AgencyPartnershipMode>('hybrid');
  const [whiteLabelBrandName, setWhiteLabelBrandName] = useState('');
  const [requestedCommissionPct, setRequestedCommissionPct] = useState<string>('30');
  const [requestedRetainerUsd, setRequestedRetainerUsd] = useState<string>('0');
  const [requestedLicensePriceUsd, setRequestedLicensePriceUsd] = useState<string>('49');
  const [requestedTermsNote, setRequestedTermsNote] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<'usdc' | 'wise' | 'bank'>('usdc');
  const [payoutAddress, setPayoutAddress] = useState('');

  const liveAmbiguousWarning = useMemo(() => {
    if (
      AMBIGUOUS_CLIENT_PATTERN.test(requestedCommissionPct) ||
      AMBIGUOUS_CLIENT_PATTERN.test(requestedRetainerUsd) ||
      AMBIGUOUS_CLIENT_PATTERN.test(requestedLicensePriceUsd) ||
      AMBIGUOUS_CLIENT_PATTERN.test(requestedTermsNote)
    ) {
      return 'Vague or negotiable wording ("negotiable", "TBD", "flexible", "depends") is not accepted. Enter an exact numeric commission % and distribution terms.';
    }
    return null;
  }, [requestedCommissionPct, requestedRetainerUsd, requestedLicensePriceUsd, requestedTermsNote]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearError();
    if (!loginEmail.trim() || !loginPassword) {
      setLocalError('Enter your registered agency email and password.');
      return;
    }
    await loginAgency(loginEmail.trim(), loginPassword);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearError();

    if (liveAmbiguousWarning) {
      setLocalError(liveAmbiguousWarning);
      return;
    }
    const pctNum = Number(requestedCommissionPct);
    if (!Number.isFinite(pctNum) || pctNum < 1 || pctNum > 75) {
      setLocalError('Commission % must be a numeric percentage between 1% and 75%.');
      return;
    }
    if (requestedTermsNote.trim().length < 8) {
      setLocalError('Describe your exact numeric terms and expected monthly volume (8+ characters).');
      return;
    }
    if (password.length < 8) {
      setLocalError('Agency portal password must be at least 8 characters.');
      return;
    }

    await registerAgency({
      agencyName: agencyName.trim(),
      contactName: contactName.trim(),
      email: email.trim(),
      password,
      websiteUrl: websiteUrl.trim() || undefined,
      marketingChannels: marketingChannels.trim() || undefined,
      partnershipMode,
      requestedCommissionPct: pctNum,
      requestedRetainerUsd: Number(requestedRetainerUsd || 0),
      requestedLicensePriceUsd: Number(requestedLicensePriceUsd || 0),
      requestedTermsNote: requestedTermsNote.trim(),
      payoutMethod,
      payoutAddress: payoutAddress.trim() || undefined,
      whiteLabelBrandName: whiteLabelBrandName.trim() || undefined,
    });
  };

  const displayError = localError || error;

  return (
    <div className="space-y-4">
      <QubrixLoginLoader
        visible={loading}
        label={tab === 'login' ? 'Signing In to Partner Portal' : 'Submitting Partner Application'}
        sublabel={
          tab === 'login'
            ? 'Verifying agency portal credentials...'
            : 'Saving partner account securely...'
        }
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-display font-bold text-slate-50">
            Agency &amp; Reseller Portal
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Dedicated access for affiliate partners, license key resellers, and white-label teams.
          </p>
        </div>
        {onBackToMemberAuth && (
          <button
            type="button"
            onClick={onBackToMemberAuth}
            className="text-[11px] font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap shrink-0"
          >
            Back to Member Sign In
          </button>
        )}
      </div>

      {/* Cohesive Segmented Control */}
      <div className="inline-flex items-center p-0.5 rounded-lg bg-[#070B12] border border-white/[0.09]">
        <button
          type="button"
          onClick={() => {
            setTab('login');
            setLocalError(null);
            clearError();
          }}
          className={`py-1.5 px-3.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            tab === 'login' ? 'bg-[#162235] text-slate-50' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Partner Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('register');
            setLocalError(null);
            clearError();
          }}
          className={`py-1.5 px-3.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            tab === 'register'
              ? 'bg-[#162235] text-slate-50'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Apply as Partner
        </button>
      </div>

      {displayError && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-xs text-rose-200 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
          <span>{displayError}</span>
        </div>
      )}

      {tab === 'login' ? (
        <form onSubmit={handleLoginSubmit} className="space-y-3.5 max-w-lg">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Business Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="partner@youragency.com"
                className="w-full pl-9 pr-3.5 py-2.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Agency Portal Password
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter agency portal password"
                className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs disabled:opacity-50 transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <LogIn className="w-4 h-4" />
            {loading ? 'Signing In...' : 'Sign In to Partner Portal'}
          </button>

          <div className="pt-2 border-t border-white/[0.07] text-[11px] text-slate-400 flex items-start gap-2">
            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
            <span>
              Separate partner authentication from member accounts. New agencies submit fixed commission terms for admin approval.
            </span>
          </div>
        </form>
      ) : (
        <form onSubmit={handleRegisterSubmit} className="space-y-4 max-h-[62vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Agency / Company Name *
              </label>
              <div className="relative">
                <Building2 className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={agencyName}
                  onChange={(e) => setAgencyName(e.target.value)}
                  placeholder="Apex Quant Marketing"
                  className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Contact Full Name *
              </label>
              <input
                type="text"
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Business Email *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="growth@agency.io"
                className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Portal Password (8+ chars) *
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full px-3 pr-9 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Agency Website
              </label>
              <div className="relative">
                <Globe2 className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://youragency.com"
                  className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Distribution Channels
              </label>
              <input
                type="text"
                value={marketingChannels}
                onChange={(e) => setMarketingChannels(e.target.value)}
                placeholder="YouTube, Telegram, Newsletter"
                className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-slate-300">
              Partnership Model *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MODE_OPTIONS.map((opt) => {
                const selected = partnershipMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPartnershipMode(opt.id)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      selected
                        ? 'border-sky-400/55 bg-[#101A2B] text-slate-50'
                        : 'border-white/[0.08] bg-[#080D16] text-slate-300 hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.title}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {(partnershipMode === 'white_label' || partnershipMode === 'hybrid') && (
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                White-Label Brand Name
              </label>
              <input
                type="text"
                value={whiteLabelBrandName}
                onChange={(e) => setWhiteLabelBrandName(e.target.value)}
                placeholder={agencyName || 'Your Branded Terminal'}
                className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
              />
            </div>
          )}

          {/* Exact Commission Proposal */}
          <div className="pt-3 border-t border-white/[0.08] space-y-3">
            <div className="flex items-start gap-2">
              <Percent className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-slate-100">
                  Exact Commission Terms (required)
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                  Provide exact numeric percentages rather than vague wording. Final fixed rates are confirmed by admin on approval.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Commission % *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={75}
                  step="0.5"
                  value={requestedCommissionPct}
                  onChange={(e) => setRequestedCommissionPct(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.14] text-xs font-mono tabular-nums text-slate-50 focus:outline-none focus:border-sky-400/70"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Retainer ($/mo)
                </label>
                <input
                  type="number"
                  min={0}
                  max={25000}
                  step="50"
                  value={requestedRetainerUsd}
                  onChange={(e) => setRequestedRetainerUsd(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-sky-400/70"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  License Price ($/seat)
                </label>
                <input
                  type="number"
                  min={0}
                  max={2500}
                  step="1"
                  value={requestedLicensePriceUsd}
                  onChange={(e) => setRequestedLicensePriceUsd(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-sky-400/70"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Monthly Volume &amp; Terms *
              </label>
              <textarea
                required
                rows={2}
                value={requestedTermsNote}
                onChange={(e) => setRequestedTermsNote(e.target.value)}
                placeholder="e.g. 30% rev-share on Pro/VIP sign-ups; expecting 40+ paid referrals or 25 license seats monthly."
                className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
              />
            </div>

            {liveAmbiguousWarning && (
              <div className="text-[11px] text-rose-300 flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{liveAmbiguousWarning}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Payout Method
              </label>
              <div className="relative">
                <Wallet className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <select
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value as 'usdc' | 'wise' | 'bank')}
                  className="w-full pl-8 pr-2 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 focus:outline-none focus:border-sky-400/70"
                >
                  <option value="usdc">USDC (Base/ETH)</option>
                  <option value="wise">Wise / ACH</option>
                  <option value="bank">Bank Wire</option>
                </select>
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Payout Wallet / Account ID
              </label>
              <input
                type="text"
                value={payoutAddress}
                onChange={(e) => setPayoutAddress(e.target.value)}
                placeholder="0x... wallet or Wise/Bank reference"
                className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || Boolean(liveAmbiguousWarning)}
            className="w-full py-2.5 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs disabled:opacity-50 transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            {loading ? 'Submitting Application...' : 'Submit Partner Application'}
          </button>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Applications enter review until your fixed rate is approved.</span>
          </div>
        </form>
      )}
    </div>
  );
};
