import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Loader2,
  Play,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';

export type ReportsSubTab = 'repeated_sl' | 'builder' | 'library';

type ReportFormat = 'xlsx' | 'pdf' | 'docx' | 'csv' | 'json';

interface ReportColumnDef {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  format?: 'text' | 'number' | 'price' | 'pct' | 'date' | 'status';
  defaultVisible: boolean;
}

interface ReportCatalogItem {
  id: string;
  title: string;
  shortTitle: string;
  description: string;
  category: string;
  staffOnly?: boolean;
  columns: ReportColumnDef[];
}

interface ReportKpi {
  label: string;
  value: string;
  tone?: 'neutral' | 'positive' | 'negative' | 'warning';
}

interface FailedCallDetail {
  id: number;
  symbol: string;
  pair: string;
  assetClass: string;
  direction: string;
  status: string;
  horizon: string;
  entryPrice: number;
  goalPrice: number;
  stopLossPrice: number;
  settledPrice: number | null;
  returnPct: number | null;
  expectedChangePct: number;
  probabilityScore: number;
  announcementRef: string | null;
  createdAt: string;
  gradedAt: string | null;
}

interface RepeatedStopLossRow {
  symbol: string;
  pair: string;
  assetClass: string;
  totalGraded: number;
  stopHitCount: number;
  missedCount: number;
  totalFailCount: number;
  tp1HitCount: number;
  tp2HitCount: number;
  dirCorrectCount: number;
  winRatePct: number;
  failRatePct: number;
  avgReturnPct: number;
  avgLossPct: number;
  worstReturnPct: number;
  totalReturnPct: number;
  maxFailStreak: number;
  lastStatus: string;
  lastFailAt: string;
  riskTier: 'CRITICAL' | 'HIGH' | 'WATCH';
  recentFailures: FailedCallDetail[];
}

interface RepeatedSlPayload {
  generatedAt: string;
  feeFloorPct: number;
  summary: {
    repeatOffenderCoins: number;
    criticalRiskCoins: number;
    totalGradedCalls: number;
    totalStopHits: number;
    totalMissed: number;
    avgFailRatePct: number;
    highestFailStreak: number;
    worstCoin: string;
    worstCoinFailures: number;
    worstCoinStopHits: number;
  };
  rows: RepeatedStopLossRow[];
  totalMatched: number;
}

interface GeneratedReport {
  reportType: string;
  title: string;
  subtitle: string;
  generatedAt: string;
  feeFloorPct: number;
  kpis: ReportKpi[];
  columns: ReportColumnDef[];
  allColumns: ReportColumnDef[];
  rows: Array<Record<string, string | number | boolean | null>>;
  totalMatched: number;
  notes: string[];
}

interface SavedPreset {
  id: string;
  name: string;
  reportType: string;
  assetClass: 'all' | 'crypto' | 'alpha' | 'stock';
  direction: 'all' | 'bullish' | 'bearish';
  days: string;
  dateFrom: string;
  dateTo: string;
  statuses: string[];
  symbols: string;
  minFailures: number;
  includeMissed: boolean;
  horizon: string;
  minReturnPct: string;
  maxReturnPct: string;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  limit: number;
  selectedColumns: string[];
  customTitle: string;
  customNotes: string;
}

const PRESETS_KEY = 'qubrix_custom_report_presets_v1';
const SIGNAL_STATUSES = ['GOAL_HIT', 'STRETCH_GOAL_HIT', 'DIR_CORRECT', 'STOP_HIT', 'MISSED', 'PENDING'];

function formatCell(val: unknown, col: ReportColumnDef): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'number' && Number.isFinite(val)) {
    if (col.format === 'pct') return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
    if (col.format === 'price') {
      if (Math.abs(val) >= 1000) return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      if (Math.abs(val) >= 1) return `$${val.toFixed(4)}`;
      return `$${val.toPrecision(5)}`;
    }
    if (col.format === 'number') {
      return Number.isInteger(val) ? val.toLocaleString('en-US') : val.toFixed(2);
    }
  }
  if (col.format === 'date') {
    const d = new Date(String(val));
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().replace('T', ' ').slice(0, 16);
    }
  }
  return String(val);
}

function fmtPrice(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return '—';
  if (Math.abs(val) >= 1000) return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (Math.abs(val) >= 1) return `$${val.toFixed(4)}`;
  return `$${val.toPrecision(5)}`;
}

function fmtDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export interface ReportsHubViewProps {
  activeSubTab?: ReportsSubTab;
  onSubTabChange?: (tab: ReportsSubTab) => void;
  onSelectCoin?: (symbol: string) => void;
}

