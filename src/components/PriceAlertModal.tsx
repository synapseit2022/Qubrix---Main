import React, { useEffect, useMemo, useState } from 'react';
import { Bell, LogIn, Plus, Trash2, X, CheckCircle2, Clock } from 'lucide-react';
import { AlertRule, CoinSummaryQuant, StockAssetSummary } from '../types/quant.ts';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { formatPct, formatPrice } from '../utils/format.ts';

interface PriceAlertModalProps {
  isOpen: boolean;
  initialSymbol?: string;
  initialAssetClass?: 'crypto' | 'stock';
  initialTab?: 'configure' | 'manage';
  summaries: CoinSummaryQuant[];
  stockSummaries?: StockAssetSummary[];
  alerts: AlertRule[];
  isAuthenticated: boolean;
  onSignIn: () => Promise<void>;
  onClose: () => void;
  onCreateAlert: (payload: {
    symbol: string;
    assetClass?: 'crypto' | 'stock';
    conditionType: string;
    threshold: number;
    timeframe: string;
    notifyEmail?: boolean;
  }) => Promise<boolean>;
  onDeleteAlert: (id: number) => Promise<void>;
  onSelectCoin?: (symbol: string) => void;
  onSelectStock?: (symbol: string) => void;
}

const CONDITION_LABELS: Record<string, string> = {
  price_above: 'Price Crosses Above ($)',
  price_below: 'Price Drops Below ($)',
  consensus_flip: 'Dynamic Consensus Flip (WAIT → LONG / SHORT)',
  mtf_consensus: 'MTF Consensus Aligned (≥ N TFs)',
  pct_change_24h: '24H Move Magnitude ≥ (%)',
  rsi_below: 'RSI (14) Oversold ≤',
  rsi_above: 'RSI (14) Overbought ≥',
  macd_bull_cross: 'MACD Bullish Crossover',
  macd_bear_cross: 'MACD Bearish Crossover',
  forecast_threshold: '24H Expected Edge ≥ (%)',
  signal_change: '|Composite Signal| ≥',
};

function roundTargetPrice(price: number, factor: number): string {
  const val = price * factor;
  if (!Number.isFinite(val) || val <= 0) return '0';
  if (val >= 1000) return val.toFixed(2);
  if (val >= 1) return val.toFixed(4);
  if (val >= 0.01) return val.toFixed(5);
  return val.toFixed(6);
}

export function formatAlertRuleSummary(al: AlertRule): string {
  switch (al.conditionType) {
    case 'price_above':
      return `Price ≥ ${formatPrice(al.threshold)}`;
    case 'price_below':
      return `Price ≤ ${formatPrice(al.threshold)}`;
    case 'consensus_flip':
      return 'MTF Consensus Flip → LONG / SHORT';
    case 'mtf_consensus':
      return `MTF Aligned ≥ ${Math.max(1, Math.round(al.threshold))} TFs`;
    case 'pct_change_24h':
      return `24H Move ≥ ${al.threshold}%`;
    case 'rsi_below':
      return `RSI(14) ≤ ${al.threshold}`;
    case 'rsi_above':
      return `RSI(14) ≥ ${al.threshold}`;
    case 'macd_bull_cross':
      return 'MACD Bullish Cross';
    case 'macd_bear_cross':
      return 'MACD Bearish Cross';
    case 'forecast_threshold':
      return `Expected Edge ≥ +${al.threshold}%`;
    case 'signal_change':
      return `|Signal| ≥ ${al.threshold}`;
    default:
      return `${al.conditionType} (${al.threshold})`;
  }
}

