import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  BrainCircuit,
  Building2,
  Coins,
  Compass,
  Radar,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Target,
  Zap,
} from 'lucide-react';
import { formatCompactUsd, formatPct, formatPrice } from '../../utils/format.ts';
import type { PublicPageContext, PublicPageId } from './publicSiteData.ts';
import { HeroMarketCanvas } from './HeroMarketCanvas.tsx';
import {
  AlphaPipelineVisual,
  IntelligenceEngineDiagram,
  ModelArchitectureDiagram,
} from './ArchitectureGraphics.tsx';
import {
  CryptoOrderFlowChart,
  EquityMacroChart,
  InteractiveForecastChart,
} from './InteractiveCharts.tsx';
import {
  AnimatedCounter,
  RevealSection,
  StaggerGrid,
  StaggerItem,
} from './MotionPrimitives.tsx';

interface CorePagesProps {
  pageId: Extract<
    PublicPageId,
    | 'home'
    | 'about'
    | 'features'
    | 'crypto'
    | 'alpha'
    | 'stocks'
    | 'ai_quant'
    | 'markets'
    | 'signals'
  >;
  ctx: PublicPageContext;
}

const SAMPLE_EQUITIES = [
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF', sector: 'Broad Index', session: 'US Equities · Demo' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', sector: 'Large-Cap Growth', session: 'US Equities · Demo' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', sector: 'Semiconductors', session: 'US Equities · Demo' },
];

