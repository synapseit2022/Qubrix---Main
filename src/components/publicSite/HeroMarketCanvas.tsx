import { useState } from 'react';
import { motion } from 'motion/react';
import { formatPct, formatPrice } from '../../utils/format.ts';

interface HeroMarketCanvasProps {
  liveSpotAnchor?: {
    symbol: string;
    price: number;
    change24hPct: number;
    signalLabel: string;
  } | null;
}

const CANDLES = [
  { x: 42, o: 178, c: 162, h: 150, l: 190, up: true },
  { x: 64, o: 162, c: 170, h: 156, l: 181, up: false },
  { x: 86, o: 170, c: 150, h: 141, l: 175, up: true },
  { x: 108, o: 150, c: 156, h: 144, l: 167, up: false },
  { x: 130, o: 156, c: 139, h: 129, l: 162, up: true },
  { x: 152, o: 139, c: 146, h: 131, l: 155, up: false },
  { x: 174, o: 146, c: 126, h: 118, l: 151, up: true },
  { x: 196, o: 126, c: 132, h: 119, l: 141, up: false },
  { x: 218, o: 132, c: 116, h: 107, l: 138, up: true },
  { x: 240, o: 116, c: 121, h: 108, l: 130, up: false },
  { x: 262, o: 121, c: 102, h: 94, l: 125, up: true },
  { x: 284, o: 102, c: 109, h: 95, l: 118, up: false },
  { x: 306, o: 109, c: 92, h: 83, l: 114, up: true },
  { x: 328, o: 92, c: 97, h: 84, l: 106, up: false },
  { x: 350, o: 97, c: 82, h: 74, l: 101, up: true },
];

const PARTICLES = [
  { cx: 56, cy: 62, r: 1.8, color: '#35D5F2' },
  { cx: 148, cy: 84, r: 1.5, color: '#4D8DFF' },
  { cx: 244, cy: 52, r: 2, color: '#00D084' },
  { cx: 368, cy: 136, r: 1.8, color: '#35D5F2' },
  { cx: 432, cy: 76, r: 1.6, color: '#00D084' },
  { cx: 492, cy: 146, r: 1.5, color: '#4D8DFF' },
  { cx: 520, cy: 64, r: 1.9, color: '#35D5F2' },
];

const REGIMES = {
  baseline: {
    label: 'Mean Regime',
    median: 'M 350 82 Q 406 72 454 64 T 540 50',
    upper: 'M 350 82 Q 406 54 454 38 T 540 20',
    lower: 'M 350 82 Q 406 90 454 96 T 540 108',
    cone: 'M 350 82 Q 406 54 454 38 T 540 20 L 540 108 Q 492 98 454 96 T 350 82 Z',
    horizonNote: 'Illustrative 75% Envelope',
  },
  expansion: {
    label: 'Volatility Expansion',
    median: 'M 350 82 Q 406 66 454 52 T 540 34',
    upper: 'M 350 82 Q 406 42 454 22 T 540 10',
    lower: 'M 350 82 Q 406 96 454 108 T 540 128',
    cone: 'M 350 82 Q 406 42 454 22 T 540 10 L 540 128 Q 492 114 454 108 T 350 82 Z',
    horizonNote: 'Illustrative Wide Variance Band',
  },
} as const;

