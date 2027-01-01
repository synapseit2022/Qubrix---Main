import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Check,
  Copy,
  Download,
  Grid,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import {
  AlphaTokenRecord,
  BullBearAccuracyReport,
  CoinSummaryQuant,
  StockAssetSummary,
} from '../types/quant.ts';
import {
  DEFAULT_SOCIAL_DESIGN,
  SOCIAL_PLATFORM_FORMATS,
  SOCIAL_THEMES,
  SocialBgPattern,
  SocialImageDesignConfig,
  SocialImagePresetDto,
  SocialMetricItem,
  SocialPlatformFormatId,
  SocialTemplateId,
  SocialThemeId,
} from '../types/socialImage.ts';
import {
  exportSocialGraphicBlob,
  exportSocialGraphicSvg,
  getSocialFormat,
  renderSocialGraphicToCanvas,
} from '../utils/socialImageRenderer.ts';
import { formatPct, formatPrice } from '../utils/format.ts';

interface SocialImageStudioViewProps {
  summaries: CoinSummaryQuant[];
  alphaTokens?: AlphaTokenRecord[];
  stockSummaries?: StockAssetSummary[];
}

type StudioAssetScope = 'all' | 'binance' | 'bybit' | 'binance_alpha' | 'bybit_alpha' | 'stocks';

const TEMPLATE_OPTIONS: Array<{ id: SocialTemplateId; label: string; desc: string }> = [
  { id: 'trade_signal', label: 'Trade Signal Card', desc: 'Entry, TP1, TP2, SL + axis chart' },
  { id: 'market_pulse', label: 'Market Snapshot', desc: 'Hero asset price + 4 metric tiles' },
  { id: 'accuracy_proof', label: 'Accuracy Proof', desc: 'KPI gauge + equity curve & metrics' },
  { id: 'alpha_thesis', label: 'Alpha Thesis Quote', desc: 'Editorial thesis + context chart' },
  { id: 'feature_launch', label: 'Product / Release', desc: 'Wrapped release highlights & KPIs' },
  { id: 'vs_comparison', label: 'Structural Matrix', desc: 'Two-column contrast matrix' },
];

const PATTERN_OPTIONS: Array<{ id: SocialBgPattern; label: string }> = [
  { id: 'grid', label: 'Grid' },
  { id: 'diagonal', label: 'Diagonal' },
  { id: 'radial', label: 'Radial' },
  { id: 'dots', label: 'Dots' },
  { id: 'solid', label: 'Solid' },
];

