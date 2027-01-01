import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Calculator,
  CheckCircle2,
  Compass,
  Download,
  FileText,
  GraduationCap,
  Layers,
  Monitor,
  Moon,
  Play,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { FeatureControlDto } from '../types/access.ts';
import {
  AlphaMarketOverview,
  CoinSummaryQuant,
  GlobalMarketOverview,
  PaperTradeRecord,
  StockMarketOverview,
} from '../types/quant.ts';
import { formatCompactUsd, formatPct, formatPrice } from '../utils/format.ts';
import {
  buildQubrixManualBlueprint,
  CoinDictionaryCategory,
  DEFAULT_JACKET_STYLE,
  DEFAULT_WATERMARK_CONFIG,
  estimatePocketbookPageCount,
  getPocketbookJacketTheme,
  getWatermarkOpacity,
  POCKETBOOK_JACKET_THEMES,
  PocketbookJacketStyle,
  PocketbookLiveContext,
  PocketbookPreset,
  PocketbookSubTab,
  PocketbookTheme,
  QUBRIX_BASIC_SETUP_GUIDE,
  QUBRIX_COIN_DETAILS_ATLAS,
  QUBRIX_CRYPTO_FUNDAMENTALS,
  QUBRIX_CRYPTO_INDICATOR_DICTIONARY,
  QUBRIX_MANUAL_CHAPTERS,
  QUBRIX_PAYMENT_RAILS,
  QUBRIX_PLATT_CALIBRATION_GUIDE,
  QUBRIX_USER_PERSONAS,
  QUBRIX_WEBSITE_ARCHITECTURE_SPECS,
  QUBRIX_WEBSITE_NAV_ATLAS,
  resolveSecurityWatermarkText,
  ScreenPreviewKind,
  WatermarkConfig,
  WatermarkDensity,
  WatermarkPlacement,
  WatermarkPreset,
} from '../utils/qubrixManualData.ts';
import {
  generateQubrixPocketbookPdf,
  renderQubrixScreenPreviewDataUrl,
} from '../utils/qubrixManualPdf.ts';

interface QubrixPocketbookViewProps {
  activeSubTab?: PocketbookSubTab;
  onChangeSubTab?: (sub: PocketbookSubTab) => void;
  overview: GlobalMarketOverview | null;
  summaries: CoinSummaryQuant[];
  alphaOverview: AlphaMarketOverview | null;
  stockOverview: StockMarketOverview | null;
  paperTrades: PaperTradeRecord[];
  versionTag: string;
  onNavigateTab: (tab: string) => void;
  onStartTour: () => void;
}

type StudioSpreadPage =
  | 'cover'
  | 'directory'
  | 'basics'
  | 'quickstart'
  | 'live_atlas'
  | 'chapter'
  | 'methodology'
  | 'website_arch'
  | 'academy_basics'
  | 'academy_coin_ml'
  | 'roadmap'
  | 'glossary';

const SCREEN_GALLERY_TABS: Array<{ kind: ScreenPreviewKind; label: string; routeTab: string }> = [
  { kind: 'coin_details_decoder', label: 'Crypto & Coin Details Manual', routeTab: 'coin' },
  { kind: 'onboarding_portal', label: 'Basics & Customer Portal', routeTab: 'overview' },
  { kind: 'overview_pulse', label: 'Overview & Pulse', routeTab: 'overview' },
  { kind: 'scanner_terminal', label: 'AI Scanner & Terminal', routeTab: 'scanner' },
  { kind: 'quant_smc', label: 'Coin Details + Predictions', routeTab: 'coin' },
  { kind: 'radar_accuracy', label: 'Bull/Bear Radar & Audit', routeTab: 'bullbear' },
  { kind: 'whale_liquidation', label: 'Whale & Liquidation', routeTab: 'onchain' },
  { kind: 'alpha_predictor', label: 'Alpha Price Predictor', routeTab: 'alpha_predictor' },
  { kind: 'alpha_long_radar', label: 'Alpha Long Radar', routeTab: 'alpha_radar' },
  { kind: 'equities_macro', label: 'Equities & Macro', routeTab: 'stocks_explorer' },
  { kind: 'paper_switchboard', label: 'Paper & Switchboard', routeTab: 'paper' },
  { kind: 'backtest_lab', label: 'Backtesting Lab', routeTab: 'backtesting' },
  { kind: 'enterprise_suite', label: 'Business OS & Admin', routeTab: 'bos' },
];

const WATERMARK_PRESETS: Array<{ id: WatermarkPreset; label: string; desc: string }> = [
  {
    id: 'none',
    label: 'No Watermark',
    desc: 'Clean unwatermarked presentation copy',
  },
  {
    id: 'client_nda',
    label: 'Private & NDA',
    desc: 'PRIVATE & NDA PROTECTED',
  },
  {
    id: 'internal_only',
    label: 'Internal Only',
    desc: 'INTERNAL ZORTED LABS — DO NOT CIRCULATE',
  },
  {
    id: 'draft_preview',
    label: 'Draft Review',
    desc: 'REVIEW DRAFT EDITION',
  },
  {
    id: 'custom',
    label: 'Custom Seal',
    desc: 'Supports [CLIENT NAME] or {CLIENT} dynamic token',
  },
];

