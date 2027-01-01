import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, CheckCircle2, Layers, ShieldCheck, FlaskConical } from 'lucide-react';
import { QX_EASE } from './MotionPrimitives.tsx';

const ENGINE_NODES = [
  {
    step: '01',
    title: 'Market Data',
    subtitle: 'Ingestion Layer',
    desc: 'Multi-venue spot, perpetual futures, Alpha innovation tokens, and US equity session feeds normalized with timestamp alignment and outlier rejection.',
    outputs: ['Binance & Bybit OHLCV', 'Open interest & funding', 'Equity session calendars'],
  },
  {
    step: '02',
    title: 'Quantitative Analysis',
    subtitle: 'Feature Engine',
    desc: 'Computes technical indicators, Bollinger-Keltner volatility squeezes, Volume Profile (VPVR) liquidity nodes, and Smart Money structure levels.',
    outputs: ['VPVR HVN / VAL / VAH', 'Multi-timeframe trend slope', 'Liquidity sweep detection'],
  },
  {
    step: '03',
    title: 'Forecasting Models',
    subtitle: 'Horizon Ensembles',
    desc: 'Generates probabilistic price trajectories across distinct horizons with median estimates and uncertainty cones tailored to each asset regime.',
    outputs: ['Horizon-matched candles', 'Confidence intervals', 'Regime-aware scaling'],
  },
  {
    step: '04',
    title: 'Validation Engine',
    subtitle: 'Closed-Loop Audit',
    desc: 'Logs forecasts with timestamps prior to horizon expiry and evaluates realized exchange OHLCV bars to measure historical calibration transparently.',
    outputs: ['Zero future leakage', 'Separate Crypto / Alpha logs', 'Triple-Barrier outcome audit'],
  },
  {
    step: '05',
    title: 'Risk Intelligence',
    subtitle: 'Guardrail Filters',
    desc: 'Applies conflict gates when higher and lower timeframes disagree, screens thin Alpha liquidity pools, and computes fixed-fractional position sizes.',
    outputs: ['HTF/LTF conflict holds', 'Earnings & volatility gates', 'Dynamic stop sizing'],
  },
  {
    step: '06',
    title: 'Decision Support',
    subtitle: 'Research Workspace',
    desc: 'Presents unified research briefs, chart overlays, paper-trading simulation ledgers, and structured PDF reports — keeping humans in full control.',
    outputs: ['Interactive chart views', 'Zero-risk paper ledger', 'Exportable research briefs'],
  },
];

export function IntelligenceEngineDiagram() {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const current = ENGINE_NODES[selectedIdx];

  return (
    <div className="space-y-6">
      {/* Interactive 6-Node Horizontal Pipeline */}
      <div className="relative">
        {/* Connecting Animated Track (Desktop) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1000 16"
          className="hidden lg:block w-full h-4 -mb-10 pointer-events-none"
          preserveAspectRatio="none"
        >
          <line
            x1="80"
            y1="8"
            x2="920"
            y2="8"
            stroke="currentColor"
            className="text-slate-300 dark:text-white/[0.12]"
            strokeWidth="1.5"
          />
          <line
            x1="80"
            y1="8"
            x2="920"
            y2="8"
            stroke="#35D5F2"
            strokeWidth="1.8"
            strokeOpacity="0.65"
            className="qx-flow-line"
          />
        </svg>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 relative z-10">
          {ENGINE_NODES.map((node, idx) => {
            const active = idx === selectedIdx;
            return (
              <button
                key={node.step}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`text-left rounded-xl p-4 border transition-all duration-200 ${
                  active
                    ? 'bg-white dark:bg-[#151E2B] border-[#4D8DFF]/60 shadow-sm'
                    : 'qx-surface hover:border-[#4D8DFF]/30'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className={active ? 'text-[#4D8DFF] font-bold' : 'qx-text-muted'}>
                    {node.step}
                  </span>
                  {active && (
                    <span className="text-[10px] text-[#00D084] font-semibold">Active</span>
                  )}
                </div>
                <div className="text-xs sm:text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB] mt-2 leading-snug">
                  {node.title}
                </div>
                <div className="text-[11px] qx-text-muted mt-0.5">{node.subtitle}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Node Detail Panel */}
      <AnimatePresence mode="wait">
        <motion.div
          key={current.step}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.24, ease: QX_EASE }}
          className="qx-surface rounded-2xl p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
        >
          <div className="lg:col-span-7 space-y-2">
            <div className="text-xs font-mono text-[#35D5F2]">
              Stage {current.step} · {current.subtitle}
            </div>
            <h3 className="text-xl font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
              {current.title}
            </h3>
            <p className="text-xs sm:text-sm qx-text-muted leading-relaxed max-w-2xl">
              {current.desc}
            </p>
          </div>
          <div className="lg:col-span-5 grid grid-cols-1 gap-2 border-t lg:border-t-0 lg:border-l qx-hairline pt-4 lg:pt-0 lg:pl-6">
            <div className="text-[11px] font-mono qx-text-muted">Key Outputs</div>
            {current.outputs.map((out) => (
              <div
                key={out}
                className="flex items-center gap-2 text-xs text-slate-800 dark:text-[#F4F7FB]"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00D084] shrink-0" />
                <span>{out}</span>
              </div>
            ))}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

