import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Columns2, Crosshair, LayoutGrid, RefreshCw } from 'lucide-react';
import { Candle, CoinSummaryQuant, ConsensusTradePlan, StockAssetSummary } from '../types/quant.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { formatPct, formatPrice, formatShortDate } from '../utils/format.ts';

interface SplitPaneConfig {
  id: string;
  assetClass: 'crypto' | 'stock';
  symbol: string;
}

interface PaneChartData {
  candles: Candle[];
  ema20: Array<number | null>;
  loading: boolean;
  error: string | null;
}

interface MultiChartSplitViewProps {
  summaries: CoinSummaryQuant[];
  stockSummaries: StockAssetSummary[];
  onSelectCoin: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
}

const SLICE_LEN = 48;

function InteractiveSplitCandleChart({
  candles,
  ema20,
  isDark,
  hoverOffsetFromEnd,
  onHoverOffsetFromEnd,
  consensus,
}: {
  candles: Candle[];
  ema20: Array<number | null>;
  isDark: boolean;
  hoverOffsetFromEnd: number | null;
  onHoverOffsetFromEnd: (offset: number | null) => void;
  consensus?: ConsensusTradePlan | null;
}) {
  const slice = candles.slice(-SLICE_LEN);
  const emaSlice = ema20.slice(-SLICE_LEN);

  if (slice.length < 2) {
    return (
      <div className="h-52 flex items-center justify-center text-xs text-slate-500 font-mono">
        Insufficient candle history
      </div>
    );
  }

  let hi = -Infinity;
  let lo = Infinity;
  for (const c of slice) {
    if (c.high > hi) hi = c.high;
    if (c.low < lo) lo = c.low;
  }
  const span = Math.max(1e-9, hi - lo);
  const w = 480;
  const h = 172;
  const stepX = w / slice.length;

  const priceToY = (p: number) => h - ((p - lo) / span) * (h - 16) - 8;

  const emaPoints = emaSlice
    .map((val, idx) => {
      if (val == null || !Number.isFinite(val)) return null;
      const x = idx * stepX + stepX / 2;
      const y = priceToY(val);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .filter((p): p is string => p !== null)
    .join(' ');

  const hoveredIdx =
    hoverOffsetFromEnd !== null
      ? Math.max(0, Math.min(slice.length - 1, slice.length - 1 - hoverOffsetFromEnd))
      : null;
  const hoveredBar = hoveredIdx !== null ? slice[hoveredIdx] : slice[slice.length - 1];
  const hoveredEma = hoveredIdx !== null ? emaSlice[hoveredIdx] : emaSlice[emaSlice.length - 1];
  const barMovePct =
    hoveredBar.open > 0 ? ((hoveredBar.close - hoveredBar.open) / hoveredBar.open) * 100 : 0;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const fracX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.max(0, Math.min(slice.length - 1, Math.floor(fracX * slice.length)));
    onHoverOffsetFromEnd(slice.length - 1 - idx);
  };

  const renderLevelGuide = (price: number | undefined, color: string, label: string) => {
    if (!price || !Number.isFinite(price) || price < lo || price > hi) return null;
    const y = priceToY(price);
    return (
      <g key={label}>
        <line
          x1={0}
          y1={y}
          x2={w}
          y2={y}
          stroke={color}
          strokeWidth={1}
          strokeDasharray="4 3"
          opacity={0.75}
        />
        <text
          x={w - 4}
          y={Math.max(10, y - 3)}
          textAnchor="end"
          fill={color}
          fontSize="9"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="600"
        >
          {label} {formatPrice(price)}
        </text>
      </g>
    );
  };

  const crosshairX = hoveredIdx !== null ? hoveredIdx * stepX + stepX / 2 : null;
  const crosshairY = hoveredIdx !== null ? priceToY(hoveredBar.close) : null;

  return (
    <div className="space-y-2">
      {/* Live Synchronized OHLC Readout Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-slate-100 dark:bg-[#0B111C] border border-slate-200 dark:border-white/[0.06] text-[11px] font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-2.5 text-slate-600 dark:text-slate-300">
          <span>
            O <strong className="text-slate-900 dark:text-slate-100">{formatPrice(hoveredBar.open)}</strong>
          </span>
          <span>
            H <strong className="text-emerald-600 dark:text-emerald-400">{formatPrice(hoveredBar.high)}</strong>
          </span>
          <span>
            L <strong className="text-rose-600 dark:text-rose-400">{formatPrice(hoveredBar.low)}</strong>
          </span>
          <span>
            C <strong className="text-slate-900 dark:text-slate-100">{formatPrice(hoveredBar.close)}</strong>
          </span>
          <span
            className={
              barMovePct >= 0
                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                : 'text-rose-600 dark:text-rose-400 font-semibold'
            }
          >
            {barMovePct >= 0 ? '+' : ''}
            {barMovePct.toFixed(2)}%
          </span>
          {hoveredEma != null && (
            <span className="text-sky-600 dark:text-sky-400">
              EMA20 {formatPrice(hoveredEma)}
            </span>
          )}
        </div>
        <span className="text-[10px] text-slate-500 dark:text-slate-400">
          {formatShortDate(hoveredBar.timestamp)}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-44 overflow-visible cursor-crosshair select-none"
        preserveAspectRatio="none"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => onHoverOffsetFromEnd(null)}
        aria-label="Synchronized candlestick split pane"
      >
        {/* Subtle horizontal grid */}
        {[0.25, 0.5, 0.75].map((r) => (
          <line
            key={r}
            x1={0}
            y1={h * r}
            x2={w}
            y2={h * r}
            stroke={isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.07)'}
            strokeDasharray="3 3"
          />
        ))}

        {/* Optional MTF Consensus Entry / TP1 / SL guides if within visible range */}
        {consensus && (
          <>
            {renderLevelGuide(consensus.takeProfit1, '#10B981', 'TP1')}
            {renderLevelGuide(consensus.entryPrice, '#38BDF8', 'ENTRY')}
            {renderLevelGuide(consensus.stopLoss, '#F43F5E', 'SL')}
          </>
        )}

        {slice.map((c, idx) => {
          const up = c.close >= c.open;
          const color = up ? '#10B981' : '#F43F5E';
          const cx = idx * stepX + stepX / 2;
          const yHigh = priceToY(c.high);
          const yLow = priceToY(c.low);
          const yOpen = priceToY(c.open);
          const yClose = priceToY(c.close);
          const bodyTop = Math.min(yOpen, yClose);
          const bodyHeight = Math.max(1.5, Math.abs(yOpen - yClose));
          const candleWidth = Math.max(2, stepX * 0.62);
          const isHovered = idx === hoveredIdx;

          return (
            <g key={c.timestamp} opacity={hoveredIdx !== null && !isHovered ? 0.84 : 1}>
              <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth={isHovered ? 1.6 : 1} />
              <rect
                x={cx - candleWidth / 2}
                y={bodyTop}
                width={candleWidth}
                height={bodyHeight}
                fill={color}
                stroke={isHovered ? (isDark ? '#F8FAFC' : '#0F172A') : 'none'}
                strokeWidth={isHovered ? 0.8 : 0}
                rx={0.5}
              />
            </g>
          );
        })}

        {emaPoints && (
          <polyline
            fill="none"
            stroke={isDark ? '#38BDF8' : '#0284C7'}
            strokeWidth={1.6}
            points={emaPoints}
          />
        )}

        {/* Synced Crosshair */}
        {crosshairX !== null && crosshairY !== null && (
          <g>
            <line
              x1={crosshairX}
              y1={0}
              x2={crosshairX}
              y2={h}
              stroke={isDark ? 'rgba(56, 189, 248, 0.7)' : 'rgba(2, 132, 199, 0.7)'}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <line
              x1={0}
              y1={crosshairY}
              x2={w}
              y2={crosshairY}
              stroke={isDark ? 'rgba(148, 163, 184, 0.5)' : 'rgba(71, 85, 105, 0.45)'}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <circle
              cx={crosshairX}
              cy={crosshairY}
              r={3}
              fill={isDark ? '#38BDF8' : '#0284C7'}
            />
          </g>
        )}
      </svg>
    </div>
  );
}

export function MultiChartSplitView({
  summaries,
  stockSummaries,
  onSelectCoin,
  onSelectStock,
}: MultiChartSplitViewProps) {
  const { getToken } = useAuth();
  const { hasFeature } = useAccessControl();
  const { isDark } = useTheme();

  const cryptoAllowed = hasFeature('crypto_market_suite');
  const stockAllowed = hasFeature('stock_market_suite') && stockSummaries.length > 0;

  const [layout, setLayout] = useState<'2up' | '4up'>('4up');
  const [timeframe, setTimeframe] = useState<'15m' | '1h' | '4h' | '1d'>('1h');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [syncCrosshair, setSyncCrosshair] = useState(true);
  const [hoverOffsetFromEnd, setHoverOffsetFromEnd] = useState<number | null>(null);

  const [panes, setPanes] = useState<SplitPaneConfig[]>(() => {
    const firstC = summaries[0]?.asset.symbol || 'BTC';
    const secondC = summaries[1]?.asset.symbol || 'ETH';
    const thirdC = summaries[2]?.asset.symbol || 'SOL';
    const firstS = stockSummaries[0]?.symbol || 'NVDA';
    const secondS = stockSummaries[1]?.symbol || 'SPY';
    if (!cryptoAllowed && stockAllowed) {
      return [
        { id: 'p1', assetClass: 'stock', symbol: firstS },
        { id: 'p2', assetClass: 'stock', symbol: secondS },
        { id: 'p3', assetClass: 'stock', symbol: stockSummaries[2]?.symbol || 'AAPL' },
        { id: 'p4', assetClass: 'stock', symbol: stockSummaries[3]?.symbol || 'MSFT' },
      ];
    }
    return [
      { id: 'p1', assetClass: 'crypto', symbol: firstC },
      { id: 'p2', assetClass: 'crypto', symbol: secondC },
      { id: 'p3', assetClass: 'crypto', symbol: thirdC },
      {
        id: 'p4',
        assetClass: stockAllowed ? 'stock' : 'crypto',
        symbol: stockAllowed ? firstS : summaries[3]?.asset.symbol || 'XRP',
      },
    ];
  });

  const [paneCharts, setPaneCharts] = useState<Record<string, PaneChartData>>({});

  const visiblePanes = layout === '2up' ? panes.slice(0, 2) : panes;

  useEffect(() => {
    let cancelled = false;
    visiblePanes.forEach(async (pane) => {
      setPaneCharts((prev) => ({
        ...prev,
        [pane.id]: {
          candles: prev[pane.id]?.candles || [],
          ema20: prev[pane.id]?.ema20 || [],
          loading: true,
          error: null,
        },
      }));
      try {
        const token = await getToken();
        const url =
          pane.assetClass === 'stock'
            ? `/api/stocks/chart/${pane.symbol}?timeframe=${timeframe}`
            : `/api/quant/chart/${pane.symbol}?timeframe=${timeframe}`;
        const res = await siteFetch(url, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = await res.json();
        if (!cancelled) {
          const candles = Array.isArray(json.candles) ? (json.candles as Candle[]) : [];
          const series = Array.isArray(json.technicals?.series)
            ? (json.technicals.series as Array<{ ema20?: number | null }>)
            : [];
          setPaneCharts((prev) => ({
            ...prev,
            [pane.id]: {
              candles,
              ema20: series.map((s) => s.ema20 ?? null),
              loading: false,
              error: null,
            },
          }));
        }
      } catch (err) {
        if (!cancelled) {
          setPaneCharts((prev) => ({
            ...prev,
            [pane.id]: {
              candles: [],
              ema20: [],
              loading: false,
              error: err instanceof Error ? err.message : 'Chart unavailable',
            },
          }));
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    layout,
    timeframe,
    reloadNonce,
    panes.map((p) => `${p.id}:${p.assetClass}:${p.symbol}`).join('|'),
    getToken,
  ]);

  const cryptoMap = useMemo(
    () => new Map(summaries.map((s) => [s.asset.symbol, s])),
    [summaries]
  );
  const stockMap = useMemo(
    () => new Map(stockSummaries.map((s) => [s.symbol, s])),
    [stockSummaries]
  );

  const updatePane = (id: string, next: Partial<SplitPaneConfig>) => {
    setPanes((prev) => prev.map((p) => (p.id === id ? { ...p, ...next } : p)));
  };

  return (
    <div className="space-y-5">
      {/* Control Toolbar */}
      <section className="p-4 sm:p-5 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-slate-50">
            Synchronized Multi-Chart Split Desk
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Compare up to 4 Crypto &amp; Equity assets simultaneously with synced crosshair scrubbing, live OHLC readouts &amp; MTF setups
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSyncCrosshair((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
              syncCrosshair
                ? 'border-sky-400/45 bg-sky-500/15 text-sky-700 dark:text-sky-200'
                : 'border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-slate-600 dark:text-slate-400'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            Sync Crosshair {syncCrosshair ? 'ON' : 'OFF'}
          </button>

          <div className="flex items-center gap-0.5 p-1 bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setLayout('2up')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors ${
                layout === '2up'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" /> 2-Up
            </button>
            <button
              type="button"
              onClick={() => setLayout('4up')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors ${
                layout === '4up'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> 4-Up
            </button>
          </div>

          <div className="flex items-center gap-0.5 p-1 bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] rounded-lg text-xs font-mono">
            {(['15m', '1h', '4h', '1d'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  timeframe === tf
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07] whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Sync Refresh
          </button>
        </div>
      </section>

      {/* Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {visiblePanes.map((pane) => {
          const chart = paneCharts[pane.id];
          const cryptoInfo = pane.assetClass === 'crypto' ? cryptoMap.get(pane.symbol) : undefined;
          const stockInfo = pane.assetClass === 'stock' ? stockMap.get(pane.symbol) : undefined;
          const livePrice = stockInfo?.currentPrice ?? cryptoInfo?.asset.currentPrice ?? null;
          const changePct = stockInfo?.change1dPct ?? cryptoInfo?.asset.change24hPct ?? null;
          const consensus = stockInfo?.consensusPlan ?? cryptoInfo?.consensusPlan ?? null;

          return (
            <section key={pane.id} className="rounded-xl qb-panel overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {cryptoAllowed && stockAllowed && (
                    <div className="inline-flex rounded bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.1] p-0.5 text-[10px] font-mono">
                      <button
                        type="button"
                        onClick={() =>
                          updatePane(pane.id, {
                            assetClass: 'crypto',
                            symbol: summaries[0]?.asset.symbol || 'BTC',
                          })
                        }
                        className={`px-1.5 py-0.5 rounded ${
                          pane.assetClass === 'crypto'
                            ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300 font-semibold'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        Crypto
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updatePane(pane.id, {
                            assetClass: 'stock',
                            symbol: stockSummaries[0]?.symbol || 'NVDA',
                          })
                        }
                        className={`px-1.5 py-0.5 rounded ${
                          pane.assetClass === 'stock'
                            ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300 font-semibold'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        Stock
                      </button>
                    </div>
                  )}

                  <select
                    value={pane.symbol}
                    onChange={(e) => updatePane(pane.id, { symbol: e.target.value })}
                    className="px-2.5 py-1 text-xs font-mono font-bold bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-md text-slate-900 dark:text-slate-100"
                  >
                    {pane.assetClass === 'stock' && stockAllowed
                      ? stockSummaries.map((s) => (
                          <option key={s.symbol} value={s.symbol}>
                            {s.symbol} · {s.name.slice(0, 18)}
                          </option>
                        ))
                      : summaries.map((s) => (
                          <option key={s.asset.symbol} value={s.asset.symbol}>
                            {s.asset.symbol}/USDT
                          </option>
                        ))}
                  </select>

                  {consensus && (
                    <span
                      className={`font-mono text-[11px] font-bold ${
                        consensus.action === 'LONG'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : consensus.action === 'SHORT'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-300'
                      }`}
                    >
                      {consensus.action} ({consensus.alignedTimeframes}/{consensus.totalTimeframes})
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {livePrice != null && (
                    <div className="text-right font-mono tabular-nums text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatPrice(livePrice)}
                      </span>
                      {changePct != null && (
                        <span
                          className={`ml-1.5 ${
                            changePct >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatPct(changePct)}
                        </span>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      pane.assetClass === 'stock'
                        ? onSelectStock(pane.symbol)
                        : onSelectCoin(pane.symbol)
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-500/35 bg-sky-500/10 text-[11px] font-medium text-sky-700 dark:text-sky-200 hover:bg-sky-500/20"
                  >
                    Deep Desk <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div className="p-4 bg-white dark:bg-[#070B12] flex-1">
                {chart?.loading && (!chart.candles || chart.candles.length === 0) ? (
                  <div className="h-52 flex items-center justify-center text-xs text-slate-500 font-mono">
                    Loading {pane.symbol} {timeframe} candles...
                  </div>
                ) : chart?.error ? (
                  <div className="h-52 flex items-center justify-center text-xs text-rose-500 font-mono">
                    {chart.error}
                  </div>
                ) : (
                  <InteractiveSplitCandleChart
                    candles={chart?.candles || []}
                    ema20={chart?.ema20 || []}
                    isDark={isDark}
                    hoverOffsetFromEnd={syncCrosshair ? hoverOffsetFromEnd : null}
                    onHoverOffsetFromEnd={(offset) => {
                      if (syncCrosshair) setHoverOffsetFromEnd(offset);
                    }}
                    consensus={consensus}
                  />
                )}
              </div>

              <div className="px-4 py-2 border-t border-slate-200 dark:border-white/[0.06] bg-slate-50 dark:bg-[#080C14] flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <span>TF: {timeframe} · Sky: EMA20</span>
                {consensus && (
                  <span className="truncate ml-2">
                    Entry {formatPrice(consensus.entryPrice)} · TP1 {formatPrice(consensus.takeProfit1)} · SL{' '}
                    {formatPrice(consensus.stopLoss)}
                  </span>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