export function HeroMarketCanvas({ liveSpotAnchor }: HeroMarketCanvasProps) {
  const [regime, setRegime] = useState<keyof typeof REGIMES>('baseline');
  const active = REGIMES[regime];

  return (
    <div className="relative rounded-2xl qx-surface overflow-hidden p-4 sm:p-5 flex flex-col justify-between min-h-[340px] lg:min-h-[410px]">
      {/* Subtle moving light streak */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px overflow-hidden"
      >
        <div className="qx-light-streak w-1/2 h-full bg-gradient-to-r from-transparent via-[#35D5F2]/70 to-transparent" />
      </div>

      {/* Top Interactive Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b qx-hairline relative z-10">
        <div className="text-[11px] font-mono qx-text-muted flex items-center gap-2">
          <span className="text-[#00D084] font-semibold">Forecast Envelope</span>
          <span aria-hidden="true">·</span>
          <span>Illustrative Model Geometry</span>
        </div>
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0B1018] border qx-hairline">
          <button
            type="button"
            onClick={() => setRegime('baseline')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              regime === 'baseline'
                ? 'bg-white dark:bg-[#151E2B] text-slate-900 dark:text-[#F4F7FB] shadow-xs'
                : 'qx-text-muted hover:text-slate-900 dark:hover:text-[#F4F7FB]'
            }`}
          >
            Mean Regime
          </button>
          <button
            type="button"
            onClick={() => setRegime('expansion')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              regime === 'expansion'
                ? 'bg-white dark:bg-[#151E2B] text-slate-900 dark:text-[#F4F7FB] shadow-xs'
                : 'qx-text-muted hover:text-slate-900 dark:hover:text-[#F4F7FB]'
            }`}
          >
            Volatility Cone
          </button>
        </div>
      </div>

      {/* Main Custom SVG Quantitative Visualization */}
      <div className="relative flex-1 my-2 flex items-center">
        <svg
          viewBox="0 0 560 220"
          className="w-full h-full max-h-[260px]"
          role="img"
          aria-label="Illustrative quantitative market candlestick chart with forecast probability envelope and indicator lines"
        >
          <defs>
            <linearGradient id="qxForecastFill" x1="350" y1="0" x2="545" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4D8DFF" stopOpacity="0.28" />
              <stop offset="65%" stopColor="#35D5F2" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#00D084" stopOpacity="0.06" />
            </linearGradient>
            <linearGradient id="qxPriceGrad" x1="30" y1="0" x2="360" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4D8DFF" />
              <stop offset="60%" stopColor="#35D5F2" />
              <stop offset="100%" stopColor="#00D084" />
            </linearGradient>
          </defs>

          {/* Subtle Precision Grid */}
          {[40, 80, 120, 160, 200].map((y) => (
            <line
              key={`h-${y}`}
              x1="20"
              y1={y}
              x2="545"
              y2={y}
              stroke="currentColor"
              className="text-slate-300/60 dark:text-white/[0.055]"
              strokeWidth="1"
            />
          ))}
          {[80, 160, 240, 320, 350, 440, 520].map((x) => (
            <line
              key={`v-${x}`}
              x1={x}
              y1="14"
              x2={x}
              y2="206"
              stroke="currentColor"
              className="text-slate-300/50 dark:text-white/[0.045]"
              strokeWidth="1"
              strokeDasharray={x === 350 ? '4 4' : undefined}
            />
          ))}

          {/* Volume Histogram Base */}
          {CANDLES.map((c, idx) => {
            const barH = 10 + ((idx * 17) % 24);
            return (
              <rect
                key={`vol-${idx}`}
                x={c.x - 4}
                y={204 - barH}
                width="8"
                height={barH}
                rx="1"
                fill={c.up ? '#00D084' : '#FF647C'}
                fillOpacity="0.18"
              />
            );
          })}

          {/* Technical Indicator Ribbon (EMA 21 / Basis) */}
          <path
            d="M 38 182 Q 112 162 174 140 T 284 114 T 350 94"
            fill="none"
            stroke="#4D8DFF"
            strokeWidth="1.25"
            strokeOpacity="0.65"
          />

          {/* Candlesticks */}
          {CANDLES.map((c, idx) => {
            const top = Math.min(c.o, c.c);
            const h = Math.max(4, Math.abs(c.o - c.c));
            const color = c.up ? '#00D084' : '#FF647C';
            return (
              <motion.g
                key={idx}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: idx * 0.025 }}
              >
                <line x1={c.x} y1={c.h} x2={c.x} y2={c.l} stroke={color} strokeWidth="1.35" strokeOpacity="0.75" />
                <rect x={c.x - 4.5} y={top} width="9" height={h} rx="1.5" fill={color} fillOpacity="0.92" />
              </motion.g>
            );
          })}

          {/* Primary Connected Market Line */}
          <motion.path
            d="M 42 170 L 86 150 L 130 139 L 174 126 L 218 116 L 262 102 L 306 92 L 350 82"
            fill="none"
            stroke="url(#qxPriceGrad)"
            strokeWidth="2.2"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
          />

          {/* Forecast Cone & Median Projection */}
          <motion.path
            key={`cone-${regime}`}
            d={active.cone}
            fill="url(#qxForecastFill)"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.45 }}
          />
          <motion.path
            key={`upper-${regime}`}
            d={active.upper}
            fill="none"
            stroke="#35D5F2"
            strokeWidth="1.15"
            strokeOpacity="0.65"
            strokeDasharray="4 4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.45 }}
          />
          <motion.path
            key={`lower-${regime}`}
            d={active.lower}
            fill="none"
            stroke="#FF647C"
            strokeWidth="1.15"
            strokeOpacity="0.55"
            strokeDasharray="4 4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.45 }}
          />
          <motion.path
            key={`med-${regime}`}
            d={active.median}
            fill="none"
            stroke="#00D084"
            strokeWidth="2"
            className="qx-flow-line"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.45 }}
          />

          {/* Current Anchor Node */}
          <circle cx="350" cy="82" r="9" fill="#35D5F2" fillOpacity="0.18" />
          <circle cx="350" cy="82" r="4" fill="#F4F7FB" stroke="#00D084" strokeWidth="2" />

          {/* Floating Data Particles */}
          {PARTICLES.map((p, i) => (
            <circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill={p.color} fillOpacity="0.55" />
          ))}

          {/* Horizon Labels */}
          <text x="24" y="216" className="fill-slate-500 dark:fill-[#929EAF]" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
            Historical Context (OHLCV)
          </text>
          <text x="358" y="216" className="fill-cyan-700 dark:fill-[#35D5F2]" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
            Forecast Horizon · T+1 to T+N
          </text>
        </svg>

        {/* Subtle Floating Metric Overlay (Single Live Anchor if available) */}
        <div className="qx-float-a hidden sm:block absolute top-2 right-2 px-3 py-2 rounded-lg qx-surface-elevated backdrop-blur-sm">
          <div className="text-[10px] font-mono qx-text-muted">
            {liveSpotAnchor ? `${liveSpotAnchor.symbol} · Live Feed Anchor` : 'Demo Reference · BTC-USD'}
          </div>
          <div className="flex items-baseline gap-2 mt-0.5 font-mono tabular-nums">
            <span className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB]">
              {liveSpotAnchor ? formatPrice(liveSpotAnchor.price) : 'Simulated Scale'}
            </span>
            {liveSpotAnchor && (
              <span
                className={`text-[11px] font-semibold ${
                  liveSpotAnchor.change24hPct >= 0
                    ? 'text-emerald-600 dark:text-[#00D084]'
                    : 'text-rose-600 dark:text-[#FF647C]'
                }`}
              >
                {formatPct(liveSpotAnchor.change24hPct)}
              </span>
            )}
          </div>
        </div>

        <div className="qx-float-b hidden sm:block absolute bottom-8 left-3 px-2.5 py-1.5 rounded-lg qx-surface-elevated backdrop-blur-sm text-[10px] font-mono qx-text-muted">
          {active.horizonNote}
        </div>
      </div>

      {/* Bottom Analytical Footnote Strip */}
      <div className="grid grid-cols-3 gap-3 pt-3 border-t qx-hairline text-[11px] font-mono">
        <div>
          <div className="qx-text-muted">Input Basis</div>
          <div className="text-slate-900 dark:text-[#F4F7FB] font-semibold mt-0.5">OHLCV + Order Flow</div>
        </div>
        <div>
          <div className="qx-text-muted">Target Bands</div>
          <div className="text-sky-700 dark:text-[#35D5F2] font-semibold mt-0.5">Confidence Cones</div>
        </div>
        <div>
          <div className="qx-text-muted">Validation</div>
          <div className="text-emerald-700 dark:text-[#00D084] font-semibold mt-0.5">Walk-Forward Graded</div>
        </div>
      </div>
    </div>
  );
}