const ALPHA_STAGES = [
  { num: '01', name: 'Discovery', note: 'Binance Alpha & Bybit Innovation feeds' },
  { num: '02', name: 'Liquidity Guard', note: '24H turnover floor & thin-pool check' },
  { num: '03', name: 'Catalyst Scan', note: 'Volume spike & listing window tracking' },
  { num: '04', name: 'Risk Filter', note: 'ST-tag flagging & slippage awareness' },
  { num: '05', name: 'Research View', note: 'Dedicated Alpha forecasting context' },
];

export function AlphaPipelineVisual() {
  return (
    <div className="qx-surface rounded-2xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-mono text-sky-700 dark:text-[#35D5F2]">
            Token Screening Architecture
          </div>
          <h2 className="text-lg font-display font-bold text-slate-900 dark:text-[#F4F7FB] mt-0.5">
            Five-Stage Alpha Token Intelligence Pipeline
          </h2>
        </div>
        <span className="text-[11px] font-mono qx-text-muted">
          Isolated from Tier-1 Large-Cap Feeds
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {ALPHA_STAGES.map((stage, i) => (
          <div key={stage.num} className="relative flex flex-col justify-between p-4 rounded-xl bg-slate-50 dark:bg-[#0B1018] border qx-hairline">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-[#4D8DFF] font-semibold">{stage.num}</span>
              {i < ALPHA_STAGES.length - 1 && (
                <ArrowRight className="w-3.5 h-3.5 qx-text-muted hidden lg:block" />
              )}
            </div>
            <div className="mt-3">
              <div className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                {stage.name}
              </div>
              <p className="text-[11px] qx-text-muted mt-1 leading-relaxed">{stage.note}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const ARCHITECTURE_MODULES = [
  {
    name: 'Technical & VPVR Structure Engine',
    status: 'Production',
    category: 'Deterministic Quant',
    detail: 'Real-time indicator calculation, Volume Profile HVN/VAL/VAH snapping, and multi-timeframe alignment checks.',
  },
  {
    name: 'Walk-Forward Time-Series Forecasting',
    status: 'Production',
    category: 'Predictive Modeling',
    detail: 'Horizon-matched causal forecasting producing median estimates and uncertainty envelopes without future data leakage.',
  },
  {
    name: 'Closed-Loop Validation & Calibration',
    status: 'Production',
    category: 'Empirical Audit',
    detail: 'Timestamped logging and post-expiry grading separating major crypto pairs, Alpha tokens, and US equities.',
  },
  {
    name: 'NLP-Assisted Research Synthesis',
    status: 'Production',
    category: 'Research Terminal',
    detail: 'Structured briefing generation summarizing derivatives context, macro windows, and technical invalidation bounds.',
  },
  {
    name: 'Deep Sequence Models (TFT / Bi-LSTM)',
    status: 'Research Prototype',
    category: 'Exploratory ML',
    detail: 'Causal sequence experiments evaluating multi-variable regime transitions under isolated offline backtests.',
  },
  {
    name: 'Safe-RL & Optimal Exit Studies',
    status: 'Research Prototype',
    category: 'Reinforcement Learning',
    detail: 'Experimental policy evaluation studying dynamic risk-fraction bounding and trailing exit efficiency.',
  },
];

export function ModelArchitectureDiagram() {
  const [filter, setFilter] = useState<'all' | 'Production' | 'Research Prototype'>('all');
  const shown = ARCHITECTURE_MODULES.filter((m) => filter === 'all' || m.status === filter);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-mono qx-text-muted">
          <Layers className="w-4 h-4 text-[#4D8DFF]" />
          <span>Production Systems vs. Research Prototypes</span>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1018] border qx-hairline text-xs">
          {(['all', 'Production', 'Research Prototype'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                filter === tab
                  ? 'bg-white dark:bg-[#151E2B] text-slate-900 dark:text-[#F4F7FB] shadow-xs'
                  : 'qx-text-muted hover:text-slate-900 dark:hover:text-[#F4F7FB]'
              }`}
            >
              {tab === 'all' ? 'All Systems' : tab}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {shown.map((mod) => {
          const isProd = mod.status === 'Production';
          return (
            <div key={mod.name} className="qx-surface qx-card-hover rounded-xl p-5 flex flex-col justify-between space-y-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="qx-text-muted">{mod.category}</span>
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      isProd
                        ? 'text-emerald-700 dark:text-[#00D084]'
                        : 'text-amber-700 dark:text-[#F5B942]'
                    }`}
                  >
                    {isProd ? (
                      <ShieldCheck className="w-3 h-3" />
                    ) : (
                      <FlaskConical className="w-3 h-3" />
                    )}
                    {mod.status}
                  </span>
                </div>
                <h3 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                  {mod.name}
                </h3>
                <p className="text-xs qx-text-muted leading-relaxed">{mod.detail}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
