import { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

type AssetKey = 'BTC' | 'ETH' | 'SOL' | 'SPY' | 'NVDA';
type HorizonKey = '4H' | '24H' | '7D' | '30D';

const ASSET_BASE: Record<AssetKey, { name: string; base: number; vol: number; kind: string }> = {
  BTC: { name: 'Bitcoin', base: 100, vol: 2.2, kind: 'Crypto Spot' },
  ETH: { name: 'Ethereum', base: 100, vol: 2.8, kind: 'Crypto Spot' },
  SOL: { name: 'Solana', base: 100, vol: 4.1, kind: 'Crypto Perp' },
  SPY: { name: 'S&P 500 ETF', base: 100, vol: 0.9, kind: 'US Equity ETF' },
  NVDA: { name: 'NVIDIA Corp', base: 100, vol: 1.9, kind: 'US Equity' },
};

const HORIZON_SCALE: Record<HorizonKey, { label: string; spread: number; drift: number }> = {
  '4H': { label: '4 Hours', spread: 1.0, drift: 0.35 },
  '24H': { label: '24 Hours', spread: 1.85, drift: 0.8 },
  '7D': { label: '7 Days', spread: 3.1, drift: 1.4 },
  '30D': { label: '30 Days', spread: 5.2, drift: 2.2 },
};

function buildSeries(asset: AssetKey, horizon: HorizonKey) {
  const cfg = ASSET_BASE[asset];
  const h = HORIZON_SCALE[horizon];
  const histOffsets = [-2.4, -1.7, -2.1, -0.9, -1.2, -0.4, -0.8, 0.2, -0.3, 0];
  const pts: Array<{
    step: string;
    historical: number | null;
    median: number | null;
    bandBase: number | null;
    bandWidth: number | null;
    upper: number | null;
    lower: number | null;
  }> = [];

  histOffsets.forEach((off, i) => {
    const val = Number((cfg.base + off * cfg.vol * 0.48).toFixed(2));
    const isAnchor = i === histOffsets.length - 1;
    pts.push({
      step: isAnchor ? 'Now' : `T-${histOffsets.length - 1 - i}`,
      historical: val,
      median: isAnchor ? val : null,
      bandBase: isAnchor ? val : null,
      bandWidth: isAnchor ? 0 : null,
      upper: isAnchor ? val : null,
      lower: isAnchor ? val : null,
    });
  });

  for (let k = 1; k <= 6; k++) {
    const frac = k / 6;
    const med = Number((cfg.base + h.drift * frac * cfg.vol * 0.52).toFixed(2));
    const cone = Number((Math.sqrt(frac) * h.spread * cfg.vol * 0.62).toFixed(2));
    pts.push({
      step: `F+${k}`,
      historical: null,
      median: med,
      bandBase: Number((med - cone).toFixed(2)),
      bandWidth: Number((cone * 2).toFixed(2)),
      upper: Number((med + cone).toFixed(2)),
      lower: Number((med - cone).toFixed(2)),
    });
  }
  return pts;
}

export function InteractiveForecastChart({ compact = false }: { compact?: boolean }) {
  const [asset, setAsset] = useState<AssetKey>('BTC');
  const [horizon, setHorizon] = useState<HorizonKey>('24H');

  const data = useMemo(() => buildSeries(asset, horizon), [asset, horizon]);
  const info = ASSET_BASE[asset];
  const lastPt = data[data.length - 1];

  return (
    <div className="qx-surface rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b qx-hairline pb-4">
        <div className="space-y-1">
          <div className="text-[11px] font-mono qx-text-muted flex flex-wrap items-center gap-2">
            <span className="text-[#35D5F2] font-semibold">Normalized Index (Now = 100)</span>
            <span aria-hidden="true">·</span>
            <span>Simulated / Illustrative Demo Data</span>
          </div>
          <h3 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
            {info.name} ({asset}) · {HORIZON_SCALE[horizon].label} Forecast Envelope
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1018] border qx-hairline">
            {(['BTC', 'ETH', 'SOL', 'SPY', 'NVDA'] as AssetKey[]).map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => setAsset(sym)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold transition-colors whitespace-nowrap ${
                  asset === sym
                    ? 'bg-white dark:bg-[#151E2B] text-slate-900 dark:text-[#F4F7FB] shadow-xs'
                    : 'qx-text-muted hover:text-slate-900 dark:hover:text-[#F4F7FB]'
                }`}
              >
                {sym}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1018] border qx-hairline">
            {(['4H', '24H', '7D', '30D'] as HorizonKey[]).map((hKey) => (
              <button
                key={hKey}
                type="button"
                onClick={() => setHorizon(hKey)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold transition-colors whitespace-nowrap ${
                  horizon === hKey
                    ? 'bg-[#4D8DFF]/15 text-[#2563EB] dark:text-[#4D8DFF]'
                    : 'qx-text-muted hover:text-slate-900 dark:hover:text-[#F4F7FB]'
                }`}
              >
                {hKey}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={compact ? 'h-56 w-full' : 'h-72 w-full'}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 12, left: -14, bottom: 4 }}>
            <defs>
              <linearGradient id="qxBandGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#4D8DFF" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#00D084" stopOpacity="0.16" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
            <XAxis
              dataKey="step"
              tick={{ fontSize: 10, fill: '#929EAF', fontFamily: 'JetBrains Mono, monospace' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={['dataMin - 2', 'dataMax + 2']}
              tick={{ fontSize: 10, fill: '#929EAF', fontFamily: 'JetBrains Mono, monospace' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0B1018',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: '10px',
                fontSize: '11px',
                fontFamily: 'JetBrains Mono, monospace',
                color: '#F4F7FB',
              }}
              formatter={(value, name) => {
                if (name === 'bandBase' || name === 'bandWidth') return [null, null];
                const labelMap: Record<string, string> = {
                  historical: 'Historical Index',
                  median: 'Median Path (Demo)',
                  upper: 'Upper Bound',
                  lower: 'Lower Bound',
                };
                return [Number(value).toFixed(2), labelMap[String(name)] ?? String(name)];
              }}
            />
            <Area
              type="monotone"
              dataKey="bandBase"
              stackId="cone"
              stroke="none"
              fill="transparent"
              isAnimationActive={false}
            />
            <Area
              type="monotone"
              dataKey="bandWidth"
              stackId="cone"
              stroke="none"
              fill="url(#qxBandGrad)"
              isAnimationActive={true}
            />
            <Line
              type="monotone"
              dataKey="historical"
              stroke="#4D8DFF"
              strokeWidth={2.2}
              dot={false}
              connectNulls={false}
            />
            <Line
              type="monotone"
              dataKey="median"
              stroke="#00D084"
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={{ r: 2.5, fill: '#00D084' }}
              connectNulls={false}
            />
            <Line
              type="monotone"
              dataKey="upper"
              stroke="#35D5F2"
              strokeWidth={1}
              strokeOpacity={0.55}
              dot={false}
              connectNulls={false}
            />
            <Line
              type="monotone"
              dataKey="lower"
              stroke="#FF647C"
              strokeWidth={1}
              strokeOpacity={0.55}
              dot={false}
              connectNulls={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t qx-hairline text-xs font-mono tabular-nums">
        <div>
          <div className="qx-text-muted text-[11px]">Asset Class</div>
          <div className="font-semibold text-slate-900 dark:text-[#F4F7FB] mt-0.5">{info.kind}</div>
        </div>
        <div>
          <div className="qx-text-muted text-[11px]">Demo Median End</div>
          <div className="font-semibold text-emerald-700 dark:text-[#00D084] mt-0.5">
            {lastPt.median?.toFixed(2)}
          </div>
        </div>
        <div>
          <div className="qx-text-muted text-[11px]">Upper / Lower Range</div>
          <div className="font-semibold text-slate-900 dark:text-[#F4F7FB] mt-0.5">
            {lastPt.upper?.toFixed(1)} / {lastPt.lower?.toFixed(1)}
          </div>
        </div>
        <div>
          <div className="qx-text-muted text-[11px]">Data Disclosure</div>
          <div className="font-semibold text-amber-700 dark:text-[#F5B942] mt-0.5">Illustrative Only</div>
        </div>
      </div>
    </div>
  );
}

const FLOW_DEMO = [
  { t: '00:00', price: 96.4, ema: 96.1, oiDelta: 12 },
  { t: '04:00', price: 97.2, ema: 96.4, oiDelta: 24 },
  { t: '08:00', price: 96.9, ema: 96.6, oiDelta: -8 },
  { t: '12:00', price: 98.1, ema: 97.0, oiDelta: 31 },
  { t: '16:00', price: 98.8, ema: 97.5, oiDelta: 22 },
  { t: '20:00', price: 99.4, ema: 98.1, oiDelta: 18 },
  { t: '24:00', price: 100.2, ema: 98.7, oiDelta: 29 },
];

export function CryptoOrderFlowChart() {
  return (
    <div className="qx-surface rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-mono qx-text-muted">
            Perpetual Structure Example · Simulated Series
          </div>
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F4F7FB] mt-0.5">
            Price Trend vs. EMA Basis &amp; Open Interest Delta
          </h3>
        </div>
        <span className="text-[11px] font-mono text-amber-700 dark:text-[#F5B942]">Demo Data</span>
      </div>
      <div className="h-60 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={FLOW_DEMO} margin={{ top: 8, right: 8, left: -16, bottom: 2 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
            <XAxis dataKey="t" tick={{ fontSize: 10, fill: '#929EAF' }} axisLine={false} tickLine={false} />
            <YAxis yAxisId="left" domain={[95, 102]} tick={{ fontSize: 10, fill: '#929EAF' }} axisLine={false} tickLine={false} />
            <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10, fill: '#929EAF' }} axisLine={false} tickLine={false} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0B1018',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: '10px',
                fontSize: '11px',
                color: '#F4F7FB',
              }}
            />
            <Bar yAxisId="right" dataKey="oiDelta" name="OI Delta (Demo)" fill="#4D8DFF" fillOpacity={0.32} radius={[3, 3, 0, 0]} />
            <Line yAxisId="left" type="monotone" dataKey="price" name="Price Index" stroke="#00D084" strokeWidth={2.2} dot={{ r: 2.5 }} />
            <Line yAxisId="left" type="monotone" dataKey="ema" name="EMA Basis" stroke="#35D5F2" strokeWidth={1.6} dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

