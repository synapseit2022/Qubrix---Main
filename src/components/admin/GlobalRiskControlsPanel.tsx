import React, { useCallback, useEffect, useState } from 'react';
import { Check, CheckCircle2, AlertCircle, RotateCcw, ShieldAlert } from 'lucide-react';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';

export interface GlobalRiskConfigDto {
  slMultiplier: number;
  cryptoMaxSlPct: number;
  stockMaxSlPct: number;
  alphaMaxSlPct: number;
  defaultRiskPerTradePct: number;
  defaultMaxPortfolioHeatPct: number;
  defaultLeverage: number;
  maxAllowedRiskPerTradePct: number;
  updatedAt: string;
  updatedByEmail: string;
}

const DEFAULT_CFG: GlobalRiskConfigDto = {
  slMultiplier: 1.0,
  cryptoMaxSlPct: 20,
  stockMaxSlPct: 12,
  alphaMaxSlPct: 8.5,
  defaultRiskPerTradePct: 1,
  defaultMaxPortfolioHeatPct: 6,
  defaultLeverage: 5,
  maxAllowedRiskPerTradePct: 20,
  updatedAt: '',
  updatedByEmail: '',
};

const PRESETS: Array<{ label: string; desc: string; patch: Partial<GlobalRiskConfigDto> }> = [
  {
    label: 'Conservative',
    desc: 'Tighter SL (0.85×) · 0.5% risk',
    patch: {
      slMultiplier: 0.85,
      cryptoMaxSlPct: 12,
      stockMaxSlPct: 8,
      alphaMaxSlPct: 6,
      defaultRiskPerTradePct: 0.5,
      defaultMaxPortfolioHeatPct: 4,
      defaultLeverage: 3,
      maxAllowedRiskPerTradePct: 10,
    },
  },
  {
    label: 'Standard',
    desc: 'Default (1.0×) · 1% risk',
    patch: {
      slMultiplier: 1.0,
      cryptoMaxSlPct: 20,
      stockMaxSlPct: 12,
      alphaMaxSlPct: 8.5,
      defaultRiskPerTradePct: 1,
      defaultMaxPortfolioHeatPct: 6,
      defaultLeverage: 5,
      maxAllowedRiskPerTradePct: 20,
    },
  },
  {
    label: 'Wide SL Buffer',
    desc: 'Wider breathing room (1.5×) · 2% risk',
    patch: {
      slMultiplier: 1.5,
      cryptoMaxSlPct: 30,
      stockMaxSlPct: 18,
      alphaMaxSlPct: 15,
      defaultRiskPerTradePct: 2,
      defaultMaxPortfolioHeatPct: 10,
      defaultLeverage: 5,
      maxAllowedRiskPerTradePct: 25,
    },
  },
];

