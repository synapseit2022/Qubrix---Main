import React from 'react';
import { ArrowLeft, ArrowUpRight, Layers, Lock, ShieldOff } from 'lucide-react';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { FeatureKey } from '../types/access.ts';

interface FeatureLockedPanelProps {
  featureKey: FeatureKey;
  title?: string;
  onOpenPackages: () => void;
  canGoBack?: boolean;
  previousPageLabel?: string | null;
  onGoBack?: () => void;
}

export const FeatureLockedPanel: React.FC<FeatureLockedPanelProps> = ({
  featureKey,
  title,
  onOpenPackages,
  canGoBack,
  previousPageLabel,
  onGoBack,
}) => {
  const { session, getFeatureAccess } = useAccessControl();
  const access = getFeatureAccess(featureKey);

  const unlockedInTiers = (session?.packages || [])
    .filter((pkg) => pkg.features[featureKey])
    .map((pkg) => pkg.name);

  const isGlobalOff = access?.source === 'global_off';
  const isUserDeny = access?.source === 'user_override_deny';

  const isSuiteToggle =
    featureKey === 'crypto_market_suite' ||
    featureKey === 'stock_market_suite' ||
    featureKey === 'alpha_zone_suite';
  const suiteName =
    featureKey === 'crypto_market_suite'
      ? 'Crypto Market features'
      : featureKey === 'stock_market_suite'
        ? 'Stock Market features'
        : featureKey === 'alpha_zone_suite'
          ? 'Alpha Zone features'
          : 'this module';

  return (
    <div className="max-w-2xl mx-auto my-8 p-6 sm:p-8 rounded-xl qb-panel space-y-5">
      <div className="flex items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
        <div className="space-y-1">
          <div className="text-xs font-mono text-amber-300 flex items-center gap-1.5">
            {isGlobalOff || isUserDeny ? (
              <ShieldOff className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5" />
            )}
            <span>
              {isGlobalOff
                ? 'PAUSED BY ADMINISTRATOR'
                : isUserDeny
                ? 'ACCOUNT ACCESS RESTRICTED'
                : 'PACKAGE UPGRADE REQUIRED'}
            </span>
          </div>
          <h2 className="text-xl font-display font-bold text-slate-50">
            {title || access?.label || 'Feature Access Restricted'}
          </h2>
        </div>
        <div className="text-right text-xs font-mono text-slate-400">
          <div>Current Plan</div>
          <div className="text-slate-100 font-semibold">{session?.package?.name || 'Free Starter'}</div>
        </div>
      </div>

      <p className="text-sm text-slate-300 leading-relaxed">
        {isGlobalOff
          ? `The administrator has temporarily turned off ${suiteName} across all non-admin accounts.`
          : isUserDeny
          ? `An administrator has specifically turned off ${isSuiteToggle ? suiteName : 'this feature'} in your member profile settings.`
          : unlockedInTiers.length > 0
          ? `This capability is unlocked in ${unlockedInTiers.join(' & ')} packages. View available subscription tiers or send an upgrade request to the administrator.`
          : 'This capability is currently restricted by your active workspace permission rules.'}
      </p>

      {!isGlobalOff && !isUserDeny && unlockedInTiers.length > 0 && (
        <div className="p-4 rounded-lg bg-[#080C14] border border-white/[0.07] flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-slate-300 flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-400 shrink-0" />
            <span>Included in: {unlockedInTiers.join(' · ')}</span>
          </div>
          <button
            onClick={onOpenPackages}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 transition-all whitespace-nowrap shrink-0"
          >
            <span>View Packages &amp; Request Upgrade</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {onGoBack && (
        <div className="pt-2 border-t border-white/[0.07] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onGoBack}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.08] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-sky-300" />
            <span>
              {canGoBack && previousPageLabel ? `Back to ${previousPageLabel}` : 'Back to Previous Page'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