export const QubrixPocketbookView: React.FC<QubrixPocketbookViewProps> = ({
  activeSubTab = 'academy',
  onChangeSubTab,
  overview,
  summaries,
  alphaOverview,
  stockOverview,
  paperTrades,
  versionTag,
  onNavigateTab,
  onStartTour,
}) => {
  const { session } = useAccessControl();
  const { theme } = useTheme();

  const [internalTab, setInternalTab] = useState<PocketbookSubTab>(activeSubTab);
  const currentTab = activeSubTab || internalTab;
  const setTab = (next: PocketbookSubTab) => {
    setInternalTab(next);
    onChangeSubTab?.(next);
  };

  const [selectedScreenKind, setSelectedScreenKind] = useState<ScreenPreviewKind>('coin_details_decoder');
  const [selectedChapterId, setSelectedChapterId] = useState<string>(QUBRIX_MANUAL_CHAPTERS[0].id);

  // Interactive Academy & Decoder Lab State
  const [tradeMode, setTradeMode] = useState<'spot' | 'long' | 'short'>('short');
  const [simEquity, setSimEquity] = useState<number>(10000);
  const [simRiskPct, setSimRiskPct] = useState<number>(1.0);
  const [simLeverage, setSimLeverage] = useState<number>(5);
  const [longsOnlyGuard, setLongsOnlyGuard] = useState<boolean>(false);

  // Interactive Platt Calibration Lab State (starts at live 0-sample Identity state: a=1.00, b=0.00)
  const [plattA, setPlattA] = useState<number>(1.0);
  const [plattB, setPlattB] = useState<number>(0.0);
  const [plattSamples, setPlattSamples] = useState<number>(0);

  // Interactive Coin Details 8-Panel Atlas & Dictionary Filters
  const [selectedAtlasId, setSelectedAtlasId] = useState<string>(QUBRIX_COIN_DETAILS_ATLAS[0].id);
  const [dictCategory, setDictCategory] = useState<'All' | CoinDictionaryCategory>('All');
  const [dictQuery, setDictQuery] = useState<string>('');

  // Dynamic PDF & Book Binding Controls
  const [preset, setPreset] = useState<PocketbookPreset>('full');
  const userPickedPdfThemeRef = useRef<boolean>(false);
  const [pdfTheme, setPdfTheme] = useState<PocketbookTheme>(() =>
    theme === 'dark' ? 'terminal_dark' : 'editorial_light'
  );
  useEffect(() => {
    if (!userPickedPdfThemeRef.current) {
      setPdfTheme(theme === 'dark' ? 'terminal_dark' : 'editorial_light');
    }
  }, [theme]);
  const [jacketStyle, setJacketStyle] = useState<PocketbookJacketStyle>(DEFAULT_JACKET_STYLE);
  const [preparedFor, setPreparedFor] = useState<string>('');
  const [includeScreenshots, setIncludeScreenshots] = useState<boolean>(true);
  const [includeShowcasePlan, setIncludeShowcasePlan] = useState<boolean>(true);
  const [includePackagesMatrix, setIncludePackagesMatrix] = useState<boolean>(true);
  const [watermark, setWatermark] = useState<WatermarkConfig>(DEFAULT_WATERMARK_CONFIG);

  const jacket = useMemo(() => getPocketbookJacketTheme(jacketStyle), [jacketStyle]);

  // Book Spread Preview Navigation in Studio
  const [spreadPage, setSpreadPage] = useState<StudioSpreadPage>('cover');
  const [studioChapterIdx, setStudioChapterIdx] = useState<number>(1);

  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<boolean>(false);

  const liveContext = useMemo<PocketbookLiveContext>(() => {
    const featureControls: FeatureControlDto[] = session
      ? Object.entries(session.features).map(([key, val], idx) => ({
          id: idx + 1,
          key: key as FeatureControlDto['key'],
          label: val.label,
          description: '',
          category: 'Platform',
          globalMode: val.globalMode,
          sortOrder: idx,
        }))
      : [];
    return {
      overview,
      summaries,
      alphaOverview,
      stockOverview,
      paperTrades,
      packages: session?.packages ?? [],
      features: featureControls,
      versionTag,
    };
  }, [
    overview,
    summaries,
    alphaOverview,
    stockOverview,
    paperTrades,
    session,
    versionTag,
  ]);

  const blueprint = useMemo(
    () =>
      buildQubrixManualBlueprint({
        context: liveContext,
        preset,
        theme: pdfTheme,
        preparedFor,
      }),
    [liveContext, preset, pdfTheme, preparedFor]
  );

  const resolvedWatermarkText = useMemo(
    () => resolveSecurityWatermarkText(watermark, blueprint.preparedFor),
    [watermark, blueprint.preparedFor]
  );

  const activeScreenUrl = useMemo(() => {
    return renderQubrixScreenPreviewDataUrl(selectedScreenKind, blueprint, liveContext, jacketStyle);
  }, [selectedScreenKind, blueprint, liveContext, jacketStyle]);

  const selectedChapterIndex = Math.max(
    0,
    QUBRIX_MANUAL_CHAPTERS.findIndex((c) => c.id === selectedChapterId)
  );
  const selectedChapter = QUBRIX_MANUAL_CHAPTERS[selectedChapterIndex] ?? QUBRIX_MANUAL_CHAPTERS[0];

  const chapterScreenUrl = useMemo(() => {
    return renderQubrixScreenPreviewDataUrl(selectedChapter.screenKind, blueprint, liveContext, jacketStyle);
  }, [selectedChapter.screenKind, blueprint, liveContext, jacketStyle]);

  const studioChapter =
    blueprint.chapters[Math.min(studioChapterIdx, Math.max(0, blueprint.chapters.length - 1))] ??
    blueprint.chapters[0];
  const studioChapterShotUrl = useMemo(() => {
    if (!studioChapter) return '';
    return renderQubrixScreenPreviewDataUrl(studioChapter.screenKind, blueprint, liveContext, jacketStyle);
  }, [studioChapter, blueprint, liveContext, jacketStyle]);

  useEffect(() => {
    if (!exportStatus) return;
    const t = window.setTimeout(() => setExportStatus(null), 6000);
    return () => window.clearTimeout(t);
  }, [exportStatus]);

  const handleDownloadPdf = (overridePreset?: PocketbookPreset) => {
    setExporting(true);
    setExportError(null);
    try {
      const targetPreset = overridePreset ?? preset;
      const result = generateQubrixPocketbookPdf({
        context: liveContext,
        preset: targetPreset,
        theme: pdfTheme,
        jacketStyle,
        preparedFor,
        includeScreenshots,
        includeShowcasePlan,
        includePackagesMatrix,
        watermark,
      });
      setExportStatus(`Downloaded ${result.filename} (${result.pageCount} pages)`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Unable to generate PDF.');
    } finally {
      setExporting(false);
    }
  };

  const m = blueprint.metrics;
  const estimatedPages = useMemo(
    () =>
      estimatePocketbookPageCount({
        preset,
        includeShowcasePlan,
        includePackagesMatrix,
      }),
    [preset, includeShowcasePlan, includePackagesMatrix]
  );

  const currentGalleryMeta =
    SCREEN_GALLERY_TABS.find((t) => t.kind === selectedScreenKind) ?? SCREEN_GALLERY_TABS[0];

  const spreadSequence: StudioSpreadPage[] =
    preset === 'academy'
      ? ['cover', 'academy_basics', 'academy_coin_ml', 'glossary']
      : [
          'cover',
          'directory',
          'basics',
          'quickstart',
          'live_atlas',
          'chapter',
          'methodology',
          'website_arch',
          'academy_basics',
          'academy_coin_ml',
          ...(includeShowcasePlan || includePackagesMatrix ? (['roadmap'] as const) : []),
          'glossary',
        ];
  const currentSpreadPos = Math.max(0, spreadSequence.indexOf(spreadPage));

  const goPrevSpread = () => {
    const prev = spreadSequence[(currentSpreadPos - 1 + spreadSequence.length) % spreadSequence.length];
    setSpreadPage(prev);
  };
  const goNextSpread = () => {
    const next = spreadSequence[(currentSpreadPos + 1) % spreadSequence.length];
    setSpreadPage(next);
  };

  // Computed Simulation Values for Academy Lab
  const tradeSim = useMemo(() => {
    const entry = 47622.26;
    const riskUsd = Math.round(simEquity * (simRiskPct / 100) * 100) / 100;
    const isShort = tradeMode === 'short';
    const sl = isShort ? 48189.45 : 47055.07;
    const tp1 = isShort ? 46799.83 : 48444.69;
    const tp2 = isShort ? 46261.0 : 48983.52;
    const slDistPct = Math.abs(sl - entry) / entry;
    const posNotional = Math.round(riskUsd / slDistPct);
    const effLeverage = tradeMode === 'spot' ? 1 : simLeverage;
    const marginUsed = Math.round(posNotional / effLeverage);
    const liqMovePct = 1 / effLeverage;
    const liqPrice =
      tradeMode === 'spot'
        ? null
        : isShort
          ? entry * (1 + liqMovePct * 0.96)
          : entry * (1 - liqMovePct * 0.96);
    const portfolioHeatPct = Math.min(12, Math.round(simRiskPct * 2.5 * 10) / 10);
    return {
      entry,
      sl,
      tp1,
      tp2,
      riskUsd,
      slDistPct: slDistPct * 100,
      posNotional,
      marginUsed,
      liqPrice,
      portfolioHeatPct,
      heatBlocked: portfolioHeatPct > 6.0,
    };
  }, [simEquity, simRiskPct, simLeverage, tradeMode]);

  const plattSim = useMemo(() => {
    const rawBull = 0.65;
    const rawBear = 0.35;
    const logit = Math.log(rawBull / rawBear);
    const effectiveA = plattSamples < 12 ? 1.0 : plattA;
    const effectiveB = plattSamples < 12 ? 0.0 : plattB;
    const z = Math.max(-5, Math.min(5, effectiveA * logit + effectiveB));
    const calBull = 1 / (1 + Math.exp(-z));
    const calBear = 1 - calBull;
    return {
      rawBullPct: Math.round(rawBull * 1000) / 10,
      rawBearPct: Math.round(rawBear * 1000) / 10,
      calBullPct: Math.round(calBull * 1000) / 10,
      calBearPct: Math.round(calBear * 1000) / 10,
      logit: Math.round(logit * 1000) / 1000,
      effectiveA,
      effectiveB,
      identityLocked: plattSamples < 12,
    };
  }, [plattA, plattB, plattSamples]);

  const activeAtlasSection = useMemo(
    () =>
      QUBRIX_COIN_DETAILS_ATLAS.find((s) => s.id === selectedAtlasId) ??
      QUBRIX_COIN_DETAILS_ATLAS[0],
    [selectedAtlasId]
  );

  const filteredDictionary = useMemo(() => {
    const q = dictQuery.trim().toLowerCase();
    return QUBRIX_CRYPTO_INDICATOR_DICTIONARY.filter((entry) => {
      if (dictCategory !== 'All' && entry.category !== dictCategory) return false;
      if (!q) return true;
      return (
        entry.term.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.sampleValue.toLowerCase().includes(q) ||
        entry.meaning.toLowerCase().includes(q) ||
        entry.howTradersUseIt.toLowerCase().includes(q)
      );
    });
  }, [dictCategory, dictQuery]);

  const sheetIsDark = pdfTheme === 'terminal_dark';
  const sheetAccentHex = sheetIsDark ? jacket.darkAccentHex : jacket.lightAccentHex;
  const sheetBadgeBgHex = `rgb(${jacket.badgeFillRgb.join(', ')})`;
  const sheetEmeraldClass = sheetIsDark ? 'text-emerald-400' : 'text-emerald-700';
  const sheetRoseClass = sheetIsDark ? 'text-rose-400' : 'text-rose-600';
  const sheetDividerClass = sheetIsDark ? 'border-white/[0.08]' : 'border-slate-200';
  const setBookMood = (next: PocketbookTheme) => {
    userPickedPdfThemeRef.current = true;
    setPdfTheme(next);
  };

  return (
    <div className="space-y-6">
      {/* ==================== HARDCOVER FOLIO BOOK HERO ==================== */}
      <section className="rounded-xl qb-panel overflow-hidden shadow-md">
        <div className="flex flex-col lg:flex-row">
          {/* Tactile Left Book Spine Visual with Foil Emblem & Binding Selector */}
          <div
            className="qb-book-spine lg:w-64 shrink-0 text-slate-100 p-5 pl-7 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800 relative overflow-hidden"
            style={{ background: jacket.spineCss }}
          >
            {/* Book Spine Ribbed Hinge Creases */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-3.5 border-r border-white/15"
              style={{
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0.14) 0%, rgba(0,0,0,0.45) 55%, rgba(255,255,255,0.06) 100%)',
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-4 right-4 left-7 bottom-4 border border-white/[0.1] rounded-lg"
            />

            <div className="relative space-y-3 p-1">
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-mono uppercase tracking-[0.2em] ${jacket.foilBadgeTextClass}`}>
                  Zorted Press
                </span>
                <Bookmark className="w-4 h-4 text-emerald-400" />
              </div>

              <div className="flex items-center gap-3 pt-1">
                <div
                  className="w-10 h-10 rounded-lg border border-white/15 bg-black/30 flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <svg viewBox="0 0 44 44" className="w-6 h-6">
                    <polygon
                      points="22,4.5 36.5,12.8 36.5,28.6 22,36.9 7.5,28.6 7.5,12.8"
                      fill="rgba(15,23,42,0.85)"
                      stroke={jacket.darkAccentHex}
                      strokeWidth="2.1"
                    />
                    <polyline
                      points="17.2,17.5 25.2,17.5 18.2,24.1 25.8,24.1"
                      fill="none"
                      stroke="#E2E8F0"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <line
                      x1="24.2"
                      y1="23.6"
                      x2="35.5"
                      y2="35"
                      stroke="#10B981"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
                <div>
                  <div className="text-base font-bold tracking-tight leading-tight text-white">
                    Qubrix Pocketbook
                  </div>
                  <div className="text-[10.5px] font-mono text-slate-300/80 mt-0.5">
                    {jacket.name}
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-slate-300/80 leading-relaxed">
                Archival Hardcover Blueprint, Screen Atlas &amp; Guided Field Manual
              </p>
            </div>

            <div className="relative mt-5 pt-3 border-t border-white/15 space-y-2.5 text-[11px] font-mono tabular-nums text-slate-200 px-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Binding</span>
                <div className="flex items-center gap-1.5" role="group" aria-label="Collector book jacket style">
                  {POCKETBOOK_JACKET_THEMES.map((jt) => {
                    const active = jt.id === jacketStyle;
                    return (
                      <button
                        key={jt.id}
                        type="button"
                        onClick={() => setJacketStyle(jt.id)}
                        title={`${jt.name} — ${jt.subtitle}`}
                        aria-label={`Select ${jt.name} book jacket`}
                        className={`w-4 h-4 rounded-full border transition-transform ${
                          active ? 'border-white scale-115 ring-2 ring-white/30' : 'border-white/30 opacity-75 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: jt.swatchHex }}
                      />
                    );
                  })}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Edition</span>
                <span>{blueprint.versionTag}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Chapters</span>
                <span>{blueprint.chapters.length} Folios · ~{estimatedPages}p</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Book Mood</span>
                <span className={jacket.foilBadgeTextClass}>
                  {sheetIsDark ? 'Obsidian Dark' : 'Editorial Light'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Watermark</span>
                <span className={jacket.foilBadgeTextClass}>
                  {watermark.preset === 'none' ? 'Clean' : watermark.density.toUpperCase()}
                </span>
              </div>
            </div>
          </div>

          {/* Right Folio Header Content */}
          <div className="flex-1 p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>Interactive Owner’s Pocketbook</span>
                  <span aria-hidden="true">·</span>
                  <span>{estimatedPages}-Page Multi-Chapter Edition</span>
                  <span aria-hidden="true">·</span>
                  <span>{sheetIsDark ? 'Dark Obsidian Mood' : 'Light Editorial Mood'}</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  Everything Inside Qubrix, Bound for Showcase & Mastery
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Flip through interactive platform chapters in Light or Dark book mood, run the live screen-spotlight tour, or export crisp {estimatedPages}-page client-ready PDF manuals.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <div
                  role="group"
                  aria-label="Pocketbook Dark and Light Mood"
                  className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.09]"
                >
                  <button
                    type="button"
                    onClick={() => setBookMood('editorial_light')}
                    aria-pressed={!sheetIsDark}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      !sheetIsDark
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                    <span>Light Book</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookMood('terminal_dark')}
                    aria-pressed={sheetIsDark}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      sheetIsDark
                        ? 'bg-slate-900 text-white shadow-xs border border-slate-700'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5 text-sky-400" />
                    <span>Dark Book</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onStartTour}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.04] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Start Guided Tour</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadPdf()}
                  disabled={exporting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{exporting ? 'Binding PDF...' : `Download Pocketbook (${estimatedPages}p PDF)`}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void import('../utils/gainerScannerPocketbookPdf.ts').then(
                      ({ downloadGainerScannerPocketbookPdf }) => {
                        const res = downloadGainerScannerPocketbookPdf();
                        setExportStatus(`Downloaded ${res.filename} (${res.pageCount} pages).`);
                      }
                    );
                  }}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Scanner Pocketbook (6p PDF)</span>
                </button>
              </div>
            </div>

            {exportStatus && (
              <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 rounded-lg px-3.5 py-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{exportStatus}</span>
              </div>
            )}
            {exportError && (
              <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 rounded-lg px-3.5 py-2">
                {exportError}
              </div>
            )}

            {/* Book Section Bookmark Tabs */}
            <div className="pt-4 border-t border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => setTab('academy')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    currentTab === 'academy'
                      ? 'bg-white dark:bg-[#11192A] text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>Crypto &amp; Coin Details Academy</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('showcase')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    currentTab === 'showcase'
                      ? 'bg-white dark:bg-[#11192A] text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Platform Atlas & Showcase</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('howto')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    currentTab === 'howto'
                      ? 'bg-white dark:bg-[#11192A] text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Field Manual Spread</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('pdf_studio')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    currentTab === 'pdf_studio'
                      ? 'bg-white dark:bg-[#11192A] text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Book & Watermark PDF Studio</span>
                </button>
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                <span>{m.featureCount} Active Modules</span>
                <span aria-hidden="true">·</span>
                <span>{m.alphaTotalCount || 280} Alpha Feeds</span>
                <span aria-hidden="true">·</span>
                <span>{QUBRIX_CRYPTO_INDICATOR_DICTIONARY.length} Decoder Terms</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== TAB 0: CRYPTO & COIN DETAILS ACADEMY ==================== */}
      {currentTab === 'academy' && (
        <div className="space-y-6">
          {/* Open Hardcover Folio Wrapper synced to Dark Book / Light Book Mood */}
          <section
            className={`rounded-2xl border-2 overflow-hidden shadow-lg transition-colors ${
              sheetIsDark
                ? 'qb-book-dark border-slate-700/80 bg-[#0B111E] text-slate-100'
                : 'border-slate-300/90 bg-white text-slate-900'
            }`}
          >
            <div className="h-1.5 w-full" style={{ background: jacket.spineCss }} />
            <div className="p-5 sm:p-6 space-y-6">
              {/* Academy Top Strip */}
              <div className={`pb-5 border-b ${sheetDividerClass} flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4`}>
                <div className="space-y-1.5 max-w-3xl">
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider" style={{ color: sheetAccentHex }}>
                    Chapter 01–12 · Complete Trader Encyclopedia &amp; Coin Details Decoder
                  </div>
                  <h2 className={`text-xl sm:text-2xl font-bold tracking-tight ${sheetIsDark ? 'text-slate-50' : 'text-slate-900'}`}>
                    Crypto Basics, Long vs Short, Alpha Platt (a=1.00 · b=0.00) &amp; Every Coin Details Metric
                  </h2>
                  <p className={`text-xs leading-relaxed ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    Learn what crypto pairs mean, how Spot Buy/Sell, Longs, Shorts, Leverage &amp; 6.0% Portfolio Heat work, inspect the closed-loop Alpha Platt Calibration sandbox, and decode every single card inside Coin Details &amp; Predictions.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('coin')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      sheetIsDark
                        ? 'border-white/[0.14] text-slate-100 hover:bg-white/[0.06]'
                        : 'border-slate-300 text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <Activity className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Open Live Coin Details</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf('academy')}
                    disabled={exporting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download 12p Academy PDF</span>
                  </button>
                </div>
              </div>

              {/* Section 1: Interactive Crypto 101 + Spot / Long / Short / Leverage Sandbox */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* Left: Interactive Trade Geometry & Leverage Heat Simulator */}
                <div
                  className={`xl:col-span-5 rounded-xl border p-4 sm:p-5 space-y-4 ${
                    sheetIsDark
                      ? 'bg-[#090E1A] border-slate-800'
                      : 'bg-slate-50/90 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Calculator className="w-4 h-4" style={{ color: sheetAccentHex }} />
                      <h3 className="text-sm font-bold">
                        Buy, Sell, Long &amp; Short Interactive Lab
                      </h3>
                    </div>
                    <span className={`text-[11px] font-mono tabular-nums ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      BTC Ref {m.btcPrice ? formatPrice(m.btcPrice) : '$47,622.26'}
                    </span>
                  </div>

                  {/* Mode Selector */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'spot', label: 'Spot Buy / Sell' },
                        { id: 'long', label: 'Futures LONG' },
                        { id: 'short', label: 'Futures SHORT' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTradeMode(opt.id)}
                        className={`py-2 px-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                          tradeMode === opt.id
                            ? opt.id === 'short'
                              ? 'border-rose-500 bg-rose-500/15 text-rose-500 dark:text-rose-300'
                              : 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : sheetIsDark
                              ? 'border-white/[0.08] text-slate-300 hover:bg-white/[0.04]'
                              : 'border-slate-200 text-slate-700 hover:bg-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Longs-Only Toggle demonstrating "Short Off" */}
                  <label className={`flex items-center justify-between text-xs px-3 py-2 rounded-lg border cursor-pointer ${
                    sheetIsDark ? 'border-white/[0.08] bg-[#0D1425]' : 'border-slate-200 bg-white'
                  }`}>
                    <span>Simulate Longs-Only Spot Guard (<code className="font-mono">Short Off</code>)</span>
                    <input
                      type="checkbox"
                      checked={longsOnlyGuard}
                      onChange={(e) => setLongsOnlyGuard(e.target.checked)}
                      className="accent-sky-600"
                    />
                  </label>

                  {/* Price Geometry Ladder */}
                  {tradeMode === 'short' && longsOnlyGuard ? (
                    <div className={`rounded-lg border p-4 space-y-1.5 ${
                      sheetIsDark ? 'border-amber-500/30 bg-amber-500/10' : 'border-amber-300 bg-amber-50'
                    }`}>
                      <div className="text-xs font-mono font-bold text-amber-600 dark:text-amber-300">
                        Short Off · Longs-Only Mode Active
                      </div>
                      <p className={`text-xs leading-relaxed ${sheetIsDark ? 'text-slate-200' : 'text-slate-700'}`}>
                        Just like the 30m–30d rows in your 12-Horizon Predictions table, Qubrix suppresses Short execution triggers whenever Spot / Longs-Only protection is enabled so you only receive buy setups.
                      </p>
                    </div>
                  ) : (
                    <div className={`rounded-lg border p-3.5 space-y-2 text-xs font-mono tabular-nums ${
                      sheetIsDark ? 'border-slate-800 bg-[#0D1425]' : 'border-slate-200 bg-white'
                    }`}>
                      <div className="text-[10px] uppercase tracking-wider opacity-70 pb-1 border-b border-current/10">
                        {tradeMode === 'short'
                          ? 'SHORT Geometry: TP2 < TP1 < Entry < SL (Profits on Drop)'
                          : 'LONG / SPOT Geometry: SL < Entry < TP1 < TP2 (Profits on Rise)'}
                      </div>
                      <div className="flex items-center justify-between">
                        <span className={sheetRoseClass}>SL (Invalidation)</span>
                        <span className="font-bold">
                          ${tradeSim.sl.toLocaleString()} ({tradeMode === 'short' ? '+' : '-'}{tradeSim.slDistPct.toFixed(2)}%)
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span style={{ color: sheetAccentHex }}>Entry Reference</span>
                        <span className="font-bold">${tradeSim.entry.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className={sheetEmeraldClass}>TP 1 (1.45:1 · 50% Exit + BE)</span>
                        <span className="font-bold">${tradeSim.tp1.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className={sheetEmeraldClass}>TP 2 (2.40:1 Stretch)</span>
                        <span className="font-bold">${tradeSim.tp2.toLocaleString()}</span>
                      </div>
                      {tradeSim.liqPrice && (
                        <div className={`flex items-center justify-between pt-1.5 border-t border-current/10 text-[11px] ${
                          sheetIsDark ? 'text-amber-300' : 'text-amber-700'
                        }`}>
                          <span>Est. {simLeverage}x Liquidation</span>
                          <span>${Math.round(tradeSim.liqPrice).toLocaleString()}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Sliders for Fixed-Fractional Sizing & Heat Guard */}
                  <div className="space-y-3 text-xs">
                    <div>
                      <div className="flex justify-between font-mono tabular-nums mb-1">
                        <span>Account Equity</span>
                        <span className="font-semibold">${simEquity.toLocaleString()}</span>
                      </div>
                      <input
                        type="range"
                        min={1000}
                        max={50000}
                        step={500}
                        value={simEquity}
                        onChange={(e) => setSimEquity(Number(e.target.value))}
                        className="w-full accent-sky-600"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-mono tabular-nums mb-1">
                        <span>Risk Per Trade</span>
                        <span className="font-semibold">{simRiskPct.toFixed(1)}% (${tradeSim.riskUsd})</span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={3.5}
                        step={0.5}
                        value={simRiskPct}
                        onChange={(e) => setSimRiskPct(Number(e.target.value))}
                        className="w-full accent-sky-600"
                      />
                    </div>
                    {tradeMode !== 'spot' && (
                      <div>
                        <div className="flex justify-between font-mono tabular-nums mb-1">
                          <span>Futures Leverage</span>
                          <span className="font-semibold">{simLeverage}x</span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={20}
                          step={1}
                          value={simLeverage}
                          onChange={(e) => setSimLeverage(Number(e.target.value))}
                          className="w-full accent-sky-600"
                        />
                      </div>
                    )}
                  </div>

                  {/* Sizing & Portfolio Heat Output */}
                  <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                    <div className={`p-2.5 rounded-lg border ${sheetIsDark ? 'bg-[#0D1425] border-slate-800' : 'bg-white border-slate-200'}`}>
                      <div className="opacity-70">Position Size</div>
                      <div className="font-bold text-sm mt-0.5">${tradeSim.posNotional.toLocaleString()}</div>
                    </div>
                    <div className={`p-2.5 rounded-lg border ${sheetIsDark ? 'bg-[#0D1425] border-slate-800' : 'bg-white border-slate-200'}`}>
                      <div className="opacity-70">Margin Used</div>
                      <div className="font-bold text-sm mt-0.5">${tradeSim.marginUsed.toLocaleString()}</div>
                    </div>
                    <div className={`p-2.5 rounded-lg border ${
                      tradeSim.heatBlocked
                        ? 'border-rose-500/60 bg-rose-500/10'
                        : sheetIsDark ? 'bg-[#0D1425] border-slate-800' : 'bg-white border-slate-200'
                    }`}>
                      <div className="opacity-70">Heat / 6.0%</div>
                      <div className={`font-bold text-sm mt-0.5 ${tradeSim.heatBlocked ? sheetRoseClass : sheetEmeraldClass}`}>
                        {tradeSim.portfolioHeatPct.toFixed(1)}% {tradeSim.heatBlocked ? 'CAP!' : 'OK'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right: 4 Structured Crypto Basics Guides */}
                <div className="xl:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {QUBRIX_CRYPTO_FUNDAMENTALS.map((topic) => (
                    <article
                      key={topic.id}
                      className={`rounded-xl border p-4 space-y-2.5 flex flex-col justify-between ${
                        sheetIsDark
                          ? 'bg-[#0E1525] border-slate-800'
                          : 'bg-slate-50/70 border-slate-200'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="text-[10px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                          {topic.badge}
                        </div>
                        <h3 className="text-sm font-bold leading-snug">{topic.title}</h3>
                        <p className={`text-xs leading-relaxed ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                          {topic.plainEnglish}
                        </p>
                        <ul className={`space-y-1 text-[11px] pt-1 ${sheetIsDark ? 'text-slate-200' : 'text-slate-700'}`}>
                          {topic.mechanics.map((mech, idx) => (
                            <li key={idx} className="leading-snug flex items-start gap-1.5">
                              <span className="font-mono font-bold shrink-0" style={{ color: sheetAccentHex }}>
                                0{idx + 1}
                              </span>
                              <span>{mech}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className={`p-2.5 rounded-lg border text-[11px] space-y-1 ${
                        sheetIsDark ? 'bg-[#090E1A] border-slate-800' : 'bg-white border-slate-200'
                      }`}>
                        <div className="font-mono font-semibold" style={{ color: sheetAccentHex }}>
                          {topic.exampleMath}
                        </div>
                        <div className={sheetEmeraldClass}>Rule: {topic.riskRule}</div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>

              {/* Section 2: Alpha Platt Calibration (a=1.00 · b=0.00 · 0 Alpha samples) Interactive Lab */}
              <div className={`pt-5 border-t ${sheetDividerClass} space-y-4`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                      CHAPTER 03 · CLOSED-LOOP ML PROBABILITY CALIBRATION
                    </div>
                    <h3 className="text-lg font-bold">
                      What “Alpha Platt Calibration · a=1.00 · b=0.00 · 0 Alpha samples” Means
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPlattA(1.0);
                      setPlattB(0.0);
                      setPlattSamples(0);
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold transition-colors ${
                      sheetIsDark
                        ? 'border-white/[0.12] hover:bg-white/[0.06] text-slate-200'
                        : 'border-slate-300 hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    Reset Identity State (0 Samples · a=1.00 · b=0.00)
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  {/* Live Platt Sandbox */}
                  <div className={`lg:col-span-5 rounded-xl border p-4 space-y-3.5 ${
                    sheetIsDark ? 'bg-[#090E1A] border-slate-800' : 'bg-slate-50/90 border-slate-200'
                  }`}>
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="font-bold" style={{ color: sheetAccentHex }}>
                        Platt Formula Sandbox
                      </span>
                      <span className={plattSim.identityLocked ? 'text-amber-500 font-bold' : sheetEmeraldClass}>
                        {plattSim.identityLocked ? 'Identity Mode (<12 Samples)' : 'Calibrated Fit Active'}
                      </span>
                    </div>

                    <div className={`p-3 rounded-lg border font-mono text-xs tabular-nums space-y-2 ${
                      sheetIsDark ? 'bg-[#0D1425] border-slate-800' : 'bg-white border-slate-200'
                    }`}>
                      <div className="text-[11px] opacity-75">
                        P_cal = sigmoid(a * ln(P_bull / P_bear) + b)
                      </div>
                      <div className="flex justify-between">
                        <span>Raw Model Odds:</span>
                        <span>65.0% Bull / 35.0% Bear (logit +{plattSim.logit})</span>
                      </div>
                      <div className="flex justify-between pt-1 border-t border-current/10">
                        <span>Calibrated Output:</span>
                        <span className="font-bold" style={{ color: sheetAccentHex }}>
                          {plattSim.calBullPct}% Bull / {plattSim.calBearPct}% Bear
                        </span>
                      </div>
                      <div className="text-[11px] opacity-80">
                        Effective Weights: a = {plattSim.effectiveA.toFixed(2)} · b = {plattSim.effectiveB.toFixed(2)} · {plattSamples} Alpha samples
                      </div>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      <div>
                        <div className="flex justify-between font-mono tabular-nums mb-1">
                          <span>Graded Alpha Samples</span>
                          <span>{plattSamples} samples (min 12 unlocks fit)</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={120}
                          step={4}
                          value={plattSamples}
                          onChange={(e) => setPlattSamples(Number(e.target.value))}
                          className="w-full accent-sky-600"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between font-mono tabular-nums mb-1">
                          <span>Slope (a)</span>
                          <span>{plattA.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.6}
                          max={1.5}
                          step={0.05}
                          value={plattA}
                          onChange={(e) => setPlattA(Number(e.target.value))}
                          className="w-full accent-sky-600"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between font-mono tabular-nums mb-1">
                          <span>Bias Intercept (b)</span>
                          <span>{plattB >= 0 ? `+${plattB.toFixed(2)}` : plattB.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={-0.5}
                          max={0.5}
                          step={0.05}
                          value={plattB}
                          onChange={(e) => setPlattB(Number(e.target.value))}
                          className="w-full accent-sky-600"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 6 Cards Explaining Platt, OOB, 90% CI & Graded Log */}
                  <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {QUBRIX_PLATT_CALIBRATION_GUIDE.map((pl) => (
                      <div
                        key={pl.badge}
                        className={`rounded-xl border p-3.5 space-y-1.5 ${
                          sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50/70 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                          <span className="font-bold" style={{ color: sheetAccentHex }}>{pl.badge}</span>
                          <span className={`font-bold ${sheetEmeraldClass}`}>{pl.headlineValue}</span>
                        </div>
                        <div className="text-xs font-bold">{pl.term}</div>
                        <p className={`text-[11px] leading-relaxed ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                          {pl.meaning} {pl.deepDive}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Section 3: Interactive 8-Panel Coin Details & Predictions Complete Visual Decoder */}
              <div className={`pt-5 border-t ${sheetDividerClass} space-y-4`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                      CHAPTER 04–11 · COIN DETAILS &amp; PREDICTIONS COMPLETE DECODER
                    </div>
                    <h3 className="text-lg font-bold">
                      Every Section, Formula &amp; Metric Inside Coin Details Explained
                    </h3>
                  </div>
                  <span className={`text-xs font-mono tabular-nums ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Panel {activeAtlasSection.sectionNum} of 08
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {/* Left Selector across all 8 Coin Details Sections */}
                  <div className="lg:col-span-4 space-y-1.5">
                    {QUBRIX_COIN_DETAILS_ATLAS.map((sec) => {
                      const active = sec.id === activeAtlasSection.id;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => setSelectedAtlasId(sec.id)}
                          className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                            active
                              ? sheetIsDark
                                ? 'bg-[#121C31] border-sky-400/50 text-white'
                                : 'bg-sky-50 border-sky-500 text-slate-900'
                              : sheetIsDark
                                ? 'border-white/[0.07] text-slate-300 hover:bg-white/[0.04]'
                                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className="text-[10px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                            PANEL {sec.sectionNum}
                          </div>
                          <div className="text-xs font-semibold leading-snug mt-0.5">{sec.title}</div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Right Panel Deep Breakdown */}
                  <div
                    className={`lg:col-span-8 rounded-xl border p-4 sm:p-5 space-y-4 flex flex-col justify-between ${
                      sheetIsDark ? 'bg-[#090E1A] border-slate-800' : 'bg-slate-50/70 border-slate-200'
                    }`}
                  >
                    <div className="space-y-4">
                      <div>
                        <div className="text-[10.5px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                          PANEL {activeAtlasSection.sectionNum} · FIELD DECODER
                        </div>
                        <h4 className="text-base sm:text-lg font-bold mt-0.5">{activeAtlasSection.title}</h4>
                        <p className={`text-xs italic mt-0.5 ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          {activeAtlasSection.subtitle}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className={`p-3 rounded-lg border ${sheetIsDark ? 'bg-[#0D1425] border-slate-800' : 'bg-white border-slate-200'}`}>
                          <div className="text-[10px] font-mono font-bold uppercase mb-1" style={{ color: sheetAccentHex }}>
                            What This Panel Computes
                          </div>
                          <p className={`leading-relaxed ${sheetIsDark ? 'text-slate-200' : 'text-slate-700'}`}>
                            {activeAtlasSection.whatItDoes}
                          </p>
                        </div>
                        <div className={`p-3 rounded-lg border ${sheetIsDark ? 'bg-[#0D1425] border-slate-800' : 'bg-white border-slate-200'}`}>
                          <div className={`text-[10px] font-mono font-bold uppercase mb-1 ${sheetEmeraldClass}`}>
                            How Traders Read It Live
                          </div>
                          <p className={`leading-relaxed ${sheetIsDark ? 'text-slate-200' : 'text-slate-700'}`}>
                            {activeAtlasSection.howToReadIt}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {activeAtlasSection.terms.map((tm) => (
                          <div
                            key={tm.label}
                            className={`p-3 rounded-lg border space-y-1 ${
                              sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-white border-slate-200'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-bold">{tm.label}</span>
                              <span className="text-[10.5px] font-mono font-semibold shrink-0" style={{ color: sheetAccentHex }}>
                                {tm.sampleValue}
                              </span>
                            </div>
                            <p className={`text-[11px] leading-relaxed ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                              {tm.explanation}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className={`p-3 rounded-lg border text-xs ${
                      sheetIsDark ? 'bg-[#0D1425] border-sky-500/30' : 'bg-sky-50/70 border-sky-200'
                    }`}>
                      <span className={`font-mono font-bold mr-2 ${sheetEmeraldClass}`}>DESK PRO RULE:</span>
                      <span>{activeAtlasSection.proRule}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 4: Searchable 36-Term Field Dictionary */}
              <div className={`pt-5 border-t ${sheetDividerClass} space-y-4`}>
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                      CHAPTER 12 · COMPLETE {QUBRIX_CRYPTO_INDICATOR_DICTIONARY.length}-TERM FIELD DICTIONARY
                    </div>
                    <h3 className="text-lg font-bold">
                      Search Any Term From Coin Details, Indicators, SMC, CVD &amp; Risk Guard
                    </h3>
                  </div>

                  <div className="relative w-full md:w-72">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={dictQuery}
                      onChange={(e) => setDictQuery(e.target.value)}
                      placeholder="Search Platt, CHoCH, HMA, CVD, Heat..."
                      className={`w-full pl-8 pr-3 py-2 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/40 ${
                        sheetIsDark
                          ? 'bg-[#090E1A] border-slate-700 text-slate-100 placeholder:text-slate-500'
                          : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400'
                      }`}
                    />
                  </div>
                </div>

                {/* Category Filter Tabs */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      'All',
                      'Crypto 101',
                      'Platt & ML',
                      'Signal & MTF',
                      'Indicators',
                      'SMC & VPVR',
                      'Derivatives & Flow',
                      'Risk & Sizing',
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setDictCategory(cat)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                        dictCategory === cat
                          ? 'bg-sky-600 border-sky-600 text-white'
                          : sheetIsDark
                            ? 'border-white/[0.08] text-slate-300 hover:bg-white/[0.05]'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {filteredDictionary.map((entry) => (
                    <div
                      key={entry.term}
                      className={`rounded-xl border p-3.5 space-y-1.5 ${
                        sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50/70 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                        <span className={sheetEmeraldClass}>{entry.category.toUpperCase()}</span>
                        <span className="font-semibold truncate" style={{ color: sheetAccentHex }}>
                          {entry.sampleValue}
                        </span>
                      </div>
                      <div className="text-xs font-bold">{entry.term}</div>
                      <p className={`text-[11px] leading-relaxed ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {entry.meaning}
                      </p>
                      <div className={`text-[10.5px] pt-1 border-t ${sheetDividerClass} ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        Use: {entry.howTradersUseIt}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB 1: PLATFORM ATLAS & SHOWCASE ==================== */}
      {currentTab === 'showcase' && (
        <div className="space-y-6">
          {/* Live Telemetry Folio Strip */}
          <section className="rounded-xl qb-panel grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-white/[0.07] overflow-hidden">
            <div className="p-4">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Crypto Screener
              </div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                {m.trackedCryptoCount || 150}+
              </div>
              <div className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                {m.bullishBreadthPct}% Green 24H
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Alpha Zone Live
              </div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                {m.alphaTotalCount || 280}
              </div>
              <div className="mt-1 text-[11px] text-sky-600 dark:text-sky-400 font-mono tabular-nums">
                BN {m.binanceAlphaCount} / Bybit {m.bybitAlphaCount}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                US Equities Desk
              </div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                {m.trackedStockCount || 28}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Stocks, ETFs & Macro
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                BTC Live Feed
              </div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                {m.btcPrice ? formatPrice(m.btcPrice) : 'Live WS'}
              </div>
              <div
                className={`mt-1 text-[11px] font-mono tabular-nums ${
                  (m.btcChange24hPct ?? 0) >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {m.btcChange24hPct !== null ? formatPct(m.btcChange24hPct) : 'Streaming'}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Paper Trades Logged
              </div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                {m.paperTradesCount}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Zero-risk simulation ledger
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                24H Crypto Turnover
              </div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                {m.totalVolume24hUsd ? formatCompactUsd(m.totalVolume24hUsd) : 'Live'}
              </div>
              <div className="mt-1 text-[11px] text-amber-600 dark:text-amber-300 font-mono tabular-nums">
                F&G {m.fearGreedValue ?? 50} ({m.fearGreedLabel})
              </div>
            </div>
          </section>

          {/* Interactive Screen Atlas & Bookmark Folio */}
          <section className="rounded-xl qb-panel overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  Illustrated Screen Atlas · Live Website Previews
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Real-time snapshots bound directly to Qubrix market feeds and embedded cleanly inside exported Pocketbook PDFs
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab(currentGalleryMeta.routeTab)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
              >
                <span>Open Live Screen</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/[0.07] p-3 space-y-1 bg-slate-50/70 dark:bg-white/[0.015]">
                <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Folio Tabs
                </div>
                {SCREEN_GALLERY_TABS.map((t, idx) => {
                  const active = selectedScreenKind === t.kind;
                  return (
                    <button
                      key={t.kind}
                      type="button"
                      onClick={() => setSelectedScreenKind(t.kind)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg text-xs font-medium transition-colors flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Monitor className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{t.label}</span>
                      </span>
                      <span
                        className={`text-[10px] font-mono ${
                          active ? 'text-sky-100' : 'text-slate-400'
                        }`}
                      >
                        0{idx + 1}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="lg:col-span-9 p-5">
                {activeScreenUrl ? (
                  <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-white/[0.1] shadow-sm">
                    <img
                      src={activeScreenUrl}
                      alt={`Live UI Screen Preview: ${currentGalleryMeta.label}`}
                      className="w-full h-auto block"
                    />
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          {/* 3-Stage Showcase & Architecture Plan */}
          <section className="rounded-xl qb-panel p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                  Presentation & Expansion Plan (What Qubrix Actually Delivers)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Three-stage executive plan for client demos, investor briefings, and desk onboarding
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDownloadPdf('pitch')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-500/30 bg-sky-50 dark:bg-sky-500/10 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/20 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Download Pitch Plan (PDF)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {blueprint.showcasePlans.map((stage, idx) => (
                <article
                  key={stage.phase}
                  className="rounded-xl border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col justify-between gap-4 bg-slate-50/50 dark:bg-white/[0.015]"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-bold text-sky-700 dark:text-sky-300">
                        VOL. 0{idx + 1} · {stage.phase}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                        {stage.horizon}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      {stage.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {stage.summary}
                    </p>
                  </div>
                  <ul className="space-y-1.5 pt-3 border-t border-slate-200 dark:border-white/[0.07] text-xs text-slate-700 dark:text-slate-200">
                    {stage.deliverables.map((d) => (
                      <li key={d} className="leading-snug">
                        · {d}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>

            {/* Commercial Tiers Table */}
            <div className="pt-2">
              <div className="flex items-center gap-2 mb-3">
                <Layers className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Subscription Tiers & Commercial Structure
                </h3>
              </div>
              <div className="overflow-x-auto border border-slate-200 dark:border-white/[0.08] rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.02] text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                      <th className="py-2.5 px-4">Tier</th>
                      <th className="py-2.5 px-4">Price</th>
                      <th className="py-2.5 px-4 text-right">Daily AI Limit</th>
                      <th className="py-2.5 px-4">Target Audience & Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                    {blueprint.packagesSummary.map((pkg) => (
                      <tr key={pkg.slug}>
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                          {pkg.name}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-300">
                          {pkg.priceLabel}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {pkg.dailyAiLimit}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          {pkg.targetAudience} — {pkg.tagline}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB 2: OPEN FIELD MANUAL SPREAD & TOUR ==================== */}
      {currentTab === 'howto' && (
        <div className="space-y-6">
          {/* Quick-Start 5-Step Workflow Ribbon */}
          <section className="rounded-xl qb-panel p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  5-Step Daily Quick-Start Workflow
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Jump directly into any live module or launch the Interactive Guided Tour spotlight across the app
                </p>
              </div>
              <button
                type="button"
                onClick={onStartTour}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Launch Interactive Website Tour</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              {blueprint.quickStartSteps.map((s) => (
                <div
                  key={s.step}
                  className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3.5 flex flex-col justify-between gap-2.5 bg-slate-50/50 dark:bg-white/[0.015]"
                >
                  <div className="space-y-1">
                    <div className="text-xs font-mono font-bold text-sky-600 dark:text-sky-400">
                      Step {s.step}
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {s.title}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      {s.detail}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab(s.targetTab)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline self-start"
                  >
                    <span>Open Desk</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Open Two-Page Field Manual Spread with Stitched Book Gutter (respects Dark / Light Book Mood) */}
          <section
            className={`rounded-2xl border-2 overflow-hidden shadow-lg relative transition-colors ${
              sheetIsDark
                ? 'qb-book-dark border-slate-700/80 bg-[#0B111E] text-slate-100'
                : 'border-slate-300/90 bg-white text-slate-900'
            }`}
          >
            {/* Subtle Hardcover Outer Rim Strip */}
            <div
              className="h-1.5 w-full"
              style={{ background: jacket.spineCss }}
            />
            <div className="grid grid-cols-1 lg:grid-cols-12 relative">
              {/* Left Verso Page: Bound Table of Contents & Book Edition Colophon */}
              <aside
                className={`lg:col-span-4 border-b lg:border-b-0 lg:border-r p-5 space-y-3 relative ${
                  sheetIsDark
                    ? 'border-white/[0.08] bg-[#090F1C]'
                    : 'border-slate-200 bg-slate-50/85'
                }`}
              >
                {/* Center Spine Fold Shadow on Desktop */}
                <div
                  aria-hidden="true"
                  className={`hidden lg:block pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l to-transparent ${
                    sheetIsDark ? 'from-black/55' : 'from-slate-900/[0.08]'
                  }`}
                />
                <div
                  className={`relative flex items-center justify-between px-1 pb-2.5 border-b ${
                    sheetIsDark ? 'border-white/[0.08]' : 'border-slate-200'
                  }`}
                >
                  <div>
                    <span
                      className="text-[10px] font-mono uppercase tracking-[0.16em] block"
                      style={{ color: sheetAccentHex }}
                    >
                      Verso · Index
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        sheetIsDark ? 'text-slate-100' : 'text-slate-900'
                      }`}
                    >
                      Field Manual Table of Contents
                    </span>
                  </div>
                  <span
                    className={`text-[11px] font-mono tabular-nums ${
                      sheetIsDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {selectedChapterIndex + 1} / {QUBRIX_MANUAL_CHAPTERS.length}
                  </span>
                </div>

                <div className="relative space-y-1.5">
                  {QUBRIX_MANUAL_CHAPTERS.map((ch) => {
                    const active = ch.id === selectedChapter.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setSelectedChapterId(ch.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
                          active
                            ? sheetIsDark
                              ? 'bg-[#121C31] border border-sky-400/40 text-slate-50 shadow-xs'
                              : 'bg-white border border-sky-400/60 text-slate-900 shadow-xs'
                            : sheetIsDark
                              ? 'hover:bg-white/[0.05] text-slate-300 border border-transparent'
                              : 'hover:bg-white/80 text-slate-700 border border-transparent'
                        }`}
                      >
                        <div
                          className={`flex items-center justify-between text-[11px] ${
                            sheetIsDark ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          <span className="font-mono font-semibold" style={{ color: sheetAccentHex }}>
                            Folio {ch.chapterNum}
                          </span>
                          <span className="truncate pl-2">{ch.menuGroup}</span>
                        </div>
                        <div className="text-xs font-semibold mt-0.5 leading-snug">{ch.title}</div>
                      </button>
                    );
                  })}
                </div>

                <div
                  className={`pt-3 border-t flex items-center justify-between text-[10px] font-mono ${
                    sheetIsDark
                      ? 'border-white/[0.08] text-slate-400'
                      : 'border-slate-200 text-slate-500'
                  }`}
                >
                  <span>{jacket.name}</span>
                  <span>{blueprint.versionTag}</span>
                </div>
              </aside>

              {/* Right Folio Page: Open Chapter Sheet */}
              <div className="lg:col-span-8 p-5 sm:p-7 space-y-5 flex flex-col justify-between">
                <div className="space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-mono font-semibold" style={{ color: sheetAccentHex }}>
                        FOLIO CHAPTER {selectedChapter.chapterNum} · {selectedChapter.menuGroup.toUpperCase()}
                      </div>
                      <h2 className={`text-xl font-bold ${sheetIsDark ? 'text-slate-50' : 'text-slate-900'}`}>
                        {selectedChapter.title}
                      </h2>
                      <p
                        className={`text-xs leading-relaxed max-w-2xl ${
                          sheetIsDark ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        {selectedChapter.whatItIs}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateTab(selectedChapter.tabTarget)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      <span>Go To Module</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {chapterScreenUrl && (
                    <div className="space-y-1.5">
                      <div
                        className={`rounded-lg overflow-hidden border ${
                          sheetIsDark ? 'border-white/[0.1]' : 'border-slate-200'
                        }`}
                      >
                        <img
                          src={chapterScreenUrl}
                          alt={selectedChapter.screenCaption}
                          className="w-full h-auto block"
                        />
                      </div>
                      <div
                        className={`text-[11px] italic ${
                          sheetIsDark ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        {selectedChapter.screenCaption}
                      </div>
                    </div>
                  )}

                  <div
                    className={`grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t ${
                      sheetIsDark ? 'border-white/[0.08]' : 'border-slate-200'
                    }`}
                  >
                    <div
                      className={`rounded-lg border p-4 space-y-2.5 ${
                        sheetIsDark
                          ? 'border-white/[0.08] bg-white/[0.02]'
                          : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <h3
                        className="text-xs font-semibold uppercase tracking-wider"
                        style={{ color: sheetAccentHex }}
                      >
                        How To Use This Desk
                      </h3>
                      <ol
                        className={`space-y-2 text-xs ${
                          sheetIsDark ? 'text-slate-200' : 'text-slate-700'
                        }`}
                      >
                        {selectedChapter.howToUseSteps.map((st, idx) => (
                          <li key={idx} className="leading-relaxed">
                            <span
                              className="font-mono font-semibold mr-1.5"
                              style={{ color: sheetAccentHex }}
                            >
                              {idx + 1}.
                            </span>
                            {st}
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div
                      className={`rounded-lg border p-4 space-y-2.5 ${
                        sheetIsDark
                          ? 'border-white/[0.08] bg-white/[0.02]'
                          : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <h3
                        className={`text-xs font-semibold uppercase tracking-wider ${
                          sheetIsDark ? 'text-emerald-400' : 'text-emerald-700'
                        }`}
                      >
                        Already Built Capabilities
                      </h3>
                      <ul
                        className={`space-y-2 text-xs ${
                          sheetIsDark ? 'text-slate-200' : 'text-slate-700'
                        }`}
                      >
                        {selectedChapter.keyCapabilities.map((cap, idx) => (
                          <li key={idx} className="leading-relaxed">
                            · {cap}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {(selectedChapter.bestFor || selectedChapter.dataSources || selectedChapter.proTip) && (
                    <div
                      className={`grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-2 border-t ${
                        sheetIsDark ? 'border-white/[0.08]' : 'border-slate-200'
                      }`}
                    >
                      <div
                        className={`rounded-lg border p-3 ${
                          sheetIsDark
                            ? 'border-white/[0.08] bg-white/[0.02]'
                            : 'border-slate-200 bg-slate-50/70'
                        }`}
                      >
                        <div
                          className="text-[10px] font-mono uppercase mb-1"
                          style={{ color: sheetAccentHex }}
                        >
                          Best For
                        </div>
                        <div className={`leading-relaxed ${sheetIsDark ? 'text-slate-200' : 'text-slate-700'}`}>
                          {selectedChapter.bestFor}
                        </div>
                      </div>
                      <div
                        className={`rounded-lg border p-3 ${
                          sheetIsDark
                            ? 'border-white/[0.08] bg-white/[0.02]'
                            : 'border-slate-200 bg-slate-50/70'
                        }`}
                      >
                        <div
                          className={`text-[10px] font-mono uppercase mb-1 ${
                            sheetIsDark ? 'text-emerald-400' : 'text-emerald-700'
                          }`}
                        >
                          Live Data Sources & Route
                        </div>
                        <div className={`leading-relaxed ${sheetIsDark ? 'text-slate-200' : 'text-slate-700'}`}>
                          {selectedChapter.dataSources}
                        </div>
                        {selectedChapter.routePath && (
                          <div className={`text-[10px] font-mono mt-1 ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {selectedChapter.routePath}
                          </div>
                        )}
                      </div>
                      <div
                        className={`rounded-lg border p-3 ${
                          sheetIsDark
                            ? 'border-white/[0.08] bg-white/[0.02]'
                            : 'border-slate-200 bg-slate-50/70'
                        }`}
                      >
                        <div
                          className={`text-[10px] font-mono uppercase mb-1 ${
                            sheetIsDark ? 'text-amber-400' : 'text-amber-700'
                          }`}
                        >
                          Desk Pro Tip
                        </div>
                        <div className={`leading-relaxed ${sheetIsDark ? 'text-slate-200' : 'text-slate-700'}`}>
                          {selectedChapter.proTip}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Page Turn Footer Navigation */}
                <div
                  className={`pt-4 border-t flex items-center justify-between text-xs ${
                    sheetIsDark ? 'border-white/[0.08]' : 'border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      const prevIdx =
                        (selectedChapterIndex - 1 + QUBRIX_MANUAL_CHAPTERS.length) %
                        QUBRIX_MANUAL_CHAPTERS.length;
                      setSelectedChapterId(QUBRIX_MANUAL_CHAPTERS[prevIdx].id);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-medium ${
                      sheetIsDark
                        ? 'border-white/[0.14] text-slate-200 hover:bg-white/[0.05]'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Previous Chapter</span>
                  </button>

                  <span
                    className={`font-mono tabular-nums ${
                      sheetIsDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    Folio {selectedChapter.chapterNum} of {String(QUBRIX_MANUAL_CHAPTERS.length).padStart(2, '0')}
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx = (selectedChapterIndex + 1) % QUBRIX_MANUAL_CHAPTERS.length;
                      setSelectedChapterId(QUBRIX_MANUAL_CHAPTERS[nextIdx].id);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-medium ${
                      sheetIsDark
                        ? 'border-white/[0.14] text-slate-200 hover:bg-white/[0.05]'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>Next Chapter</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB 3: BOOK & SECURITY WATERMARK PDF STUDIO ==================== */}
      {currentTab === 'pdf_studio' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Studio Controls */}
          <section className="lg:col-span-5 rounded-xl qb-panel p-5 space-y-5">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Book Binding & Security Watermark Studio
              </h2>
            </div>

            {/* Edition Preset */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Document Edition Preset
              </label>
              <div className="space-y-2">
                {(
                  [
                    {
                      id: 'full',
                      title: 'Complete Platform Blueprint (32 Pages)',
                      desc: 'All 20 chapters, Day-0 Basics & Customer Portal, 8-Group Nav Atlas, Quant/SMC/ML, Multi-Source Price Verification, Payments, Website Tech Stack & Glossary',
                    },
                    {
                      id: 'academy',
                      title: 'Crypto 101, Platt ML & Coin Details Manual (12 Pages)',
                      desc: 'Dedicated trader encyclopedia: What Crypto is, Buy/Sell, Long/Short, Leverage & Heat Guard, Alpha Platt (a=1.00, b=0.00, 0 samples), all 8 Coin Details panels & 36-term Dictionary',
                    },
                    {
                      id: 'pitch',
                      title: 'Client & Stakeholder Pitch Plan (32 Pages)',
                      desc: 'Executive showcase presenting live feeds, Alpha & Equities separation, multi-chain/manual checkout, roadmap & commercial plans',
                    },
                    {
                      id: 'trader',
                      title: 'Trader Field Manual (31 Pages)',
                      desc: 'Hands-on desk guide for Basics, Crypto, Coin Details, Alpha Predictor, Long Radar, Accuracy, Equities, Paper, Bot & Switchboard',
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setPreset(opt.id);
                      if (opt.id === 'academy') setSpreadPage('academy_basics');
                    }}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      preset === opt.id
                        ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-500/10'
                        : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {opt.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {opt.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

              {/* Visual Page Style, Collector Hardcover Jacket & Prepared For */}
            <div className="space-y-3.5">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Book Mood (Visual Page Style)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBookMood('editorial_light')}
                    className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
                      pdfTheme === 'editorial_light'
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>Light Book (Print)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookMood('terminal_dark')}
                    className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
                      pdfTheme === 'terminal_dark'
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400 shrink-0" />
                    <span>Dark Book (Terminal)</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Collector Hardcover Binding Jacket
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {POCKETBOOK_JACKET_THEMES.map((jt) => {
                    const active = jt.id === jacketStyle;
                    return (
                      <button
                        key={jt.id}
                        type="button"
                        onClick={() => setJacketStyle(jt.id)}
                        className={`text-left px-2.5 py-2 rounded-lg border transition-colors flex items-center gap-2 ${
                          active
                            ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-500/10 text-slate-900 dark:text-slate-100'
                            : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/40"
                          style={{ backgroundColor: jt.swatchHex }}
                        />
                        <span className="min-w-0">
                          <span className="block text-[11px] font-semibold truncate">{jt.name}</span>
                          <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {jt.subtitle}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="pocketbook-recipient"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Custom Edition Label (Optional)
                </label>
                <input
                  id="pocketbook-recipient"
                  type="text"
                  value={preparedFor}
                  onChange={(e) => setPreparedFor(e.target.value)}
                  placeholder="Executive & Partner Edition"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-[#0D1322] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
              </div>
            </div>

            {/* Security Watermark Studio */}
            <div className="pt-4 border-t border-slate-200 dark:border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Security Watermark Stamp
                  </span>
                </div>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {watermark.preset === 'none'
                    ? 'Off'
                    : `${Math.round(getWatermarkOpacity(watermark.density) * 100)}% Opacity`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {WATERMARK_PRESETS.map((wp) => {
                  const active = watermark.preset === wp.id;
                  return (
                    <button
                      key={wp.id}
                      type="button"
                      onClick={() => setWatermark((prev) => ({ ...prev, preset: wp.id }))}
                      className={`text-left px-2.5 py-2 rounded-lg border text-[11px] transition-colors ${
                        active
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-200 font-semibold'
                          : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                      }`}
                      title={wp.desc}
                    >
                      {wp.label}
                    </button>
                  );
                })}
              </div>

              {watermark.preset === 'custom' && (
                <div className="space-y-1">
                  <label
                    htmlFor="pocketbook-custom-watermark"
                    className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                  >
                    Custom Watermark Text (use <code className="font-mono">[CLIENT NAME]</code>)
                  </label>
                  <input
                    id="pocketbook-custom-watermark"
                    type="text"
                    maxLength={96}
                    value={watermark.customText}
                    onChange={(e) =>
                      setWatermark((prev) => ({ ...prev, customText: e.target.value }))
                    }
                    placeholder="QUBRIX EDITION — [CLIENT NAME]"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-[#0D1322] text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                </div>
              )}

              {watermark.preset !== 'none' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Stamp Density
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'subtle', label: '6%' },
                            { id: 'standard', label: '10%' },
                            { id: 'bold', label: '16%' },
                          ] as Array<{ id: WatermarkDensity; label: string }>
                        ).map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() =>
                              setWatermark((prev) => ({ ...prev, density: d.id }))
                            }
                            className={`py-1.5 rounded-md border text-[11px] font-mono font-semibold ${
                              watermark.density === d.id
                                ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Page Placement
                      </span>
                      <select
                        value={watermark.placement}
                        onChange={(e) =>
                          setWatermark((prev) => ({
                            ...prev,
                            placement: e.target.value as WatermarkPlacement,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-[#0D1322] text-[11px] text-slate-800 dark:text-slate-100"
                      >
                        <option value="diagonal_and_footer">Diagonal + Footer Seal</option>
                        <option value="diagonal">Diagonal Center Only</option>
                        <option value="tiled">Tiled 2×3 Grid</option>
                      </select>
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.025] px-3 py-2">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Active Watermark Stamp Preview
                    </div>
                    <div className="mt-0.5 text-[11px] font-mono font-semibold text-slate-800 dark:text-slate-200 break-words">
                      {resolvedWatermarkText}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Section Inclusions */}
            <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-white/[0.08]">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Dynamic Sections
              </div>
              <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <span>Embed Live Website UI Screenshots</span>
                <input
                  type="checkbox"
                  checked={includeScreenshots}
                  onChange={(e) => setIncludeScreenshots(e.target.checked)}
                  className="accent-sky-600"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <span>Include 3-Stage Architecture & Roadmap Plan</span>
                <input
                  type="checkbox"
                  checked={includeShowcasePlan}
                  onChange={(e) => setIncludeShowcasePlan(e.target.checked)}
                  className="accent-sky-600"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <span>Include Packages & Pricing Table</span>
                <input
                  type="checkbox"
                  checked={includePackagesMatrix}
                  onChange={(e) => setIncludePackagesMatrix(e.target.checked)}
                  className="accent-sky-600"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => handleDownloadPdf()}
              disabled={exporting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              <span>
                {exporting
                  ? 'Rendering High-DPI UI Screenshots & Watermarks...'
                  : `Download Qubrix Pocketbook (${estimatedPages} Pages PDF)`}
              </span>
            </button>
          </section>

          {/* Right Open-Book Spread Preview */}
          <section className="lg:col-span-7 rounded-xl qb-panel p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Interactive Open-Book Spread & Watermark Proof
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Flip pages below across all {estimatedPages} PDF pages: Personas, 8-Group Nav Atlas, Day-0 Basics, {blueprint.chapters.length} Chapters, Tech Stack &amp; Glossary
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={goPrevSpread}
                  aria-label="Previous spread page"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-white/[0.05] text-slate-600 dark:text-slate-300"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 px-1.5">
                  Spread {currentSpreadPos + 1}/{spreadSequence.length}
                </span>
                <button
                  type="button"
                  onClick={goNextSpread}
                  aria-label="Next spread page"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-white/[0.05] text-slate-600 dark:text-slate-300"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Spread Flipper Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'cover', label: 'P1 · Cover & TOC I' },
                  { id: 'directory', label: 'P2–3 · Personas & Nav Atlas' },
                  { id: 'basics', label: 'P4 · Day-0 Basics' },
                  { id: 'quickstart', label: 'P4 · 5-Step Rhythm' },
                  { id: 'live_atlas', label: 'P5 · Live Telemetry' },
                  { id: 'chapter', label: `P6–25 · Chapters (${blueprint.chapters.length})` },
                  { id: 'methodology', label: 'P26–28 · Quant, SMC & API' },
                  { id: 'website_arch', label: 'P29–30 · Payments & Web Stack' },
                  { id: 'academy_basics', label: 'Academy · Crypto & Long/Short' },
                  { id: 'academy_coin_ml', label: 'Academy · Platt & Coin Details' },
                  ...(includeShowcasePlan || includePackagesMatrix
                    ? [{ id: 'roadmap', label: 'P31 · Plan & Tiers' } as const]
                    : []),
                  { id: 'glossary', label: `P${estimatedPages} · Glossary` },
                ] as const
              ).map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => setSpreadPage(sp.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    spreadPage === sp.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>

            {/* Tactile Twin-Page Open-Book Mockup (Verso Colophon + Spine Crease + Recto Sheet) */}
            <div
              className={`rounded-2xl border-2 overflow-hidden shadow-xl relative flex flex-col xl:flex-row transition-colors ${
                sheetIsDark
                  ? 'qb-book-dark bg-[#070B13] border-slate-700/90 text-slate-100'
                  : 'bg-white border-slate-300 text-slate-900'
              }`}
            >
              {/* Bound Book Left Jacket Edge */}
              <div
                className="h-2 xl:h-auto xl:w-3.5 shrink-0"
                style={{ background: jacket.spineCss }}
              />

              {/* Left Verso Page: Bound Colophon, Directory & Watermark Certificate */}
              <div
                className={`xl:w-52 shrink-0 p-4 border-b xl:border-b-0 xl:border-r flex flex-col justify-between gap-4 relative ${
                  sheetIsDark
                    ? 'bg-[#090E1A] border-slate-800/90'
                    : 'bg-slate-50/90 border-slate-200'
                }`}
              >
                <div
                  aria-hidden="true"
                  className={`hidden xl:block pointer-events-none absolute inset-y-0 right-0 w-5 bg-gradient-to-l to-transparent ${
                    sheetIsDark ? 'from-black/55' : 'from-slate-900/[0.08]'
                  }`}
                />
                <div className="relative space-y-3">
                  <div>
                    <div
                      className="text-[9.5px] font-mono font-bold uppercase tracking-[0.16em]"
                      style={{ color: sheetAccentHex }}
                    >
                      Verso · Colophon
                    </div>
                    <div className="text-xs font-bold mt-0.5 leading-snug">
                      {jacket.name}
                    </div>
                    <div className="text-[10px] opacity-70">{jacket.subtitle}</div>
                  </div>

                  <div
                    className={`p-2.5 rounded-lg border text-[10px] space-y-1 font-mono ${
                      sheetIsDark
                        ? 'bg-[#0D1525] border-slate-800'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="opacity-65 uppercase">Edition</div>
                    <div className="font-semibold truncate">
                      {blueprint.preparedFor || blueprint.versionTag}
                    </div>
                    <div className="opacity-65 uppercase pt-1">Mood &amp; Seal</div>
                    <div className="font-semibold truncate" style={{ color: sheetAccentHex }}>
                      {sheetIsDark ? 'DARK' : 'LIGHT'} ·{' '}
                      {watermark.preset === 'none' ? 'Clean' : watermark.preset.toUpperCase()}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[10px] font-mono uppercase opacity-65">Spread Index</div>
                    {spreadSequence.map((spId, idx) => {
                      const activeSpread = spreadPage === spId;
                      return (
                        <button
                          key={spId}
                          type="button"
                          onClick={() => setSpreadPage(spId)}
                          style={
                            activeSpread
                              ? {
                                  backgroundColor: sheetIsDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
                                  color: sheetAccentHex,
                                }
                              : undefined
                          }
                          className={`w-full text-left px-2 py-1 rounded text-[10.5px] transition-colors flex items-center justify-between ${
                            activeSpread
                              ? 'font-semibold'
                              : sheetIsDark
                                ? 'text-slate-400 hover:text-slate-200'
                                : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <span className="truncate">
                            {spId === 'cover'
                              ? 'Cover & TOC I'
                              : spId === 'directory'
                                ? 'Personas & Nav Atlas'
                                : spId === 'basics'
                                  ? 'Day-0 Basics & Portal'
                                  : spId === 'quickstart'
                                    ? '5-Step Quick Start'
                                    : spId === 'live_atlas'
                                      ? 'Live Telemetry Atlas'
                                      : spId === 'chapter'
                                        ? `Ch ${studioChapter?.chapterNum || '01'} Spread`
                                        : spId === 'methodology'
                                          ? 'Quant, SMC & API'
                                          : spId === 'website_arch'
                                            ? 'Payments & Web Arch'
                                            : spId === 'academy_basics'
                                              ? 'Crypto 101 & Long/Short'
                                              : spId === 'academy_coin_ml'
                                                ? 'Platt ML & Coin Details'
                                                : spId === 'glossary'
                                                  ? 'Glossary & Colophon'
                                                  : 'Plan & Tiers'}
                          </span>
                          <span className="font-mono text-[9.5px]">{String(idx + 1).padStart(2, '0')}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div
                  className={`relative text-[9.5px] font-mono pt-2 border-t flex items-center justify-between ${sheetDividerClass} ${
                    sheetIsDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  <span>Zorted Press</span>
                  <span>{blueprint.versionTag}</span>
                </div>
              </div>

              {/* Inner Right Recto Sheet */}
              <div className="flex-1 p-5 sm:p-6 relative overflow-hidden space-y-5 min-h-[460px] flex flex-col justify-between">
                {/* Simulated PDF Page Security Watermark Layer inside Book Preview Sheet */}
                {resolvedWatermarkText && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-10"
                    style={{
                      opacity: Math.max(0.07, getWatermarkOpacity(watermark.density) * 1.15),
                    }}
                  >
                    {watermark.placement === 'tiled' ? (
                      <div className="grid grid-cols-2 gap-12 -rotate-[28deg] scale-110">
                        {Array.from({ length: 6 }).map((_, idx) => (
                          <div
                            key={idx}
                            className="font-mono font-bold text-[11px] tracking-widest uppercase text-center whitespace-nowrap"
                          >
                            {resolvedWatermarkText}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="-rotate-[28deg] text-center space-y-1 px-6">
                        <div className="font-mono font-bold text-base sm:text-xl tracking-[0.14em] uppercase">
                          {resolvedWatermarkText}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Sheet Running Header */}
                <div className="relative z-20 space-y-4">
                  <div className={`flex items-center justify-between border-b ${sheetDividerClass} pb-2.5 text-[11px]`}>
                    <span className="font-bold tracking-wider" style={{ color: sheetAccentHex }}>
                      QUBRIX POCKETBOOK
                    </span>
                    <span className={`font-mono uppercase ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {spreadPage === 'cover'
                        ? 'COVER FOLIO'
                        : spreadPage === 'directory'
                          ? 'NAV ATLAS'
                          : spreadPage === 'basics'
                            ? 'DAY-0 BASICS'
                            : spreadPage === 'quickstart'
                              ? 'QUICK START'
                              : spreadPage === 'live_atlas'
                                ? 'LIVE ATLAS'
                                : spreadPage === 'chapter' && studioChapter
                                  ? `CH ${studioChapter.chapterNum}`
                                  : spreadPage === 'methodology'
                                    ? 'QUANT, SMC & API'
                                    : spreadPage === 'website_arch'
                                      ? 'WEB ARCHITECTURE'
                                      : spreadPage === 'academy_basics'
                                        ? 'CRYPTO 101 · LONG/SHORT'
                                        : spreadPage === 'academy_coin_ml'
                                          ? 'PLATT ML · COIN DETAILS'
                                          : spreadPage === 'glossary'
                                            ? 'GLOSSARY'
                                            : 'ROADMAP'}
                    </span>
                  </div>

                  {/* Page Body Depending on Selected Spread */}
                  {spreadPage === 'cover' && (
                    <div className="space-y-4">
                      <div
                        className="qb-book-spine rounded-lg text-slate-100 p-4 border border-white/15 space-y-1.5"
                        style={{ background: jacket.spineCss }}
                      >
                        <div className={`text-[10px] font-semibold tracking-widest ${jacket.foilBadgeTextClass}`}>
                          QUBRIX BY ZORTED LABS · {jacket.name.toUpperCase()}
                        </div>
                        <div className="text-xl font-bold !text-white">Qubrix Pocketbook</div>
                        <div className="text-xs text-slate-300">
                          {blueprint.preparedFor ? (
                            <>
                              <span className="font-semibold">{blueprint.preparedFor}</span> ·{' '}
                            </>
                          ) : null}
                          {blueprint.versionTag} · Zorted Press
                        </div>
                        {resolvedWatermarkText && (
                          <div className="text-[10px] font-mono pt-1" style={{ color: jacket.darkAccentHex }}>
                            SECURITY MARK: {resolvedWatermarkText}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-[11px]">
                        <div
                          className={`p-2.5 rounded-md border ${
                            sheetIsDark
                              ? 'bg-[#0E1525] border-slate-800'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className={sheetIsDark ? 'text-slate-400' : 'text-slate-500'}>CRYPTO</div>
                          <div className="font-mono font-bold text-sm" style={{ color: sheetAccentHex }}>
                            {m.trackedCryptoCount || 150}+ Pairs
                          </div>
                        </div>
                        <div
                          className={`p-2.5 rounded-md border ${
                            sheetIsDark
                              ? 'bg-[#0E1525] border-slate-800'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className={sheetIsDark ? 'text-slate-400' : 'text-slate-500'}>ALPHA ZONE</div>
                          <div className="font-mono font-bold text-sm" style={{ color: sheetAccentHex }}>
                            {m.alphaTotalCount || 280} Tokens
                          </div>
                        </div>
                        <div
                          className={`p-2.5 rounded-md border ${
                            sheetIsDark
                              ? 'bg-[#0E1525] border-slate-800'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className={sheetIsDark ? 'text-slate-400' : 'text-slate-500'}>MODULES</div>
                          <div className={`font-mono font-bold text-sm ${sheetEmeraldClass}`}>
                            {m.featureCount} Active
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold">Included Chapters ({blueprint.chapters.length})</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                          {blueprint.chapters.map((ch) => (
                            <div
                              key={ch.id}
                              className={`px-2.5 py-1.5 rounded border ${
                                sheetIsDark
                                  ? 'bg-[#0E1525] border-slate-800'
                                  : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                              <span className="font-mono mr-1.5" style={{ color: sheetAccentHex }}>
                                {ch.chapterNum}
                              </span>
                              <span className="font-medium">{ch.title}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {spreadPage === 'quickstart' && (
                    <div className="space-y-3">
                      <div>
                        <div className="text-[10px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                          00 · DAILY OPERATING RHYTHM
                        </div>
                        <div className="text-base font-bold">How To Use Qubrix in 5 Clear Steps</div>
                        <div className={`text-xs italic ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                          Daily workflow from macro market scanning to audited paper/webhook execution
                        </div>
                      </div>

                      <div
                        className={`grid grid-cols-5 gap-1.5 p-2.5 rounded-lg border text-center ${
                          sheetIsDark
                            ? 'bg-[#0E1525] border-slate-800'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        {['Regime', 'Explore', 'Predict', 'Automate', 'Customize'].map((lbl, idx) => (
                          <div key={lbl} className="space-y-1">
                            <div
                              className={`w-6 h-6 mx-auto rounded-full text-[10px] font-mono font-bold text-white flex items-center justify-center ${
                                idx === 4 ? 'bg-emerald-600' : ''
                              }`}
                              style={idx === 4 ? undefined : { backgroundColor: sheetBadgeBgHex }}
                            >
                              0{idx + 1}
                            </div>
                            <div className="text-[10px] font-semibold truncate">{lbl}</div>
                          </div>
                        ))}
                      </div>

                      <div className="space-y-2">
                        {blueprint.quickStartSteps.map((s, idx) => (
                          <div
                            key={s.step}
                            className={`p-2.5 rounded-md border text-xs flex items-start gap-2.5 ${
                              sheetIsDark
                                ? 'bg-[#0E1525] border-slate-800'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <span
                              className={`w-6 h-6 rounded shrink-0 font-mono font-bold text-[10px] text-white flex items-center justify-center mt-0.5 ${
                                idx === blueprint.quickStartSteps.length - 1 ? 'bg-emerald-600' : ''
                              }`}
                              style={
                                idx === blueprint.quickStartSteps.length - 1
                                  ? undefined
                                  : { backgroundColor: sheetBadgeBgHex }
                              }
                            >
                              {s.step}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold">{s.title}</span>
                                <span className="text-[10px] font-mono shrink-0" style={{ color: sheetAccentHex }}>
                                  /#/{s.targetTab}
                                </span>
                              </div>
                              <p className={`text-[11px] mt-0.5 ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                {s.detail}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {spreadPage === 'chapter' && studioChapter && (
                    <div className="space-y-3">
                      <div className={`flex flex-wrap items-start justify-between gap-2 pb-2 border-b ${sheetDividerClass}`}>
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="text-2xl font-mono font-bold leading-none pt-0.5" style={{ color: sheetAccentHex }}>
                            {studioChapter.chapterNum}
                          </span>
                          <div className="min-w-0">
                            <div className={`text-[10px] font-mono ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
                              CHAPTER {studioChapter.chapterNum} · {studioChapter.menuGroup} · /#/{studioChapter.tabTarget}
                            </div>
                            <div className="text-base font-bold leading-snug">{studioChapter.title}</div>
                          </div>
                        </div>
                        <div className="flex items-center flex-wrap gap-1 shrink-0">
                          {blueprint.chapters.map((ch, idx) => (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => setStudioChapterIdx(idx)}
                              style={
                                idx === studioChapterIdx
                                  ? { backgroundColor: sheetBadgeBgHex, borderColor: sheetBadgeBgHex }
                                  : undefined
                              }
                              className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                                idx === studioChapterIdx
                                  ? 'text-white'
                                  : sheetIsDark
                                    ? 'border-slate-700 text-slate-300 hover:bg-white/[0.04]'
                                    : 'border-slate-300 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {ch.chapterNum}
                            </button>
                          ))}
                        </div>
                      </div>

                      {includeScreenshots && studioChapterShotUrl && (
                        <div className="space-y-1">
                          <div
                            className={`p-1.5 rounded-lg border ${
                              sheetIsDark
                                ? 'bg-[#0E1525] border-slate-800'
                                : 'bg-slate-100 border-slate-200'
                            }`}
                          >
                            <img
                              src={studioChapterShotUrl}
                              alt={studioChapter.screenCaption}
                              className="w-full h-auto block rounded"
                            />
                          </div>
                          <div className={`flex items-center justify-between text-[10px] ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            <span className="italic">
                              Fig. {studioChapter.chapterNum} — {studioChapter.screenCaption.replace(/^Screen Preview:\s*/i, '')}
                            </span>
                            <span className="font-mono shrink-0 pl-2" style={{ color: sheetAccentHex }}>
                              /#/{studioChapter.tabTarget}
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-[11px]">
                        <div
                          className={`sm:col-span-6 p-3 rounded-md border space-y-2 ${
                            sheetIsDark
                              ? 'bg-[#0E1525] border-slate-800'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className={`font-semibold border-b ${sheetDividerClass} pb-1`} style={{ color: sheetAccentHex }}>
                            HOW TO USE THIS DESK
                          </div>
                          {studioChapter.howToUseSteps.map((st, idx) => (
                            <div key={idx} className={`leading-snug flex items-start gap-2 ${sheetIsDark ? 'text-slate-200' : 'text-slate-700'}`}>
                              <span
                                className="w-4 h-4 rounded-full text-white text-[9px] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5"
                                style={{ backgroundColor: sheetBadgeBgHex }}
                              >
                                {idx + 1}
                              </span>
                              <span>{st}</span>
                            </div>
                          ))}
                        </div>
                        <div className="sm:col-span-6 space-y-2.5">
                          <div
                            className={`p-3 rounded-md border space-y-1.5 ${
                              sheetIsDark
                                ? 'bg-[#0E1525] border-slate-800'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className={`font-semibold border-b ${sheetDividerClass} pb-1 ${sheetEmeraldClass}`}>
                              ALREADY BUILT CAPABILITIES
                            </div>
                            {studioChapter.keyCapabilities.map((cap, idx) => (
                              <div key={idx} className={`leading-snug ${sheetIsDark ? 'text-slate-200' : 'text-slate-700'}`}>
                                · {cap}
                              </div>
                            ))}
                          </div>
                          <div
                            className={`p-2.5 rounded-md border ${
                              sheetIsDark
                                ? 'bg-[#0B111E] border-slate-700'
                                : 'bg-slate-50 border-slate-300'
                            }`}
                          >
                            <div className="text-[9.5px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                              PRIMARY DESK OUTCOME
                            </div>
                            <div className={`italic mt-0.5 leading-snug ${sheetIsDark ? 'text-slate-200' : 'text-slate-700'}`}>
                              {studioChapter.tagline}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {spreadPage === 'directory' && (
                    <div className="space-y-3">
                      <div>
                        <div className="text-[10px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                          00A–00B · PERSONAS &amp; COMPLETE 8-GROUP NAVIGATION ATLAS
                        </div>
                        <div className="text-base font-bold">8-Group Qubrix Sidebar Directory &amp; Personas</div>
                        <div className={`text-xs italic ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                          Crypto Explorer &amp; Coin Details inside Crypto; Alpha Long Radar &amp; Accuracy inside Alpha Zone; Equities isolated
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        {QUBRIX_WEBSITE_NAV_ATLAS.map((item) => (
                          <div
                            key={item.group}
                            className={`p-2.5 rounded-md border ${
                              sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="font-mono font-bold text-[10.5px]" style={{ color: sheetAccentHex }}>
                              {item.group}
                            </div>
                            <div className={`mt-0.5 leading-snug ${sheetIsDark ? 'text-slate-200' : 'text-slate-800'}`}>
                              {item.routes.join(' · ')}
                            </div>
                            <div className={`text-[10px] mt-0.5 ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
                              {item.purpose}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px]">
                        {QUBRIX_USER_PERSONAS.map((per) => (
                          <div
                            key={per.role}
                            className={`p-2 rounded border ${
                              sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className={`font-mono font-bold truncate ${sheetEmeraldClass}`}>{per.role}</div>
                            <div className={`mt-0.5 line-clamp-2 ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                              {per.focus}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {spreadPage === 'basics' && (
                    <div className="space-y-3">
                      <div>
                        <div className="text-[10px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                          00C · DAY-0 BASICS &amp; 4-PAGE CUSTOMER PORTAL
                        </div>
                        <div className="text-base font-bold">Website Onboarding From Basic Controls to Live Execution</div>
                      </div>
                      <div className="space-y-2 text-[11px]">
                        {QUBRIX_BASIC_SETUP_GUIDE.map((b) => (
                          <div
                            key={b.num}
                            className={`p-2.5 rounded-md border flex items-start gap-2.5 ${
                              sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <span
                              className="px-2 py-0.5 rounded text-white font-mono font-bold text-[10px] shrink-0"
                              style={{ backgroundColor: sheetBadgeBgHex }}
                            >
                              {b.num}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold">{b.title}</span>
                                <span className={`text-[10px] font-mono shrink-0 ${sheetEmeraldClass}`}>{b.where}</span>
                              </div>
                              <div className={`mt-0.5 ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                {b.summary}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {spreadPage === 'live_atlas' && (
                    <div className="space-y-3">
                      <div>
                        <div className="text-[10px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                          00D · LIVE WEBSITE TELEMETRY DIGEST
                        </div>
                        <div className="text-base font-bold">Crypto, Alpha Open API &amp; Equities Snapshot Atlas</div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[11px]">
                        <div className={`p-2.5 rounded-md border ${sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                          <div className={`text-[10px] ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>CRYPTO MOVERS</div>
                          <div className="font-mono font-bold" style={{ color: sheetAccentHex }}>
                            {m.trackedCryptoCount || 150}+ Tracked
                          </div>
                          <div className={`text-[10px] ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                            {m.bullishBreadthPct}% Green 24H
                          </div>
                        </div>
                        <div className={`p-2.5 rounded-md border ${sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                          <div className={`text-[10px] ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>ALPHA OPEN API</div>
                          <div className={`font-mono font-bold ${sheetEmeraldClass}`}>{m.alphaTotalCount || 280} Tokens</div>
                          <div className={`text-[10px] ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                            Lead: {m.topAlphaSymbol || 'POWER'}
                          </div>
                        </div>
                        <div className={`p-2.5 rounded-md border ${sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                          <div className={`text-[10px] ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>US EQUITIES</div>
                          <div className="font-mono font-bold" style={{ color: sheetAccentHex }}>
                            {m.trackedStockCount || 28} Tickers
                          </div>
                          <div className={`text-[10px] ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                            Stocks &amp; Macro ETFs
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        <div className={`p-2.5 rounded-md border space-y-1 ${sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                          <div className="font-semibold" style={{ color: sheetAccentHex }}>
                            Top Crypto Feed
                          </div>
                          {(summaries.length ? summaries.slice(0, 4) : []).map((c) => (
                            <div key={c.asset.symbol} className="flex justify-between font-mono tabular-nums text-[10.5px]">
                              <span>{c.asset.symbol}</span>
                              <span>{formatPrice(c.asset.currentPrice)}</span>
                              <span className={c.asset.change24hPct >= 0 ? sheetEmeraldClass : sheetRoseClass}>
                                {formatPct(c.asset.change24hPct)}
                              </span>
                            </div>
                          ))}
                          {!summaries.length && (
                            <div className={`text-[10.5px] ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                              BTC, ETH, SOL, SUI synced from Binance &amp; Bybit WebSocket feeds.
                            </div>
                          )}
                        </div>
                        <div className={`p-2.5 rounded-md border space-y-1 ${sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                          <div className={`font-semibold ${sheetEmeraldClass}`}>Alpha Pulse &amp; Equities</div>
                          {(alphaOverview?.tokens.slice(0, 4) ?? []).map((t) => (
                            <div key={t.symbol} className="flex justify-between font-mono tabular-nums text-[10.5px]">
                              <span>{t.symbol}</span>
                              <span className={sheetIsDark ? 'text-slate-400' : 'text-slate-500'}>{t.venue}</span>
                              <span className={t.change24hPct >= 0 ? sheetEmeraldClass : sheetRoseClass}>
                                {formatPct(t.change24hPct)}
                              </span>
                            </div>
                          ))}
                          {!(alphaOverview?.tokens?.length) && (
                            <div className={`text-[10.5px] ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                              POWER, HYPE, NXPC &amp; NVDA/AAPL/SPY live feeds embedded in Page 5.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {spreadPage === 'methodology' && (
                    <div className="space-y-3">
                      <div>
                        <div className="text-[10px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                          PAGES 26–28 · 6-PILLAR QUANT, SMC/VPVR/ML &amp; MULTI-SOURCE PRICE VERIFICATION
                        </div>
                        <div className="text-base font-bold">6-Pillar Conviction Engine &amp; Closed-Loop ML Calibration</div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        {blueprint.quantPillars.map((pil, idx) => (
                          <div
                            key={pil.name}
                            className={`p-2.5 rounded-md border space-y-1 ${
                              sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="flex items-center justify-between font-mono text-[10px] font-bold">
                              <span style={{ color: sheetAccentHex }}>PILLAR 0{idx + 1}</span>
                              <span className={sheetEmeraldClass}>{pil.weight}</span>
                            </div>
                            <div className="font-semibold">{pil.name}</div>
                            <div className={`text-[10px] leading-snug ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                              {pil.summary}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {spreadPage === 'website_arch' && (
                    <div className="space-y-3">
                      <div>
                        <div className="text-[10px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                          PAGES 29–30 · MULTI-CHAIN PAYMENTS, RBAC &amp; WEBSITE ARCHITECTURE
                        </div>
                        <div className="text-base font-bold">Full Website Stack, Checkout Rails &amp; Version Cadence</div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        {QUBRIX_PAYMENT_RAILS.map((pr) => (
                          <div
                            key={pr.rail}
                            className={`p-2.5 rounded-md border ${
                              sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className={`font-mono font-bold text-[10px] ${sheetEmeraldClass}`}>
                              {pr.rail.toUpperCase()} · {pr.settlement}
                            </div>
                            <div className="font-semibold text-[11px]">{pr.assets}</div>
                            <div className={`text-[10px] mt-0.5 leading-snug ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                              {pr.flow}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="space-y-1.5 text-[10.5px]">
                        {QUBRIX_WEBSITE_ARCHITECTURE_SPECS.slice(0, 3).map((sp) => (
                          <div
                            key={sp.layer}
                            className={`p-2 rounded border ${
                              sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <span className="font-mono font-bold mr-2" style={{ color: sheetAccentHex }}>
                              {sp.layer}:
                            </span>
                            <span className={sheetIsDark ? 'text-slate-200' : 'text-slate-700'}>{sp.stack}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {spreadPage === 'academy_basics' && (
                    <div className="space-y-3">
                      <div>
                        <div className="text-[10px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                          ACADEMY PAGES 02–03 · CRYPTO, BUY/SELL, LONG VS SHORT &amp; HEAT GUARD
                        </div>
                        <div className="text-base font-bold">
                          Crypto 101, Spot Orders, Directional Geometry &amp; 6.0% Heat Cap
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        {QUBRIX_CRYPTO_FUNDAMENTALS.map((tp) => (
                          <div
                            key={tp.id}
                            className={`p-2.5 rounded-md border space-y-1 ${
                              sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="font-mono font-bold text-[10px]" style={{ color: sheetAccentHex }}>
                              {tp.badge}
                            </div>
                            <div className="font-semibold">{tp.title}</div>
                            <div className={`text-[10px] leading-snug ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                              {tp.plainEnglish}
                            </div>
                            <div className={`text-[10px] font-mono ${sheetEmeraldClass}`}>{tp.exampleMath}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {spreadPage === 'academy_coin_ml' && (
                    <div className="space-y-3">
                      <div>
                        <div className="text-[10px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                          ACADEMY PAGES 04–11 · ALPHA PLATT (a=1.00, b=0.00) &amp; COIN DETAILS ATLAS
                        </div>
                        <div className="text-base font-bold">
                          Platt Calibration, Signal Pillars, MTF Setup, Fingerprint &amp; Indicators
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10.5px]">
                        {QUBRIX_PLATT_CALIBRATION_GUIDE.slice(0, 4).map((pl) => (
                          <div
                            key={pl.badge}
                            className={`p-2 rounded-md border ${
                              sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="font-mono font-bold text-[9.5px]" style={{ color: sheetAccentHex }}>
                              {pl.badge}
                            </div>
                            <div className="font-semibold">{pl.term}</div>
                            <div className={`text-[10px] mt-0.5 ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                              {pl.meaning}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px]">
                        {QUBRIX_COIN_DETAILS_ATLAS.map((sec) => (
                          <div
                            key={sec.id}
                            className={`p-2 rounded border ${
                              sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className={`font-mono font-bold ${sheetEmeraldClass}`}>PANEL {sec.sectionNum}</div>
                            <div className="font-semibold leading-snug line-clamp-2 mt-0.5">{sec.title}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {spreadPage === 'glossary' && (
                    <div className="space-y-3">
                      <div>
                        <div className="text-[10px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                          FINAL FOLIO · 12-TERM GLOSSARY, 7-POINT CHECKLIST &amp; COLOPHON
                        </div>
                        <div className="text-base font-bold">Quantitative, Alpha &amp; Website Field Reference</div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        {blueprint.glossaryTerms.slice(0, 12).map((gt) => (
                          <div
                            key={gt.term}
                            className={`p-2 rounded-md border ${
                              sheetIsDark ? 'bg-[#0E1525] border-slate-800' : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className={`text-[9.5px] font-mono ${sheetEmeraldClass}`}>{gt.category.toUpperCase()}</div>
                            <div className="font-semibold text-[11px]">{gt.term}</div>
                            <div className={`text-[10px] leading-snug ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                              {gt.definition}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div
                        className={`p-2.5 rounded-md border text-[10.5px] flex items-center justify-between ${
                          sheetIsDark
                            ? 'bg-[#0E1525] border-slate-800'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <span>
                          Edition Colophon · <strong>{jacket.name}</strong> ({blueprint.versionTag})
                        </span>
                        <span className={`font-mono ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          Zorted Press · {estimatedPages} Pages
                        </span>
                      </div>
                    </div>
                  )}

                  {spreadPage === 'roadmap' && (
                    <div className="space-y-3">
                      <div>
                        <div className="text-[10px] font-mono font-bold" style={{ color: sheetAccentHex }}>
                          PLATFORM ARCHITECTURE &amp; EXPANSION PLAN
                        </div>
                        <div className="text-base font-bold">
                          3-Stage Qubrix Evolution &amp; Tiers
                        </div>
                      </div>
                      {includeShowcasePlan && (
                        <div className="space-y-2">
                          {blueprint.showcasePlans.map((pl) => {
                            const isLive = pl.horizon.toLowerCase().includes('now');
                            return (
                              <div
                                key={pl.phase}
                                className={`p-2.5 rounded-md border text-[11px] grid grid-cols-1 sm:grid-cols-12 gap-2 ${
                                  sheetIsDark
                                    ? 'bg-[#0E1525] border-slate-800'
                                    : 'bg-slate-50 border-slate-200'
                                }`}
                              >
                                <div className="sm:col-span-7">
                                  <div
                                    className={`text-[10px] font-mono font-bold ${isLive ? sheetEmeraldClass : ''}`}
                                    style={isLive ? undefined : { color: sheetAccentHex }}
                                  >
                                    {pl.phase} · {pl.horizon}
                                  </div>
                                  <div className="font-semibold mt-0.5">{pl.title}</div>
                                  <div className={`mt-0.5 ${sheetIsDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                    {pl.summary}
                                  </div>
                                </div>
                                <div className={`sm:col-span-5 sm:border-l ${sheetDividerClass} sm:pl-2.5 space-y-1`}>
                                  <div className={`text-[9.5px] font-mono ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    DELIVERABLES
                                  </div>
                                  {pl.deliverables.slice(0, 2).map((d) => (
                                    <div key={d} className={`text-[10px] leading-snug ${sheetIsDark ? 'text-slate-200' : 'text-slate-700'}`}>
                                      · {d}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {includePackagesMatrix && (
                        <div className="grid grid-cols-3 gap-2 text-[11px]">
                          {blueprint.packagesSummary.map((p) => (
                            <div
                              key={p.slug}
                              className={`p-2.5 rounded-md border space-y-1.5 ${
                                sheetIsDark
                                  ? 'bg-[#0E1525] border-slate-800'
                                  : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                              <div className="font-semibold">{p.name}</div>
                              <div className="font-mono font-bold" style={{ color: sheetAccentHex }}>
                                {p.priceLabel}
                              </div>
                              <div className={`text-[10px] ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {p.dailyAiLimit} AI/day
                              </div>
                              <div className={`h-1.5 w-full rounded overflow-hidden ${sheetIsDark ? 'bg-white/[0.08]' : 'bg-slate-200'}`}>
                                <div
                                  className="h-full rounded"
                                  style={{
                                    width: `${Math.min(100, Math.max(12, Math.round((p.dailyAiLimit / 250) * 100)))}%`,
                                    backgroundColor: sheetBadgeBgHex,
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      <div
                        className={`p-2.5 rounded-md border text-[10.5px] flex items-center justify-between ${
                          sheetIsDark
                            ? 'bg-[#0E1525] border-slate-800'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <span>
                          Edition Colophon · <strong>{jacket.name}</strong> ({blueprint.versionTag})
                        </span>
                        <span className={`font-mono ${sheetIsDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          Zorted Press
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Sheet Running Classification Footer */}
                <div
                  className={`relative z-20 pt-3 border-t ${sheetDividerClass} flex items-center justify-between text-[10px] font-mono ${
                    sheetIsDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  <span className="truncate pr-3">
                    Qubrix Pocketbook ({blueprint.versionTag}) |{' '}
                    {resolvedWatermarkText && watermark.placement === 'diagonal_and_footer'
                      ? resolvedWatermarkText
                      : 'Client & Member Presentation Edition'}
                  </span>
                  <span className="shrink-0">
                    Page {currentSpreadPos + 1} of {spreadSequence.length}
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
