import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarRange,
  Download,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { DailyPredictionMatrixCell, DailyPredictionMatrixReport } from '../types/quant.ts';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { formatPct, formatPrice } from '../utils/format.ts';
import {
  downloadCsvFile,
  downloadDailyPredictionsExcel,
  downloadDailyPredictionsPdf,
  downloadJsonFile,
  downloadMarkdownReport,
  formatDailyPredictionsCsv,
  formatDailyPredictionsMarkdown,
} from '../utils/exportReport.ts';

interface DailyPredictionMatrixCardProps {
  assetClass: 'crypto' | 'alpha' | 'stock';
  longOnlyMode?: boolean;
  canExportReports?: boolean;
  onSelectSymbol?: (symbol: string) => void;
  refreshTrigger?: number;
}

type DayRangeOption = 2 | 3 | 7 | 14 | 30 | 'all';

const ENDPOINT_BY_CLASS: Record<'crypto' | 'alpha' | 'stock', string> = {
  crypto: '/api/quant/daily-predictions-matrix',
  alpha: '/api/alpha/daily-predictions-matrix',
  stock: '/api/stocks/daily-predictions-matrix',
};

function renderMatrixCell(cell: DailyPredictionMatrixCell | null | undefined, longOnlyMode: boolean) {
  if (!cell) {
    return <span className="text-slate-600">—</span>;
  }
  if (longOnlyMode && cell.direction === 'bearish') {
    return <span className="text-slate-500 font-sans">Short Off</span>;
  }

  const isBull = cell.direction === 'bullish';
  const sideLabel = isBull ? 'BUY' : 'SELL';
  const isPending = cell.status === 'PENDING';
  const isHit = cell.status === 'GOAL_HIT' || cell.status === 'STRETCH_GOAL_HIT';
  const isStop = cell.status === 'STOP_HIT' || cell.status === 'MISSED';

  const statusTag =
    cell.status === 'STRETCH_GOAL_HIT'
      ? 'TP2'
      : cell.status === 'GOAL_HIT'
        ? 'TP1'
        : cell.status === 'STOP_HIT'
          ? 'SL'
          : cell.status === 'DIR_CORRECT'
            ? 'DIR OK'
            : cell.status === 'MISSED'
              ? 'MISS'
              : 'Pending';

  const outcomeColor = isPending
    ? 'text-amber-300'
    : isHit
      ? 'text-emerald-400'
      : isStop
        ? 'text-rose-400'
        : 'text-sky-300';

  return (
    <div className="space-y-0.5 whitespace-nowrap">
      <div className="flex items-center gap-1.5 text-[11px]">
        <span className={isBull ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
          {sideLabel}
        </span>
        <span className="text-slate-400">
          {formatPrice(cell.entryPrice)} → {formatPrice(cell.goalPrice)}
        </span>
      </div>
      <div className={`text-[11px] font-semibold ${outcomeColor}`}>
        {isPending ? (
          cell.progressToGoalPct != null
            ? `Pending · ${cell.progressToGoalPct}% done`
            : 'Pending · Active'
        ) : isHit ? (
          <span className={`${cell.status === 'STRETCH_GOAL_HIT' ? 'qb-tp2-badge-hit' : 'qb-tp-badge-hit'} !py-0 !px-1.5 text-[10px] tabular-nums`}>
            {`${statusTag}${cell.returnPct != null ? ` · ${formatPct(cell.returnPct)}` : ''}`}
          </span>
        ) : (
          `${statusTag}${cell.returnPct != null ? ` · ${formatPct(cell.returnPct)}` : ''}`
        )}
      </div>
    </div>
  );
}

export function DailyPredictionMatrixCard({
  assetClass,
  longOnlyMode = false,
  canExportReports = true,
  onSelectSymbol,
  refreshTrigger = 0,
}: DailyPredictionMatrixCardProps) {
  const { getToken } = useAuth();
  const [days, setDays] = useState<DayRangeOption>(7);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllRows, setShowAllRows] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [matrix, setMatrix] = useState<DailyPredictionMatrixReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportingLabel, setExportingLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchMatrixFromApi = useCallback(
    async (targetDays: DayRangeOption, fullExport: boolean): Promise<DailyPredictionMatrixReport> => {
      const token = await getToken();
      const params = new URLSearchParams({
        days: String(targetDays),
        tzOffsetMin: String(new Date().getTimezoneOffset()),
      });
      if (targetDays === 'all') params.set('allHistory', '1');
      if (fullExport) params.set('fullExport', '1');
      if (longOnlyMode) params.set('direction', 'bullish');

      const res = await siteFetch(`${ENDPOINT_BY_CLASS[assetClass]}?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      return (await res.json()) as DailyPredictionMatrixReport;
    },
    [assetClass, longOnlyMode, getToken]
  );

  const loadMatrix = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const json = await fetchMatrixFromApi(days, false);
      setMatrix(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load daily prediction matrix.');
    } finally {
      setLoading(false);
    }
  }, [days, fetchMatrixFromApi]);

  useEffect(() => {
    loadMatrix();
  }, [loadMatrix, refreshTrigger]);

  useEffect(() => {
    setShowAllRows(false);
  }, [days, assetClass]);

  const filteredRows = useMemo(() => {
    if (!matrix) return [];
    const q = searchQuery.trim().toLowerCase();
    return matrix.rows.filter((r) => {
      if (q && !r.symbol.toLowerCase().includes(q) && !r.pair.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [matrix, searchQuery]);

  const visibleRows = useMemo(
    () => (showAllRows ? filteredRows : filteredRows.slice(0, 100)),
    [filteredRows, showAllRows]
  );

  const exportOpts = useMemo(
    () => ({ longOnlyMode, searchQuery }),
    [longOnlyMode, searchQuery]
  );

  const resolveCompleteMatrix = useCallback(
    async (targetDays: DayRangeOption): Promise<DailyPredictionMatrixReport> => {
      if (matrix && targetDays === days && !matrix.ledgerTruncated) {
        return matrix;
      }
      return await fetchMatrixFromApi(targetDays, true);
    },
    [matrix, days, fetchMatrixFromApi]
  );

  const runExport = async (
    label: string,
    targetDays: DayRangeOption,
    exporter: (data: DailyPredictionMatrixReport) => void | Promise<void>
  ) => {
    setExportingLabel(label);
    setError(null);
    try {
      const complete = await resolveCompleteMatrix(targetDays);
      await exporter(complete);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to prepare complete export.');
    } finally {
      setExportingLabel(null);
    }
  };

  const handleDownloadExcel = () =>
    runExport('xlsx', days, (data) => downloadDailyPredictionsExcel(data, exportOpts));

  const handleDownload30DayFullExcel = () =>
    runExport('30d-xlsx', 30, (data) => downloadDailyPredictionsExcel(data, exportOpts));

  const handleDownloadPdf = () =>
    runExport('pdf', days, (data) => downloadDailyPredictionsPdf(data, exportOpts));

  const handleDownloadCsv = () =>
    runExport('csv', days, (data) => {
      const csv = formatDailyPredictionsCsv(data, exportOpts);
      downloadCsvFile(
        `qubrix-${assetClass}-${data.days}d-predictions-sheet-${new Date().toISOString().slice(0, 10)}.csv`,
        csv
      );
    });

  const handleDownloadMd = () =>
    runExport('md', days, (data) => {
      const md = formatDailyPredictionsMarkdown(data, exportOpts);
      downloadMarkdownReport(
        `qubrix-${assetClass}-${data.days}d-predictions-sheet-${new Date().toISOString().slice(0, 10)}.md`,
        md
      );
    });

  const handleDownloadJson = () =>
    runExport('json', days, (data) => {
      downloadJsonFile(
        `qubrix-${assetClass}-${data.days}d-predictions-sheet-${new Date().toISOString().slice(0, 10)}.json`,
        data
      );
    });

  const windowHeading = days === 'all' ? `All ${matrix?.days ?? ''} Days` : `${days} Days`;
  const totalCalls = matrix?.totalCallsInWindow ?? matrix?.ledger.length ?? 0;
  const totalAssets = matrix?.totalAssetsInWindow ?? matrix?.rows.length ?? 0;
  const isBusyExporting = exportingLabel !== null;

  return (
    <section className="rounded-xl qb-panel overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-white/[0.08] space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-semibold text-slate-100 flex items-center gap-2">
              <CalendarRange className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Date-Based One-Line Prediction Tabulation Sheet ({windowHeading.trim()})</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Complete historical side-by-side comparison across every asset — with locked TP1/TP2/SL returns or live Pending progress.
            </p>
            {matrix && (
              <p className="text-[11px] font-mono text-sky-300/90 mt-1 tabular-nums">
                {totalAssets.toLocaleString()} assets · {totalCalls.toLocaleString()} logged calls
                {matrix.radarCallsInWindow != null && matrix.forecastCallsInWindow != null
                  ? ` (${matrix.radarCallsInWindow.toLocaleString()} radar + ${matrix.forecastCallsInWindow.toLocaleString()} ML)`
                  : ''}
                {matrix.earliestDate ? ` · Full history since ${matrix.earliestDate} (${matrix.availableDays ?? matrix.days}d stored)` : ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleDownload30DayFullExcel}
              disabled={isBusyExporting || !canExportReports}
              title="Download Complete 30-Day Multi-Sheet Excel (.xlsx) Workbook (All Assets + All Calls)"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              {exportingLabel === '30d-xlsx' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              <span>{exportingLabel === '30d-xlsx' ? 'Preparing 30D...' : '30D Full Excel'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadExcel}
              disabled={!matrix || isBusyExporting || !canExportReports}
              title="Download Multi-Sheet Excel (.xlsx) Tabulation Report for Active Range"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              {exportingLabel === 'xlsx' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              <span>{exportingLabel === 'xlsx' ? 'Preparing...' : 'Excel (.xlsx)'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!matrix || isBusyExporting || !canExportReports}
              title="Download Landscape PDF Tabulation Sheet"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              {exportingLabel === 'pdf' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              <span>PDF Sheet</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={!matrix || isBusyExporting || !canExportReports}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.08] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Download className="w-3 h-3" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadMd}
              disabled={!matrix || isBusyExporting || !canExportReports}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.08] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Download className="w-3 h-3" />
              <span>.MD</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadJson}
              disabled={!matrix || isBusyExporting || !canExportReports}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.08] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Download className="w-3 h-3" />
              <span>JSON</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#06090F] border border-white/[0.08] text-xs">
            {(
              [
                [2, '2D'],
                [3, '3D'],
                [7, '7 Days'],
                [14, '14 Days'],
                [30, '30 Days'],
                ['all', matrix?.availableDays ? `All (${matrix.availableDays}D)` : 'All History'],
              ] as Array<[DayRangeOption, string]>
            ).map(([dVal, label]) => (
              <button
                key={String(dVal)}
                type="button"
                onClick={() => setDays(dVal)}
                className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  days === dVal
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter asset..."
                aria-label="Filter matrix asset"
                className="pl-8 pr-3 py-1.5 w-44 text-xs font-mono bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              title="Open plain-English guide explaining Graded, Hits, ML Calls, Radar Calls, and colors"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors whitespace-nowrap shrink-0 ${
                showGuide
                  ? 'border-sky-400/50 bg-sky-500/15 text-sky-200 font-semibold'
                  : 'border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.08]'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Guide</span>
            </button>

            <button
              type="button"
              onClick={loadMatrix}
              disabled={loading}
              title="Refresh daily prediction matrix"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] text-xs text-slate-200 hover:bg-white/[0.08] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          </div>
        </div>

        {showGuide && (
          <div className="rounded-lg border border-sky-400/25 bg-[#080D18] p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-100">
                Quick Guide — What Every Column, Term &amp; Color Means
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close guide"
                className="text-slate-400 hover:text-slate-100 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-[11px] leading-relaxed">
              <div className="p-2.5 rounded-md bg-white/[0.03] border border-white/[0.06]">
                <span className="font-semibold text-sky-300">Graded</span>
                <p className="text-slate-400 mt-0.5">
                  Calls whose target window has finished (or already touched TP1, TP2, or SL) and are officially scored against real market candles. Pending calls are not counted here yet.
                </p>
              </div>
              <div className="p-2.5 rounded-md bg-white/[0.03] border border-white/[0.06]">
                <span className="font-semibold text-emerald-300">Hits (TP1 / TP2)</span>
                <p className="text-slate-400 mt-0.5">
                  How many graded calls reached their profit target before hitting Stop-Loss. <strong className="text-emerald-300">TP1</strong> = primary goal hit; <strong className="text-emerald-200">TP2</strong> = stretch goal hit. Shown as <em>Hits / Graded</em>.
                </p>
              </div>
              <div className="p-2.5 rounded-md bg-white/[0.03] border border-white/[0.06]">
                <span className="font-semibold text-indigo-300">ML Calls vs. Radar Calls</span>
                <p className="text-slate-400 mt-0.5">
                  <strong>Radar Calls</strong> come from the live Bull/Bear &amp; Alpha scanner signals. <strong>ML Calls</strong> come from the 12-horizon forecasting engine price-idea snapshots.
                </p>
              </div>
              <div className="p-2.5 rounded-md bg-white/[0.03] border border-white/[0.06]">
                <span className="font-semibold text-emerald-400">DIR OK</span>
                <span className="text-slate-500"> · Blue in Excel</span>
                <p className="text-slate-400 mt-0.5">
                  Price moved in the predicted direction (up for BUY, down for SELL) by expiry, even if it didn&apos;t quite reach the full TP1 target.
                </p>
              </div>
              <div className="p-2.5 rounded-md bg-white/[0.03] border border-white/[0.06]">
                <span className="font-semibold text-rose-400">SL / MISS</span>
                <span className="text-slate-500"> · Red in Excel</span>
                <p className="text-slate-400 mt-0.5">
                  <strong>SL</strong> means price hit the Stop-Loss before reaching TP1. <strong>MISS</strong> means price ended against the predicted direction at expiry without hitting SL.
                </p>
              </div>
              <div className="p-2.5 rounded-md bg-white/[0.03] border border-white/[0.06]">
                <span className="font-semibold text-amber-300">Pending &amp; Avg Locked</span>
                <span className="text-slate-500"> · Amber</span>
                <p className="text-slate-400 mt-0.5">
                  <strong>Pending</strong> calls are still active and show live <em>% done</em> progress toward TP1. <strong>Avg Locked</strong> is the average final return % across settled calls only (never mixed with pending prices).
                </p>
              </div>
            </div>
            <div className="text-[10.5px] font-mono text-slate-400 pt-1 border-t border-white/[0.06]">
              Excel colors: <span className="text-emerald-300">Green = TP1/TP2 Hit &amp; positive %</span> · <span className="text-sky-300">Blue = DIR OK</span> · <span className="text-amber-300">Amber = Pending</span> · <span className="text-rose-300">Red = SL / MISS &amp; negative %</span> · Also included inside the Excel workbook as a <em>Metric Guide</em> tab.
            </div>
          </div>
        )}

        {/* Daily Totals Strip — Shows ALL days in active window with horizontal scroll */}
        {matrix && matrix.dates.length > 0 && (
          <div className="overflow-x-auto pb-1">
            <div className="flex gap-px bg-white/[0.06] rounded-lg overflow-hidden border border-white/[0.06] min-w-max">
              {matrix.dates.map((d) => (
                <div
                  key={d.date}
                  className="p-2.5 bg-[#080C14] text-[11px] font-mono tabular-nums min-w-[144px] shrink-0"
                >
                  <div className="font-sans font-semibold text-slate-200 truncate">{d.label}</div>
                  <div className="mt-0.5 flex items-center justify-between gap-2 text-slate-400">
                    <span>{d.totalPredictions} calls</span>
                    <span className="text-emerald-400">
                      {d.tp1Hits} TP1{d.tp2Hits > 0 ? ` · ${d.tp2Hits} TP2` : ''}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {d.accuracyPct != null ? `Acc ${d.accuracyPct}%` : `${d.pendingCount} pending`}
                    {d.avgLockedReturnPct != null ? ` · ${formatPct(d.avgLockedReturnPct)}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {error ? (
        <div className="p-6 text-xs text-rose-400 text-center">{error}</div>
      ) : loading && !matrix ? (
        <div className="p-8 text-xs text-slate-400 text-center">
          Compiling {days === 'all' ? 'full history' : `${days}-day`} date-based prediction tabulation sheet...
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="p-8 text-xs text-slate-400 text-center">
          No logged predictions found across this window yet.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                  <th className="py-2.5 px-4 sticky left-0 bg-[#080C14] z-10 min-w-[120px]">
                    Asset
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Hits / Graded</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Avg Locked</th>
                  {(matrix?.dates ?? []).map((d) => (
                    <th key={d.date} className="py-2.5 px-3.5 whitespace-nowrap min-w-[185px]">
                      {d.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                {visibleRows.map((row) => (
                  <tr
                    key={row.symbol}
                    onClick={() => onSelectSymbol?.(row.symbol)}
                    className="even:bg-white/[0.02] hover:bg-sky-400/[0.06] cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 font-sans font-semibold text-slate-100 sticky left-0 bg-[#0B1019] z-10 whitespace-nowrap">
                      <div>{row.symbol}</div>
                      <div className="text-[10px] font-mono text-slate-500">
                        {row.totalCalls} calls
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right text-sky-300 whitespace-nowrap">
                      {row.goalHits} / {row.gradedCalls}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-semibold whitespace-nowrap ${
                        row.avgReturnPct == null
                          ? 'text-amber-300'
                          : row.avgReturnPct >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {row.avgReturnPct != null ? formatPct(row.avgReturnPct) : 'Pending'}
                    </td>
                    {(matrix?.dates ?? []).map((d) => (
                      <td key={d.date} className="py-2.5 px-3.5 align-top">
                        {renderMatrixCell(row.cellsByDate[d.date], longOnlyMode)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-white/[0.08] bg-[#080C14]/70 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
            <span>
              Showing {visibleRows.length.toLocaleString()} of {filteredRows.length.toLocaleString()} assets
              {matrix?.ledgerTruncated
                ? ` · Downloads automatically pull all ${totalCalls.toLocaleString()} calls`
                : ` · All ${totalCalls.toLocaleString()} calls loaded`}
            </span>
            {filteredRows.length > 100 && (
              <button
                type="button"
                onClick={() => setShowAllRows((prev) => !prev)}
                className="px-3 py-1 rounded-md border border-sky-400/35 bg-sky-500/10 text-sky-300 font-semibold hover:bg-sky-500/20 transition-colors"
              >
                {showAllRows ? 'Show Top 100' : `Show All ${filteredRows.length.toLocaleString()} Assets`}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
