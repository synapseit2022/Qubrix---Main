import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Bot,
  CheckCircle2,
  Cpu,
  Globe,
  Layers,
  Lock,
  Power,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Unlock,
  Volume2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import {
  CANONICAL_FEATURES,
  FeatureControlDto,
  FeatureKey,
  GlobalFeatureMode,
} from '../types/access.ts';

export type FeatureSwitchboardSubTab = 'all' | 'markets' | 'quant' | 'trading';

interface FeatureSwitchboardViewProps {
  activeSubTab?: FeatureSwitchboardSubTab;
  onChangeSubTab?: (next: FeatureSwitchboardSubTab) => void;
  aiEnabled: boolean;
  onToggleAiEnabled: (next: boolean) => void;
  longOnlyMode: boolean;
  onToggleLongOnlyMode: (next: boolean) => void;
  autoCheckEnabled: boolean;
  onToggleAutoCheckEnabled: (next: boolean) => void;
  soundAlertsEnabled: boolean;
  onToggleSoundAlertsEnabled: (next: boolean) => void;
  onOpenPackages?: () => void;
}

const SUB_TAB_GROUPS: Record<FeatureSwitchboardSubTab, Set<FeatureKey>> = {
  all: new Set(CANONICAL_FEATURES.map((f) => f.key)),
  markets: new Set<FeatureKey>([
    'crypto_market_suite',
    'stock_market_suite',
    'alpha_zone_suite',
    'market_overview',
    'market_explorer',
    'ai_market_scanner',
    'bull_bear_radar',
    'onchain_whale_flow',
    'live_ws_streaming',
  ]),
  quant: new Set<FeatureKey>([
    'coin_intelligence',
    'split_chart_desk',
    'price_predictions',
    'goal_accuracy_reports',
    'backtesting_lab',
    'ai_research_engine',
    'custom_quant_weights',
    'report_exports',
    'social_media_studio',
    'qubrix_pocketbook',
  ]),
  trading: new Set<FeatureKey>([
    'watchlists_alerts',
    'paper_trading_journal',
    'short_signals_access',
    'live_ws_streaming',
    'ai_market_scanner',
    'custom_quant_weights',
    'support_help_center',
  ]),
};

