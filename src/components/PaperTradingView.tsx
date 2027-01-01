import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileJson,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CoinSummaryQuant,
  ExchangeConnectionDto,
  PaperTradeRecord,
  StockAssetSummary,
} from '../types/quant.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { formatPrice, formatTimestamp } from '../utils/format.ts';
import {
  buildPaperTradesAuditJson,
  buildPaperTradesCsv,
  type PaperAuditExportScope,
  triggerTextFileDownload,
} from '../utils/paperExport.ts';
import { PortfolioSyncPanel } from './PortfolioSyncPanel.tsx';

function getAssetCorrelationCluster(symbol: string, assetClass?: string): string {
  const sym = symbol.toUpperCase();
  if (['BTC', 'WBTC'].includes(sym)) return 'BTC Core';
  if (['ETH', 'SOL', 'AVAX', 'NEAR', 'SUI', 'ADA', 'TON', 'APT', 'BNB', 'DOT', 'SEI'].includes(sym)) {
    return 'ETH & L1 Ecosystem';
  }
  if (['COIN', 'MSTR', 'MARA', 'RIOT', 'HOOD'].includes(sym)) return 'Crypto Equities';
  if (['NVDA', 'AMD', 'AVGO', 'TSM', 'MSFT', 'AAPL', 'GOOGL', 'META', 'AMZN', 'TSLA', 'SMCI', 'ARM', 'PLTR'].includes(sym)) {
    return 'Mega-Cap AI & Tech';
  }
  if (['SPY', 'QQQ', 'IWM', 'DIA', 'SMH', 'XLK', 'XLF', 'XLE'].includes(sym)) {
    return 'US Index & Sector ETFs';
  }
  return assetClass === 'stock' ? 'Other Equities' : 'DeFi & Altcoins';
}

export interface PaperTradePrefill {
  symbol: string;
  assetClass?: 'crypto' | 'stock';
  side?: 'long' | 'short';
  entryPrice?: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  takeProfit2?: number | null;
  sizeUsd?: number;
  leverage?: number;
  notes?: string;
}

export type PaperSubTab = 'journal' | 'portfolio_sync';

interface PaperTradingViewProps {
  summaries: CoinSummaryQuant[];
  stockSummaries?: StockAssetSummary[];
  longOnlyMode?: boolean;
  prefill?: PaperTradePrefill | null;
  onClearPrefill?: () => void;
  onSelectCoin: (symbol: string) => void;
  onSelectStock?: (symbol: string) => void;
  onTradesUpdated?: (trades: PaperTradeRecord[]) => void;
  activeSubTab?: PaperSubTab;
  onSubTabChange?: (next: PaperSubTab) => void;
}