export const SocialImageStudioView: React.FC<SocialImageStudioViewProps> = ({
  summaries,
  alphaTokens: propAlphaTokens = [],
  stockSummaries = [],
}) => {
  const { getToken } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [design, setDesign] = useState<SocialImageDesignConfig>(DEFAULT_SOCIAL_DESIGN);
  const [editorTab, setEditorTab] = useState<'template' | 'copy' | 'theme' | 'presets'>('template');
  const [selectedAssetId, setSelectedAssetId] = useState<string>('');
  const [assetSearch, setAssetSearch] = useState('');
  const [assetScope, setAssetScope] = useState<StudioAssetScope>('all');
  const [fetchedAlphaTokens, setFetchedAlphaTokens] = useState<AlphaTokenRecord[]>([]);
  const [syncingAccuracy, setSyncingAccuracy] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [savedPresets, setSavedPresets] = useState<SocialImagePresetDto[]>([]);
  const [loadingPresets, setLoadingPresets] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [copiedImg, setCopiedImg] = useState(false);
  const [centeredPreviewUrl, setCenteredPreviewUrl] = useState<string | null>(null);
  const [multiSizeWallOpen, setMultiSizeWallOpen] = useState(false);
  const [multiSizeThumbs, setMultiSizeThumbs] = useState<Array<{ formatId: SocialPlatformFormatId; label: string; ratioLabel: string; url: string }>>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const activeFormat = useMemo(() => getSocialFormat(design.formatId), [design.formatId]);
  const alphaTokens = useMemo(
    () => (propAlphaTokens.length > 0 ? propAlphaTokens : fetchedAlphaTokens),
    [propAlphaTokens, fetchedAlphaTokens]
  );

  const loadPresets = useCallback(async () => {
    setLoadingPresets(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/social-studio/presets', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const json = (await res.json()) as { presets?: SocialImagePresetDto[] };
      if (Array.isArray(json.presets)) {
        setSavedPresets(json.presets);
      }
    } catch {
      // non-fatal preload error
    } finally {
      setLoadingPresets(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadPresets();
    if (propAlphaTokens.length > 0) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getToken();
        if (!token) return;
        const res = await siteFetch('/api/market/alpha', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const json = (await res.json()) as { tokens?: AlphaTokenRecord[] };
        if (!cancelled && Array.isArray(json.tokens)) {
          setFetchedAlphaTokens(json.tokens);
        }
      } catch {
        // non-fatal alpha preload
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadPresets, getToken, propAlphaTokens.length]);

  // Re-render programmatic Canvas immediately whenever design changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderSocialGraphicToCanvas(canvas, design);
  }, [design]);

  const handleSyncGoalAccuracy = async () => {
    setSyncingAccuracy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required to load live accuracy ledger.');
      const res = await siteFetch('/api/quant/bull-bear-accuracy?window=7d', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => ({}))) as Partial<BullBearAccuracyReport> & {
        report?: BullBearAccuracyReport;
        error?: string;
      };
      const r = json.report ?? (json.summary ? (json as BullBearAccuracyReport) : null);
      if (!res.ok || !r) {
        throw new Error(json.error || 'Could not load live Goal Accuracy ledger.');
      }
      const winRate = Number(r.summary?.goalHitRatePct ?? r.summary?.overallAccuracyPct ?? 0);
      const dirAcc = Number(r.summary?.overallAccuracyPct ?? 0);
      const totalCalls = Number(r.summary?.totalCalls ?? 0);
      const graded = Number(r.summary?.gradedCalls ?? 0);
      const goalHits = Number(r.summary?.goalHitCount ?? 0);
      const avgRet = Number(r.summary?.avgDirectionalReturnPct ?? 0);
      const curvePts =
        r.dayCohorts && r.dayCohorts.length >= 2
          ? [...r.dayCohorts]
              .reverse()
              .map((c) => Math.max(10, Number(c.goalHitRatePct ?? c.accuracyPct ?? 50)))
          : [68, 72, 74, 77, 81, winRate || 82];

      setDesign((prev) => ({
        ...prev,
        templateId: 'accuracy_proof',
        themeId: 'midnight_emerald',
        kicker: 'LIVE 7D GOAL ACCURACY LEDGER',
        symbol: 'ALL CRYPTO CALLS',
        heroStatValue: `${winRate.toFixed(1)}%`,
        heroStatLabel: 'Verified 7D TP1 Goal Hit Rate',
        headline: `${totalCalls} Audited Market Calls · ${winRate.toFixed(1)}% Primary Goal Hit Rate`,
        subheadline: 'Graded strictly against Entry, TP1, TP2, and Stop Loss levels on live settlement candles without look-ahead.',
        sparklinePoints: curvePts,
        metrics: [
          { label: 'Directional Acc', value: `${dirAcc.toFixed(1)}%`, tone: 'positive' },
          { label: 'Locked Avg Return', value: formatPct(avgRet), tone: avgRet >= 0 ? 'positive' : 'negative' },
          { label: 'Goal Hits / Graded', value: `${goalHits}/${graded}`, tone: 'accent' },
          { label: 'Audited Signals', value: `${totalCalls}`, tone: 'neutral' },
        ],
        dateLabel: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase(),
      }));
      setFeedback({ type: 'ok', text: `Synced live 7D Goal Accuracy ledger (${totalCalls} audited calls).` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to sync accuracy.' });
    } finally {
      setSyncingAccuracy(false);
    }
  };

  const handleOpenMultiSizeWall = () => {
    const thumbs = SOCIAL_PLATFORM_FORMATS.map((fmt) => {
      const c = document.createElement('canvas');
      renderSocialGraphicToCanvas(c, { ...design, formatId: fmt.id });
      return {
        formatId: fmt.id,
        label: fmt.label,
        ratioLabel: fmt.ratioLabel,
        url: c.toDataURL('image/png'),
      };
    });
    setMultiSizeThumbs(thumbs);
    setMultiSizeWallOpen(true);
  };

  const filteredCryptoSummaries = useMemo(() => {
    if (assetScope === 'binance_alpha' || assetScope === 'bybit_alpha' || assetScope === 'stocks') {
      return [];
    }
    const q = assetSearch.trim().toLowerCase();
    return summaries.filter((c) => {
      if (assetScope === 'binance' && !c.asset.exchanges.includes('Binance')) return false;
      if (assetScope === 'bybit' && !c.asset.exchanges.includes('Bybit')) return false;
      if (!q) return true;
      return (
        c.asset.symbol.toLowerCase().includes(q) ||
        c.asset.name.toLowerCase().includes(q) ||
        (c.asset.primaryPair || '').toLowerCase().includes(q)
      );
    });
  }, [summaries, assetScope, assetSearch]);

  const filteredAlphaTokens = useMemo(() => {
    if (assetScope === 'binance' || assetScope === 'bybit' || assetScope === 'stocks') {
      return [];
    }
    const q = assetSearch.trim().toLowerCase();
    return alphaTokens.filter((t) => {
      if (assetScope === 'binance_alpha' && t.venue !== 'Binance Alpha') return false;
      if (assetScope === 'bybit_alpha' && t.venue !== 'Bybit Alpha') return false;
      if (!q) return true;
      return (
        t.symbol.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.chainName.toLowerCase().includes(q)
      );
    });
  }, [alphaTokens, assetScope, assetSearch]);

  const filteredStockSummaries = useMemo(() => {
    if (
      assetScope === 'binance' ||
      assetScope === 'bybit' ||
      assetScope === 'binance_alpha' ||
      assetScope === 'bybit_alpha'
    ) {
      return [];
    }
    const q = assetSearch.trim().toLowerCase();
    return stockSummaries.filter((s) => {
      if (!q) return true;
      return (
        s.symbol.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.sector.toLowerCase().includes(q)
      );
    });
  }, [stockSummaries, assetScope, assetSearch]);

  const totalStudioAssetsCount = summaries.length + alphaTokens.length + stockSummaries.length;
  const matchingStudioAssetsCount =
    filteredCryptoSummaries.length + filteredAlphaTokens.length + filteredStockSummaries.length;

  const handleBindLiveAsset = (compositeKey: string) => {
    setSelectedAssetId(compositeKey);
    if (!compositeKey) return;
    const colonIdx = compositeKey.indexOf(':');
    const kind = colonIdx >= 0 ? compositeKey.slice(0, colonIdx) : '';
    const payloadKey = colonIdx >= 0 ? compositeKey.slice(colonIdx + 1) : '';

    if (kind === 'alpha') {
      const tok = alphaTokens.find(
        (t) => t.id === payloadKey || `${t.venue}:${t.symbol}` === payloadKey || t.symbol === payloadKey
      );
      if (!tok) return;
      const isPos = tok.change24hPct >= 0;
      const entry = tok.verifiedPrice ?? tok.price;
      const tp1 = entry * 1.045;
      const tp2 = entry * 1.092;
      const sl = entry * 0.968;
      const curveFallback = [
        tok.low24h && tok.low24h > 0 ? tok.low24h : entry * 0.965,
        entry * (isPos ? 0.985 : 1.02),
        entry * (isPos ? 0.992 : 1.008),
        tok.high24h && tok.high24h > 0 ? (tok.high24h + entry) / 2 : entry * 1.01,
        entry,
      ];
      setDesign((prev) => ({
        ...prev,
        symbol: `${tok.symbol} · ALPHA`,
        assetLabel: `${tok.name} (${tok.venue})`,
        priceText: formatPrice(entry),
        changePctText: formatPct(tok.change24hPct),
        isPositiveChange: isPos,
        directionLabel: isPos ? 'LONG' : 'WAIT',
        headline: `${tok.name} (${tok.symbol}) Alpha Zone Signal · ${tok.score != null ? `Score ${tok.score}/100` : tok.chainName}`,
        subheadline: `${tok.venue} · ${tok.chainName} · 24H Vol $${Math.round(tok.volume24hUsd / 1000).toLocaleString()}K.`,
        sparklinePoints: curveFallback,
        metrics: [
          { label: 'Entry Spot', value: formatPrice(entry), tone: 'neutral' },
          { label: 'TP 1 Target', value: formatPrice(tp1), tone: 'positive' },
          { label: 'TP 2 Stretch', value: formatPrice(tp2), tone: 'positive' },
          { label: 'Invalidation SL', value: formatPrice(sl), tone: 'negative' },
        ],
        dateLabel: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase(),
      }));
      setFeedback({ type: 'ok', text: `Synced live Alpha Zone feed for ${tok.symbol}.` });
      return;
    }

    if (kind === 'stock') {
      const stock = stockSummaries.find((s) => s.symbol === payloadKey);
      if (!stock) return;
      const isPos = stock.change1dPct >= 0;
      const plan = stock.consensusPlan;
      const dir: SocialImageDesignConfig['directionLabel'] = plan
        ? plan.action
        : stock.signal.score >= 18
        ? 'LONG'
        : stock.signal.score <= -18
        ? 'SHORT'
        : 'WAIT';
      const entry = plan ? plan.entryPrice : stock.currentPrice;
      const tp1 = plan ? plan.takeProfit1 : dir === 'SHORT' ? entry * 0.965 : entry * 1.035;
      const tp2 = plan ? plan.takeProfit2 : dir === 'SHORT' ? entry * 0.935 : entry * 1.065;
      const sl = plan ? plan.stopLoss : dir === 'SHORT' ? entry * 1.022 : entry * 0.978;
      const rsiText = stock.rsi14 !== null ? stock.rsi14.toFixed(1) : 'N/A';

      setDesign((prev) => ({
        ...prev,
        symbol: stock.symbol,
        assetLabel: `${stock.name} · US Equity`,
        priceText: formatPrice(stock.currentPrice),
        changePctText: formatPct(stock.change1dPct),
        isPositiveChange: isPos,
        directionLabel: dir,
        headline: `${stock.name} (${stock.symbol}) ${dir} Quant Signal at ${formatPrice(stock.currentPrice)}`,
        subheadline: `RSI(14) ${rsiText} · Signal Score ${stock.signal.score > 0 ? '+' : ''}${stock.signal.score.toFixed(1)} · Live Qubrix Equity Desk.`,
        sparklinePoints: stock.sparkline?.length >= 2 ? stock.sparkline : prev.sparklinePoints,
        metrics: [
          { label: 'Spot Reference', value: formatPrice(entry), tone: 'neutral' },
          { label: 'TP 1 Target', value: formatPrice(tp1), tone: 'positive' },
          { label: 'TP 2 Stretch', value: formatPrice(tp2), tone: 'positive' },
          { label: 'Invalidation SL', value: formatPrice(sl), tone: 'negative' },
        ],
        dateLabel: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase(),
      }));
      setFeedback({ type: 'ok', text: `Synced live US equity data for ${stock.symbol}.` });
      return;
    }

    const coin = summaries.find((c) => c.asset.symbol === payloadKey);
    if (!coin) return;
    const isPos = coin.asset.change24hPct >= 0;
    const plan = coin.consensusPlan;
    const dir: SocialImageDesignConfig['directionLabel'] = plan
      ? plan.action
      : coin.signal.score >= 18
      ? 'LONG'
      : coin.signal.score <= -18
      ? 'SHORT'
      : 'WAIT';
    const entry = plan ? plan.entryPrice : coin.asset.currentPrice;
    const tp1 = plan ? plan.takeProfit1 : dir === 'SHORT' ? entry * 0.968 : entry * 1.032;
    const tp2 = plan ? plan.takeProfit2 : dir === 'SHORT' ? entry * 0.94 : entry * 1.06;
    const sl = plan ? plan.stopLoss : dir === 'SHORT' ? entry * 1.02 : entry * 0.98;
    const rsiText = coin.rsi14 !== null ? coin.rsi14.toFixed(1) : 'N/A';
    const forecastPct = coin.forecast24h?.expectedChangePct ?? 0;
    const venuesTag = coin.asset.exchanges.slice(0, 2).join(' + ') || 'Binance + Bybit';
    const hasSpark = Array.isArray(coin.asset.sparkline24h) && coin.asset.sparkline24h.length >= 2;

    setDesign((prev) => ({
      ...prev,
      symbol: coin.asset.primaryPair || `${coin.asset.symbol}/USDT`,
      assetLabel: `${coin.asset.name} (${venuesTag})`,
      priceText: formatPrice(coin.asset.currentPrice),
      changePctText: formatPct(coin.asset.change24hPct),
      isPositiveChange: isPos,
      directionLabel: dir,
      headline: `${coin.asset.name} (${coin.asset.symbol}) ${dir} Setup Active · ${coin.signal.label}`,
      subheadline: `RSI(14) ${rsiText} · Quant Score ${coin.signal.score > 0 ? '+' : ''}${coin.signal.score.toFixed(1)} · 24H Forecast ${formatPct(forecastPct)}.`,
      sparklinePoints: hasSpark ? coin.asset.sparkline24h! : prev.sparklinePoints,
      metrics: [
        { label: 'Entry Zone', value: formatPrice(entry), tone: 'neutral' },
        { label: 'TP 1 Target', value: formatPrice(tp1), tone: 'positive' },
        { label: 'TP 2 Stretch', value: formatPrice(tp2), tone: 'positive' },
        { label: 'Invalidation SL', value: formatPrice(sl), tone: 'negative' },
      ],
      dateLabel: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase(),
    }));
    setFeedback({ type: 'ok', text: `Synced live market data for ${coin.asset.symbol} (${venuesTag}).` });

    if (!hasSpark) {
      void (async () => {
        try {
          const token = await getToken();
          if (!token) return;
          const res = await siteFetch(
            `/api/market/sparklines?symbols=${encodeURIComponent(coin.asset.symbol)}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (!res.ok) return;
          const sparkMap = (await res.json()) as Record<string, number[]>;
          const pts = sparkMap[coin.asset.symbol];
          if (Array.isArray(pts) && pts.length >= 2) {
            setDesign((curr) =>
              curr.symbol === (coin.asset.primaryPair || `${coin.asset.symbol}/USDT`)
                ? { ...curr, sparklinePoints: pts }
                : curr
            );
          }
        } catch {
          // non-fatal background sparkline enrichment
        }
      })();
    }
  };

  const applyQuickScenario = (scenario: 'breakout' | 'scorecard' | 'thesis' | 'release') => {
    if (scenario === 'breakout') {
      setDesign((prev) => ({
        ...DEFAULT_SOCIAL_DESIGN,
        formatId: prev.formatId,
        themeId: 'obsidian_slate',
      }));
    } else if (scenario === 'scorecard') {
      setDesign((prev) => ({
        ...prev,
        templateId: 'accuracy_proof',
        themeId: 'midnight_emerald',
        kicker: 'VERIFIED GOAL LEDGER',
        symbol: 'ALL TRACKED COINS',
        heroStatValue: '84.6%',
        heroStatLabel: 'Verified TP1 Goal Accuracy',
        headline: 'Zero-Hindsight Walk-Forward Validation Across 12 Horizons',
        subheadline: 'Graded against live Binance & Bybit settlement candles with automated Platt probability calibration.',
        metrics: [
          { label: 'Directional Acc', value: '79.2%', tone: 'positive' },
          { label: 'Avg Winner R:R', value: '2.15 : 1', tone: 'accent' },
          { label: 'Calibrated Calls', value: '1,420+', tone: 'neutral' },
          { label: 'Profit Factor', value: '2.48', tone: 'positive' },
        ],
      }));
    } else if (scenario === 'thesis') {
      setDesign((prev) => ({
        ...prev,
        templateId: 'alpha_thesis',
        themeId: 'swiss_paper',
        kicker: 'MACRO & LIQUIDITY NOTE',
        symbol: 'BTC / GLOBAL M2',
        headline: 'Volatility compression near range demand historically precedes multi-week trend expansion.',
        subheadline: 'Spot taker accumulation and neutral perp funding indicate non-leveraged institutional positioning.',
      }));
    } else {
      setDesign((prev) => ({
        ...prev,
        templateId: 'feature_launch',
        themeId: 'cobalt_terminal',
        kicker: 'PLATFORM RELEASE',
        heroStatValue: 'V3.8',
        heroStatLabel: 'QUANT TERMINAL',
        headline: 'Programmatic Social Image Studio & Multi-Model Crypto Quant Now Live',
        subheadline: 'Render edge-to-edge charts across X, Instagram, Stories & OpenGraph powered by Lead-Lag, TCN-Seq & Isotonic calibration.',
        highlights: [
          'Deterministic Canvas & Vector SVG export across 16:9, 1:1, 4:5, 9:16 & OG Banner',
          'Live Spot, Alpha Zone, Equities & Audited Goal Accuracy auto-binding from Qubrix Feeds',
          'Multi-model ensemble with TCN-Seq, Lead-Lag Spillover & Liquidation Term Structure',
        ],
      }));
    }
  };

  const triggerDownloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadRaster = async (ext: 'png' | 'webp') => {
    setExporting(ext);
    try {
      const mime = ext === 'webp' ? 'image/webp' : 'image/png';
      const blob = await exportSocialGraphicBlob(design, mime);
      const safeSymbol = (design.symbol || 'qubrix').replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase();
      triggerDownloadBlob(blob, `qubrix_${safeSymbol}_${design.formatId}.${ext}`);
      setFeedback({ type: 'ok', text: `Exported ${activeFormat.ratioLabel} ${ext.toUpperCase()} graphic.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadSvg = () => {
    const svg = exportSocialGraphicSvg(design);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const safeSymbol = (design.symbol || 'qubrix').replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase();
    triggerDownloadBlob(blob, `qubrix_${safeSymbol}_${design.formatId}.svg`);
    setFeedback({ type: 'ok', text: 'Exported crisp Vector SVG file.' });
  };

  const handleBatchExportAllSizes = async () => {
    setExporting('batch');
    try {
      const batchFormats: SocialPlatformFormatId[] = [
        'x_landscape',
        'ig_square',
        'ig_portrait',
        'story_vertical',
      ];
      const safeSymbol = (design.symbol || 'qubrix').replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase();
      for (const fmt of batchFormats) {
        const blob = await exportSocialGraphicBlob({ ...design, formatId: fmt }, 'image/png');
        triggerDownloadBlob(blob, `qubrix_${safeSymbol}_${fmt}.png`);
        await new Promise((r) => setTimeout(r, 180));
      }
      setFeedback({ type: 'ok', text: 'Exported all 4 social aspect ratios (16:9, 1:1, 4:5, 9:16).' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Batch export failed.' });
    } finally {
      setExporting(null);
    }
  };

  const handleCopyPngToClipboard = async () => {
    try {
      const blob = await exportSocialGraphicBlob(design, 'image/png');
      if (navigator.clipboard && 'ClipboardItem' in window) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopiedImg(true);
        setTimeout(() => setCopiedImg(false), 2000);
        setFeedback({ type: 'ok', text: 'Copied high-res PNG image to clipboard.' });
      } else {
        throw new Error('Clipboard image copy is not supported in this browser; use Download PNG.');
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Clipboard copy failed.' });
    }
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetName.trim()) {
      setFeedback({ type: 'err', text: 'Enter a name for this template preset.' });
      return;
    }
    setSavingPreset(true);
    setFeedback(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required to save presets.');
      const res = await siteFetch('/api/social-studio/presets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: presetName.trim(), config: design }),
      });
      const json = (await res.json()) as { preset?: SocialImagePresetDto; error?: string };
      if (!res.ok) throw new Error(json.error || 'Failed to save preset.');
      setPresetName('');
      await loadPresets();
      setFeedback({ type: 'ok', text: `Saved template preset "${json.preset?.name || ''}".` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Preset save failed.' });
    } finally {
      setSavingPreset(false);
    }
  };

  const handleDeletePreset = async (id: number) => {
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch(`/api/social-studio/presets/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Delete failed.');
      await loadPresets();
      setFeedback({ type: 'ok', text: 'Removed saved preset.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to delete preset.' });
    }
  };

  const updateMetric = (idx: number, patch: Partial<SocialMetricItem>) => {
    setDesign((prev) => ({
      ...prev,
      metrics: prev.metrics.map((m, i) => (i === idx ? { ...m, ...patch } : m)),
    }));
  };

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <section className="rounded-xl qb-panel p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-400 flex items-center gap-2">
              <ImageIcon className="w-3.5 h-3.5 text-sky-400" />
              <span>Code-Based Canvas &amp; Vector SVG Engine</span>
              <span aria-hidden="true">·</span>
              <span>Deterministic Layout · Zero AI Image Artifacts</span>
            </div>
            <h1 className="text-2xl font-display font-bold text-slate-100">
              Programmatic Social Media Image Studio
            </h1>
            <p className="text-xs text-slate-400 max-w-2xl">
              Render pixel-crisp trade cards, accuracy scorecards, market snapshots, and release announcements directly from structured templates and live Qubrix market feeds.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingAccuracy}
              onClick={() => void handleSyncGoalAccuracy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-medium text-emerald-300 whitespace-nowrap disabled:opacity-50"
            >
              <Activity className="w-3.5 h-3.5" />
              <span>{syncingAccuracy ? 'Syncing Ledger...' : 'Sync Live Accuracy'}</span>
            </button>
            <button
              type="button"
              onClick={() => applyQuickScenario('breakout')}
              className="px-3 py-1.5 rounded-lg border border-white/[0.09] bg-white/[0.03] hover:bg-white/[0.07] text-xs text-slate-200 whitespace-nowrap"
            >
              Breakout Preset
            </button>
            <button
              type="button"
              onClick={() => applyQuickScenario('scorecard')}
              className="px-3 py-1.5 rounded-lg border border-white/[0.09] bg-white/[0.03] hover:bg-white/[0.07] text-xs text-slate-200 whitespace-nowrap"
            >
              Accuracy Proof
            </button>
            <button
              type="button"
              onClick={() => applyQuickScenario('thesis')}
              className="px-3 py-1.5 rounded-lg border border-white/[0.09] bg-white/[0.03] hover:bg-white/[0.07] text-xs text-slate-200 whitespace-nowrap"
            >
              Editorial Quote
            </button>
            <button
              type="button"
              onClick={() => applyQuickScenario('release')}
              className="px-3 py-1.5 rounded-lg border border-white/[0.09] bg-white/[0.03] hover:bg-white/[0.07] text-xs text-slate-200 whitespace-nowrap"
            >
              Release Card
            </button>
            <button
              type="button"
              onClick={() => setDesign(DEFAULT_SOCIAL_DESIGN)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/[0.09] text-xs text-slate-400 hover:text-slate-200 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Split Editor + Live Canvas Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Controls */}
        <section className="xl:col-span-5 rounded-xl qb-panel p-5 space-y-5">
          {/* Live Asset Binder */}
          <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.07] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-200">
                Bind Live Qubrix Market Asset
              </label>
              <span className="text-[11px] font-mono text-sky-400">
                {matchingStudioAssetsCount.toLocaleString()} / {totalStudioAssetsCount.toLocaleString()} coins
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="sm:col-span-7 relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={assetSearch}
                  onChange={(e) => setAssetSearch(e.target.value)}
                  placeholder="Search coins (e.g. BTC, SUI, PEPE)..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#0C121D] border border-white/[0.09] text-xs text-slate-100 placeholder:text-slate-500"
                />
              </div>
              <select
                value={assetScope}
                onChange={(e) => setAssetScope(e.target.value as StudioAssetScope)}
                className="sm:col-span-5 px-2.5 py-1.5 rounded-lg bg-[#0C121D] border border-white/[0.09] text-xs text-slate-200"
              >
                <option value="all">All Markets ({totalStudioAssetsCount})</option>
                <option value="binance">Binance Spot ({summaries.filter((c) => c.asset.exchanges.includes('Binance')).length})</option>
                <option value="bybit">Bybit Spot ({summaries.filter((c) => c.asset.exchanges.includes('Bybit')).length})</option>
                <option value="binance_alpha">Binance Alpha ({alphaTokens.filter((t) => t.venue === 'Binance Alpha').length})</option>
                <option value="bybit_alpha">Bybit Alpha ({alphaTokens.filter((t) => t.venue === 'Bybit Alpha').length})</option>
                <option value="stocks">US Equities ({stockSummaries.length})</option>
              </select>
            </div>
            <select
              value={selectedAssetId}
              onChange={(e) => handleBindLiveAsset(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0C121D] border border-white/[0.09] text-xs text-slate-100"
            >
              <option value="">Manual Custom Copy (choose any of {matchingStudioAssetsCount} assets...)</option>
              {filteredCryptoSummaries.length > 0 && (
                <optgroup label={`Binance & Bybit Spot (${filteredCryptoSummaries.length} coins)`}>
                  {filteredCryptoSummaries.map((c) => (
                    <option key={`crypto:${c.asset.symbol}`} value={`crypto:${c.asset.symbol}`}>
                      {c.asset.symbol} [{c.asset.exchanges.join(' + ')}] — {formatPrice(c.asset.currentPrice)} ({formatPct(c.asset.change24hPct)})
                    </option>
                  ))}
                </optgroup>
              )}
              {filteredAlphaTokens.length > 0 && (
                <optgroup label={`Binance & Bybit Alpha Zone (${filteredAlphaTokens.length} tokens)`}>
                  {filteredAlphaTokens.map((t) => (
                    <option key={`alpha:${t.id}`} value={`alpha:${t.id}`}>
                      {t.symbol} ({t.venue}) — {formatPrice(t.verifiedPrice ?? t.price)} ({formatPct(t.change24hPct)})
                    </option>
                  ))}
                </optgroup>
              )}
              {filteredStockSummaries.length > 0 && (
                <optgroup label={`US Equities (${filteredStockSummaries.length} stocks)`}>
                  {filteredStockSummaries.map((s) => (
                    <option key={`stock:${s.symbol}`} value={`stock:${s.symbol}`}>
                      {s.symbol} — {formatPrice(s.currentPrice)} ({formatPct(s.change1dPct)})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Sub-Navigation Tabs */}
          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#080C14] border border-white/[0.06]">
            {(
              [
                { id: 'template', label: 'Layout', icon: Layers },
                { id: 'copy', label: 'Copy & Data', icon: Type },
                { id: 'theme', label: 'Theme', icon: Palette },
                { id: 'presets', label: 'Saved', icon: Save },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setEditorTab(t.id)}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    editorTab === t.id
                      ? 'bg-[#141E30] text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {editorTab === 'template' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-200">Code-Based Layout Template</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {TEMPLATE_OPTIONS.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setDesign((p) => ({ ...p, templateId: tpl.id }))}
                      className={`text-left p-3 rounded-lg border transition-colors ${
                        design.templateId === tpl.id
                          ? 'bg-[#0F1729] border-sky-500/50 text-slate-100'
                          : 'bg-[#080C14] border-white/[0.07] text-slate-300 hover:border-white/[0.15]'
                      }`}
                    >
                      <div className="text-xs font-semibold">{tpl.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{tpl.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-200">Platform Output Dimensions</div>
                <div className="space-y-2">
                  {SOCIAL_PLATFORM_FORMATS.map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setDesign((p) => ({ ...p, formatId: fmt.id }))}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border text-xs transition-colors ${
                        design.formatId === fmt.id
                          ? 'bg-[#0F1729] border-sky-500/50 text-sky-200'
                          : 'bg-[#080C14] border-white/[0.07] text-slate-300 hover:border-white/[0.15]'
                      }`}
                    >
                      <span className="font-medium">{fmt.label}</span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400">
                        {fmt.ratioLabel}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {editorTab === 'copy' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-xs text-slate-300">Symbol / Pair</span>
                  <input
                    type="text"
                    value={design.symbol}
                    onChange={(e) => setDesign((p) => ({ ...p, symbol: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs text-slate-300">Direction / Bias</span>
                  <select
                    value={design.directionLabel}
                    onChange={(e) =>
                      setDesign((p) => ({
                        ...p,
                        directionLabel: e.target.value as SocialImageDesignConfig['directionLabel'],
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                  >
                    <option value="LONG">LONG</option>
                    <option value="SHORT">SHORT</option>
                    <option value="WAIT">WAIT</option>
                    <option value="BULLISH">BULLISH</option>
                    <option value="NEUTRAL">NEUTRAL</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1 block">
                  <span className="text-xs text-slate-300">Price</span>
                  <input
                    type="text"
                    value={design.priceText}
                    onChange={(e) => setDesign((p) => ({ ...p, priceText: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs text-slate-300">24H Change</span>
                  <input
                    type="text"
                    value={design.changePctText}
                    onChange={(e) =>
                      setDesign((p) => ({
                        ...p,
                        changePctText: e.target.value,
                        isPositiveChange: !e.target.value.trim().startsWith('-'),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs text-slate-300">Hero Stat</span>
                  <input
                    type="text"
                    value={design.heroStatValue}
                    onChange={(e) => setDesign((p) => ({ ...p, heroStatValue: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="text-xs text-slate-300">Headline</span>
                <textarea
                  rows={2}
                  value={design.headline}
                  onChange={(e) => setDesign((p) => ({ ...p, headline: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs text-slate-100"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs text-slate-300">Subheadline / Commentary</span>
                <textarea
                  rows={2}
                  value={design.subheadline}
                  onChange={(e) => setDesign((p) => ({ ...p, subheadline: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs text-slate-100"
                />
              </label>

              <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                <div className="text-xs font-semibold text-slate-200">Structured Metric Tiles</div>
                {design.metrics.slice(0, 4).map((m, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={m.label}
                      onChange={(e) => updateMetric(idx, { label: e.target.value })}
                      placeholder="Label"
                      className="col-span-4 px-2.5 py-1.5 rounded bg-[#080C14] border border-white/[0.08] text-xs text-slate-200"
                    />
                    <input
                      type="text"
                      value={m.value}
                      onChange={(e) => updateMetric(idx, { value: e.target.value })}
                      placeholder="Value"
                      className="col-span-5 px-2.5 py-1.5 rounded bg-[#080C14] border border-white/[0.08] text-xs font-mono text-slate-100"
                    />
                    <select
                      value={m.tone || 'neutral'}
                      onChange={(e) =>
                        updateMetric(idx, { tone: e.target.value as SocialMetricItem['tone'] })
                      }
                      className="col-span-3 px-2 py-1.5 rounded bg-[#080C14] border border-white/[0.08] text-xs text-slate-200"
                    >
                      <option value="neutral">Neutral</option>
                      <option value="positive">Bullish</option>
                      <option value="negative">Bearish</option>
                      <option value="accent">Accent</option>
                    </select>
                  </div>
                ))}
              </div>

              <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                <div className="text-xs font-semibold text-slate-200">
                  Key Driver &amp; Highlight Rows (Shown on Releases, Matrix &amp; Portrait Cards)
                </div>
                {design.highlights.slice(0, 4).map((hl, i) => (
                  <input
                    key={i}
                    type="text"
                    value={hl}
                    onChange={(e) =>
                      setDesign((p) => ({
                        ...p,
                        highlights: p.highlights.map((x, idx) => (idx === i ? e.target.value : x)),
                      }))
                    }
                    className="w-full px-3 py-1.5 rounded bg-[#080C14] border border-white/[0.08] text-xs text-slate-100"
                  />
                ))}
              </div>

              {design.templateId === 'vs_comparison' && (
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/[0.07]">
                  <label className="space-y-1 block">
                    <span className="text-xs text-slate-300">Left Column Header</span>
                    <input
                      type="text"
                      value={design.compareLeftLabel || 'LEGACY WORKFLOW'}
                      onChange={(e) => setDesign((p) => ({ ...p, compareLeftLabel: e.target.value }))}
                      className="w-full px-3 py-1.5 rounded bg-[#080C14] border border-white/[0.08] text-xs text-slate-100"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-xs text-slate-300">Right Column Header</span>
                    <input
                      type="text"
                      value={design.compareRightLabel || 'QUBRIX QUANT ENGINE'}
                      onChange={(e) => setDesign((p) => ({ ...p, compareRightLabel: e.target.value }))}
                      className="w-full px-3 py-1.5 rounded bg-[#080C14] border border-white/[0.08] text-xs text-slate-100"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {editorTab === 'theme' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-200">Color Palette</div>
                <div className="grid grid-cols-2 gap-2.5">
                  {SOCIAL_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setDesign((p) => ({ ...p, themeId: t.id as SocialThemeId, customAccentHex: '' }))
                      }
                      className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-left text-xs ${
                        design.themeId === t.id
                          ? 'bg-[#0F1729] border-sky-500/50 text-slate-100'
                          : 'bg-[#080C14] border-white/[0.07] text-slate-300'
                      }`}
                    >
                      <span
                        className="w-5 h-5 rounded border border-white/20 shrink-0"
                        style={{ backgroundColor: t.bgPrimary, boxShadow: `inset 0 0 0 4px ${t.accent}` }}
                      />
                      <span className="truncate font-medium">{t.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-xs text-slate-300">Custom Accent Hex</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={design.customAccentHex || '#38BDF8'}
                      onChange={(e) => setDesign((p) => ({ ...p, customAccentHex: e.target.value }))}
                      className="w-9 h-9 rounded border border-white/[0.1] bg-transparent cursor-pointer"
                    />
                    <input
                      type="text"
                      value={design.customAccentHex}
                      onChange={(e) => setDesign((p) => ({ ...p, customAccentHex: e.target.value }))}
                      placeholder="Theme default"
                      className="flex-1 px-2.5 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                    />
                  </div>
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs text-slate-300">Background Geometry</span>
                  <select
                    value={design.bgPattern}
                    onChange={(e) =>
                      setDesign((p) => ({ ...p, bgPattern: e.target.value as SocialBgPattern }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs text-slate-100"
                  >
                    {PATTERN_OPTIONS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/[0.07]">
                <label className="space-y-1 block">
                  <span className="text-xs text-slate-300">Brand Wordmark</span>
                  <input
                    type="text"
                    value={design.brandName}
                    onChange={(e) => setDesign((p) => ({ ...p, brandName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs text-slate-300">Header Kicker</span>
                  <input
                    type="text"
                    value={design.kicker}
                    onChange={(e) => setDesign((p) => ({ ...p, kicker: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs text-slate-300">Footer CTA</span>
                  <input
                    type="text"
                    value={design.footerCta}
                    onChange={(e) => setDesign((p) => ({ ...p, footerCta: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs text-slate-300">Social Handle</span>
                  <input
                    type="text"
                    value={design.handleText}
                    onChange={(e) => setDesign((p) => ({ ...p, handleText: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs font-mono text-slate-100"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={design.showWatermark}
                    onChange={(e) => setDesign((p) => ({ ...p, showWatermark: e.target.checked }))}
                  />
                  <span>Show Social Handle in Footer</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={design.showTargetGuides !== false}
                    onChange={(e) => setDesign((p) => ({ ...p, showTargetGuides: e.target.checked }))}
                  />
                  <span>Show Entry / TP1 / SL Rails on Chart</span>
                </label>
              </div>
            </div>
          )}

          {editorTab === 'presets' && (
            <div className="space-y-4">
              <form onSubmit={handleSavePreset} className="flex gap-2">
                <input
                  type="text"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Preset name (e.g. BTC Daily X Card)"
                  className="flex-1 px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.09] text-xs text-slate-100"
                />
                <button
                  type="submit"
                  disabled={savingPreset}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingPreset ? 'Saving...' : 'Save'}</span>
                </button>
              </form>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Saved Cloud Templates ({savedPresets.length})</span>
                  <button
                    type="button"
                    onClick={() => void loadPresets()}
                    className="inline-flex items-center gap-1 hover:text-slate-200"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Refresh</span>
                  </button>
                </div>

                {loadingPresets ? (
                  <div className="h-20 rounded-lg bg-[#080C14] animate-pulse" />
                ) : savedPresets.length === 0 ? (
                  <div className="p-4 rounded-lg bg-[#080C14] border border-white/[0.06] text-xs text-slate-500 text-center">
                    No saved template presets yet. Save your customized layout above to reuse it later.
                  </div>
                ) : (
                  savedPresets.map((preset) => (
                    <div
                      key={preset.id}
                      className="flex items-center justify-between gap-2 p-3 rounded-lg bg-[#080C14] border border-white/[0.07]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setDesign(preset.config);
                          setFeedback({ type: 'ok', text: `Loaded template "${preset.name}".` });
                        }}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="text-xs font-semibold text-slate-100 truncate">
                          {preset.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {preset.templateId} · {preset.formatId}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePreset(preset.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-400"
                        aria-label="Delete preset"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </section>

        {/* Right Live Preview & Multi-Format Export */}
        <section className="xl:col-span-7 xl:sticky xl:top-6 rounded-xl qb-panel p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
            <div>
              <div className="text-xs font-mono text-slate-400">
                {activeFormat.platform} · {activeFormat.ratioLabel} px
              </div>
              <h2 className="text-sm font-display font-semibold text-slate-100">
                Live Programmatic Render Preview
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleOpenMultiSizeWall}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-slate-200 whitespace-nowrap"
              >
                <Grid className="w-3.5 h-3.5 text-emerald-400" />
                <span>Inspect All 5 Sizes</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (canvasRef.current) {
                    setCenteredPreviewUrl(canvasRef.current.toDataURL('image/png'));
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-slate-200 whitespace-nowrap"
              >
                <Maximize2 className="w-3.5 h-3.5 text-sky-400" />
                <span>Center Preview</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyPngToClipboard()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-slate-200 whitespace-nowrap"
              >
                {copiedImg ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-sky-400" />
                )}
                <span>{copiedImg ? 'Copied' : 'Copy Image'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadSvg}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-slate-200 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                <span>Export SVG</span>
              </button>

              <button
                type="button"
                disabled={Boolean(exporting)}
                onClick={() => void handleDownloadRaster('webp')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-slate-200 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>WebP</span>
              </button>

              <button
                type="button"
                disabled={Boolean(exporting)}
                onClick={() => void handleDownloadRaster('png')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exporting === 'png' ? 'Rendering...' : 'Download PNG'}</span>
              </button>
            </div>
          </div>

          <div
            onClick={() => {
              if (canvasRef.current) {
                setCenteredPreviewUrl(canvasRef.current.toDataURL('image/png'));
              }
            }}
            title="Click to center card preview in viewport"
            className="p-4 rounded-xl bg-[#06090F] border border-white/[0.07] flex items-center justify-center overflow-hidden cursor-zoom-in"
          >
            <canvas
              ref={canvasRef}
              className="max-w-full max-h-[620px] w-auto h-auto rounded-lg border border-white/[0.08]"
              style={{
                aspectRatio: `${activeFormat.width} / ${activeFormat.height}`,
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-400">
              Need multiple channels at once? Export X (16:9), Square (1:1), Portrait (4:5), and Story (9:16) together.
            </div>
            <button
              type="button"
              disabled={Boolean(exporting)}
              onClick={() => void handleBatchExportAllSizes()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-medium whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting === 'batch' ? 'Generating 4 Sizes...' : 'Batch Export 4 Sizes'}</span>
            </button>
          </div>
        </section>
      </div>

      {centeredPreviewUrl &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label="Centered Social Card Preview"
            onClick={() => setCenteredPreviewUrl(null)}
          >
            <div
              className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-xl qb-panel-elevated border border-white/[0.14] overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-white/[0.08] bg-[#080C14] flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-slate-100">
                  {design.symbol} · {activeFormat.platform} ({activeFormat.ratioLabel} px)
                </span>
                <button
                  type="button"
                  onClick={() => setCenteredPreviewUrl(null)}
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-100"
                  aria-label="Close preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 flex-1 min-h-0 flex items-center justify-center bg-[#06090F]">
                <img
                  src={centeredPreviewUrl}
                  alt={`Qubrix ${design.symbol} centered social card`}
                  className="max-w-full max-h-[68vh] object-contain rounded-lg border border-white/[0.08]"
                />
              </div>
              <div className="px-4 py-3 border-t border-white/[0.08] bg-[#080C14] flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyPngToClipboard()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.12] bg-white/[0.04] text-xs font-medium text-slate-200"
                >
                  <Copy className="w-3.5 h-3.5 text-sky-400" />
                  <span>{copiedImg ? 'Copied' : 'Copy PNG'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadRaster('png')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PNG</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {multiSizeWallOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-black/85 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label="All Platform Dimensions Preview Wall"
            onClick={() => setMultiSizeWallOpen(false)}
          >
            <div
              className="w-full max-w-6xl max-h-[92vh] flex flex-col rounded-xl qb-panel-elevated border border-white/[0.14] overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#080C14] flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-100">
                    All 5 Social Dimensions · Edge-to-Edge Fit Check
                  </div>
                  <div className="text-xs text-slate-400">
                    Click any format card to switch editor dimension or download immediately.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMultiSizeWallOpen(false)}
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-100"
                  aria-label="Close multi-size wall"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 bg-[#06090F]">
                {multiSizeThumbs.map((thumb) => (
                  <div
                    key={thumb.formatId}
                    className="p-3 rounded-xl bg-[#0C121D] border border-white/[0.08] flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-100 truncate">{thumb.label}</span>
                      <span className="font-mono text-[11px] text-sky-400 shrink-0">{thumb.ratioLabel}</span>
                    </div>
                    <div className="flex-1 flex items-center justify-center bg-[#06090F] rounded-lg p-2 min-h-[200px] max-h-[300px]">
                      <img
                        src={thumb.url}
                        alt={`${thumb.label} preview`}
                        className="max-w-full max-h-[280px] object-contain rounded border border-white/[0.06]"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDesign((p) => ({ ...p, formatId: thumb.formatId }));
                          setMultiSizeWallOpen(false);
                        }}
                        className="flex-1 py-1.5 rounded-md border border-white/[0.1] text-[11px] font-medium text-slate-200 hover:bg-white/[0.06]"
                      >
                        Edit in Studio
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const a = document.createElement('a');
                          a.href = thumb.url;
                          a.download = `qubrix_${(design.symbol || 'card').replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase()}_${thumb.formatId}.png`;
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                        }}
                        className="px-3 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-semibold"
                      >
                        PNG
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