export function FeatureSwitchboardView({
  activeSubTab = 'all',
  onChangeSubTab,
  aiEnabled,
  onToggleAiEnabled,
  longOnlyMode,
  onToggleLongOnlyMode,
  autoCheckEnabled,
  onToggleAutoCheckEnabled,
  soundAlertsEnabled,
  onToggleSoundAlertsEnabled,
  onOpenPackages,
}: FeatureSwitchboardViewProps) {
  const { getToken } = useAuth();
  const {
    session,
    isAdmin,
    hasFeature,
    isServerAuthorizedFeature,
    setLocalFeatureEnabled,
    setAllLocalFeaturesEnabled,
    getFeatureAccess,
    refreshAccess,
  } = useAccessControl();

  const [internalSubTab, setInternalSubTab] = useState<FeatureSwitchboardSubTab>(activeSubTab);
  const currentSubTab = activeSubTab || internalSubTab;
  const setSubTab = (next: FeatureSwitchboardSubTab) => {
    setInternalSubTab(next);
    onChangeSubTab?.(next);
  };

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [adminFeatures, setAdminFeatures] = useState<FeatureControlDto[] | null>(null);
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAdminFeatures = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingAdmin(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const json = (await res.json()) as { features?: FeatureControlDto[] };
      if (Array.isArray(json.features)) {
        setAdminFeatures(json.features);
      }
    } finally {
      setLoadingAdmin(false);
    }
  }, [isAdmin, getToken]);

  useEffect(() => {
    if (isAdmin) {
      void loadAdminFeatures();
    }
  }, [isAdmin, loadAdminFeatures]);

  const adminFeatureMap = useMemo(() => {
    const map: Partial<Record<FeatureKey, FeatureControlDto>> = {};
    for (const f of adminFeatures || []) {
      map[f.key] = f;
    }
    return map;
  }, [adminFeatures]);

  const handleGlobalFeatureMode = async (key: FeatureKey, globalMode: GlobalFeatureMode) => {
    if (!isAdmin) return;
    setSavingGlobal(true);
    setBanner(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Authentication required');
      const res = await siteFetch(`/api/admin/features/${key}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ globalMode }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Failed (${res.status})`);
      if (res.status === 202 || json.pendingApproval) {
        setBanner({
          type: 'ok',
          text: `Queued feature change for Senior Approval (${json.request?.requestCode || 'pending review'}). It will take effect once approved.`,
        });
        return;
      }
      await Promise.all([loadAdminFeatures(), refreshAccess()]);
      setBanner({
        type: 'ok',
        text: `Updated global rule for ${key} -> ${
          globalMode === 'everyone_on'
            ? 'Everyone ON'
            : globalMode === 'global_off'
              ? 'Global OFF'
              : 'By Package'
        }.`,
      });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update global feature mode.',
      });
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleBulkGlobalMode = async (globalMode: GlobalFeatureMode) => {
    if (!isAdmin) return;
    setSavingGlobal(true);
    setBanner(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Authentication required');
      const res = await siteFetch('/api/admin/features/bulk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ globalMode }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Failed (${res.status})`);
      if (res.status === 202 || json.pendingApproval) {
        setBanner({
          type: 'ok',
          text: `Queued bulk feature change for Senior Approval (${json.request?.requestCode || 'pending review'}). It will take effect once approved.`,
        });
        return;
      }
      await Promise.all([loadAdminFeatures(), refreshAccess()]);
      setBanner({
        type: 'ok',
        text:
          globalMode === 'everyone_on'
            ? 'Turned ON all website modules globally for all active members.'
            : globalMode === 'global_off'
              ? 'Paused all non-admin website modules globally.'
              : 'Restored package-controlled entitlements across all website modules.',
      });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Bulk update failed.',
      });
    } finally {
      setSavingGlobal(false);
    }
  };

  const categories = useMemo(() => {
    const seen = new Set<string>();
    for (const f of CANONICAL_FEATURES) seen.add(f.category);
    return Array.from(seen);
  }, []);

  const filteredModules = useMemo(() => {
    const allowedSet = SUB_TAB_GROUPS[currentSubTab] || SUB_TAB_GROUPS.all;
    const q = query.trim().toLowerCase();
    return [...CANONICAL_FEATURES]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .filter((def) => {
        if (!allowedSet.has(def.key)) return false;
        if (categoryFilter !== 'all' && def.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          def.label.toLowerCase().includes(q) ||
          def.description.toLowerCase().includes(q) ||
          def.category.toLowerCase().includes(q) ||
          def.key.toLowerCase().includes(q)
        );
      });
  }, [currentSubTab, categoryFilter, query]);

  const workspaceEnabledCount = useMemo(
    () => CANONICAL_FEATURES.filter((def) => hasFeature(def.key)).length,
    [hasFeature]
  );

  const authorizedCount = useMemo(
    () => CANONICAL_FEATURES.filter((def) => isServerAuthorizedFeature(def.key)).length,
    [isServerAuthorizedFeature]
  );

  const runtimeEngines = [
    {
      id: 'ai',
      title: 'Gemini AI Analysis & Chat Engine',
      desc: 'Run live Gemini quantitative synthesis on Coin Intelligence, Stock Intelligence, and Research Terminal.',
      enabled: aiEnabled,
      onToggle: () => onToggleAiEnabled(!aiEnabled),
      icon: Bot,
      badge: aiEnabled ? 'ON' : 'OFF',
      visible: currentSubTab === 'all' || currentSubTab === 'quant',
    },
    {
      id: 'long_only',
      title: 'Longs-Only Market Filter',
      desc: 'Hide bearish/short signals across Overview, Explorer, Scanner, Bull/Bear Radar, and Paper Bot.',
      enabled: longOnlyMode,
      onToggle: () => onToggleLongOnlyMode(!longOnlyMode),
      icon: ShieldCheck,
      badge: longOnlyMode ? 'LONGS ONLY' : 'LONG + SHORT',
      visible: currentSubTab === 'all' || currentSubTab === 'markets' || currentSubTab === 'trading',
    },
    {
      id: 'auto_check',
      title: 'Live Market Auto-Check Polling',
      desc: 'Automatically refresh prices, signals, Binance Alpha & Bybit Alpha feeds, and alert rules in background.',
      enabled: autoCheckEnabled,
      onToggle: () => onToggleAutoCheckEnabled(!autoCheckEnabled),
      icon: Activity,
      badge: autoCheckEnabled ? 'AUTO SYNC' : 'PAUSED',
      visible: currentSubTab === 'all' || currentSubTab === 'markets' || currentSubTab === 'trading',
    },
    {
      id: 'sound_alerts',
      title: 'Audio Trigger Chimes',
      desc: 'Play crisp WebAudio chimes when live alerts, consensus flips, or target fills trigger.',
      enabled: soundAlertsEnabled,
      onToggle: () => onToggleSoundAlertsEnabled(!soundAlertsEnabled),
      icon: Volume2,
      badge: soundAlertsEnabled ? 'SOUND ON' : 'MUTED',
      visible: currentSubTab === 'all' || currentSubTab === 'trading',
    },
  ].filter((r) => r.visible);

  return (
    <div className="space-y-6">
      {/* Header & Workspace Switch Summary */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <SlidersHorizontal className="w-5 h-5 text-sky-500 dark:text-sky-400" />
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                Website Feature Switchboard
              </h1>
              <span className="px-2 py-0.5 text-[11px] font-mono tabular-nums rounded-md border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300">
                {workspaceEnabledCount} / {CANONICAL_FEATURES.length} Active in Workspace
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Turn any website module, market feed (Crypto, Stocks, Binance/Bybit Alpha), AI tool, exporter, or trading switch ON or OFF across the whole application.
              {session?.package?.name ? ` Current Tier: ${session.package.name} (${authorizedCount} unlocked).` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAllLocalFeaturesEnabled(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 hover:bg-emerald-500/20 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Power className="w-3.5 h-3.5" />
              Turn ON All Workspace Features
            </button>
            <button
              type="button"
              onClick={() => setAllLocalFeaturesEnabled(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-200 hover:bg-rose-500/20 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              Turn OFF Workspace Modules
            </button>
            {onOpenPackages && (
              <button
                type="button"
                onClick={onOpenPackages}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07] text-xs font-medium whitespace-nowrap shrink-0"
              >
                <Layers className="w-3.5 h-3.5" />
                Packages &amp; Tiers
              </button>
            )}
          </div>
        </div>

        {/* Sub-Menu Tabs + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-white/[0.07]">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
            {(
              [
                { id: 'all', label: `All Features (${CANONICAL_FEATURES.length})`, icon: Globe },
                { id: 'markets', label: `Markets & Alpha (${SUB_TAB_GROUPS.markets.size})`, icon: Activity },
                { id: 'quant', label: `Quant, AI & Reports (${SUB_TAB_GROUPS.quant.size})`, icon: Cpu },
                { id: 'trading', label: `Bots, Alerts & Tools (${SUB_TAB_GROUPS.trading.size})`, icon: SlidersHorizontal },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = currentSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white dark:bg-[#141E30] text-sky-600 dark:text-sky-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter features by category"
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500/70"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search feature switches..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500/70"
              />
            </div>
          </div>
        </div>

        {/* Admin Global Bulk Controls (Moved here from Admin Control so Admin Control remains inspect-only) */}
        {isAdmin && (
          <div className="p-3.5 rounded-lg bg-sky-500/[0.06] border border-sky-500/25 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Global Website Controls (Admin Only)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Control global member access across all accounts, while Admin Control acts as a read-only status inspector.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={savingGlobal}
                onClick={() => handleBulkGlobalMode('everyone_on')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 text-xs font-semibold whitespace-nowrap"
              >
                <Unlock className="w-3.5 h-3.5" />
                Everyone ON
              </button>
              <button
                type="button"
                disabled={savingGlobal}
                onClick={() => handleBulkGlobalMode('package_controlled')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-200 hover:bg-sky-500/20 disabled:opacity-50 text-xs font-semibold whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5" />
                By Package
              </button>
              <button
                type="button"
                disabled={savingGlobal}
                onClick={() => handleBulkGlobalMode('global_off')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-700 dark:text-rose-200 hover:bg-rose-500/25 disabled:opacity-50 text-xs font-semibold whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                Global OFF
              </button>
              <button
                type="button"
                disabled={loadingAdmin}
                onClick={() => void loadAdminFeatures()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05] whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingAdmin ? 'animate-spin' : ''}`} />
                Sync
              </button>
            </div>
          </div>
        )}
      </section>

      {banner && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs flex items-center justify-between ${
            banner.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            {banner.text}
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Runtime Engine Switches */}
      {runtimeEngines.length > 0 && (
        <section className="p-5 rounded-xl qb-panel space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Runtime System &amp; Signal Switches
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Instant local toggles controlling live data polling, audio notifications, AI execution, and Longs-Only gating.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {runtimeEngines.map((eng) => {
              const Icon = eng.icon;
              return (
                <div
                  key={eng.id}
                  className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] flex items-center justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4 text-sky-500 dark:text-sky-400 shrink-0" />
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {eng.title}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-mono rounded border ${
                          eng.enabled
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-300 dark:border-white/[0.1] bg-slate-200/70 dark:bg-white/[0.05] text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {eng.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {eng.desc}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={eng.enabled}
                    aria-label={`Toggle ${eng.title}`}
                    onClick={eng.onToggle}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                      eng.enabled
                        ? 'bg-emerald-500 border-emerald-400'
                        : 'bg-slate-300 dark:bg-white/[0.12] border-slate-400 dark:border-white/[0.18]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        eng.enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Website Feature Modules Grid / Table */}
      <section className="rounded-xl qb-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.07] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Website Modules ({filteredModules.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Turn ON/OFF modules in your workspace immediately{isAdmin ? ' or adjust global website defaults for all users.' : '.'}
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
          {filteredModules.map((def) => {
            const authorized = isServerAuthorizedFeature(def.key);
            const active = hasFeature(def.key);
            const access = getFeatureAccess(def.key);
            const globalCtrl = adminFeatureMap[def.key];

            return (
              <div
                key={def.key}
                className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {def.label}
                    </span>
                    <span className="px-1.5 py-0.5 text-[10px] font-mono rounded border border-slate-200 dark:border-white/[0.1] bg-slate-100 dark:bg-white/[0.04] text-slate-600 dark:text-slate-400">
                      {def.category}
                    </span>
                    {!authorized ? (
                      <span className="px-2 py-0.5 text-[10px] font-mono rounded border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                        {access?.source === 'global_off' ? 'Paused by Admin' : 'Locked by Tier'}
                      </span>
                    ) : active ? (
                      <span className="px-2 py-0.5 text-[10px] font-mono rounded border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                        ACTIVE
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 text-[10px] font-mono rounded border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300">
                        TURNED OFF
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {def.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {isAdmin && (
                    <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
                      {(
                        [
                          { mode: 'everyone_on', label: 'Everyone ON' },
                          { mode: 'package_controlled', label: 'By Package' },
                          { mode: 'global_off', label: 'Global OFF' },
                        ] as const
                      ).map((opt) => {
                        const mode = globalCtrl?.globalMode ?? access?.globalMode ?? 'package_controlled';
                        const isSelected = mode === opt.mode;
                        return (
                          <button
                            key={opt.mode}
                            type="button"
                            disabled={savingGlobal}
                            onClick={() => void handleGlobalFeatureMode(def.key, opt.mode)}
                            className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                              isSelected
                                ? opt.mode === 'everyone_on'
                                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-200'
                                  : opt.mode === 'global_off'
                                    ? 'bg-rose-500/20 text-rose-700 dark:text-rose-200'
                                    : 'bg-sky-500/20 text-sky-700 dark:text-sky-200'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Workspace
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={active}
                      aria-label={`Toggle ${def.label} in workspace`}
                      disabled={!authorized}
                      onClick={() => setLocalFeatureEnabled(def.key, !active)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                        !authorized
                          ? 'opacity-40 cursor-not-allowed bg-slate-300 dark:bg-white/[0.08] border-slate-400 dark:border-white/[0.1]'
                          : active
                            ? 'cursor-pointer bg-emerald-500 border-emerald-400'
                            : 'cursor-pointer bg-slate-300 dark:bg-white/[0.12] border-slate-400 dark:border-white/[0.18]'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          active ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