export function PaperTradingView({
  summaries,
  stockSummaries = [],
  longOnlyMode = false,
  prefill,
  onClearPrefill,
  onSelectCoin,
  onSelectStock,
  onTradesUpdated,
  activeSubTab,
  onSubTabChange,
}: PaperTradingViewProps) {
  const { user, getToken } = useAuth();
  const { hasFeature } = useAccessControl();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const cryptoAllowed = hasFeature('crypto_market_suite');
  const stockAllowed = hasFeature('stock_market_suite');

  const [mode, setMode] = useState<PaperSubTab>(activeSubTab || 'journal');
  const [trades, setTrades] = useState<PaperTradeRecord[]>([]);
  const [syncedConnections, setSyncedConnections] = useState<ExchangeConnectionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [closingId, setClosingId] = useState<number | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [customExitPrices, setCustomExitPrices] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [assetClass, setAssetClass] = useState<'crypto' | 'stock'>(
    prefill?.assetClass || (cryptoAllowed ? 'crypto' : 'stock')
  );
  const [symbol, setSymbol] = useState(
    prefill?.symbol ||
      (cryptoAllowed ? summaries[0]?.asset.symbol || 'BTC' : stockSummaries[0]?.symbol || 'NVDA')
  );
  const [side, setSide] = useState<'long' | 'short'>(
    longOnlyMode ? 'long' : prefill?.side || 'long'
  );
  const [entryInput, setEntryInput] = useState('');
  const [sizeUsdInput, setSizeUsdInput] = useState('1000');
  const [leverageInput, setLeverageInput] = useState('1');
  const [slInput, setSlInput] = useState('');
  const [tpInput, setTpInput] = useState('');
  const [tp2Input, setTp2Input] = useState('');
  const [trailingBeInput, setTrailingBeInput] = useState(true);
  const [notesInput, setNotesInput] = useState('');
  const [assumedEquityUsd, setAssumedEquityUsd] = useState('10000');

  const summaryBySymbol = useMemo(
    () => new Map(summaries.map((s) => [s.asset.symbol, s])),
    [summaries]
  );
  const stockBySymbol = useMemo(
    () => new Map(stockSummaries.map((s) => [s.symbol, s])),
    [stockSummaries]
  );

  const getSpotPrice = useCallback(
    (sym: string, cls?: string): number => {
      if (cls === 'stock') {
        return stockBySymbol.get(sym)?.currentPrice ?? summaryBySymbol.get(sym)?.asset.currentPrice ?? 0;
      }
      return summaryBySymbol.get(sym)?.asset.currentPrice ?? stockBySymbol.get(sym)?.currentPrice ?? 0;
    },
    [summaryBySymbol, stockBySymbol]
  );

  useEffect(() => {
    if (activeSubTab && activeSubTab !== mode) {
      setMode(activeSubTab);
    }
  }, [activeSubTab, mode]);

  const handleSelectMode = useCallback(
    (next: PaperSubTab) => {
      setMode(next);
      onSubTabChange?.(next);
    },
    [onSubTabChange]
  );

  useEffect(() => {
    if (!prefill) return;
    setMode('journal');
    onSubTabChange?.('journal');
    const cls =
      prefill.assetClass ||
      (stockBySymbol.has(prefill.symbol) && !summaryBySymbol.has(prefill.symbol) ? 'stock' : 'crypto');
    setAssetClass(cls);
    setSymbol(prefill.symbol);
    setSide(longOnlyMode ? 'long' : prefill.side || 'long');
    if (prefill.entryPrice && prefill.entryPrice > 0) {
      setEntryInput(String(prefill.entryPrice));
    }
    if (prefill.sizeUsd && prefill.sizeUsd > 0) {
      setSizeUsdInput(String(prefill.sizeUsd));
    }
    if (prefill.leverage && prefill.leverage >= 1) {
      setLeverageInput(String(prefill.leverage));
    }
    setSlInput(prefill.stopLoss ? String(prefill.stopLoss) : '');
    setTpInput(prefill.takeProfit ? String(prefill.takeProfit) : '');
    setTp2Input(prefill.takeProfit2 ? String(prefill.takeProfit2) : '');
    setNotesInput(prefill.notes || '');
  }, [prefill, longOnlyMode, stockBySymbol, summaryBySymbol]);

  useEffect(() => {
    if (longOnlyMode && side === 'short') setSide('long');
  }, [longOnlyMode, side]);

  useEffect(() => {
    if (!cryptoAllowed && stockAllowed && assetClass !== 'stock') {
      setAssetClass('stock');
      const first = stockSummaries[0]?.symbol || 'NVDA';
      setSymbol(first);
      if (stockSummaries[0]?.currentPrice) setEntryInput(String(stockSummaries[0].currentPrice));
    } else if (cryptoAllowed && !stockAllowed && assetClass !== 'crypto') {
      setAssetClass('crypto');
      const first = summaries[0]?.asset.symbol || 'BTC';
      setSymbol(first);
      if (summaries[0]?.asset.currentPrice) setEntryInput(String(summaries[0].asset.currentPrice));
    }
  }, [cryptoAllowed, stockAllowed, assetClass, stockSummaries, summaries]);

  const activeSpotPrice = getSpotPrice(symbol, assetClass);

  useEffect(() => {
    if (!entryInput && activeSpotPrice > 0) {
      setEntryInput(String(activeSpotPrice));
    }
  }, [activeSpotPrice, entryInput]);

  useEffect(() => {
    onTradesUpdated?.(trades);
  }, [trades, onTradesUpdated]);

  const loadTrades = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const token = await getToken();
      if (!token) return;
      const [tradesRes, connRes] = await Promise.all([
        siteFetch('/api/paper-trades', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        siteFetch('/api/portfolio/connections', {
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => null),
      ]);
      if (tradesRes.ok) {
        const json = (await tradesRes.json()) as { trades?: PaperTradeRecord[] };
        setTrades(Array.isArray(json.trades) ? json.trades : []);
      }
      if (connRes && connRes.ok) {
        const cJson = (await connRes.json()) as { connections?: ExchangeConnectionDto[] };
        setSyncedConnections(Array.isArray(cJson.connections) ? cJson.connections : []);
      }
    } catch {
      // ignore initial load error
    } finally {
      setLoading(false);
    }
  }, [user, getToken]);

  useEffect(() => {
    loadTrades();
  }, [loadTrades]);

  const handleOpenTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const entry = Number(entryInput) || activeSpotPrice;
    const sizeUsd = Number(sizeUsdInput);
    const leverage = Math.max(1, Math.min(50, Math.round(Number(leverageInput) || 1)));
    const stopLoss = slInput.trim() ? Number(slInput) : null;
    const takeProfit = tpInput.trim() ? Number(tpInput) : null;
    const takeProfit2 = tp2Input.trim() ? Number(tp2Input) : null;

    if (!Number.isFinite(entry) || entry <= 0 || !Number.isFinite(sizeUsd) || sizeUsd <= 0) {
      setFeedback({ type: 'err', text: 'Enter a valid positive Entry Price and Size (USD).' });
      return;
    }

    setSubmitting(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/paper-trades', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          symbol,
          assetClass,
          side,
          entryPrice: entry,
          sizeUsd,
          leverage,
          stopLoss: stopLoss && Number.isFinite(stopLoss) ? stopLoss : null,
          takeProfit: takeProfit && Number.isFinite(takeProfit) ? takeProfit : null,
          takeProfit2: takeProfit2 && Number.isFinite(takeProfit2) ? takeProfit2 : null,
          trailingBreakeven: trailingBeInput,
          notes: notesInput.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: json.error || 'Could not open paper trade.' });
        return;
      }
      setTrades((prev) => [json as PaperTradeRecord, ...prev]);
      setNotesInput('');
      setSlInput('');
      setTpInput('');
      setTp2Input('');
      onClearPrefill?.();
      setFeedback({
        type: 'ok',
        text: `Opened simulated ${side.toUpperCase()} ${symbol} position ($${sizeUsd.toLocaleString()} @ ${formatPrice(entry)}).`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleTrailingBe = async (trade: PaperTradeRecord) => {
    setUpdatingId(trade.id);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch(`/api/paper-trades/${trade.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ trailingBreakeven: !trade.trailingBreakeven }),
      });
      if (res.ok) {
        const updated = (await res.json()) as PaperTradeRecord;
        setTrades((prev) => prev.map((t) => (t.id === trade.id ? updated : t)));
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCloseTrade = async (trade: PaperTradeRecord, useCustom: boolean) => {
    setFeedback(null);
    const livePrice = getSpotPrice(trade.symbol, trade.assetClass);
    const customPrice = Number(customExitPrices[trade.id]);
    const exitPrice = useCustom && Number.isFinite(customPrice) && customPrice > 0 ? customPrice : livePrice;

    if (!Number.isFinite(exitPrice) || exitPrice <= 0) {
      setFeedback({ type: 'err', text: 'Provide a valid exit price or wait for live tick.' });
      return;
    }

    setClosingId(trade.id);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch(`/api/paper-trades/${trade.id}/close`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ exitPrice }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: json.error || 'Failed to close trade.' });
        return;
      }
      setTrades((prev) => prev.map((t) => (t.id === trade.id ? (json as PaperTradeRecord) : t)));
      const updated = json as PaperTradeRecord;
      setFeedback({
        type: 'ok',
        text: `Closed ${trade.symbol} ${trade.side.toUpperCase()} at ${formatPrice(exitPrice)} (${
          (updated.realizedPnlUsd ?? 0) >= 0 ? '+' : ''
        }$${(updated.realizedPnlUsd ?? 0).toFixed(2)}).`,
      });
    } finally {
      setClosingId(null);
    }
  };

  const handleDeleteTrade = async (id: number) => {
    const token = await getToken();
    if (!token) return;
    const res = await siteFetch(`/api/paper-trades/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setTrades((prev) => prev.filter((t) => t.id !== id));
    }
  };

  const openTrades = useMemo(() => trades.filter((t) => t.status === 'open'), [trades]);
  const closedTrades = useMemo(() => trades.filter((t) => t.status === 'closed'), [trades]);

  const portfolioStats = useMemo(() => {
    let openExposureUsd = 0;
    let openRiskUsd = 0;
    let unrealizedPnlUsd = 0;
    for (const t of openTrades) {
      openExposureUsd += t.sizeUsd * t.leverage;
      const spot = getSpotPrice(t.symbol, t.assetClass) || t.entryPrice;
      const movePct =
        t.side === 'long'
          ? ((spot - t.entryPrice) / t.entryPrice) * 100
          : ((t.entryPrice - spot) / t.entryPrice) * 100;
      const activeFactor = Math.max(0.1, 1 - (t.partialClosedPct ?? 0) / 100);
      unrealizedPnlUsd += ((t.sizeUsd * movePct * t.leverage) / 100) * activeFactor;
      if (t.stopLoss && t.stopLoss > 0 && t.entryPrice > 0) {
        const stopPct = Math.abs(t.entryPrice - t.stopLoss) / t.entryPrice;
        openRiskUsd += t.sizeUsd * t.leverage * stopPct * activeFactor;
      } else {
        openRiskUsd += t.sizeUsd * t.leverage * 0.02 * activeFactor;
      }
    }

    const eqBase = Math.max(100, Number(assumedEquityUsd) || 10000);
    const openHeatPct = (openRiskUsd / eqBase) * 100;

    const realizedNetUsd = closedTrades.reduce((acc, t) => acc + (t.realizedPnlUsd ?? 0), 0);
    const winners = closedTrades.filter((t) => (t.realizedPnlUsd ?? 0) > 0);
    const losers = closedTrades.filter((t) => (t.realizedPnlUsd ?? 0) <= 0);
    const winRatePct = closedTrades.length > 0 ? (winners.length / closedTrades.length) * 100 : null;

    const rValues = closedTrades
      .map((t) => t.realizedRMultiple)
      .filter((v): v is number => v != null && Number.isFinite(v));
    const avgR = rValues.length > 0 ? rValues.reduce((a, b) => a + b, 0) / rValues.length : null;
    const avgWinUsd =
      winners.length > 0
        ? winners.reduce((a, b) => a + (b.realizedPnlUsd ?? 0), 0) / winners.length
        : 0;
    const avgLossUsd =
      losers.length > 0
        ? Math.abs(losers.reduce((a, b) => a + (b.realizedPnlUsd ?? 0), 0) / losers.length)
        : 0;
    const expectancyUsd =
      winRatePct !== null
        ? (winRatePct / 100) * avgWinUsd - (1 - winRatePct / 100) * avgLossUsd
        : null;

    return {
      openExposureUsd,
      openHeatPct,
      unrealizedPnlUsd,
      realizedNetUsd,
      winRatePct,
      avgR,
      expectancyUsd,
      closedCount: closedTrades.length,
    };
  }, [openTrades, closedTrades, getSpotPrice, assumedEquityUsd]);

  const equityAnalytics = useMemo(() => {
    const eqBase = Math.max(100, Number(assumedEquityUsd) || 10000);
    const orderedClosed = [...closedTrades].sort(
      (a, b) =>
        new Date(a.closedAt || a.openedAt).getTime() -
        new Date(b.closedAt || b.openedAt).getTime()
    );

    let equity = eqBase;
    let peak = eqBase;
    let maxDrawdownPct = 0;
    let grossProfit = 0;
    let grossLoss = 0;

    const curve: Array<{
      label: string;
      equity: number;
      pnl: number;
      drawdownPct: number;
    }> = [{ label: 'Start', equity: Number(eqBase.toFixed(2)), pnl: 0, drawdownPct: 0 }];

    for (let i = 0; i < orderedClosed.length; i++) {
      const t = orderedClosed[i];
      const pnl = t.realizedPnlUsd ?? 0;
      if (pnl >= 0) grossProfit += pnl;
      else grossLoss += Math.abs(pnl);

      equity += pnl;
      if (equity > peak) peak = equity;
      const ddPct = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
      if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

      curve.push({
        label: `#${i + 1} ${t.symbol}`,
        equity: Number(equity.toFixed(2)),
        pnl: Number(pnl.toFixed(2)),
        drawdownPct: Number((-ddPct).toFixed(2)),
      });
    }

    if (openTrades.length > 0) {
      const mtmEq = equity + portfolioStats.unrealizedPnlUsd;
      const mtmPeak = Math.max(peak, mtmEq);
      const mtmDd = mtmPeak > 0 ? ((mtmPeak - mtmEq) / mtmPeak) * 100 : 0;
      if (mtmDd > maxDrawdownPct) maxDrawdownPct = mtmDd;
      curve.push({
        label: 'Live MTM',
        equity: Number(mtmEq.toFixed(2)),
        pnl: Number(portfolioStats.unrealizedPnlUsd.toFixed(2)),
        drawdownPct: Number((-mtmDd).toFixed(2)),
      });
    }

    const rBuckets = [
      { bucket: '≤ -1.5R', count: 0, positive: false },
      { bucket: '-1.5..-0.5R', count: 0, positive: false },
      { bucket: '-0.5..+0.5R', count: 0, positive: true },
      { bucket: '+0.5..+1.5R', count: 0, positive: true },
      { bucket: '+1.5..+2.5R', count: 0, positive: true },
      { bucket: '≥ +2.5R', count: 0, positive: true },
    ];
    for (const t of orderedClosed) {
      const r = t.realizedRMultiple;
      if (r == null || !Number.isFinite(r)) continue;
      if (r <= -1.5) rBuckets[0].count += 1;
      else if (r < -0.5) rBuckets[1].count += 1;
      else if (r < 0.5) rBuckets[2].count += 1;
      else if (r < 1.5) rBuckets[3].count += 1;
      else if (r < 2.5) rBuckets[4].count += 1;
      else rBuckets[5].count += 1;
    }

    const profitFactor =
      grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99 : null;

    return {
      curve,
      rBuckets,
      maxDrawdownPct,
      profitFactor,
      endingEquity: equity + portfolioStats.unrealizedPnlUsd,
    };
  }, [closedTrades, openTrades.length, portfolioStats.unrealizedPnlUsd, assumedEquityUsd]);

  const correlationAudit = useMemo(() => {
    interface ExposureNode {
      symbol: string;
      assetClass: 'crypto' | 'stock';
      side: 'long' | 'short';
      notionalUsd: number;
      source: 'paper' | 'synced';
      cluster: string;
    }

    const nodes: ExposureNode[] = [];
    for (const t of openTrades) {
      const activeFactor = Math.max(0.1, 1 - (t.partialClosedPct ?? 0) / 100);
      nodes.push({
        symbol: t.symbol.toUpperCase(),
        assetClass: t.assetClass === 'stock' ? 'stock' : 'crypto',
        side: t.side === 'short' ? 'short' : 'long',
        notionalUsd: t.sizeUsd * t.leverage * activeFactor,
        source: 'paper',
        cluster: getAssetCorrelationCluster(t.symbol, t.assetClass),
      });
    }
    for (const conn of syncedConnections) {
      for (const h of conn.holdings || []) {
        if ((h.usdValue ?? 0) < 25) continue;
        nodes.push({
          symbol: h.symbol.toUpperCase(),
          assetClass: h.assetClass === 'stock' ? 'stock' : 'crypto',
          side: 'long',
          notionalUsd: h.usdValue,
          source: 'synced',
          cluster: getAssetCorrelationCluster(h.symbol, h.assetClass),
        });
      }
    }

    const clusterStats = new Map<
      string,
      { cluster: string; symbols: Set<string>; longUsd: number; shortUsd: number; count: number }
    >();
    let totalLongUsd = 0;
    let totalShortUsd = 0;

    for (const n of nodes) {
      if (n.side === 'long') totalLongUsd += n.notionalUsd;
      else totalShortUsd += n.notionalUsd;

      const cur = clusterStats.get(n.cluster) ?? {
        cluster: n.cluster,
        symbols: new Set<string>(),
        longUsd: 0,
        shortUsd: 0,
        count: 0,
      };
      cur.symbols.add(n.symbol);
      if (n.side === 'long') cur.longUsd += n.notionalUsd;
      else cur.shortUsd += n.notionalUsd;
      cur.count += 1;
      clusterStats.set(n.cluster, cur);
    }

    const totalNotional = totalLongUsd + totalShortUsd;
    const dominantSideShare =
      totalNotional > 0 ? Math.max(totalLongUsd, totalShortUsd) / totalNotional : 0;
    const dominantDirection = totalLongUsd >= totalShortUsd ? 'LONG' : 'SHORT';

    const warnings: string[] = [];
    for (const stat of clusterStats.values()) {
      const sameDirOverlap =
        (stat.longUsd > 0 && stat.count >= 2 && stat.shortUsd === 0) ||
        (stat.shortUsd > 0 && stat.count >= 2 && stat.longUsd === 0);
      if (sameDirOverlap) {
        const syms = Array.from(stat.symbols).join(', ');
        warnings.push(
          `${stat.count} open ${stat.longUsd >= stat.shortUsd ? 'Long' : 'Short'} positions share high beta in ${stat.cluster} (${syms}).`
        );
      }
    }
    if (nodes.length >= 2 && dominantSideShare >= 0.6) {
      warnings.push(
        `Directional concentration is ${(dominantSideShare * 100).toFixed(0)}% ${dominantDirection} across ${nodes.length} active holdings/positions — consider hedging or scaling size.`
      );
    }

    return {
      nodes,
      clusters: Array.from(clusterStats.values()),
      warnings,
      dominantSideSharePct: Math.round(dominantSideShare * 100),
      dominantDirection,
    };
  }, [openTrades, syncedConnections]);

  const handleExportAudit = (format: 'csv' | 'json', scope: PaperAuditExportScope = 'all') => {
    const targetTrades =
      scope === 'open'
        ? openTrades
        : scope === 'closed'
          ? closedTrades
          : trades;

    if (targetTrades.length === 0) return;

    const dateTag = new Date().toISOString().slice(0, 10);
    const scopeSlug = scope === 'all' ? 'journal' : scope;

    if (format === 'json') {
      const jsonContent = buildPaperTradesAuditJson({
        trades: targetTrades,
        scope,
        accountBaseUsd: Math.max(100, Number(assumedEquityUsd) || 10000),
      });
      triggerTextFileDownload(
        `qubrix-paper-${scopeSlug}-audit-${dateTag}.json`,
        jsonContent,
        'application/json;charset=utf-8;'
      );
      return;
    }

    const csvContent = buildPaperTradesCsv(targetTrades);
    triggerTextFileDownload(
      `qubrix-paper-${scopeSlug}-audit-${dateTag}.csv`,
      csvContent,
      'text/csv;charset=utf-8;'
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Sub-Menu Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl qb-panel">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSelectMode('journal')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              mode === 'journal'
                ? 'bg-sky-500 text-slate-950'
                : 'border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Paper Execution Journal
          </button>
          <button
            type="button"
            onClick={() => handleSelectMode('portfolio_sync')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              mode === 'portfolio_sync'
                ? 'bg-sky-500 text-slate-950'
                : 'border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            Live Exchange Portfolio Sync
          </button>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Auto SL / TP1 (50% Scale + BE) / TP2 Settlement runs every 45s</span>
        </div>
      </div>

      {mode === 'portfolio_sync' ? (
        <PortfolioSyncPanel onSelectCoin={onSelectCoin} onSelectStock={onSelectStock} />
      ) : (
        <>
          {/* KPI Header Strip */}
          <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                  <Activity className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                  Paper Trading &amp; Automated Execution Journal
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Simulate Long &amp; Short executions with automatic SL/TP1/TP2 triggers, 50% TP1 scaling + trailing breakeven, and R-multiple tracking.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Account Base ($):</span>
                  <input
                    type="number"
                    min="100"
                    step="500"
                    value={assumedEquityUsd}
                    onChange={(e) => setAssumedEquityUsd(e.target.value)}
                    className="w-24 px-2 py-1 rounded border border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-[#06090F] font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </label>
                <button
                  type="button"
                  onClick={loadTrades}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07] whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => handleExportAudit('csv', 'all')}
                  disabled={trades.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-500/35 bg-sky-500/10 text-xs font-medium text-sky-700 dark:text-sky-200 hover:bg-sky-500/20 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleExportAudit('json', 'all')}
                  disabled={trades.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.03] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07] disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <FileJson className="w-3.5 h-3.5" />
                  Export JSON
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Open Positions</div>
                <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {openTrades.length}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Portfolio Heat</div>
                <div
                  className={`mt-1 text-base font-mono tabular-nums font-semibold ${
                    portfolioStats.openHeatPct >= 6
                      ? 'text-rose-600 dark:text-rose-400'
                      : portfolioStats.openHeatPct >= 4
                        ? 'text-amber-600 dark:text-amber-300'
                        : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {portfolioStats.openHeatPct.toFixed(2)}%
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Unrealized PnL</div>
                <div
                  className={`mt-1 text-base font-mono tabular-nums font-semibold ${
                    portfolioStats.unrealizedPnlUsd >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {portfolioStats.unrealizedPnlUsd >= 0 ? '+' : ''}$
                  {portfolioStats.unrealizedPnlUsd.toFixed(2)}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Realized Net PnL</div>
                <div
                  className={`mt-1 text-base font-mono tabular-nums font-semibold ${
                    portfolioStats.realizedNetUsd >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {portfolioStats.realizedNetUsd >= 0 ? '+' : ''}$
                  {portfolioStats.realizedNetUsd.toFixed(2)}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Closed Win Rate</div>
                <div className="mt-1 text-base font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-300">
                  {portfolioStats.winRatePct !== null
                    ? `${portfolioStats.winRatePct.toFixed(1)}% (${portfolioStats.closedCount})`
                    : '—'}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Avg R / Expectancy</div>
                <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {portfolioStats.avgR !== null
                    ? `${portfolioStats.avgR >= 0 ? '+' : ''}${portfolioStats.avgR.toFixed(2)}R`
                    : '—'}
                  {portfolioStats.expectancyUsd !== null && (
                    <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      ({portfolioStats.expectancyUsd >= 0 ? '+' : ''}${portfolioStats.expectancyUsd.toFixed(0)})
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Portfolio Correlation Risk Guard */}
            {correlationAudit.warnings.length > 0 && (
              <div className="p-4 rounded-xl border border-amber-500/35 bg-amber-500/10 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Portfolio Correlation &amp; Directional Beta Guard</span>
                  </div>
                  <span className="text-[11px] font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                    Net Bias: {correlationAudit.dominantSideSharePct}% {correlationAudit.dominantDirection}
                  </span>
                </div>
                <ul className="space-y-1 text-xs text-amber-800 dark:text-amber-100/90">
                  {correlationAudit.warnings.map((w, idx) => (
                    <li key={idx}>• {w}</li>
                  ))}
                </ul>
                {correlationAudit.clusters.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {correlationAudit.clusters.map((c) => (
                      <div
                        key={c.cluster}
                        className="px-2.5 py-1 rounded border border-amber-500/25 bg-white/60 dark:bg-[#06090F]/70 text-[11px] font-mono text-slate-800 dark:text-slate-200"
                      >
                        {c.cluster}: {Array.from(c.symbols).join(', ')} ($
                        {Math.round(c.longUsd + c.shortUsd).toLocaleString()})
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Equity Curve, Drawdown & R-Multiple Distribution */}
          {(closedTrades.length > 0 || openTrades.length > 0) && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 p-5 rounded-xl qb-panel space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Simulated Account Equity Curve &amp; Drawdown
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      Ending Eq: ${equityAnalytics.endingEquity.toFixed(2)} · Max Drawdown: -{equityAnalytics.maxDrawdownPct.toFixed(2)}%
                      {equityAnalytics.profitFactor !== null
                        ? ` · Profit Factor: ${equityAnalytics.profitFactor >= 99 ? '∞' : equityAnalytics.profitFactor.toFixed(2)}`
                        : ''}
                    </p>
                  </div>
                </div>
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={equityAnalytics.curve}>
                      <CartesianGrid
                        stroke={isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.08)'}
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: isDark ? '#64748B' : '#475569', fontSize: 10 }}
                      />
                      <YAxis
                        yAxisId="eq"
                        domain={['auto', 'auto']}
                        tick={{ fill: isDark ? '#64748B' : '#475569', fontSize: 10 }}
                        tickFormatter={(v: number) => `$${Math.round(v)}`}
                      />
                      <YAxis
                        yAxisId="dd"
                        orientation="right"
                        domain={['auto', 0]}
                        tick={{ fill: '#FB7185', fontSize: 10 }}
                        tickFormatter={(v: number) => `${v}%`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: isDark ? '#070B13' : '#FFFFFF',
                          borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.14)',
                          color: isDark ? '#F1F5F9' : '#0F172A',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <ReferenceLine
                        yAxisId="eq"
                        y={Math.max(100, Number(assumedEquityUsd) || 10000)}
                        stroke="rgba(148,163,184,0.4)"
                        strokeDasharray="3 3"
                      />
                      <Area
                        yAxisId="eq"
                        type="monotone"
                        dataKey="equity"
                        name="Account Equity ($)"
                        stroke="#0EA5E9"
                        fill="rgba(14,165,233,0.18)"
                        strokeWidth={2}
                      />
                      <Line
                        yAxisId="dd"
                        type="monotone"
                        dataKey="drawdownPct"
                        name="Drawdown (%)"
                        stroke="#FB7185"
                        strokeWidth={1.5}
                        dot={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-4 p-5 rounded-xl qb-panel space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Realized R-Multiple Distribution
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Frequency of closed trade outcomes by Risk unit (R)
                  </p>
                </div>
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={equityAnalytics.rBuckets}>
                      <CartesianGrid
                        stroke={isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.08)'}
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="bucket"
                        tick={{ fill: isDark ? '#64748B' : '#475569', fontSize: 10 }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fill: isDark ? '#64748B' : '#475569', fontSize: 10 }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: isDark ? '#070B13' : '#FFFFFF',
                          borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.14)',
                          color: isDark ? '#F1F5F9' : '#0F172A',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="count" name="Trades" radius={[4, 4, 0, 0]}>
                        {equityAnalytics.rBuckets.map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={entry.positive ? '#10B981' : '#FB7185'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>
          )}

          {/* Open New Simulated Position */}
          <form onSubmit={handleOpenTrade} className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Plus className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Log New Paper Position
              </h3>
              {activeSpotPrice > 0 && (
                <button
                  type="button"
                  onClick={() => setEntryInput(String(activeSpotPrice))}
                  className="text-[11px] font-mono text-sky-600 dark:text-sky-300 hover:underline"
                >
                  Use Live {symbol} Spot: {formatPrice(activeSpotPrice)}
                </button>
              )}
            </div>

            {feedback && (
              <div
                className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                }`}
              >
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {feedback.text}
                </span>
                <button type="button" onClick={() => setFeedback(null)}>
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] text-slate-500 dark:text-slate-400">
                    {assetClass === 'stock' ? 'Equity' : 'Coin'}
                  </label>
                  {cryptoAllowed && stockAllowed && stockSummaries.length > 0 && (
                    <div className="inline-flex rounded bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.1] p-0.5 text-[10px] font-mono">
                      <button
                        type="button"
                        onClick={() => {
                          setAssetClass('crypto');
                          const first = summaries[0]?.asset.symbol || 'BTC';
                          setSymbol(first);
                          const p = summaries[0]?.asset.currentPrice;
                          if (p) setEntryInput(String(p));
                        }}
                        className={`px-1.5 py-0.5 rounded ${
                          assetClass === 'crypto'
                            ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300 font-semibold'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        Crypto
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAssetClass('stock');
                          const first = stockSummaries[0]?.symbol || 'NVDA';
                          setSymbol(first);
                          const p = stockSummaries[0]?.currentPrice;
                          if (p) setEntryInput(String(p));
                        }}
                        className={`px-1.5 py-0.5 rounded ${
                          assetClass === 'stock'
                            ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300 font-semibold'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        Stocks
                      </button>
                    </div>
                  )}
                </div>
                <select
                  value={symbol}
                  onChange={(e) => {
                    const nextSym = e.target.value;
                    setSymbol(nextSym);
                    const nextPrice = getSpotPrice(nextSym, assetClass);
                    if (nextPrice > 0) setEntryInput(String(nextPrice));
                  }}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {assetClass === 'stock' && stockAllowed && stockSummaries.length > 0
                    ? stockSummaries.map((s) => (
                        <option key={s.symbol} value={s.symbol}>
                          {s.symbol} ({formatPrice(s.currentPrice)})
                        </option>
                      ))
                    : summaries.map((s) => (
                        <option key={s.asset.symbol} value={s.asset.symbol}>
                          {s.asset.symbol} ({formatPrice(s.asset.currentPrice)})
                        </option>
                      ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Direction</label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.1]">
                  <button
                    type="button"
                    onClick={() => setSide('long')}
                    className={`py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                      side === 'long'
                        ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-400/30'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Long
                  </button>
                  <button
                    type="button"
                    disabled={longOnlyMode}
                    onClick={() => setSide('short')}
                    className={`py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap disabled:opacity-35 ${
                      side === 'short'
                        ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-400/30'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Short
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Entry Price ($)</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={entryInput}
                  onChange={(e) => setEntryInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Margin Size ($)</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={sizeUsdInput}
                  onChange={(e) => setSizeUsdInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Leverage</label>
                <select
                  value={leverageInput}
                  onChange={(e) => setLeverageInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {[1, 2, 3, 5, 10, 20].map((lv) => (
                    <option key={lv} value={lv}>
                      {lv}x
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Stop Loss</label>
                <input
                  type="number"
                  step="any"
                  placeholder="Auto SL"
                  value={slInput}
                  onChange={(e) => setSlInput(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#06090F] border border-rose-500/30 rounded-lg text-rose-700 dark:text-rose-200"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">TP1</label>
                  <input
                    type="number"
                    step="any"
                    placeholder="Target 1"
                    value={tpInput}
                    onChange={(e) => setTpInput(e.target.value)}
                    className="w-full px-2 py-2 text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#06090F] border border-emerald-500/30 rounded-lg text-emerald-700 dark:text-emerald-200"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">TP2</label>
                  <input
                    type="number"
                    step="any"
                    placeholder="Runner"
                    value={tp2Input}
                    onChange={(e) => setTp2Input(e.target.value)}
                    className="w-full px-2 py-2 text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#06090F] border border-emerald-500/30 rounded-lg text-emerald-700 dark:text-emerald-200"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input
                type="text"
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="Trade setup thesis (e.g., SMC Bullish OB reclaim + positive CVD divergence)..."
                className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600"
              />
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap cursor-pointer">
                <input
                  type="checkbox"
                  checked={trailingBeInput}
                  onChange={(e) => setTrailingBeInput(e.target.checked)}
                  className="accent-sky-500 rounded"
                />
                Auto Trail SL to BE at TP1
              </label>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-sky-600 to-indigo-600 text-xs font-semibold text-white hover:from-sky-500 hover:to-indigo-500 disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {submitting ? 'Opening...' : 'Open Paper Position'}
              </button>
            </div>
          </form>

          {/* Open Positions Table */}
          <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Active Open Paper Positions ({openTrades.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Live Mark-to-Market · Auto SL/TP Active
                </span>
                <button
                  type="button"
                  onClick={() => handleExportAudit('csv', 'open')}
                  disabled={openTrades.length === 0}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-white/[0.12] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 whitespace-nowrap shrink-0"
                  title="Export open positions to CSV"
                >
                  <Download className="w-3 h-3" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleExportAudit('json', 'open')}
                  disabled={openTrades.length === 0}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-sky-500/35 bg-sky-500/10 text-[11px] font-medium text-sky-700 dark:text-sky-200 hover:bg-sky-500/20 disabled:opacity-40 whitespace-nowrap shrink-0"
                  title="Export open positions to JSON"
                >
                  <FileJson className="w-3 h-3" />
                  JSON
                </button>
              </div>
            </div>

            {openTrades.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No open simulated positions right now. Log one above or send a sized setup from Risk Guard.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3 font-medium">Asset</th>
                      <th className="py-2.5 px-3 font-medium">Side</th>
                      <th className="py-2.5 px-3 font-medium text-right">Entry</th>
                      <th className="py-2.5 px-3 font-medium text-right">Live Spot</th>
                      <th className="py-2.5 px-3 font-medium text-right">Size / Lev</th>
                      <th className="py-2.5 px-3 font-medium text-right">SL / TP1 / TP2</th>
                      <th className="py-2.5 px-3 font-medium text-center">Trail BE</th>
                      <th className="py-2.5 px-3 font-medium text-right">Unrealized PnL</th>
                      <th className="py-2.5 px-3 font-medium text-right">Close Position</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
                    {openTrades.map((t) => {
                      const spot = getSpotPrice(t.symbol, t.assetClass) || t.entryPrice;
                      const movePct =
                        t.side === 'long'
                          ? ((spot - t.entryPrice) / t.entryPrice) * 100
                          : ((t.entryPrice - spot) / t.entryPrice) * 100;
                      const roePct = movePct * t.leverage;
                      const activeFactor = Math.max(0.1, 1 - (t.partialClosedPct ?? 0) / 100);
                      const pnlUsd = ((t.sizeUsd * roePct) / 100) * activeFactor;
                      const isPos = pnlUsd >= 0;

                      return (
                        <tr key={t.id} className="even:bg-slate-50/70 dark:even:bg-white/[0.02] hover:bg-sky-500/[0.05]">
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  t.assetClass === 'stock' && onSelectStock
                                    ? onSelectStock(t.symbol)
                                    : onSelectCoin(t.symbol)
                                }
                                className="font-semibold text-slate-900 dark:text-slate-100 hover:text-sky-600 dark:hover:text-sky-300"
                              >
                                {t.symbol}
                              </button>
                              {t.assetClass === 'stock' && (
                                <span className="text-[10px] font-mono text-sky-600 dark:text-sky-400">STOCK</span>
                              )}
                              {(t.partialClosedPct ?? 0) >= 50 && (
                                <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300">
                                  · {t.partialClosedPct}% SCALED
                                </span>
                              )}
                            </div>
                            {t.notes && (
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 max-w-[180px] truncate" title={t.notes}>
                                {t.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono text-[10px] font-semibold uppercase ${
                                t.side === 'long'
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                  : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {t.side === 'long' ? (
                                <TrendingUp className="w-3 h-3" />
                              ) : (
                                <TrendingDown className="w-3 h-3" />
                              )}
                              {t.side}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                            {formatPrice(t.entryPrice)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {formatPrice(spot)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            ${t.sizeUsd.toLocaleString()} · {t.leverage}x
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
                            <div>{t.stopLoss ? `SL ${formatPrice(t.stopLoss)}` : 'SL —'}</div>
                            <div>
                              {t.takeProfit ? `TP1 ${formatPrice(t.takeProfit)}` : 'TP1 —'}
                              {t.takeProfit2 ? ` · TP2 ${formatPrice(t.takeProfit2)}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              disabled={updatingId === t.id}
                              onClick={() => handleToggleTrailingBe(t)}
                              className={`px-2 py-0.5 rounded border text-[10px] font-mono transition-colors whitespace-nowrap ${
                                t.trailingBreakeven
                                  ? 'border-sky-500/35 bg-sky-500/15 text-sky-700 dark:text-sky-200'
                                  : 'border-slate-300 dark:border-white/[0.1] text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {t.trailingBreakeven ? 'BE ON' : 'BE OFF'}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            <div
                              className={`font-semibold ${
                                isPos
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {isPos ? '+' : ''}${pnlUsd.toFixed(2)}
                            </div>
                            <div
                              className={`text-[10px] ${
                                isPos
                                  ? 'text-emerald-700/80 dark:text-emerald-300/80'
                                  : 'text-rose-700/80 dark:text-rose-300/80'
                              }`}
                            >
                              {roePct >= 0 ? '+' : ''}
                              {roePct.toFixed(2)}%
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <input
                                type="number"
                                step="any"
                                placeholder="Exit $"
                                value={customExitPrices[t.id] ?? ''}
                                onChange={(e) =>
                                  setCustomExitPrices((prev) => ({ ...prev, [t.id]: e.target.value }))
                                }
                                className="w-20 px-2 py-1 text-[11px] font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded text-slate-900 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                disabled={closingId === t.id}
                                onClick={() =>
                                  handleCloseTrade(t, Boolean(customExitPrices[t.id]?.trim()))
                                }
                                className="px-2.5 py-1 rounded bg-sky-500/20 border border-sky-500/35 text-[11px] font-semibold text-sky-700 dark:text-sky-200 hover:bg-sky-500/30 disabled:opacity-40 whitespace-nowrap"
                              >
                                {closingId === t.id
                                  ? 'Closing...'
                                  : customExitPrices[t.id]?.trim()
                                  ? 'Close @ Exit'
                                  : 'Close @ Spot'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTrade(t.id)}
                                aria-label={`Delete ${t.symbol} paper trade`}
                                className="p-1 text-slate-400 hover:text-rose-500"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Closed Trades Ledger */}
          <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Closed Trade Audit Ledger ({closedTrades.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Cloud SQL Persisted
                </span>
                <button
                  type="button"
                  onClick={() => handleExportAudit('csv', 'closed')}
                  disabled={closedTrades.length === 0}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-white/[0.12] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 whitespace-nowrap shrink-0"
                  title="Export closed execution audit ledger as CSV"
                >
                  <Download className="w-3 h-3" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleExportAudit('json', 'closed')}
                  disabled={closedTrades.length === 0}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-sky-500/35 bg-sky-500/10 text-[11px] font-medium text-sky-700 dark:text-sky-200 hover:bg-sky-500/20 disabled:opacity-40 whitespace-nowrap shrink-0"
                  title="Export closed execution audit ledger as JSON"
                >
                  <FileJson className="w-3 h-3" />
                  Export JSON
                </button>
              </div>
            </div>
            {closedTrades.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                Closed paper trades will appear here with realized PnL, R-multiples, and auto-trigger outcomes.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3 font-medium">Asset</th>
                      <th className="py-2.5 px-3 font-medium">Side</th>
                      <th className="py-2.5 px-3 font-medium text-right">Entry</th>
                      <th className="py-2.5 px-3 font-medium text-right">Exit</th>
                      <th className="py-2.5 px-3 font-medium text-right">Size / Lev</th>
                      <th className="py-2.5 px-3 font-medium text-right">Realized PnL</th>
                      <th className="py-2.5 px-3 font-medium text-right">R-Multiple</th>
                      <th className="py-2.5 px-3 font-medium">Trigger</th>
                      <th className="py-2.5 px-3 font-medium">Closed At</th>
                      <th className="py-2.5 px-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
                    {closedTrades.map((t) => {
                      const pnl = t.realizedPnlUsd ?? 0;
                      const pct = t.realizedPnlPct ?? 0;
                      const isWin = pnl >= 0;
                      const reasonLabel =
                        t.closeReason === 'tp2_hit'
                          ? 'TP2 HIT'
                          : t.closeReason === 'tp1_hit'
                            ? 'TP1 HIT'
                            : t.closeReason === 'sl_hit'
                              ? 'SL HIT'
                              : 'MANUAL';

                      return (
                        <tr key={t.id} className="even:bg-slate-50/70 dark:even:bg-white/[0.02] hover:bg-sky-500/[0.03]">
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  t.assetClass === 'stock' && onSelectStock
                                    ? onSelectStock(t.symbol)
                                    : onSelectCoin(t.symbol)
                                }
                                className="font-semibold text-slate-900 dark:text-slate-100 hover:text-sky-600 dark:hover:text-sky-300"
                              >
                                {t.symbol}
                              </button>
                              {t.assetClass === 'stock' && (
                                <span className="text-[10px] font-mono text-sky-600 dark:text-sky-400">STOCK</span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-3 font-mono uppercase text-[11px]">
                            <span
                              className={
                                t.side === 'long'
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-rose-700 dark:text-rose-300'
                              }
                            >
                              {t.side}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatPrice(t.entryPrice)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-200">
                            {t.exitPrice ? formatPrice(t.exitPrice) : '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            ${t.sizeUsd.toLocaleString()} · {t.leverage}x
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            <span
                              className={`inline-flex items-center gap-0.5 font-semibold ${
                                isWin
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {isWin ? (
                                <ArrowUpRight className="w-3 h-3" />
                              ) : (
                                <ArrowDownRight className="w-3 h-3" />
                              )}
                              {isWin ? '+' : ''}${pnl.toFixed(2)} ({pct >= 0 ? '+' : ''}
                              {pct.toFixed(2)}%)
                            </span>
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                              (t.realizedRMultiple ?? 0) >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {t.realizedRMultiple != null
                              ? `${t.realizedRMultiple >= 0 ? '+' : ''}${t.realizedRMultiple.toFixed(2)}R`
                              : '—'}
                          </td>
                          <td className="py-2 px-3 font-mono text-[10px]">
                            <span
                              className={
                                reasonLabel === 'TP2 HIT'
                                  ? 'qb-tp2-badge-hit !py-0.5 !px-1.5 text-[10px]'
                                  : reasonLabel.startsWith('TP')
                                    ? 'qb-tp-badge-hit !py-0.5 !px-1.5 text-[10px]'
                                    : `px-1.5 py-0.5 rounded border ${
                                        reasonLabel === 'SL HIT'
                                          ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                                          : 'border-slate-300 dark:border-white/[0.12] text-slate-600 dark:text-slate-300'
                                      }`
                              }
                            >
                              {reasonLabel}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                            {t.closedAt ? formatTimestamp(t.closedAt) : '—'}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteTrade(t.id)}
                              aria-label={`Delete closed ${t.symbol} record`}
                              className="p-1 text-slate-400 hover:text-rose-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