const EQUITY_SECTORS = [
  { sector: 'Semis / AI', rel: 1.8 },
  { sector: 'Mega Tech', rel: 1.2 },
  { sector: 'Industrials', rel: 0.6 },
  { sector: 'Financials', rel: 0.3 },
  { sector: 'Healthcare', rel: -0.2 },
  { sector: 'Energy', rel: -0.7 },
];

export function EquityMacroChart() {
  return (
    <div className="qx-surface rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-mono qx-text-muted">
            Relative Sector Dispersion · Illustrative Equity Snapshot
          </div>
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F4F7FB] mt-0.5">
            US Sector Relative Strength vs. Broad Index (%)
          </h3>
        </div>
        <span className="text-[11px] font-mono text-amber-700 dark:text-[#F5B942]">Illustrative</span>
      </div>
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={EQUITY_SECTORS} layout="vertical" margin={{ top: 4, right: 20, left: 16, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" horizontal={false} />
            <XAxis type="number" tick={{ fontSize: 10, fill: '#929EAF' }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="sector" width={86} tick={{ fontSize: 11, fill: '#929EAF' }} axisLine={false} tickLine={false} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0B1018',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: '10px',
                fontSize: '11px',
                color: '#F4F7FB',
              }}
              formatter={(v) => [`${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(1)}%`, 'Rel. Strength (Demo)']}
            />
            <Bar dataKey="rel" fill="#4D8DFF" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