export const GlobalRiskControlsPanel: React.FC = () => {
  const { getToken } = useAuth();
  const [draft, setDraft] = useState<GlobalRiskConfigDto>(DEFAULT_CFG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/config/risk', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as GlobalRiskConfigDto;
      setDraft({ ...DEFAULT_CFG, ...json });
    } catch {
      setFeedback({ type: 'err', text: 'Could not load current global risk settings.' });
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/risk-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(draft),
      });
      const json = (await res.json().catch(() => ({}))) as Partial<GlobalRiskConfigDto> & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setDraft({ ...DEFAULT_CFG, ...json });
      setFeedback({
        type: 'ok',
        text: 'Saved globally. All members and newly generated SL/TP plans now use these limits.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save global risk settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const exampleBaseSlPct = 4.0;
  const exampleScaledSlPct = Math.min(draft.cryptoMaxSlPct, exampleBaseSlPct * draft.slMultiplier);

  return (
    <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.07] pb-3.5">
        <div>
          <h3 className="text-sm sm:text-base font-semibold text-slate-100 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            Global Stop-Loss (SL) &amp; Risk % Controls (All Users)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5 max-w-3xl">
            Set platform-wide Stop-Loss distance buffers, max SL % caps for automated Crypto/Stock/Alpha setups, and default Risk % / Heat Cap values for every member&apos;s Position Risk Calculator.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              title={preset.desc}
              onClick={() => {
                setDraft((p) => ({ ...p, ...preset.patch }));
                setFeedback(null);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] hover:bg-sky-500/15 hover:border-sky-400/40 text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-6 text-xs text-slate-400 text-center">Loading global risk configuration...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
            {/* SL Distance Multiplier */}
            <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-2 md:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-100">Automated SL Buffer Multiplier</span>
                <span className="font-mono font-bold text-sky-300 tabular-nums">
                  {draft.slMultiplier.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={3.0}
                step={0.05}
                value={draft.slMultiplier}
                onChange={(e) => setDraft((p) => ({ ...p, slMultiplier: Number(e.target.value) }))}
                aria-label="Automated Stop-Loss distance multiplier"
                className="w-full accent-sky-500 cursor-pointer"
              />
              <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                <span>0.5× (Tighter)</span>
                <span className="text-emerald-300">
                  Example: 4.0% SL → {exampleScaledSlPct.toFixed(1)}% SL
                </span>
                <span>3.0× (Wider)</span>
              </div>
            </div>

            {/* Default Risk per Trade % */}
            <label className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-1.5">
              <span className="font-semibold text-slate-100 block">Default Risk / Trade (%)</span>
              <input
                type="number"
                min={0.1}
                max={25}
                step={0.25}
                value={draft.defaultRiskPerTradePct}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, defaultRiskPerTradePct: Number(e.target.value) || 1 }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 tabular-nums"
              />
              <span className="text-[10.5px] text-slate-400 block">
                Pre-filled for every member
              </span>
            </label>

            {/* Default Portfolio Heat Cap % */}
            <label className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-1.5">
              <span className="font-semibold text-slate-100 block">Default Heat Cap (%)</span>
              <input
                type="number"
                min={1}
                max={50}
                step={0.5}
                value={draft.defaultMaxPortfolioHeatPct}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    defaultMaxPortfolioHeatPct: Number(e.target.value) || 6,
                  }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 tabular-nums"
              />
              <span className="text-[10.5px] text-slate-400 block">
                Max combined open risk cap
              </span>
            </label>

            {/* Crypto Max SL % Cap */}
            <label className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-1.5">
              <span className="font-semibold text-slate-100 block">Crypto Max SL Cap (%)</span>
              <input
                type="number"
                min={2}
                max={50}
                step={0.5}
                value={draft.cryptoMaxSlPct}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, cryptoMaxSlPct: Number(e.target.value) || 20 }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 tabular-nums"
              />
              <span className="text-[10.5px] text-slate-400 block">Spot &amp; Perpetuals ceiling</span>
            </label>

            {/* Stock Max SL % Cap */}
            <label className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-1.5">
              <span className="font-semibold text-slate-100 block">Stock Max SL Cap (%)</span>
              <input
                type="number"
                min={2}
                max={35}
                step={0.5}
                value={draft.stockMaxSlPct}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, stockMaxSlPct: Number(e.target.value) || 12 }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 tabular-nums"
              />
              <span className="text-[10.5px] text-slate-400 block">US Equities &amp; ETFs ceiling</span>
            </label>

            {/* Alpha Max SL % Cap */}
            <label className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-1.5">
              <span className="font-semibold text-slate-100 block">Alpha Max SL Cap (%)</span>
              <input
                type="number"
                min={2}
                max={40}
                step={0.5}
                value={draft.alphaMaxSlPct}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, alphaMaxSlPct: Number(e.target.value) || 8.5 }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 tabular-nums"
              />
              <span className="text-[10.5px] text-slate-400 block">Binance / Bybit Alpha ceiling</span>
            </label>

            {/* Default Leverage & High-Risk Warning */}
            <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] grid grid-cols-2 gap-2.5">
              <label className="space-y-1.5">
                <span className="font-semibold text-slate-100 block text-[11px]">Default Lev.</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  step={1}
                  value={draft.defaultLeverage}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, defaultLeverage: Number(e.target.value) || 5 }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 tabular-nums"
                />
              </label>
              <label className="space-y-1.5">
                <span className="font-semibold text-slate-100 block text-[11px]">Warn &gt; (%)</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  step={1}
                  value={draft.maxAllowedRiskPerTradePct}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      maxAllowedRiskPerTradePct: Number(e.target.value) || 20,
                    }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 tabular-nums"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs min-h-[20px]">
              {feedback ? (
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    feedback.type === 'ok' ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {feedback.type === 'ok' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5" />
                  )}
                  {feedback.text}
                </span>
              ) : draft.updatedByEmail ? (
                <span className="text-[11px] font-mono text-slate-500">
                  Last updated by {draft.updatedByEmail} · {new Date(draft.updatedAt).toLocaleString()}
                </span>
              ) : (
                <span className="text-[11px] text-slate-500">
                  Currently using platform default risk parameters.
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraft((p) => ({ ...p, ...PRESETS[1].patch }));
                  setFeedback(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-slate-200 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Defaults
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Global Risk & SL Settings'}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