export const ReportsHubView: React.FC<ReportsHubViewProps> = ({
  activeSubTab,
  onSubTabChange,
  onSelectCoin,
}) => {
  const { getToken } = useAuth();
  const [internalTab, setInternalTab] = useState<ReportsSubTab>('repeated_sl');
  const tab = activeSubTab ?? internalTab;
  const setTab = (next: ReportsSubTab) => {
    setInternalTab(next);
    onSubTabChange?.(next);
  };

  const [catalog, setCatalog] = useState<ReportCatalogItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Repeated Stop-Loss Tab State
  const [slData, setSlData] = useState<RepeatedSlPayload | null>(null);
  const [slLoading, setSlLoading] = useState(false);
  const [slAssetClass, setSlAssetClass] = useState<'all' | 'crypto' | 'alpha' | 'stock'>('all');
  const [slDirection, setSlDirection] = useState<'all' | 'bullish' | 'bearish'>('all');
  const [slDays, setSlDays] = useState<string>('90');
  const [slMinFailures, setSlMinFailures] = useState<number>(2);
  const [slIncludeMissed, setSlIncludeMissed] = useState<boolean>(true);
  const [slSearch, setSlSearch] = useState<string>('');
  const [slSortBy, setSlSortBy] = useState<string>('totalFailCount');
  const [slSortDir, setSlSortDir] = useState<'asc' | 'desc'>('desc');
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  // Custom Report Builder State
  const [builderType, setBuilderType] = useState<string>('repeated_stop_loss');
  const [builderTitle, setBuilderTitle] = useState<string>('');
  const [builderNotes, setBuilderNotes] = useState<string>('');
  const [builderAssetClass, setBuilderAssetClass] = useState<'all' | 'crypto' | 'alpha' | 'stock'>('all');
  const [builderDirection, setBuilderDirection] = useState<'all' | 'bullish' | 'bearish'>('all');
  const [builderDays, setBuilderDays] = useState<string>('90');
  const [builderDateFrom, setBuilderDateFrom] = useState<string>('');
  const [builderDateTo, setBuilderDateTo] = useState<string>('');
  const [builderStatuses, setBuilderStatuses] = useState<string[]>([]);
  const [builderSymbols, setBuilderSymbols] = useState<string>('');
  const [builderMinFailures, setBuilderMinFailures] = useState<number>(2);
  const [builderIncludeMissed, setBuilderIncludeMissed] = useState<boolean>(true);
  const [builderHorizon, setBuilderHorizon] = useState<string>('all');
  const [builderMinRet, setBuilderMinRet] = useState<string>('');
  const [builderMaxRet, setBuilderMaxRet] = useState<string>('');
  const [builderSortBy, setBuilderSortBy] = useState<string>('');
  const [builderSortDir, setBuilderSortDir] = useState<'asc' | 'desc'>('desc');
  const [builderLimit, setBuilderLimit] = useState<number>(250);
  const [builderColumns, setBuilderColumns] = useState<string[]>([]);
  const [builderResult, setBuilderResult] = useState<GeneratedReport | null>(null);
  const [builderLoading, setBuilderLoading] = useState(false);

  // Library & Downloads Filter State
  const [libSearch, setLibSearch] = useState<string>('');
  const [libCategory, setLibCategory] = useState<string>('ALL');
  const [libDays, setLibDays] = useState<string>('90');
  const [libAssetClass, setLibAssetClass] = useState<'all' | 'crypto' | 'alpha' | 'stock'>('all');

  // Saved Custom Presets (localStorage)
  const [presetName, setPresetName] = useState<string>('');
  const [presets, setPresets] = useState<SavedPreset[]>(() => {
    try {
      const raw = localStorage.getItem(PRESETS_KEY);
      return raw ? (JSON.parse(raw) as SavedPreset[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
    } catch {
      // ignore storage quota errors
    }
  }, [presets]);

  const authHeaders = useCallback(async (json = false): Promise<Record<string, string>> => {
    const token = await getToken();
    const h: Record<string, string> = {};
    if (token) h.Authorization = `Bearer ${token}`;
    if (json) h['Content-Type'] = 'application/json';
    return h;
  }, [getToken]);

  // Load report catalog
  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingCatalog(true);
      try {
        const headers = await authHeaders(false);
        const res = await siteFetch('/api/reports/catalog', { headers });
        if (!res.ok) throw new Error('Unable to load report catalog');
        const data = (await res.json()) as { catalog: ReportCatalogItem[] };
        if (active) {
          setCatalog(data.catalog || []);
          const first = data.catalog?.find((c) => c.id === 'repeated_stop_loss') || data.catalog?.[0];
          if (first) {
            setBuilderColumns((prev) =>
              prev.length > 0 ? prev : first.columns.filter((c) => c.defaultVisible).map((c) => c.key)
            );
          }
        }
      } catch (err) {
        if (active) {
          setStatusMessage({
            tone: 'err',
            text: err instanceof Error ? err.message : 'Failed to load reports catalog.',
          });
        }
      } finally {
        if (active) setLoadingCatalog(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authHeaders]);

  const activeCatalogItem = useMemo(
    () => catalog.find((c) => c.id === builderType) || catalog[0] || null,
    [catalog, builderType]
  );

  const handleSelectReportType = (nextId: string) => {
    setBuilderType(nextId);
    const item = catalog.find((c) => c.id === nextId);
    if (item) {
      setBuilderColumns(item.columns.filter((c) => c.defaultVisible).map((c) => c.key));
      setBuilderSortBy('');
    }
  };

  // Load Repeated Stop-Loss Audit
  const loadRepeatedSl = useCallback(async () => {
    setSlLoading(true);
    setStatusMessage(null);
    try {
      const qs = new URLSearchParams({
        assetClass: slAssetClass,
        direction: slDirection,
        days: slDays,
        minFailures: String(slMinFailures),
        includeMissed: String(slIncludeMissed),
        search: slSearch,
        sortBy: slSortBy,
        sortDir: slSortDir,
        limit: '250',
      });
      const headers = await authHeaders(false);
      const res = await siteFetch(`/api/reports/repeated-stop-loss?${qs.toString()}`, { headers });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to load repeated stop-loss report.');
      }
      const data = (await res.json()) as RepeatedSlPayload;
      setSlData(data);
    } catch (err) {
      setStatusMessage({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to fetch repeated stop-loss report.',
      });
    } finally {
      setSlLoading(false);
    }
  }, [authHeaders, slAssetClass, slDirection, slDays, slMinFailures, slIncludeMissed, slSearch, slSortBy, slSortDir]);

  useEffect(() => {
    if (tab === 'repeated_sl') {
      void loadRepeatedSl();
    }
  }, [tab, loadRepeatedSl]);

  const buildCurrentBuilderPayload = useCallback(() => {
    return {
      reportType: builderType,
      assetClass: builderAssetClass,
      direction: builderDirection,
      days: builderDateFrom || builderDateTo ? 'all' : builderDays === 'all' ? 'all' : Number(builderDays),
      dateFrom: builderDateFrom || undefined,
      dateTo: builderDateTo || undefined,
      statuses: builderStatuses.length > 0 ? builderStatuses : undefined,
      symbols: builderSymbols.trim() ? builderSymbols : undefined,
      minFailures: builderMinFailures,
      includeMissed: builderIncludeMissed,
      horizon: builderHorizon !== 'all' ? builderHorizon : undefined,
      minReturnPct: builderMinRet.trim() ? Number(builderMinRet) : null,
      maxReturnPct: builderMaxRet.trim() ? Number(builderMaxRet) : null,
      sortBy: builderSortBy || undefined,
      sortDir: builderSortDir,
      limit: builderLimit,
      selectedColumns: builderColumns.length > 0 ? builderColumns : undefined,
      customTitle: builderTitle.trim() || undefined,
      customNotes: builderNotes.trim() || undefined,
    };
  }, [
    builderType,
    builderAssetClass,
    builderDirection,
    builderDays,
    builderDateFrom,
    builderDateTo,
    builderStatuses,
    builderSymbols,
    builderMinFailures,
    builderIncludeMissed,
    builderHorizon,
    builderMinRet,
    builderMaxRet,
    builderSortBy,
    builderSortDir,
    builderLimit,
    builderColumns,
    builderTitle,
    builderNotes,
  ]);

  const runCustomBuilder = useCallback(async () => {
    setBuilderLoading(true);
    setStatusMessage(null);
    try {
      const headers = await authHeaders(true);
      const res = await siteFetch('/api/reports/generate', {
        method: 'POST',
        headers,
        body: JSON.stringify(buildCurrentBuilderPayload()),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to build report.');
      }
      const data = (await res.json()) as GeneratedReport;
      setBuilderResult(data);
    } catch (err) {
      setStatusMessage({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Report generation failed.',
      });
    } finally {
      setBuilderLoading(false);
    }
  }, [authHeaders, buildCurrentBuilderPayload]);

  const triggerDownload = useCallback(
    async (format: ReportFormat, filters: Record<string, unknown>, keyLabel: string) => {
      setExportingKey(keyLabel);
      setStatusMessage(null);
      try {
        const headers = await authHeaders(true);
        const res = await siteFetch('/api/reports/export', {
          method: 'POST',
          headers,
          body: JSON.stringify({ format, filters }),
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.error || `Failed to export ${format.toUpperCase()} report.`);
        }
        const blob = await res.blob();
        const disposition = res.headers.get('Content-Disposition') || '';
        const match = disposition.match(/filename="?([^"]+)"?/i);
        const filename = match?.[1] || `qubrix-report.${format}`;

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);

        setStatusMessage({
          tone: 'ok',
          text: `Downloaded ${filename} (${Math.max(1, Math.round(blob.size / 1024))} KB).`,
        });
      } catch (err) {
        setStatusMessage({
          tone: 'err',
          text: err instanceof Error ? err.message : 'Export failed.',
        });
      } finally {
        setExportingKey(null);
      }
    },
    [authHeaders]
  );

  const toggleSlSort = (col: string) => {
    if (slSortBy === col) {
      setSlSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSlSortBy(col);
      setSlSortDir('desc');
    }
  };

  const handleSavePreset = () => {
    const clean = presetName.trim();
    if (!clean) {
      setStatusMessage({ tone: 'err', text: 'Enter a preset name before saving.' });
      return;
    }
    const next: SavedPreset = {
      id: `preset_${Date.now()}`,
      name: clean,
      reportType: builderType,
      assetClass: builderAssetClass,
      direction: builderDirection,
      days: builderDays,
      dateFrom: builderDateFrom,
      dateTo: builderDateTo,
      statuses: builderStatuses,
      symbols: builderSymbols,
      minFailures: builderMinFailures,
      includeMissed: builderIncludeMissed,
      horizon: builderHorizon,
      minReturnPct: builderMinRet,
      maxReturnPct: builderMaxRet,
      sortBy: builderSortBy,
      sortDir: builderSortDir,
      limit: builderLimit,
      selectedColumns: builderColumns,
      customTitle: builderTitle,
      customNotes: builderNotes,
    };
    setPresets((prev) => [next, ...prev.slice(0, 19)]);
    setPresetName('');
    setStatusMessage({ tone: 'ok', text: `Saved preset "${clean}".` });
  };

  const loadPreset = (p: SavedPreset) => {
    setBuilderType(p.reportType);
    setBuilderAssetClass(p.assetClass);
    setBuilderDirection(p.direction);
    setBuilderDays(p.days);
    setBuilderDateFrom(p.dateFrom);
    setBuilderDateTo(p.dateTo);
    setBuilderStatuses(p.statuses);
    setBuilderSymbols(p.symbols);
    setBuilderMinFailures(p.minFailures);
    setBuilderIncludeMissed(p.includeMissed);
    setBuilderHorizon(p.horizon);
    setBuilderMinRet(p.minReturnPct);
    setBuilderMaxRet(p.maxReturnPct);
    setBuilderSortBy(p.sortBy);
    setBuilderSortDir(p.sortDir);
    setBuilderLimit(p.limit);
    setBuilderColumns(p.selectedColumns);
    setBuilderTitle(p.customTitle);
    setBuilderNotes(p.customNotes);
    setTab('builder');
    setStatusMessage({ tone: 'ok', text: `Loaded preset "${p.name}". Click Generate Preview or export directly.` });
  };

  const slFiltersForExport = useMemo(
    () => ({
      reportType: 'repeated_stop_loss',
      assetClass: slAssetClass,
      direction: slDirection,
      days: slDays === 'all' ? 'all' : Number(slDays),
      minFailures: slMinFailures,
      includeMissed: slIncludeMissed,
      search: slSearch,
      sortBy: slSortBy,
      sortDir: slSortDir,
      limit: 500,
    }),
    [slAssetClass, slDirection, slDays, slMinFailures, slIncludeMissed, slSearch, slSortBy, slSortDir]
  );

  const renderExportButtons = (
    filters: Record<string, unknown>,
    keyPrefix: string,
    includeJson = false,
    compact = false
  ) => {
    const formats: Array<{ id: ReportFormat; label: string; icon: React.ReactNode }> = [
      { id: 'xlsx', label: 'XLSX', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
      { id: 'pdf', label: 'PDF', icon: <FileText className="w-3.5 h-3.5" /> },
      { id: 'docx', label: 'DOCX', icon: <FileText className="w-3.5 h-3.5" /> },
      { id: 'csv', label: 'CSV', icon: <Download className="w-3.5 h-3.5" /> },
    ];
    if (includeJson) {
      formats.push({ id: 'json', label: 'JSON', icon: <Download className="w-3.5 h-3.5" /> });
    }
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {formats.map((f) => {
          const btnKey = `${keyPrefix}_${f.id}`;
          const busy = exportingKey === btnKey;
          return (
            <button
              key={f.id}
              type="button"
              disabled={exportingKey !== null}
              onClick={() => void triggerDownload(f.id, filters, btnKey)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg border font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                compact ? 'min-h-[38px] px-2.5 text-xs' : 'min-h-[42px] sm:min-h-[38px] px-3 text-xs'
              } ${
                f.id === 'xlsx'
                  ? 'border-emerald-300 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-500/20'
                  : f.id === 'pdf'
                    ? 'border-rose-300 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/12 text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-500/20'
                    : f.id === 'docx'
                      ? 'border-blue-300 dark:border-blue-500/35 bg-blue-50 dark:bg-blue-500/12 text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-500/20'
                      : 'border-slate-300 dark:border-white/[0.14] bg-white dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08]'
              }`}
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : f.icon}
              <span>{f.label}</span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header Band */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D131F] p-4 sm:p-5 lg:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h2 className="text-lg sm:text-xl font-display font-bold text-slate-900 dark:text-white tracking-tight">
              Reports &amp; Export Center
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Audit coins that repeatedly hit stop-loss or miss target, build fully custom reports across any market or timeframe, and download in XLSX, PDF, DOCX, CSV, or JSON.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTab('repeated_sl')}
              className={`inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'repeated_sl'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08]'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Repeated SL Coins
            </button>
            <button
              type="button"
              onClick={() => setTab('builder')}
              className={`inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'builder'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Report Builder
            </button>
            <button
              type="button"
              onClick={() => setTab('library')}
              className={`inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'library'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08]'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5" />
              Library &amp; Downloads
            </button>
          </div>
        </div>

        {statusMessage && (
          <div
            role="status"
            className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 ${
              statusMessage.tone === 'ok'
                ? 'border-emerald-300 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                : 'border-rose-300 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/12 text-rose-800 dark:text-rose-200'
            }`}
          >
            <span>{statusMessage.text}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="text-[11px] font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: REPEATED STOP-LOSS & FAILED COINS */}
      {tab === 'repeated_sl' && (
        <div className="space-y-4 sm:space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {[
              {
                label: 'Repeat-Fail Coins',
                value: slData ? String(slData.summary.repeatOffenderCoins) : '—',
                tone: 'text-rose-600 dark:text-rose-400',
              },
              {
                label: 'Critical Risk',
                value: slData ? String(slData.summary.criticalRiskCoins) : '—',
                tone: 'text-rose-600 dark:text-rose-400',
              },
              {
                label: 'Total Stop Hits',
                value: slData ? String(slData.summary.totalStopHits) : '—',
                tone: 'text-amber-600 dark:text-amber-400',
              },
              {
                label: 'Worst Coin',
                value: slData
                  ? `${slData.summary.worstCoin} (${slData.summary.worstCoinFailures})`
                  : '—',
                tone: 'text-slate-900 dark:text-white',
              },
              {
                label: 'Avg Fail Rate',
                value: slData ? `${slData.summary.avgFailRatePct.toFixed(1)}%` : '—',
                tone: 'text-amber-600 dark:text-amber-400',
              },
              {
                label: 'Max Fail Streak',
                value: slData ? String(slData.summary.highestFailStreak) : '—',
                tone: 'text-slate-900 dark:text-white',
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0D131F] p-3.5"
              >
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {kpi.label}
                </div>
                <div className={`mt-1 text-lg font-mono font-bold tabular-nums truncate ${kpi.tone}`}>
                  {kpi.value}
                </div>
              </div>
            ))}
          </div>

          {/* Filter & Export Bar */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D131F] p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              <div className="relative sm:col-span-2 lg:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={slSearch}
                  onChange={(e) => setSlSearch(e.target.value)}
                  placeholder="Filter coin symbol (BTC, SOL, AAPL...)"
                  className="w-full min-h-[42px] sm:min-h-[38px] pl-9 pr-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                />
              </div>
              <select
                value={slAssetClass}
                onChange={(e) => setSlAssetClass(e.target.value as 'all' | 'crypto' | 'alpha' | 'stock')}
                aria-label="Market class"
                className="min-h-[42px] sm:min-h-[38px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Markets</option>
                <option value="crypto">Crypto</option>
                <option value="alpha">Alpha Zone</option>
                <option value="stock">US Equities</option>
              </select>
              <select
                value={slDirection}
                onChange={(e) => setSlDirection(e.target.value as 'all' | 'bullish' | 'bearish')}
                aria-label="Direction"
                className="min-h-[42px] sm:min-h-[38px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
              >
                <option value="all">Long &amp; Short</option>
                <option value="bullish">Long (Bullish)</option>
                <option value="bearish">Short (Bearish)</option>
              </select>
              <select
                value={slDays}
                onChange={(e) => setSlDays(e.target.value)}
                aria-label="Lookback period"
                className="min-h-[42px] sm:min-h-[38px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
              >
                <option value="7">Last 7 days</option>
                <option value="14">Last 14 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
                <option value="180">Last 180 days</option>
                <option value="all">All time</option>
              </select>
              <select
                value={slMinFailures}
                onChange={(e) => setSlMinFailures(Number(e.target.value))}
                aria-label="Minimum failures"
                className="min-h-[42px] sm:min-h-[38px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
              >
                <option value={1}>Min 1+ Fail</option>
                <option value={2}>Min 2+ Fails</option>
                <option value={3}>Min 3+ Fails</option>
                <option value={4}>Min 4+ Fails</option>
                <option value={5}>Min 5+ Fails</option>
              </select>
            </div>

            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none min-h-[36px]">
                  <input
                    type="checkbox"
                    checked={slIncludeMissed}
                    onChange={(e) => setSlIncludeMissed(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  Include MISSED targets (uncheck for STOP_HIT only)
                </label>
                <button
                  type="button"
                  onClick={() => void loadRepeatedSl()}
                  disabled={slLoading}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${slLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
              {renderExportButtons(slFiltersForExport, 'sl', false, true)}
            </div>
          </div>

          {/* Data View: Desktop Table + Mobile Stacked Cards */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D131F] overflow-hidden">
            {slLoading && !slData ? (
              <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Scanning historical stop-loss and missed calls...
              </div>
            ) : !slData || slData.rows.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  No repeat-failed coins found
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  No coins matched &gt;= {slMinFailures} failed call(s) under the current filters (strictly above the &gt; 0.20% fee floor). Try lowering Minimum Failures or widening the date range.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop / Tablet Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090D16] text-slate-600 dark:text-slate-400">
                        {[
                          { key: 'symbol', label: 'Coin', align: 'left' },
                          { key: 'riskTier', label: 'Risk', align: 'center' },
                          { key: 'stopHitCount', label: 'SL Hits', align: 'right' },
                          { key: 'missedCount', label: 'Missed', align: 'right' },
                          { key: 'totalFailCount', label: 'Total Fails', align: 'right' },
                          { key: 'totalGraded', label: 'Graded', align: 'right' },
                          { key: 'failRatePct', label: 'Fail Rate', align: 'right' },
                          { key: 'winRatePct', label: 'Win Rate', align: 'right' },
                          { key: 'maxFailStreak', label: 'Streak', align: 'right' },
                          { key: 'avgLossPct', label: 'Avg Loss', align: 'right' },
                          { key: 'worstReturnPct', label: 'Worst', align: 'right' },
                          { key: 'lastFailAt', label: 'Last Fail', align: 'left' },
                        ].map((col) => (
                          <th
                            key={col.key}
                            className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                              col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleSlSort(col.key)}
                              className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            >
                              {col.label}
                              <ArrowUpDown className="w-3 h-3 opacity-60" />
                            </button>
                          </th>
                        ))}
                        <th className="py-2.5 px-3 text-right">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06] tabular-nums">
                      {slData.rows.map((r) => {
                        const rowKey = `${r.symbol}_${r.assetClass}`;
                        const isOpen = expandedRow === rowKey;
                        return (
                          <React.Fragment key={rowKey}>
                            <tr className="hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors">
                              <td className="py-2.5 px-3">
                                <button
                                  type="button"
                                  onClick={() => onSelectCoin?.(r.symbol)}
                                  className="text-left group cursor-pointer"
                                >
                                  <div className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400">
                                    {r.symbol}
                                  </div>
                                  <div className="text-[10px] font-mono uppercase text-slate-500">
                                    {r.assetClass}
                                  </div>
                                </button>
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`font-mono text-[10px] font-bold uppercase ${
                                    r.riskTier === 'CRITICAL'
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : r.riskTier === 'HIGH'
                                        ? 'text-amber-600 dark:text-amber-400'
                                        : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {r.riskTier}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-semibold text-rose-600 dark:text-rose-400">
                                {r.stopHitCount}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-amber-600 dark:text-amber-400">
                                {r.missedCount}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                                {r.totalFailCount}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-slate-600 dark:text-slate-300">
                                {r.totalGraded}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-rose-600 dark:text-rose-400">
                                {r.failRatePct.toFixed(1)}%
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                                {r.winRatePct.toFixed(1)}%
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-slate-900 dark:text-white">
                                {r.maxFailStreak}x
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-rose-600 dark:text-rose-400">
                                {r.avgLossPct.toFixed(2)}%
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-rose-700 dark:text-rose-300">
                                {r.worstReturnPct.toFixed(2)}%
                              </td>
                              <td className="py-2.5 px-3 text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {fmtDateShort(r.lastFailAt)}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => setExpandedRow(isOpen ? null : rowKey)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-white/[0.12] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                                >
                                  {isOpen ? 'Hide' : `${r.recentFailures.length} Calls`}
                                  {isOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                </button>
                              </td>
                            </tr>
                            {isOpen && (
                              <tr className="bg-slate-50/80 dark:bg-[#070B12]">
                                <td colSpan={13} className="p-3 sm:p-4">
                                  <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-2">
                                    Recent Failed / Stop-Loss Calls for {r.symbol}
                                  </div>
                                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
                                    <table className="w-full text-[11px] font-mono tabular-nums">
                                      <thead className="bg-white dark:bg-[#0D131F] text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                                        <tr>
                                          <th className="py-1.5 px-2.5 text-left">Status</th>
                                          <th className="py-1.5 px-2.5 text-center">Side</th>
                                          <th className="py-1.5 px-2.5 text-center">Horizon</th>
                                          <th className="py-1.5 px-2.5 text-right">Entry</th>
                                          <th className="py-1.5 px-2.5 text-right">TP1</th>
                                          <th className="py-1.5 px-2.5 text-right">SL</th>
                                          <th className="py-1.5 px-2.5 text-right">Settled</th>
                                          <th className="py-1.5 px-2.5 text-right">Return</th>
                                          <th className="py-1.5 px-2.5 text-left">Graded</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                                        {r.recentFailures.map((d) => (
                                          <tr key={d.id}>
                                            <td className={`py-1.5 px-2.5 font-semibold ${d.status === 'STOP_HIT' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`}>
                                              {d.status}
                                            </td>
                                            <td className="py-1.5 px-2.5 text-center uppercase">{d.direction}</td>
                                            <td className="py-1.5 px-2.5 text-center">{d.horizon}</td>
                                            <td className="py-1.5 px-2.5 text-right">{fmtPrice(d.entryPrice)}</td>
                                            <td className="py-1.5 px-2.5 text-right">{fmtPrice(d.goalPrice)}</td>
                                            <td className="py-1.5 px-2.5 text-right">{fmtPrice(d.stopLossPrice)}</td>
                                            <td className="py-1.5 px-2.5 text-right">{fmtPrice(d.settledPrice)}</td>
                                            <td className="py-1.5 px-2.5 text-right text-rose-600 dark:text-rose-400">
                                              {typeof d.returnPct === 'number' ? `${d.returnPct > 0 ? '+' : ''}${d.returnPct.toFixed(2)}%` : '—'}
                                            </td>
                                            <td className="py-1.5 px-2.5 text-slate-500">{fmtDateShort(d.gradedAt || d.createdAt)}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked Cards */}
                <div className="md:hidden divide-y divide-slate-200 dark:divide-white/[0.08]">
                  {slData.rows.map((r) => {
                    const rowKey = `${r.symbol}_${r.assetClass}`;
                    const isOpen = expandedRow === rowKey;
                    return (
                      <div key={rowKey} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-slate-900 dark:text-white">{r.symbol}</span>
                              <span className="text-[10px] font-mono uppercase text-slate-500">{r.assetClass}</span>
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                              Last fail: {fmtDateShort(r.lastFailAt)}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-mono font-bold uppercase ${
                              r.riskTier === 'CRITICAL'
                                ? 'text-rose-600 dark:text-rose-400'
                                : r.riskTier === 'HIGH'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {r.riskTier}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
                          <div className="rounded-lg bg-slate-50 dark:bg-white/[0.03] p-2">
                            <div className="text-[10px] text-slate-500">SL Hits</div>
                            <div className="text-sm font-bold text-rose-600 dark:text-rose-400">{r.stopHitCount}</div>
                          </div>
                          <div className="rounded-lg bg-slate-50 dark:bg-white/[0.03] p-2">
                            <div className="text-[10px] text-slate-500">Fail Rate</div>
                            <div className="text-sm font-bold text-amber-600 dark:text-amber-400">{r.failRatePct.toFixed(1)}%</div>
                          </div>
                          <div className="rounded-lg bg-slate-50 dark:bg-white/[0.03] p-2">
                            <div className="text-[10px] text-slate-500">Max Streak</div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white">{r.maxFailStreak}x</div>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
                          <span>Missed: {r.missedCount} · Worst: {r.worstReturnPct.toFixed(2)}%</span>
                          <button
                            type="button"
                            onClick={() => setExpandedRow(isOpen ? null : rowKey)}
                            className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-white/[0.12] font-sans font-semibold text-slate-700 dark:text-slate-200"
                          >
                            {isOpen ? 'Hide' : `${r.recentFailures.length} Calls`}
                          </button>
                        </div>
                        {isOpen && (
                          <div className="space-y-2 pt-1">
                            {r.recentFailures.slice(0, 6).map((d) => (
                              <div key={d.id} className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#070B12] p-2.5 text-[11px] font-mono tabular-nums space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className={d.status === 'STOP_HIT' ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-amber-600 dark:text-amber-400 font-semibold'}>
                                    {d.status} · {d.direction.toUpperCase()}
                                  </span>
                                  <span className="text-rose-600 dark:text-rose-400">
                                    {typeof d.returnPct === 'number' ? `${d.returnPct.toFixed(2)}%` : '—'}
                                  </span>
                                </div>
                                <div className="text-slate-500">
                                  Entry {fmtPrice(d.entryPrice)} · SL {fmtPrice(d.stopLossPrice)} · {fmtDateShort(d.gradedAt || d.createdAt)}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CUSTOM REPORT BUILDER */}
      {tab === 'builder' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5">
          {/* Config Panel */}
          <div className="xl:col-span-5 space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D131F] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Configure Custom Report
                </h3>
                <span className="text-[11px] font-mono text-slate-500">Fee floor &gt; 0.20%</span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Report Dataset
                  </label>
                  <select
                    value={builderType}
                    onChange={(e) => handleSelectReportType(e.target.value)}
                    className="w-full min-h-[42px] sm:min-h-[38px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                  >
                    {loadingCatalog ? (
                      <option>Loading report types...</option>
                    ) : (
                      catalog.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} ({c.category})
                        </option>
                      ))
                    )}
                  </select>
                  {activeCatalogItem && (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {activeCatalogItem.description}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Custom Title (optional)
                  </label>
                  <input
                    type="text"
                    value={builderTitle}
                    onChange={(e) => setBuilderTitle(e.target.value)}
                    placeholder={activeCatalogItem?.title || 'e.g. Weekly Risk Review'}
                    className="w-full min-h-[42px] sm:min-h-[38px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Market
                    </label>
                    <select
                      value={builderAssetClass}
                      onChange={(e) => setBuilderAssetClass(e.target.value as 'all' | 'crypto' | 'alpha' | 'stock')}
                      className="w-full min-h-[42px] sm:min-h-[38px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                    >
                      <option value="all">All Markets</option>
                      <option value="crypto">Crypto</option>
                      <option value="alpha">Alpha Zone</option>
                      <option value="stock">US Equities</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Direction
                    </label>
                    <select
                      value={builderDirection}
                      onChange={(e) => setBuilderDirection(e.target.value as 'all' | 'bullish' | 'bearish')}
                      className="w-full min-h-[42px] sm:min-h-[38px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                    >
                      <option value="all">Long &amp; Short</option>
                      <option value="bullish">Long (Bullish)</option>
                      <option value="bearish">Short (Bearish)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Quick Range
                    </label>
                    <select
                      value={builderDays}
                      onChange={(e) => setBuilderDays(e.target.value)}
                      className="w-full min-h-[42px] sm:min-h-[38px] px-2.5 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                    >
                      <option value="7">7 days</option>
                      <option value="14">14 days</option>
                      <option value="30">30 days</option>
                      <option value="90">90 days</option>
                      <option value="180">180 days</option>
                      <option value="365">1 year</option>
                      <option value="all">All time</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      From Date
                    </label>
                    <input
                      type="date"
                      value={builderDateFrom}
                      onChange={(e) => setBuilderDateFrom(e.target.value)}
                      className="w-full min-h-[42px] sm:min-h-[38px] px-2 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      To Date
                    </label>
                    <input
                      type="date"
                      value={builderDateTo}
                      onChange={(e) => setBuilderDateTo(e.target.value)}
                      className="w-full min-h-[42px] sm:min-h-[38px] px-2 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Symbols Filter (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={builderSymbols}
                      onChange={(e) => setBuilderSymbols(e.target.value)}
                      placeholder="BTC, ETH, SOL"
                      className="w-full min-h-[42px] sm:min-h-[38px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Row Limit
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={2000}
                      value={builderLimit}
                      onChange={(e) => setBuilderLimit(Math.max(1, Math.min(2000, Number(e.target.value) || 250)))}
                      className="w-full min-h-[42px] sm:min-h-[38px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100 font-mono"
                    />
                  </div>
                </div>

                {builderType === 'repeated_stop_loss' && (
                  <div className="grid grid-cols-2 gap-2.5 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Min Failures
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={builderMinFailures}
                        onChange={(e) => setBuilderMinFailures(Math.max(1, Number(e.target.value) || 2))}
                        className="w-full min-h-[42px] sm:min-h-[38px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100 font-mono"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 min-h-[38px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={builderIncludeMissed}
                        onChange={(e) => setBuilderIncludeMissed(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      Include MISSED
                    </label>
                  </div>
                )}

                {builderType === 'all_signals_ledger' && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Filter Statuses (optional)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {SIGNAL_STATUSES.map((st) => {
                        const active = builderStatuses.includes(st);
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() =>
                              setBuilderStatuses((prev) =>
                                prev.includes(st) ? prev.filter((x) => x !== st) : [...prev, st]
                              )
                            }
                            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-mono font-semibold border cursor-pointer ${
                              active
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-slate-300 dark:border-white/[0.12] text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(builderType === 'all_signals_ledger' || builderType === 'forecast_accuracy') && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Horizon
                      </label>
                      <select
                        value={builderHorizon}
                        onChange={(e) => setBuilderHorizon(e.target.value)}
                        className="w-full min-h-[40px] sm:min-h-[38px] px-2.5 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                      >
                        <option value="all">All Horizons</option>
                        <option value="1h">1h</option>
                        <option value="4h">4h</option>
                        <option value="24h">24h</option>
                        <option value="7d">7d</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Min Return %
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        value={builderMinRet}
                        onChange={(e) => setBuilderMinRet(e.target.value)}
                        placeholder="-100"
                        className="w-full min-h-[40px] sm:min-h-[38px] px-2.5 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Max Return %
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        value={builderMaxRet}
                        onChange={(e) => setBuilderMaxRet(e.target.value)}
                        placeholder="100"
                        className="w-full min-h-[40px] sm:min-h-[38px] px-2.5 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100 font-mono"
                      />
                    </div>
                  </div>
                )}

                {activeCatalogItem && (
                  <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Columns ({builderColumns.length}/{activeCatalogItem.columns.length})
                      </span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setBuilderColumns(activeCatalogItem.columns.map((c) => c.key))}
                          className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          All
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setBuilderColumns(
                              activeCatalogItem.columns.filter((c) => c.defaultVisible).map((c) => c.key)
                            )
                          }
                          className="text-slate-500 hover:underline cursor-pointer"
                        >
                          Defaults
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeCatalogItem.columns.map((col) => {
                        const checked = builderColumns.includes(col.key);
                        return (
                          <button
                            key={col.key}
                            type="button"
                            onClick={() =>
                              setBuilderColumns((prev) =>
                                prev.includes(col.key)
                                  ? prev.length > 1
                                    ? prev.filter((k) => k !== col.key)
                                    : prev
                                  : [...prev, col.key]
                              )
                            }
                            className={`px-2.5 py-1 rounded-md text-[11px] border transition-colors cursor-pointer ${
                              checked
                                ? 'border-blue-500/60 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-200 font-medium'
                                : 'border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {col.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Custom Notes / Header Memo
                  </label>
                  <textarea
                    rows={2}
                    value={builderNotes}
                    onChange={(e) => setBuilderNotes(e.target.value)}
                    placeholder="Add executive context to print inside PDF / DOCX / XLSX exports..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={builderSortBy}
                    onChange={(e) => setBuilderSortBy(e.target.value)}
                    aria-label="Sort by column"
                    className="min-h-[40px] sm:min-h-[38px] px-2.5 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Default Sort</option>
                    {activeCatalogItem?.columns.map((c) => (
                      <option key={c.key} value={c.key}>
                        Sort: {c.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={builderSortDir}
                    onChange={(e) => setBuilderSortDir(e.target.value as 'asc' | 'desc')}
                    aria-label="Sort direction"
                    className="min-h-[40px] sm:min-h-[38px] px-2.5 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                  >
                    <option value="desc">Descending</option>
                    <option value="asc">Ascending</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => void runCustomBuilder()}
                  disabled={builderLoading}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {builderLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                  Generate Live Preview
                </button>
              </div>
            </div>

            {/* Save Presets */}
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D131F] p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Saved Report Presets ({presets.length})
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Preset name (e.g. Monthly SL Audit)"
                  className="flex-1 min-w-0 min-h-[40px] sm:min-h-[36px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleSavePreset}
                  className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-white/[0.14] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] shrink-0 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save
                </button>
              </div>
              {presets.length > 0 && (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {presets.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-white/[0.08] px-3 py-2 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => loadPreset(p)}
                        className="text-left min-w-0 flex-1 font-medium text-slate-800 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 truncate cursor-pointer"
                      >
                        {p.name}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete preset ${p.name}`}
                        onClick={() => setPresets((prev) => prev.filter((x) => x.id !== p.id))}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Live Preview & Export Panel */}
          <div className="xl:col-span-7 space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D131F] p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {builderResult ? builderResult.title : activeCatalogItem?.title || 'Live Report Preview'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {builderResult
                      ? `${builderResult.rows.length} of ${builderResult.totalMatched} rows · Generated ${builderResult.generatedAt.slice(0, 16).replace('T', ' ')} UTC`
                      : 'Configure filters and click Generate Live Preview, or download directly.'}
                  </p>
                </div>
                {renderExportButtons(buildCurrentBuilderPayload(), 'builder', true, true)}
              </div>

              {builderResult && builderResult.kpis.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {builderResult.kpis.map((k) => (
                    <div key={k.label} className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#070B12] p-3">
                      <div className="text-[10px] font-medium text-slate-500 truncate">{k.label}</div>
                      <div className="mt-0.5 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white truncate">
                        {k.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!builderResult ? (
                <div className="rounded-lg border border-dashed border-slate-300 dark:border-white/[0.14] py-14 px-4 text-center space-y-2">
                  <SlidersHorizontal className="w-6 h-6 mx-auto text-slate-400" />
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Ready to build your custom report
                  </div>
                  <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
                    Select columns, date range, market, or symbols on the left and press Generate Live Preview.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08] max-h-[540px]">
                  <table className="w-full text-left border-collapse text-xs tabular-nums">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-[#090D16] border-b border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400">
                      <tr>
                        {builderResult.columns.map((c) => (
                          <th
                            key={c.key}
                            className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                              c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
                            }`}
                          >
                            {c.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                      {builderResult.rows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={builderResult.columns.length}
                            className="py-8 text-center text-slate-500"
                          >
                            No records matched these filters.
                          </td>
                        </tr>
                      ) : (
                        builderResult.rows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                            {builderResult.columns.map((c) => (
                              <td
                                key={c.key}
                                className={`py-2 px-3 whitespace-nowrap ${
                                  c.align === 'right'
                                    ? 'text-right font-mono'
                                    : c.align === 'center'
                                      ? 'text-center font-mono'
                                      : 'text-left'
                                }`}
                              >
                                {formatCell(row[c.key], c)}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: REPORT LIBRARY & 1-CLICK DOWNLOADS */}
      {tab === 'library' && (() => {
        const categories = Array.from(new Set(catalog.map((c) => c.category)));
        const q = libSearch.trim().toLowerCase();
        const filteredCatalog = catalog.filter((item) => {
          if (libCategory !== 'ALL' && item.category !== libCategory) return false;
          if (!q) return true;
          return (
            item.title.toLowerCase().includes(q) ||
            item.shortTitle.toLowerCase().includes(q) ||
            item.description.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q)
          );
        });

        const previewTemplate = async (item: ReportCatalogItem) => {
          const cols = item.columns.filter((c) => c.defaultVisible).map((c) => c.key);
          setBuilderType(item.id);
          setBuilderColumns(cols);
          setBuilderAssetClass(libAssetClass);
          setBuilderDays(libDays);
          setBuilderDateFrom('');
          setBuilderDateTo('');
          setBuilderSortBy('');
          setTab('builder');
          setBuilderLoading(true);
          setStatusMessage(null);
          try {
            const headers = await authHeaders(true);
            const res = await siteFetch('/api/reports/generate', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                reportType: item.id,
                assetClass: libAssetClass,
                days: libDays === 'all' ? 'all' : Number(libDays),
                minFailures: 2,
                includeMissed: true,
                limit: 250,
                selectedColumns: cols,
              }),
            });
            if (!res.ok) {
              const errBody = await res.json().catch(() => ({}));
              throw new Error(errBody.error || 'Failed to preview report.');
            }
            const data = (await res.json()) as GeneratedReport;
            setBuilderResult(data);
          } catch (err) {
            setStatusMessage({
              tone: 'err',
              text: err instanceof Error ? err.message : 'Preview failed.',
            });
          } finally {
            setBuilderLoading(false);
          }
        };

        return (
          <div className="space-y-4">
            {/* Filter Toolbar */}
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D131F] p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="relative sm:col-span-2">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={libSearch}
                    onChange={(e) => setLibSearch(e.target.value)}
                    placeholder={`Search ${catalog.length} ready-made report templates...`}
                    className="w-full min-h-[42px] sm:min-h-[38px] pl-9 pr-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                  />
                </div>
                <select
                  value={libAssetClass}
                  onChange={(e) => setLibAssetClass(e.target.value as 'all' | 'crypto' | 'alpha' | 'stock')}
                  aria-label="Library market scope"
                  className="min-h-[42px] sm:min-h-[38px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                >
                  <option value="all">All Markets</option>
                  <option value="crypto">Crypto Only</option>
                  <option value="alpha">Alpha Zone Only</option>
                  <option value="stock">US Equities Only</option>
                </select>
                <select
                  value={libDays}
                  onChange={(e) => setLibDays(e.target.value)}
                  aria-label="Library lookback period"
                  className="min-h-[42px] sm:min-h-[38px] px-3 text-xs rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100"
                >
                  <option value="7">Last 7 days</option>
                  <option value="14">Last 14 days</option>
                  <option value="30">Last 30 days</option>
                  <option value="90">Last 90 days</option>
                  <option value="180">Last 180 days</option>
                  <option value="365">Last 1 year</option>
                  <option value="all">All time</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setLibCategory('ALL')}
                  className={`min-h-[34px] px-3 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    libCategory === 'ALL'
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  All ({catalog.length})
                </button>
                {categories.map((cat) => {
                  const cnt = catalog.filter((i) => i.category === cat).length;
                  const active = libCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setLibCategory(cat)}
                      className={`min-h-[34px] px-3 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {cat} ({cnt})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Templates Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {loadingCatalog ? (
                <div className="md:col-span-2 xl:col-span-3 p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading report templates...
                </div>
              ) : filteredCatalog.length === 0 ? (
                <div className="md:col-span-2 xl:col-span-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D131F] p-10 text-center text-xs text-slate-500">
                  No report templates match &ldquo;{libSearch}&rdquo;. Try another keyword or select All categories.
                </div>
              ) : (
                filteredCatalog.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D131F] p-5 flex flex-col justify-between gap-4 hover:border-blue-400/50 dark:hover:border-blue-500/40 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono uppercase text-blue-600 dark:text-blue-400 font-semibold truncate">
                          {item.category}
                        </span>
                        <span className="text-slate-500 font-mono whitespace-nowrap shrink-0">
                          {item.columns.length} fields
                          {item.staffOnly ? ' · Staff' : ''}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-white/[0.08]">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void previewTemplate(item)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          Live Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectReportType(item.id);
                            setBuilderAssetClass(libAssetClass);
                            setBuilderDays(libDays);
                            setTab('builder');
                          }}
                          className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:underline cursor-pointer"
                        >
                          Customize
                        </button>
                      </div>
                      {renderExportButtons(
                        {
                          reportType: item.id,
                          assetClass: libAssetClass,
                          days: libDays === 'all' ? 'all' : Number(libDays),
                          minFailures: 2,
                          includeMissed: true,
                          limit: 500,
                        },
                        `lib_${item.id}`,
                        true,
                        true
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