export const PublicHomeAndProductPages: React.FC<CorePagesProps> = ({ pageId, ctx }) => {
  const { showcase, loading, onRefresh, onNavigate, onOpenAuth, whiteLabelPartner } = ctx;
  const [boardTab, setBoardTab] = useState<'crypto' | 'alpha' | 'equities'>('crypto');
  const [signalDemoMode, setSignalDemoMode] = useState<'aligned' | 'conflict'>('aligned');

  const topCrypto = showcase?.market.topCrypto ?? [];
  const topAlpha = showcase?.alpha.topAlpha ?? [];
  const liveAnchor = topCrypto[0]
    ? {
        symbol: topCrypto[0].symbol,
        price: topCrypto[0].price,
        change24hPct: topCrypto[0].change24hPct,
        signalLabel: topCrypto[0].signalLabel,
      }
    : null;

  const trackedCrypto = showcase?.market.trackedAssets ?? 0;
  const alphaTotal = showcase?.alpha.totalTokens ?? 0;

  /* ==================== 01. HOME ==================== */
  if (pageId === 'home') {
    return (
      <div className="space-y-20 pb-8">
        {/* Asymmetric Hero Section */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center pt-2 lg:pt-6">
          <div className="lg:col-span-6 space-y-6">
            <div className="text-[11px] font-mono tracking-[0.14em] uppercase text-sky-700 dark:text-[#35D5F2]">
              {whiteLabelPartner?.enabled
                ? `${whiteLabelPartner.brandName} · Partner Edition`
                : 'Quantitative Market Intelligence Platform'}
            </div>
            <h1 className="text-[clamp(2.25rem,4.4vw,3.75rem)] font-display font-extrabold tracking-tight text-slate-900 dark:text-[#F4F7FB] leading-[1.06] text-balance">
              {whiteLabelPartner?.enabled
                ? whiteLabelPartner.tagline
                : 'See Beyond the Market. Understand What Comes Next.'}
            </h1>
            <p className="text-sm sm:text-base qx-text-muted leading-relaxed max-w-xl">
              An advanced market intelligence workspace combining quantitative models, multi-asset analytics, AI-assisted research and systematic trading technology — built by Zorted Labs.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('features')}
                className="qb-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#00D084] hover:brightness-105 text-[#07090D] text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0"
              >
                Explore the Platform <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('markets')}
                className="qb-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border qx-hairline bg-white dark:bg-[#101722] hover:border-[#4D8DFF]/45 text-xs sm:text-sm font-semibold text-slate-900 dark:text-[#F4F7FB] transition-colors whitespace-nowrap shrink-0"
              >
                View Live Intelligence
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <HeroMarketCanvas liveSpotAnchor={liveAnchor} />
          </div>
        </section>

        {/* Compact Market Status Strip */}
        <RevealSection>
          <section className="qx-surface rounded-xl px-5 py-4 grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6">
            <div>
              <div className="text-[11px] font-mono qx-text-muted">Crypto Coverage</div>
              <div className="text-xl font-display font-bold text-slate-900 dark:text-[#F4F7FB] mt-0.5">
                {trackedCrypto > 0 ? <AnimatedCounter value={trackedCrypto} suffix="+" /> : 'Multi-Venue'}
              </div>
              <div className="text-[11px] qx-text-muted mt-0.5">
                {trackedCrypto > 0 ? 'Live exchange snapshot' : 'Binance & Bybit feeds'}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-mono qx-text-muted">Alpha Zone Discovery</div>
              <div className="text-xl font-display font-bold text-slate-900 dark:text-[#F4F7FB] mt-0.5">
                {alphaTotal > 0 ? <AnimatedCounter value={alphaTotal} /> : 'Dedicated'}
              </div>
              <div className="text-[11px] qx-text-muted mt-0.5">
                {alphaTotal > 0 ? 'Live Innovation tokens' : 'Binance & Bybit Alpha'}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-mono qx-text-muted">Market Regime</div>
              <div className="text-base sm:text-lg font-display font-bold text-sky-700 dark:text-[#35D5F2] mt-1 truncate">
                {showcase?.market.overallSentiment || 'Illustrative Preview'}
              </div>
              <div className="text-[11px] qx-text-muted mt-0.5">
                {showcase ? 'From public API snapshot' : 'Connecting public feed'}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-mono qx-text-muted">Data Architecture</div>
              <div className="text-xl font-display font-bold text-emerald-700 dark:text-[#00D084] mt-0.5">
                6 Timeframes
              </div>
              <div className="text-[11px] qx-text-muted mt-0.5">5m to 1d structural alignment</div>
            </div>
          </section>
        </RevealSection>

        {/* Platform Introduction: One Intelligence Layer */}
        <RevealSection className="space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4D8DFF]">
                Platform Scope
              </div>
              <h2 className="text-2xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 dark:text-[#F4F7FB] text-balance">
                One Intelligence Layer. Multiple Market Perspectives.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('features')}
              className="text-xs font-semibold text-sky-700 dark:text-[#35D5F2] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              Inspect Platform Architecture <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                num: '01',
                title: 'Crypto Markets',
                desc: 'Spot and perpetual futures analytics covering trend slope, open interest, funding rates, and order-flow context.',
                target: 'crypto' as PublicPageId,
              },
              {
                num: '02',
                title: 'Alpha Intelligence',
                desc: 'Dedicated screening for Binance Alpha and Bybit Innovation tokens with liquidity floors and risk tags.',
                target: 'alpha' as PublicPageId,
              },
              {
                num: '03',
                title: 'Equities & ETFs',
                desc: 'US equity and ETF intelligence aligned around 6.5-hour market sessions, macro sensitivity, and earnings catalysts.',
                target: 'stocks' as PublicPageId,
              },
              {
                num: '04',
                title: 'Quantitative Research',
                desc: 'Causal time-series models, regime classification, technical structure mapping, and NLP-assisted research notes.',
                target: 'ai_quant' as PublicPageId,
              },
              {
                num: '05',
                title: 'Portfolio & Risk Analytics',
                desc: 'Fixed-fractional sizing, drawdown awareness, conflict gates, and optional read-only exchange portfolio sync.',
                target: 'signals' as PublicPageId,
              },
              {
                num: '06',
                title: 'Execution Technology',
                desc: 'Zero-risk paper simulation ledger, live consensus setups, and structured research exports.',
                target: 'features' as PublicPageId,
              },
            ].map((item) => (
              <StaggerItem key={item.num}>
                <button
                  type="button"
                  onClick={() => onNavigate(item.target)}
                  className="w-full h-full qx-surface qx-card-hover rounded-xl p-6 text-left flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2.5">
                    <span className="text-[11px] font-mono text-[#4D8DFF] font-semibold">
                      {item.num}
                    </span>
                    <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                      {item.title}
                    </h3>
                    <p className="text-xs sm:text-sm qx-text-muted leading-relaxed">{item.desc}</p>
                  </div>
                  <div className="text-xs font-medium text-sky-700 dark:text-[#35D5F2] inline-flex items-center gap-1 pt-1">
                    Learn More <ArrowRight className="w-3 h-3" />
                  </div>
                </button>
              </StaggerItem>
            ))}
          </StaggerGrid>
        </RevealSection>

        {/* Interactive 6-Node Intelligence Engine */}
        <RevealSection className="space-y-6">
          <div className="space-y-2 max-w-2xl">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#35D5F2]">
              System Pipeline
            </div>
            <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-[#F4F7FB]">
              Research. Forecast. Validate. Execute.
            </h2>
            <p className="text-xs sm:text-sm qx-text-muted">
              Select any node below to inspect how raw exchange feeds transform into risk-aware decision support.
            </p>
          </div>
          <IntelligenceEngineDiagram />
        </RevealSection>

        {/* Market Intelligence Preview Board */}
        <RevealSection className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-amber-700 dark:text-[#F5B942]">
                {boardTab === 'equities' || (boardTab === 'crypto' && topCrypto.length === 0)
                  ? 'Sample / Illustrative Market Preview'
                  : 'Live Public Snapshot · Read-Only'}
              </div>
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                Market Intelligence Preview
              </h2>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1018] border qx-hairline text-xs">
              {(
                [
                  { id: 'crypto', label: 'Crypto' },
                  { id: 'alpha', label: 'Alpha Zone' },
                  { id: 'equities', label: 'Equities (Sample)' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setBoardTab(t.id)}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                    boardTab === t.id
                      ? 'bg-white dark:bg-[#151E2B] text-slate-900 dark:text-[#F4F7FB] shadow-xs'
                      : 'qx-text-muted hover:text-slate-900 dark:hover:text-[#F4F7FB]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {boardTab === 'crypto' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(topCrypto.length > 0
                ? topCrypto.slice(0, 6)
                : [
                    { symbol: 'BTC', name: 'Bitcoin', price: 0, change24hPct: 0, signalLabel: 'Illustrative Example', signalScore: 0 },
                    { symbol: 'ETH', name: 'Ethereum', price: 0, change24hPct: 0, signalLabel: 'Illustrative Example', signalScore: 0 },
                    { symbol: 'SOL', name: 'Solana', price: 0, change24hPct: 0, signalLabel: 'Illustrative Example', signalScore: 0 },
                  ]
              ).map((coin) => {
                const hasLive = coin.price > 0;
                return (
                  <div key={coin.symbol} className="qx-surface rounded-xl p-5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                        {coin.symbol}{' '}
                        <span className="text-xs font-normal qx-text-muted">{coin.name}</span>
                      </div>
                      <div className="text-[11px] font-mono qx-text-muted mt-1">
                        {coin.signalLabel}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      {hasLive ? (
                        <>
                          <div className="text-sm font-bold text-slate-900 dark:text-[#F4F7FB]">
                            {formatPrice(coin.price)}
                          </div>
                          <div
                            className={`text-xs font-semibold ${
                              coin.change24hPct >= 0
                                ? 'text-emerald-700 dark:text-[#00D084]'
                                : 'text-rose-700 dark:text-[#FF647C]'
                            }`}
                          >
                            {formatPct(coin.change24hPct)}
                          </div>
                        </>
                      ) : (
                        <div className="text-[11px] text-amber-700 dark:text-[#F5B942]">
                          Sample Slot
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {boardTab === 'alpha' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {(topAlpha.length > 0 ? topAlpha.slice(0, 8) : []).map((tok) => (
                <div key={`${tok.venue}-${tok.symbol}`} className="qx-surface rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-slate-900 dark:text-[#F4F7FB]">
                      {tok.symbol}
                    </span>
                    <span className="text-[11px] font-mono text-emerald-700 dark:text-[#00D084]">
                      {tok.venue}
                    </span>
                  </div>
                  <div className="text-[11px] qx-text-muted truncate">{tok.name}</div>
                  <div className="flex items-baseline justify-between font-mono tabular-nums pt-1">
                    <span className="text-xs font-semibold text-slate-900 dark:text-[#F4F7FB]">
                      {formatPrice(tok.price)}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        tok.change24hPct >= 0
                          ? 'text-emerald-700 dark:text-[#00D084]'
                          : 'text-rose-700 dark:text-[#FF647C]'
                      }`}
                    >
                      {formatPct(tok.change24hPct)}
                    </span>
                  </div>
                </div>
              ))}
              {topAlpha.length === 0 && (
                <div className="sm:col-span-2 lg:col-span-4 qx-surface rounded-xl p-6 text-center text-xs qx-text-muted">
                  Live Alpha snapshot is warming. Open the Alpha Zone page to inspect the screening pipeline.
                </div>
              )}
            </div>
          )}

          {boardTab === 'equities' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {SAMPLE_EQUITIES.map((eq) => (
                <div key={eq.symbol} className="qx-surface rounded-xl p-5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                      {eq.symbol}
                    </span>
                    <span className="text-[11px] font-mono text-amber-700 dark:text-[#F5B942]">
                      Sample Reference
                    </span>
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-300">{eq.name}</div>
                  <div className="text-[11px] font-mono qx-text-muted">
                    {eq.sector} · {eq.session}
                  </div>
                </div>
              ))}
            </div>
          )}
        </RevealSection>

        {/* Interactive Forecasting Demonstration */}
        <RevealSection className="space-y-5">
          <div className="space-y-1.5 max-w-2xl">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4D8DFF]">
              Probabilistic Modeling
            </div>
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
              Multi-Timeframe Horizons &amp; Uncertainty Cones
            </h2>
            <p className="text-xs sm:text-sm qx-text-muted">
              Switch between assets and forecast horizons below to explore how Qubrix visualizes median paths and confidence ranges. Demo series are normalized and illustrative only.
            </p>
          </div>
          <InteractiveForecastChart compact />
        </RevealSection>

        {/* Final Conversion CTA */}
        <RevealSection>
          <section className="qx-surface-elevated rounded-2xl p-8 sm:p-12 text-center space-y-5">
            <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#35D5F2]">
              Qubrix by Zorted Labs
            </div>
            <h2 className="text-2xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 dark:text-[#F4F7FB] text-balance max-w-2xl mx-auto">
              Make Your Next Market Decision More Informed.
            </h2>
            <p className="text-xs sm:text-sm qx-text-muted max-w-xl mx-auto leading-relaxed">
              Explore analytical tools, review methodology disclosures, or enter the workspace when you are ready.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('features')}
                className="qb-tactile px-5 py-2.5 rounded-lg border qx-hairline bg-white dark:bg-[#101722] text-xs sm:text-sm font-semibold text-slate-900 dark:text-[#F4F7FB]"
              >
                Explore Qubrix
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth({ mode: 'signup' })}
                className="qb-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#00D084] text-[#07090D] text-xs sm:text-sm font-bold"
              >
                Get Started <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </section>
        </RevealSection>
      </div>
    );
  }

  /* ==================== 02. PLATFORM ==================== */
  if (pageId === 'features') {
    const groups = [
      { icon: Activity, num: '01', title: 'Market Pulse', target: 'markets' as PublicPageId, desc: 'Real-time overview tracking sentiment breadth, volatility dispersion, and cross-venue activity.', caps: ['Breadth tracking', 'Market movers', 'Session awareness'] },
      { icon: Coins, num: '02', title: 'Crypto Intelligence', target: 'crypto' as PublicPageId, desc: 'Spot and perpetual futures analytics across Binance and Bybit with derivatives positioning.', caps: ['Funding & OI', 'SMC structure', 'VPVR levels'] },
      { icon: Radar, num: '03', title: 'Alpha Zone', target: 'alpha' as PublicPageId, desc: 'Early-stage discovery for Binance Alpha and Bybit Innovation Zone tokens with liquidity guards.', caps: ['Thin-pool checks', 'Catalyst radar', 'ST risk flags'] },
      { icon: Building2, num: '04', title: 'Equities & Macro', target: 'stocks' as PublicPageId, desc: 'US equity and ETF intelligence aligned around core market sessions and earnings calendars.', caps: ['6.5h session scaling', 'Earnings gates', 'Sector dispersion'] },
      { icon: Target, num: '05', title: 'Quantitative Forecasting', target: 'ai_quant' as PublicPageId, desc: 'Multi-horizon probabilistic trajectories emitting uncertainty cones and validation logs.', caps: ['Horizon bands', 'Walk-forward fit', 'Audit records'] },
      { icon: ShieldCheck, num: '06', title: 'Portfolio Intelligence', target: 'signals' as PublicPageId, desc: 'Risk-aware position sizing, zero-risk paper ledger, and optional read-only exchange sync.', caps: ['AES-256-GCM vault', 'Paper tracking', 'Sizing calculator'] },
      { icon: Compass, num: '07', title: 'Trading & Execution', target: 'signals' as PublicPageId, desc: 'Structured setup planning with multi-timeframe conflict holds, invalidations, and explicit stops.', caps: ['Risk sizing', 'HTF/LTF checks', 'Explicit stops'] },
      { icon: BrainCircuit, num: '08', title: 'AI Research Terminal', target: 'research' as PublicPageId, desc: 'Structured research briefs synthesizing market context, macro catalysts, and model outputs.', caps: ['Brief generation', 'PDF exports', 'Historical review'] },
    ];
    return (
      <div className="space-y-10 pb-6">
        <div className="space-y-3 max-w-3xl">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#35D5F2]">
            Platform Ecosystem
          </div>
          <h1 className="text-3xl sm:text-5xl font-display font-extrabold tracking-tight text-slate-900 dark:text-[#F4F7FB]">
            Built as One Cohesive Quantitative Ecosystem
          </h1>
          <p className="text-sm sm:text-base qx-text-muted leading-relaxed">
            Each workspace module shares consistent data hygiene, risk guardrails, and institutional visual precision.
          </p>
        </div>

        <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {groups.map((g) => {
            const Icon = g.icon;
            return (
              <StaggerItem key={g.title}>
                <div className="h-full qx-surface qx-card-hover rounded-xl p-5 flex flex-col justify-between space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <Icon className="w-4 h-4 text-[#4D8DFF]" />
                      <span className="qx-text-muted">{g.num}</span>
                    </div>
                    <h2 className="text-base font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                      {g.title}
                    </h2>
                    <p className="text-xs qx-text-muted leading-relaxed">{g.desc}</p>
                    <ul className="space-y-1 pt-2 border-t qx-hairline text-[11px] font-mono qx-text-muted">
                      {g.caps.map((cap) => (
                        <li key={cap}>{cap}</li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(g.target)}
                    className="text-xs font-semibold text-sky-700 dark:text-[#35D5F2] hover:underline inline-flex items-center gap-1"
                  >
                    Learn More <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </StaggerItem>
            );
          })}
        </StaggerGrid>
      </div>
    );
  }

  /* ==================== 03. CRYPTO MARKET INTELLIGENCE ==================== */
  if (pageId === 'crypto') {
    const capabilities = [
      'Spot Market Analysis',
      'Perpetual Futures Analytics',
      'Technical Indicators',
      'Smart Money Concepts (SMC)',
      'Volume Profile (VPVR)',
      'Funding Rates & Basis',
      'Open Interest Dynamics',
      'Order Book Context',
      'Liquidation Awareness',
      'Multi-Timeframe Forecasting',
      'Historical Validation Logs',
      'Market Risk Monitoring',
    ];
    return (
      <div className="space-y-10 pb-6">
        <div className="space-y-3 max-w-3xl">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#00D084]">
            Digital Asset Analytics
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
            Crypto Market Intelligence
          </h1>
          <p className="text-sm sm:text-base qx-text-muted leading-relaxed">
            Analytical tooling for spot and perpetual futures across Binance and Bybit — built to clarify structure, leverage positioning, and invalidation levels without guaranteeing market outcomes.
          </p>
        </div>

        <CryptoOrderFlowChart />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {capabilities.map((cap, idx) => (
            <div key={cap} className="qx-surface rounded-xl p-5 space-y-1.5">
              <div className="text-[11px] font-mono text-[#4D8DFF]">
                {String(idx + 1).padStart(2, '0')}
              </div>
              <div className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                {cap}
              </div>
            </div>
          ))}
        </div>

        <div className="qx-surface rounded-xl p-5 text-xs qx-text-muted leading-relaxed">
          Analytical outputs, indicators, and historical validation logs describe market structure and statistical tendencies only. No indicator or signal guarantees profitable execution.
        </div>
      </div>
    );
  }

  /* ==================== 04. ALPHA ZONE ==================== */
  if (pageId === 'alpha') {
    const fallbackAlpha = [
      { symbol: 'DEMO-A', name: 'Sample Innovation Token', venue: 'Binance Alpha · Demo', price: 0, change24hPct: 0, volume24hUsd: 0 },
      { symbol: 'DEMO-B', name: 'Sample On-Chain Asset', venue: 'Bybit Innovation · Demo', price: 0, change24hPct: 0, volume24hUsd: 0 },
    ];
    const items = topAlpha.length > 0 ? topAlpha : fallbackAlpha;

    return (
      <div className="space-y-10 pb-6">
        <div className="space-y-3 max-w-3xl">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#35D5F2]">
            Early-Stage Token Intelligence
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
            Alpha Zone
          </h1>
          <p className="text-sm sm:text-base qx-text-muted leading-relaxed">
            Dedicated screening and risk awareness for Binance Alpha and Bybit Innovation Zone assets — separated from large-cap feeds to account for liquidity depth and elevated variance.
          </p>
        </div>

        <AlphaPipelineVisual />

        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
              {topAlpha.length > 0 ? 'Live Alpha Token Snapshot' : 'Sample Token Card Format'}
            </h2>
            <span className="text-[11px] font-mono qx-text-muted">
              {topAlpha.length > 0
                ? `${showcase?.alpha.binanceCount ?? 0} Binance · ${showcase?.alpha.bybitCount ?? 0} Bybit`
                : 'Illustrative demo cards'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {items.map((tok) => (
              <div key={`${tok.venue}-${tok.symbol}`} className="qx-surface rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F4F7FB]">
                    {tok.symbol}
                  </span>
                  <span className="text-[10px] font-mono text-sky-700 dark:text-[#35D5F2]">
                    {tok.venue}
                  </span>
                </div>
                <div className="text-xs qx-text-muted truncate">{tok.name}</div>
                <div className="flex items-baseline justify-between font-mono tabular-nums pt-1">
                  <span className="text-xs font-semibold text-slate-900 dark:text-[#F4F7FB]">
                    {tok.price > 0 ? formatPrice(tok.price) : 'Sample Price'}
                  </span>
                  {tok.price > 0 && (
                    <span
                      className={`text-xs font-semibold ${
                        tok.change24hPct >= 0
                          ? 'text-emerald-700 dark:text-[#00D084]'
                          : 'text-rose-700 dark:text-[#FF647C]'
                      }`}
                    >
                      {formatPct(tok.change24hPct)}
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono qx-text-muted">
                  {tok.volume24hUsd > 0
                    ? `24H Vol: ${formatCompactUsd(tok.volume24hUsd)}`
                    : 'Liquidity floor & ST check'}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  /* ==================== 05. STOCK & ETF INTELLIGENCE ==================== */
  if (pageId === 'stocks') {
    return (
      <div className="space-y-10 pb-6">
        <div className="space-y-3 max-w-3xl">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4D8DFF]">
            Multi-Asset Expansion
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
            Stock &amp; ETF Intelligence
          </h1>
          <p className="text-sm sm:text-base qx-text-muted leading-relaxed">
            Built with equity market conventions: 6.5-hour US trading sessions, overnight gap geometry, earnings proximity gates, and cross-asset macro relationships.
          </p>
        </div>

        <EquityMacroChart />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { title: 'Session-Scaled Horizons', desc: 'Forecast windows respect NYSE and NASDAQ active trading hours rather than naive 24-hour crypto intervals.' },
            { title: 'Earnings Catalyst Gates', desc: 'Highlights upcoming corporate reporting windows inside active analytical horizons to flag event risk.' },
            { title: 'Macro & Sector Context', desc: 'Tracks ETF leadership and correlation dispersion across equities, benchmarks, and digital assets.' },
          ].map((item) => (
            <div key={item.title} className="qx-surface rounded-xl p-5 space-y-2">
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                {item.title}
              </h2>
              <p className="text-xs qx-text-muted leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  /* ==================== 06. AI & QUANTITATIVE RESEARCH ==================== */
  if (pageId === 'ai_quant') {
    return (
      <div className="space-y-10 pb-6">
        <div className="space-y-3 max-w-3xl">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#35D5F2]">
            Quantitative Engineering
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
            AI &amp; Quantitative Research
          </h1>
          <p className="text-sm sm:text-base qx-text-muted leading-relaxed">
            We separate validated production systems from exploratory research prototypes so every user understands the maturity and statistical basis of each analytical tool.
          </p>
        </div>

        <ModelArchitectureDiagram />

        <InteractiveForecastChart compact />
      </div>
    );
  }

  /* ==================== 07. LIVE MARKET PREVIEW ==================== */
  if (pageId === 'markets') {
    return (
      <div className="space-y-10 pb-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#00D084]">
              Public Demonstration
            </div>
            <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
              Live Market Preview
            </h1>
            <p className="text-xs sm:text-sm qx-text-muted">
              Real-time public API snapshots where available; interactive forecast charts clearly display simulated normalized series.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="qb-tactile inline-flex items-center gap-2 px-4 py-2 rounded-lg border qx-hairline bg-white dark:bg-[#101722] text-xs font-semibold text-slate-900 dark:text-[#F4F7FB]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Snapshot
          </button>
        </div>

        <InteractiveForecastChart />

        <section className="qx-surface rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b qx-hairline flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#4D8DFF]" />
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                Public Crypto Watchlist Snapshot
              </h2>
            </div>
            <span className="text-[11px] font-mono qx-text-muted tabular-nums">
              {topCrypto.length > 0
                ? `${trackedCrypto} tracked · Live public API`
                : 'Awaiting live feed refresh'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b qx-hairline bg-slate-50 dark:bg-[#0B1018] qx-text-muted font-mono text-[11px]">
                  <th className="py-3 px-4 font-medium">Asset</th>
                  <th className="py-3 px-4 text-right font-medium">Price</th>
                  <th className="py-3 px-4 text-right font-medium">24h Change</th>
                  <th className="py-3 px-4 font-medium">Regime Context</th>
                </tr>
              </thead>
              <tbody className="divide-y qx-hairline">
                {topCrypto.map((coin) => (
                  <tr key={coin.symbol} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                    <td className="py-3 px-4">
                      <span className="font-mono font-bold text-slate-900 dark:text-[#F4F7FB]">
                        {coin.symbol}
                      </span>{' '}
                      <span className="qx-text-muted">{coin.name}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-[#F4F7FB]">
                      {formatPrice(coin.price)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                        coin.change24hPct >= 0
                          ? 'text-emerald-700 dark:text-[#00D084]'
                          : 'text-rose-700 dark:text-[#FF647C]'
                      }`}
                    >
                      {formatPct(coin.change24hPct)}
                    </td>
                    <td className="py-3 px-4 qx-text-muted">{coin.signalLabel}</td>
                  </tr>
                ))}
                {topCrypto.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 px-4 text-center qx-text-muted">
                      {loading ? 'Loading public exchange snapshot...' : 'Press Refresh Snapshot to fetch live public data.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  /* ==================== 11. ABOUT QUBRIX ==================== */
  if (pageId === 'about') {
    return (
      <div className="space-y-12 pb-6">
        <div className="space-y-4 max-w-3xl">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#35D5F2]">
            About Qubrix · Zorted Labs
          </div>
          <h1 className="text-3xl sm:text-5xl font-display font-extrabold tracking-tight text-slate-900 dark:text-[#F4F7FB] text-balance">
            Built on quantitative thinking. Driven by intelligent technology.
          </h1>
          <p className="text-sm sm:text-base qx-text-muted leading-relaxed">
            Qubrix is developed by Zorted Labs to deliver institutional-grade market intelligence, forecasting tools, and risk analytics across digital assets and public equities without exaggerated claims or opaque black-box promises.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="qx-surface rounded-2xl p-6 space-y-2.5">
            <h2 className="text-lg font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
              Research Philosophy
            </h2>
            <p className="text-xs sm:text-sm qx-text-muted leading-relaxed">
              Every analytical layer prioritizes causal integrity, explicit invalidation levels, and honest uncertainty bounds. When timeframes disagree or liquidity is thin, the platform surfaces caution rather than forcing directional bias.
            </p>
          </div>
          <div className="qx-surface rounded-2xl p-6 space-y-2.5">
            <h2 className="text-lg font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
              Technology Architecture
            </h2>
            <p className="text-xs sm:text-sm qx-text-muted leading-relaxed">
              Engineered on zero-trust authentication, isolated PostgreSQL storage, encrypted read-only exchange sync, and modular data ingestion across crypto exchanges and US equity feeds.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('security')}
            className="qb-tactile px-4 py-2.5 rounded-lg bg-[#4D8DFF] text-white text-xs font-semibold"
          >
            Security &amp; Technology
          </button>
          <button
            type="button"
            onClick={() => onNavigate('partnerships')}
            className="qb-tactile px-4 py-2.5 rounded-lg border qx-hairline bg-white dark:bg-[#101722] text-xs font-semibold text-slate-900 dark:text-[#F4F7FB]"
          >
            Partnerships &amp; Affiliates
          </button>
        </div>
      </div>
    );
  }

  /* ==================== SIGNALS & ANALYSIS ==================== */
  return (
    <div className="space-y-8 pb-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4D8DFF]">
            Analytical Structure
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
            Signals &amp; Structural Risk Framing
          </h1>
          <p className="text-xs sm:text-sm qx-text-muted">
            Inspect how Qubrix structures setups around alignment, Volume Profile boundaries, and conflict holds.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1018] border qx-hairline text-xs">
          <button
            type="button"
            onClick={() => setSignalDemoMode('aligned')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
              signalDemoMode === 'aligned'
                ? 'bg-white dark:bg-[#151E2B] text-slate-900 dark:text-[#F4F7FB] shadow-xs'
                : 'qx-text-muted'
            }`}
          >
            Aligned Structure (Demo)
          </button>
          <button
            type="button"
            onClick={() => setSignalDemoMode('conflict')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
              signalDemoMode === 'conflict'
                ? 'bg-white dark:bg-[#151E2B] text-slate-900 dark:text-[#F4F7FB] shadow-xs'
                : 'qx-text-muted'
            }`}
          >
            Conflict Guard (Demo)
          </button>
        </div>
      </div>

      <div className="qx-surface rounded-2xl p-6 sm:p-8 space-y-5">
        {signalDemoMode === 'aligned' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b qx-hairline pb-4">
              <div>
                <div className="text-xs font-mono text-emerald-700 dark:text-[#00D084]">
                  Illustrative Structure Example · Aligned Timeframes
                </div>
                <h2 className="text-xl font-display font-bold text-slate-900 dark:text-[#F4F7FB] mt-1">
                  Volume-Anchored Entry, Stop &amp; Target Geometry
                </h2>
              </div>
              <Zap className="w-4 h-4 text-[#35D5F2]" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B1018] border qx-hairline">
                <div className="qx-text-muted text-[11px]">Entry Zone</div>
                <div className="font-bold text-slate-900 dark:text-[#F4F7FB] mt-1">Near HVN Support</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B1018] border qx-hairline">
                <div className="qx-text-muted text-[11px]">Invalidation</div>
                <div className="font-bold text-rose-700 dark:text-[#FF647C] mt-1">Below VAL</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B1018] border qx-hairline">
                <div className="qx-text-muted text-[11px]">Target 1</div>
                <div className="font-bold text-emerald-700 dark:text-[#00D084] mt-1">Prior HVN</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B1018] border qx-hairline">
                <div className="qx-text-muted text-[11px]">Target 2</div>
                <div className="font-bold text-sky-700 dark:text-[#35D5F2] mt-1">Range Extension</div>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-mono text-amber-700 dark:text-[#F5B942]">
              <ShieldAlert className="w-4 h-4" />
              <span>Conflict Gate Example · Held Neutral</span>
            </div>
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
              No Forced Direction When Higher Timeframes Disagree
            </h2>
            <p className="text-xs sm:text-sm qx-text-muted leading-relaxed max-w-2xl">
              If short-term momentum pushes straight into opposing higher-timeframe resistance or elevated event volatility, Qubrix displays a neutral WAIT state rather than issuing low-conviction entries.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