export function PriceAlertModal({
  isOpen,
  initialSymbol = 'BTC',
  initialAssetClass = 'crypto',
  initialTab = 'configure',
  summaries,
  stockSummaries = [],
  alerts,
  isAuthenticated,
  onSignIn,
  onClose,
  onCreateAlert,
  onDeleteAlert,
  onSelectCoin,
  onSelectStock,
}: PriceAlertModalProps) {
  const { hasFeature } = useAccessControl();
  const cryptoAllowed = hasFeature('crypto_market_suite');
  const stockAllowed = hasFeature('stock_market_suite');

  const [modalTab, setModalTab] = useState<'configure' | 'manage'>(initialTab);
  const [assetClass, setAssetClass] = useState<'crypto' | 'stock'>(
    initialAssetClass === 'stock' && stockAllowed
      ? 'stock'
      : !cryptoAllowed && stockAllowed
      ? 'stock'
      : 'crypto'
  );
  const [symbol, setSymbol] = useState(initialSymbol);
  const [conditionType, setConditionType] = useState<string>('price_above');
  const [thresholdInput, setThresholdInput] = useState<string>('');
  const [timeframe, setTimeframe] = useState<string>('1h');
  const [notifyEmail, setNotifyEmail] = useState<boolean>(true);
  const [manageScope, setManageScope] = useState<'symbol' | 'all'>('all');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const summaryMap = useMemo(
    () => new Map(summaries.map((s) => [s.asset.symbol, s])),
    [summaries]
  );
  const stockMap = useMemo(
    () => new Map(stockSummaries.map((s) => [s.symbol, s])),
    [stockSummaries]
  );

  const activeCrypto = assetClass === 'crypto' ? summaryMap.get(symbol) ?? null : null;
  const activeStock = assetClass === 'stock' ? stockMap.get(symbol) ?? null : null;
  const spotPrice =
    activeStock?.currentPrice ??
    activeCrypto?.asset.currentPrice ??
    summaryMap.get(symbol)?.asset.currentPrice ??
    stockMap.get(symbol)?.currentPrice ??
    0;
  const spotChangePct =
    activeStock?.change1dPct ?? activeCrypto?.asset.change24hPct ?? 0;

  useEffect(() => {
    if (!isOpen) return;
    setModalTab(initialTab);
    const resolvedClass: 'crypto' | 'stock' =
      initialAssetClass === 'stock' && stockAllowed
        ? 'stock'
        : initialAssetClass === 'crypto' && cryptoAllowed
        ? 'crypto'
        : stockAllowed && !cryptoAllowed
        ? 'stock'
        : 'crypto';
    setAssetClass(resolvedClass);
    if (resolvedClass === 'stock' && (!initialSymbol || (!cryptoAllowed && summaries.some((s) => s.asset.symbol === initialSymbol)))) {
      setSymbol(stockSummaries[0]?.symbol || 'NVDA');
    } else if (initialSymbol) {
      setSymbol(initialSymbol);
    }
    setFeedback(null);
  }, [isOpen, initialSymbol, initialAssetClass, initialTab, cryptoAllowed, stockAllowed, stockSummaries, summaries]);

  // Auto-seed sensible threshold when asset or condition changes
  useEffect(() => {
    if (!isOpen) return;
    if (conditionType === 'price_above' && spotPrice > 0) {
      setThresholdInput(roundTargetPrice(spotPrice, 1.03));
    } else if (conditionType === 'price_below' && spotPrice > 0) {
      setThresholdInput(roundTargetPrice(spotPrice, 0.97));
    } else if (conditionType === 'mtf_consensus') {
      setThresholdInput('4');
    } else if (conditionType === 'pct_change_24h') {
      setThresholdInput('5');
    } else if (conditionType === 'rsi_below') {
      setThresholdInput('30');
    } else if (conditionType === 'rsi_above') {
      setThresholdInput('70');
    } else if (conditionType === 'forecast_threshold') {
      setThresholdInput('2.5');
    } else if (conditionType === 'signal_change') {
      setThresholdInput('40');
    } else {
      setThresholdInput('0');
    }
  }, [isOpen, symbol, conditionType, spotPrice]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isPriceCondition = conditionType === 'price_above' || conditionType === 'price_below';
  const isNoThreshold =
    conditionType === 'macd_bull_cross' ||
    conditionType === 'macd_bear_cross' ||
    conditionType === 'consensus_flip';

  const parsedThreshold = isNoThreshold ? 0 : Number(thresholdInput);
  const pctFromSpot =
    isPriceCondition && spotPrice > 0 && Number.isFinite(parsedThreshold) && parsedThreshold > 0
      ? ((parsedThreshold - spotPrice) / spotPrice) * 100
      : null;

  const filteredAlerts =
    manageScope === 'symbol' ? alerts.filter((a) => a.symbol === symbol) : alerts;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!isAuthenticated) {
      await onSignIn();
      return;
    }
    if (!isNoThreshold && (!Number.isFinite(parsedThreshold) || parsedThreshold < 0)) {
      setFeedback({ type: 'err', text: 'Enter a valid numeric trigger threshold.' });
      return;
    }
    setSubmitting(true);
    try {
      const ok = await onCreateAlert({
        symbol,
        assetClass,
        conditionType,
        threshold: isNoThreshold ? 0 : parsedThreshold,
        timeframe,
        notifyEmail,
      });
      if (ok) {
        setFeedback({
          type: 'ok',
          text: `Active ${symbol} alert saved. Evaluating continuously every 45s against live feeds.`,
        });
        setModalTab('manage');
      } else {
        setFeedback({ type: 'err', text: 'Unable to save alert rule. Please retry.' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="price-alert-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl qb-panel-elevated border border-white/[0.12] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] bg-[#080C14] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/25 flex items-center justify-center">
              <Bell className="w-4 h-4 text-sky-400" />
            </div>
            <div>
              <h2 id="price-alert-modal-title" className="text-sm font-semibold text-slate-50">
                Price Alert Configuration
              </h2>
              <p className="text-[11px] text-slate-400">
                Real-time Cloud SQL triggers evaluated continuously against live multi-exchange spot prices
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Modal Tabs */}
        <div className="px-5 pt-3 border-b border-white/[0.07] bg-[#090D16] flex items-center justify-between gap-3">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setModalTab('configure')}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                modalTab === 'configure'
                  ? 'border-sky-400 text-sky-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Configure Trigger
            </button>
            <button
              onClick={() => setModalTab('manage')}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                modalTab === 'manage'
                  ? 'border-sky-400 text-sky-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Manage Alerts</span>
              <span className="font-mono tabular-nums text-[11px] text-slate-400">
                ({alerts.length})
              </span>
            </button>
          </div>
          {spotPrice > 0 && (
            <div className="pb-2 text-xs font-mono tabular-nums flex items-center gap-2">
              <span className="text-slate-400">{symbol}:</span>
              <span className="text-slate-100 font-semibold">{formatPrice(spotPrice)}</span>
              <span className={spotChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {formatPct(spotChangePct)}
              </span>
            </div>
          )}
        </div>

        {feedback && (
          <div
            className={`mx-5 mt-4 px-3.5 py-2.5 rounded-lg text-xs border ${
              feedback.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {modalTab === 'configure' ? (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300 font-medium">Asset</span>
                  {cryptoAllowed && stockAllowed && stockSummaries.length > 0 && (
                    <div className="inline-flex rounded bg-[#06090F] border border-white/[0.1] p-0.5 text-[10px] font-mono">
                      <button
                        type="button"
                        onClick={() => {
                          setAssetClass('crypto');
                          setSymbol(summaries[0]?.asset.symbol || 'BTC');
                        }}
                        className={`px-1.5 py-0.5 rounded ${
                          assetClass === 'crypto' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400'
                        }`}
                      >
                        Crypto
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAssetClass('stock');
                          setSymbol(stockSummaries[0]?.symbol || 'NVDA');
                        }}
                        className={`px-1.5 py-0.5 rounded ${
                          assetClass === 'stock' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400'
                        }`}
                      >
                        Stocks
                      </button>
                    </div>
                  )}
                </div>
                <select
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  className="w-full px-3 py-2 bg-[#06090F] border border-white/[0.12] rounded-lg text-slate-100 font-semibold focus:outline-none focus:border-sky-400/60"
                >
                  {assetClass === 'stock' && stockAllowed && stockSummaries.length > 0
                    ? stockSummaries.map((s) => (
                        <option key={s.symbol} value={s.symbol}>
                          {s.symbol} (Stock) — {formatPrice(s.currentPrice)}
                        </option>
                      ))
                    : cryptoAllowed
                    ? summaries.map((s) => (
                        <option key={s.asset.symbol} value={s.asset.symbol}>
                          {s.asset.symbol}/USDT — {formatPrice(s.asset.currentPrice)}
                        </option>
                      ))
                    : null}
                </select>
              </div>

              <label className="block space-y-1.5">
                <span className="text-slate-300 font-medium">Condition Type</span>
                <select
                  value={conditionType}
                  onChange={(e) => setConditionType(e.target.value)}
                  className="w-full px-3 py-2 bg-[#06090F] border border-white/[0.12] rounded-lg text-slate-100 focus:outline-none focus:border-sky-400/60"
                >
                  {Object.entries(CONDITION_LABELS).map(([val, lbl]) => (
                    <option key={val} value={val}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <label className="sm:col-span-2 block space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300 font-medium">
                    {isNoThreshold ? 'Event Trigger (Automatic)' : 'Trigger Threshold'}
                  </span>
                  {pctFromSpot !== null && (
                    <span
                      className={`font-mono tabular-nums text-[11px] ${
                        pctFromSpot >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatPct(pctFromSpot)} vs spot
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  step="any"
                  disabled={isNoThreshold}
                  value={isNoThreshold ? '0' : thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  placeholder="Enter target value..."
                  className="w-full px-3 py-2 bg-[#06090F] border border-white/[0.12] rounded-lg text-slate-100 font-mono tabular-nums disabled:opacity-50 focus:outline-none focus:border-sky-400/60"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-slate-300 font-medium">Eval Timeframe</span>
                <select
                  value={timeframe}
                  onChange={(e) => setTimeframe(e.target.value)}
                  className="w-full px-3 py-2 bg-[#06090F] border border-white/[0.12] rounded-lg text-slate-100 font-mono focus:outline-none focus:border-sky-400/60"
                >
                  {['15m', '30m', '1h', '4h', '1d'].map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* 1-Click Price Target Presets */}
            {isPriceCondition && spotPrice > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-400">Quick spot offsets:</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: '-5%', factor: 0.95, type: 'price_below' },
                    { label: '-2%', factor: 0.98, type: 'price_below' },
                    { label: '+2%', factor: 1.02, type: 'price_above' },
                    { label: '+5%', factor: 1.05, type: 'price_above' },
                    { label: '+10%', factor: 1.1, type: 'price_above' },
                  ].map((preset) => (
                    <button
                      type="button"
                      key={preset.label}
                      onClick={() => {
                        setConditionType(preset.type);
                        setThresholdInput(roundTargetPrice(spotPrice, preset.factor));
                      }}
                      className="px-2.5 py-1 text-[11px] font-mono tabular-nums rounded-md border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:border-sky-400/40 hover:text-sky-300 transition-colors"
                    >
                      {preset.label} ({formatPrice(spotPrice * preset.factor)})
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={notifyEmail}
                onChange={(e) => setNotifyEmail(e.target.checked)}
                className="rounded border-white/20 bg-[#06090F] text-sky-500 focus:ring-sky-400"
              />
              <span>Dispatch instant SMTP email alert when triggered (24/7 background monitor)</span>
            </label>

            <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500">
                {isAuthenticated
                  ? 'Persists to Cloud SQL & triggers notification feed + optional email.'
                  : 'Google Sign-In required to store & monitor personal alerts.'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-white/[0.1] text-slate-300 hover:bg-white/[0.05] transition-colors"
                >
                  Cancel
                </button>
                {isAuthenticated ? (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {submitting ? 'Saving...' : 'Create Alert'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSignIn()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 transition-all whitespace-nowrap shrink-0"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Sign In & Save
                  </button>
                )}
              </div>
            </div>
          </form>
        ) : (
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 bg-[#06090F] border border-white/[0.08] rounded-lg text-xs">
                <button
                  onClick={() => setManageScope('all')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    manageScope === 'all'
                      ? 'bg-sky-500/20 text-sky-200 font-medium'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  All Assets ({alerts.length})
                </button>
                <button
                  onClick={() => setManageScope('symbol')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    manageScope === 'symbol'
                      ? 'bg-sky-500/20 text-sky-200 font-medium'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {symbol} Only ({alerts.filter((a) => a.symbol === symbol).length})
                </button>
              </div>
              <button
                onClick={() => setModalTab('configure')}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300"
              >
                <Plus className="w-3.5 h-3.5" /> New Trigger
              </button>
            </div>

            {!isAuthenticated ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-xs text-slate-400">
                  Sign in with Google to view, monitor, and manage your saved price alerts.
                </p>
                <button
                  onClick={() => onSignIn()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white"
                >
                  <LogIn className="w-3.5 h-3.5" /> Sign In with Google
                </button>
              </div>
            ) : filteredAlerts.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <div className="text-xs text-slate-300 font-medium">
                  No alerts configured {manageScope === 'symbol' ? `for ${symbol}` : 'yet'}
                </div>
                <p className="text-xs text-slate-500">
                  Switch to Configure Trigger to create your first live price or indicator alert.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] max-h-72 overflow-y-auto border border-white/[0.07] rounded-lg bg-[#070B12]">
                {filteredAlerts.map((al) => {
                  const isStock = al.assetClass === 'stock';
                  const liveP = isStock
                    ? stockMap.get(al.symbol)?.currentPrice ?? null
                    : summaryMap.get(al.symbol)?.asset.currentPrice ??
                      stockMap.get(al.symbol)?.currentPrice ??
                      null;
                  const deltaPct =
                    (al.conditionType === 'price_above' || al.conditionType === 'price_below') &&
                    liveP &&
                    liveP > 0
                      ? ((al.threshold - liveP) / liveP) * 100
                      : null;
                  return (
                    <div
                      key={al.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-white/[0.02]"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (isStock && onSelectStock) {
                                onSelectStock(al.symbol);
                              } else {
                                onSelectCoin?.(al.symbol);
                              }
                              onClose();
                            }}
                            className="font-semibold text-slate-100 hover:text-sky-300"
                          >
                            {al.symbol}
                          </button>
                          {isStock && (
                            <span className="text-[10px] font-mono text-sky-400">STOCK</span>
                          )}
                          <span className="font-mono text-slate-300">
                            {formatAlertRuleSummary(al)}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">[{al.timeframe}]</span>
                          {al.notifyEmail !== false && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/10 border border-sky-400/20 text-[10px] font-mono text-sky-300">
                              Email
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                          {al.isActive ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400">
                              <Clock className="w-3 h-3" /> Monitoring
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-300">
                              <CheckCircle2 className="w-3 h-3" /> Triggered{' '}
                              {al.triggeredAt ? new Date(al.triggeredAt).toLocaleTimeString() : ''}
                            </span>
                          )}
                          {liveP !== null && <span>· Spot {formatPrice(liveP)}</span>}
                          {deltaPct !== null && (
                            <span className={deltaPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                              ({formatPct(deltaPct)} away)
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => onDeleteAlert(al.id)}
                        aria-label={`Delete alert ${al.id}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
