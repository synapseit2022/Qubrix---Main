import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type PptxGenJSType from 'pptxgenjs';

const require = createRequire(import.meta.url);
const PptxGenJS = require('pptxgenjs') as typeof PptxGenJSType;

const OUT_DIR = path.resolve(process.cwd(), 'public', 'decks');

// Brand Palette — Qubrix by Zorted Labs (Obsidian-Slate & Precision Cyan/Emerald)
const C = {
  bg: '06090F',
  bgAlt: '0B111D',
  card: '0F172A',
  cardBorder: '1E293B',
  cardLight: '131E33',
  white: 'F8FAFC',
  slate200: 'E2E8F0',
  slate300: 'CBD5E1',
  slate400: '94A3B8',
  slate500: '64748B',
  cyan: '38BDF8',
  cyanDeep: '0284C7',
  emerald: '10B981',
  emeraldDark: '064E3B',
  amber: 'F59E0B',
  indigo: '818CF8',
  rose: 'FB7185',
};

const FONT_HEAD = 'Aptos Display';
const FONT_BODY = 'Aptos';
const FONT_MONO = 'Consolas';

function applySlideChrome(
  pptx: PptxGenJSType,
  slide: PptxGenJSType.Slide,
  opts: {
    kicker: string;
    title: string;
    subtitle?: string;
    slideNum: number;
    totalSlides: number;
    footerText: string;
  }
) {
  slide.background = { color: C.bg };

  // Subtle top horizon accent bar
  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.06,
    fill: { color: C.cyanDeep },
    line: { type: 'none' },
  });

  // Left vertical cyan accent pill next to header
  slide.addShape(pptx.ShapeType.rect, {
    x: 0.65,
    y: 0.36,
    w: 0.07,
    h: opts.subtitle ? 0.78 : 0.56,
    fill: { color: C.cyan },
    line: { type: 'none' },
  });

  slide.addText(opts.kicker.toUpperCase(), {
    x: 0.85,
    y: 0.32,
    w: 10.5,
    h: 0.24,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.cyan,
    charSpacing: 1.8,
  });

  slide.addText(opts.title, {
    x: 0.85,
    y: 0.54,
    w: 11.8,
    h: 0.42,
    fontFace: FONT_HEAD,
    fontSize: 23,
    bold: true,
    color: C.white,
  });

  if (opts.subtitle) {
    slide.addText(opts.subtitle, {
      x: 0.85,
      y: 0.96,
      w: 11.8,
      h: 0.28,
      fontFace: FONT_BODY,
      fontSize: 11.5,
      color: C.slate400,
    });
  }

  // Footer divider + metadata
  slide.addShape(pptx.ShapeType.line, {
    x: 0.65,
    y: 7.06,
    w: 12.03,
    h: 0,
    line: { color: C.cardBorder, width: 0.75 },
  });

  slide.addText(opts.footerText, {
    x: 0.65,
    y: 7.12,
    w: 9.0,
    h: 0.26,
    fontFace: FONT_BODY,
    fontSize: 9,
    color: C.slate500,
  });

  slide.addText(`${opts.slideNum} / ${opts.totalSlides}`, {
    x: 11.2,
    y: 7.12,
    w: 1.48,
    h: 0.26,
    align: 'right',
    fontFace: FONT_MONO,
    fontSize: 9,
    color: C.slate400,
  });
}

function addCard(
  pptx: PptxGenJSType,
  slide: PptxGenJSType.Slide,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    fill?: string;
    border?: string;
    topAccent?: string;
  }
) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x: opts.x,
    y: opts.y,
    w: opts.w,
    h: opts.h,
    rectRadius: 0.08,
    fill: { color: opts.fill ?? C.card },
    line: { color: opts.border ?? C.cardBorder, width: 1 },
  });
  if (opts.topAccent) {
    slide.addShape(pptx.ShapeType.rect, {
      x: opts.x + 0.08,
      y: opts.y,
      w: opts.w - 0.16,
      h: 0.045,
      fill: { color: opts.topAccent },
      line: { type: 'none' },
    });
  }
}

// ============================================================================
// DECK 1: INVESTOR PITCH DECK (13 SLIDES)
// ============================================================================
async function buildInvestorPitchDeck() {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'Zorted Labs';
  pptx.company = 'Qubrix by Zorted Labs';
  pptx.subject = 'Seed Investor Presentation — Dual-Market Quant Terminal';
  pptx.title = 'Qubrix — Investor Pitch Deck';

  const TOTAL = 13;
  const FOOTER = 'Qubrix by Zorted Labs  |  Confidential Investor Presentation  |  2026–2027';

  // SLIDE 1: COVER
  {
    const s = pptx.addSlide();
    s.background = { color: C.bg };
    s.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 0.22,
      h: 7.5,
      fill: { color: C.cyanDeep },
      line: { type: 'none' },
    });
    s.addShape(pptx.ShapeType.roundRect, {
      x: 0.85,
      y: 1.05,
      w: 3.15,
      h: 0.38,
      rectRadius: 0.06,
      fill: { color: '0D223A' },
      line: { color: C.cyan, width: 1 },
    });
    s.addText('SEED INVESTOR PITCH  ·  2026', {
      x: 0.85,
      y: 1.07,
      w: 3.15,
      h: 0.34,
      align: 'center',
      valign: 'middle',
      fontFace: FONT_MONO,
      fontSize: 10,
      bold: true,
      color: C.cyan,
    });

    s.addText('QUBRIX', {
      x: 0.85,
      y: 1.65,
      w: 11.2,
      h: 0.95,
      fontFace: FONT_HEAD,
      fontSize: 54,
      bold: true,
      color: C.white,
    });

    s.addText(
      'Institutional-Grade Dual-Market Quant Intelligence &\nMulti-Timeframe Consensus Execution Terminal',
      {
        x: 0.85,
        y: 2.68,
        w: 10.8,
        h: 1.0,
        fontFace: FONT_HEAD,
        fontSize: 22,
        bold: false,
        color: C.slate300,
      }
    );

    s.addText(
      'Unifying Crypto & US Equities real-time telemetry, 6-timeframe Consensus Trade Plans,\nWalk-Forward ML Calibration, Portfolio Risk Guard, & Audited Live Accuracy.',
      {
        x: 0.85,
        y: 3.82,
        w: 9.8,
        h: 0.68,
        fontFace: FONT_BODY,
        fontSize: 13,
        color: C.slate400,
      }
    );

    // 4 key stat pills along bottom
    const stats = [
      ['DUAL ASSET COVERAGE', 'Crypto + US Equities', C.cyan],
      ['LIVE PRODUCTION MVP', 'Full-Stack + Cloud SQL', C.emerald],
      ['TARGET BLENDED ARPU', '$68 / mo  (Pro & VIP)', C.indigo],
      ['SEED RAISE ASK', '$500K  (18-Mo Runway)', C.amber],
    ] as const;

    stats.forEach(([lbl, val, accent], idx) => {
      const cx = 0.85 + idx * 2.95;
      addCard(pptx, s, { x: cx, y: 5.05, w: 2.75, h: 1.18, topAccent: accent });
      s.addText(lbl, {
        x: cx + 0.16,
        y: 5.2,
        w: 2.43,
        h: 0.24,
        fontFace: FONT_MONO,
        fontSize: 8.5,
        bold: true,
        color: accent,
      });
      s.addText(val, {
        x: cx + 0.16,
        y: 5.52,
        w: 2.43,
        h: 0.5,
        fontFace: FONT_HEAD,
        fontSize: 14,
        bold: true,
        color: C.white,
      });
    });

    s.addText('Prepared by Zorted Labs  ·  Contact: sashadab06@gmail.com', {
      x: 0.85,
      y: 6.72,
      w: 11.0,
      h: 0.3,
      fontFace: FONT_BODY,
      fontSize: 10.5,
      color: C.slate500,
    });
    s.addNotes(
      'Introduce Qubrix by Zorted Labs as a production-ready dual-market quant intelligence terminal built to eliminate conflicting timeframes, fragmented trading tabs, and unverified signal bots.'
    );
  }

  // SLIDE 2: THE PROBLEM
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '01  |  The Market Problem',
      title: 'Why 80%+ of Active Crypto & Equity Traders Lose Edge',
      subtitle:
        'Retail and prosumer traders are trapped between fragmented data tabs, conflicting indicator signals, and zero risk enforcement.',
      slideNum: 2,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const problems = [
      {
        tag: 'FRAGMENTED WORKFLOW',
        title: '5+ Disconnected Subscriptions',
        body: 'Traders pay separately for TradingView charts, Coinglass OI/funding, Yahoo/Benzinga earnings, screeners, and spreadsheets — paying $150–$300/mo before placing one trade.',
        accent: C.rose,
      },
      {
        tag: 'TIMEFRAME WHIPLASH',
        title: 'Conflicting Multi-Timeframe Calls',
        body: 'Checking 1H says SHORT while 4H says LONG. Most tools evaluate timeframes in isolation, baiting traders into counter-trend chop and premature stop-outs.',
        accent: C.amber,
      },
      {
        tag: 'BLACK-BOX SIGNAL HYPE',
        title: 'Zero Audited Accuracy Track Record',
        body: 'Discord/Telegram groups and naive bots cherry-pick wins, ignore macro catalysts (FOMC/CPI/Earnings), and omit liquidity-aware Stop Loss & TP levels.',
        accent: C.cyan,
      },
      {
        tag: 'EMOTIONAL RISK SIZING',
        title: 'Over-Concentrated Portfolio Heat',
        body: 'Traders stack correlated Longs (e.g., BTC + ETH + SOL or NVDA + AMD + QQQ) simultaneously without portfolio beta checks, causing correlated drawdowns.',
        accent: C.indigo,
      },
    ];

    problems.forEach((p, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 0.65 + col * 6.12;
      const y = 1.48 + row * 2.68;
      addCard(pptx, s, { x, y, w: 5.9, h: 2.42, topAccent: p.accent });
      s.addText(p.tag, {
        x: x + 0.24,
        y: y + 0.22,
        w: 5.4,
        h: 0.25,
        fontFace: FONT_MONO,
        fontSize: 9.5,
        bold: true,
        color: p.accent,
      });
      s.addText(p.title, {
        x: x + 0.24,
        y: y + 0.54,
        w: 5.4,
        h: 0.42,
        fontFace: FONT_HEAD,
        fontSize: 17,
        bold: true,
        color: C.white,
      });
      s.addText(p.body, {
        x: x + 0.24,
        y: y + 1.05,
        w: 5.4,
        h: 1.15,
        fontFace: FONT_BODY,
        fontSize: 12.5,
        color: C.slate300,
        valign: 'top',
      });
    });
    s.addNotes(
      'Emphasize that the pain point was validated directly by active traders complaining about conflicting 1H vs 4H vs 24H results and wanting exact Entry / TP1 / TP2 / SL plans delivered automatically.'
    );
  }

  // SLIDE 3: THE SOLUTION
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '02  |  The Qubrix Solution',
      title: 'One Unified Dual-Market Decision & Execution Terminal',
      subtitle:
        'Qubrix synthesizes Multi-Timeframe Consensus, Walk-Forward ML, Derivatives/Options Flow, and Risk Execution in real time.',
      slideNum: 3,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const pillars = [
      {
        num: '01',
        title: '6-Timeframe Consensus Engine',
        desc: 'Scans 15m, 1H, 2H, 4H, 6H, & 1D (plus custom user MTF rules) simultaneously. Gates chop as WAIT until HTF + LTF align — printing exact Entry Zone, TP1, TP2 & SL.',
        accent: C.cyan,
      },
      {
        num: '02',
        title: 'Dual Market Intelligence',
        desc: 'Live Crypto (Binance & Bybit WS, Order Book, CVD, Funding, Whales) + US Equities & ETFs (Session quotes, Options IV/Put-Call, Analyst Targets, VIX/Macro).',
        accent: C.emerald,
      },
      {
        num: '03',
        title: 'Walk-Forward ML + Live Grader',
        desc: 'Out-of-sample calibrated forecasts with Triple-Barrier TP1 vs SL odds, VPVR liquidity snapping, and automated live forward settlement grading in Cloud SQL.',
        accent: C.indigo,
      },
      {
        num: '04',
        title: 'Automated Risk & Alert Loops',
        desc: 'FOMC/CPI/Earnings Volatility Gate, Portfolio Correlation Guard, 50% TP1 scale-out Paper Journal, plus instant Telegram, Discord, Email & PWA Web Push.',
        accent: C.amber,
      },
    ];

    pillars.forEach((p, idx) => {
      const x = 0.65 + idx * 3.07;
      addCard(pptx, s, { x, y: 1.5, w: 2.86, h: 3.7, topAccent: p.accent });
      s.addText(p.num, {
        x: x + 0.2,
        y: 1.72,
        w: 0.7,
        h: 0.36,
        fontFace: FONT_MONO,
        fontSize: 18,
        bold: true,
        color: p.accent,
      });
      s.addText(p.title, {
        x: x + 0.2,
        y: 2.15,
        w: 2.46,
        h: 0.62,
        fontFace: FONT_HEAD,
        fontSize: 15,
        bold: true,
        color: C.white,
      });
      s.addText(p.desc, {
        x: x + 0.2,
        y: 2.88,
        w: 2.46,
        h: 2.1,
        fontFace: FONT_BODY,
        fontSize: 11.5,
        color: C.slate300,
      });
    });

    // Bottom Callout Strip
    addCard(pptx, s, {
      x: 0.65,
      y: 5.45,
      w: 12.03,
      h: 1.32,
      fill: '0A1A2F',
      border: C.cyanDeep,
    });
    s.addText('PRODUCTION STATUS: ALREADY LIVE & SHIPPING', {
      x: 0.9,
      y: 5.62,
      w: 11.5,
      h: 0.28,
      fontFace: FONT_MONO,
      fontSize: 10,
      bold: true,
      color: C.emerald,
    });
    s.addText(
      'Unlike concept-stage pitch decks, Qubrix is a fully engineered full-stack SaaS already live with Cloud SQL persistence, real exchange feeds, multi-tier Stripe + on-chain USDC auto-checkout, and role-based enterprise admin controls.',
      {
        x: 0.9,
        y: 5.95,
        w: 11.5,
        h: 0.66,
        fontFace: FONT_BODY,
        fontSize: 12.5,
        color: C.slate200,
      }
    );
    s.addNotes(
      'Highlight that Qubrix is not a wireframe or Figma prototype — the entire dual-market quant stack, billing rails, and admin controls are already built and verified.'
    );
  }

  // SLIDE 4: TECHNOLOGY & PROPRIETARY MOAT
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '03  |  Technology & Moat',
      title: 'Full-Stack Institutional Infrastructure Built for Scale',
      subtitle:
        'Deterministic sub-second quant math + encrypted vault security + multi-channel background alert workers.',
      slideNum: 4,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const rows: PptxGenJSType.TableRow[] = [
      [
        { text: 'ARCHITECTURE LAYER', options: { bold: true, color: C.cyan, fill: { color: '0D1A2D' } } },
        { text: 'CORE CAPABILITIES SHIPPED', options: { bold: true, color: C.cyan, fill: { color: '0D1A2D' } } },
        { text: 'DEFENSIBLE EDGE', options: { bold: true, color: C.cyan, fill: { color: '0D1A2D' } } },
      ],
      [
        { text: 'Real-Time Market Fabric', options: { bold: true, color: C.white } },
        { text: 'Binance & Bybit WS streams, Order Book Depth, CVD, Options DVOL/Skew + Yahoo Equities, Pre/Post-Market & Macro Tickers', options: { color: C.slate300 } },
        { text: 'Single-pane Crypto + Stocks telemetry without expensive third-party feeds per seat', options: { color: C.emerald } },
      ],
      [
        { text: 'Quant & ML Decision Engine', options: { bold: true, color: C.white } },
        { text: 'SMC Order Blocks/FVG, VPVR POC/VAL/VAH, Walk-Forward Calibration, Multi-Asset Portfolio Strategy Backtester', options: { color: C.slate300 } },
        { text: 'Zero-hindsight validation + 84%+ software gross margin (runs in native TS)', options: { color: C.emerald } },
      ],
      [
        { text: 'Security & Payment Vault', options: { bold: true, color: C.white } },
        { text: 'Cloud SQL PostgreSQL, Firebase Auth, AES-256-GCM encrypted read-only exchange keys, Stripe HMAC + EVM USDC verification', options: { color: C.slate300 } },
        { text: 'Trustless automated subscription settlement + zero plaintext key exposure', options: { color: C.emerald } },
      ],
      [
        { text: 'Delivery & Governance', options: { bold: true, color: C.white } },
        { text: 'Background VAPID PWA Push, Telegram/Discord webhooks, Global Market Kill-Switches, AppTester QA & Support Ops roles', options: { color: C.slate300 } },
        { text: 'Enterprise-ready access control & instant feature gating per user or market', options: { color: C.emerald } },
      ],
    ];

    s.addTable(rows, {
      x: 0.65,
      y: 1.48,
      w: 12.03,
      colW: [2.7, 5.53, 3.8],
      rowH: [0.46, 1.15, 1.15, 1.15, 1.15],
      fontFace: FONT_BODY,
      fontSize: 11.5,
      valign: 'middle',
      fill: { color: C.card },
      border: { type: 'solid', color: C.cardBorder, pt: 1 },
    });
    s.addNotes(
      'Investors often worry AI apps burn cash on LLM tokens. Emphasize that Qubrix computes technicals, SMC, VPVR, Consensus Plans, and Walk-Forward ML deterministically on our Node server — preserving ~84% gross margins while capping LLM research quotas per tier.'
    );
  }

  // SLIDE 5: MARKET OPPORTUNITY (TAM / SAM / SOM) + CHART
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '04  |  Market Opportunity',
      title: 'Capturing the $28.4B Active Trading Intelligence Market',
      subtitle:
        'Rapid convergence of crypto derivatives traders and US options/equity retail investors creates a massive multi-asset SaaS wedge.',
      slideNum: 5,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const tiers = [
      {
        label: 'TAM — GLOBAL TRADING ANALYTICS',
        val: '$28.4B',
        sub: '45M+ global active crypto & retail equity traders using charting, market data, and algorithmic alerts.',
        accent: C.indigo,
      },
      {
        label: 'SAM — PAID PROSUMER TOOLS',
        val: '$4.2B',
        sub: '~5.8M active subscribers paying $30–$200/mo for TradingView Pro, flow scanners, & quant research.',
        accent: C.cyan,
      },
      {
        label: 'SOM — YEAR 3–5 TARGET (1.2% SAM)',
        val: '$54M ARR',
        sub: '~66,000 paying Pro & VIP members at $68 blended ARPU across North America, EMEA, & APAC.',
        accent: C.emerald,
      },
    ];

    tiers.forEach((t, idx) => {
      const y = 1.52 + idx * 1.72;
      addCard(pptx, s, { x: 0.65, y, w: 6.1, h: 1.5, topAccent: t.accent });
      s.addText(t.label, {
        x: 0.88,
        y: y + 0.18,
        w: 4.1,
        h: 0.24,
        fontFace: FONT_MONO,
        fontSize: 9.5,
        bold: true,
        color: t.accent,
      });
      s.addText(t.val, {
        x: 0.88,
        y: y + 0.44,
        w: 2.1,
        h: 0.5,
        fontFace: FONT_HEAD,
        fontSize: 24,
        bold: true,
        color: C.white,
      });
      s.addText(t.sub, {
        x: 2.95,
        y: y + 0.44,
        w: 3.6,
        h: 0.9,
        fontFace: FONT_BODY,
        fontSize: 11,
        color: C.slate300,
      });
    });

    addCard(pptx, s, { x: 7.0, y: 1.52, w: 5.68, h: 4.94 });
    s.addText('PAID SAM BREAKDOWN BY TOOL SPEND ($B)', {
      x: 7.22,
      y: 1.72,
      w: 5.2,
      h: 0.28,
      fontFace: FONT_MONO,
      fontSize: 10,
      bold: true,
      color: C.slate300,
    });
    s.addChart(
      pptx.ChartType.doughnut,
      [
        {
          name: 'SAM Spend ($B)',
          labels: ['Charting & Screeners', 'Options & Flow Data', 'Signal & Bot Subs', 'Portfolio & Risk SaaS'],
          values: [1.6, 1.1, 0.9, 0.6],
        },
      ],
      {
        x: 7.25,
        y: 2.12,
        w: 5.2,
        h: 4.1,
        chartColors: [C.cyan, C.indigo, C.emerald, C.amber],
        showLegend: true,
        legendPos: 'b',
        legendColor: C.slate300,
        legendFontSize: 10,
        showPercent: true,
        dataLabelColor: C.white,
        dataLabelFontSize: 11,
      }
    );
    s.addNotes(
      'Explain how Qubrix consolidates all four SAM spend buckets (Charting/Screeners + Flow + Signals + Portfolio/Risk) into one $49–$149/mo platform.'
    );
  }

  // SLIDE 6: BUSINESS MODEL & SAAS PRICING
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '05  |  Business Model & Pricing',
      title: 'Predictable Tiered SaaS Revenue + Dual Payment Rails',
      subtitle:
        'High-converting Free Starter acquisition funnel upselling into $49/mo Pro and $149/mo VIP tiers via Stripe & On-Chain USDC.',
      slideNum: 6,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const plans = [
      {
        name: 'FREE STARTER',
        price: '$0 / mo',
        quota: '2 AI Research Runs / Day',
        bullets: [
          '• Core Market Overview & Explorer Discovery',
          '• Longs-Only baseline signal board',
          '• Macro Catalyst Calendar preview',
          '• Purpose: Zero-friction PLG acquisition & viral referrals',
        ],
        accent: C.slate400,
      },
      {
        name: 'PRO TRADER',
        price: '$49 / mo',
        quota: '25 AI Research Runs / Day  ·  ~80% of Paid Mix',
        bullets: [
          '• Full Crypto + US Equities Intelligence Suites',
          '• Bull/Bear Radar, Multi-Horizon ML & Short Signals',
          '• Multi-Chart Split View + Risk Guard & Paper Journal',
          '• Instant Telegram, Discord, Email & Web Push alerts',
        ],
        accent: C.cyan,
      },
      {
        name: 'VIP INSTITUTIONAL',
        price: '$149 / mo',
        quota: '250 AI Research Runs / Day  ·  ~20% of Paid Mix',
        bullets: [
          '• All Pro capabilities + Custom Quant Weight Optimizer',
          '• Multi-Asset Portfolio Strategy Backtester (10 tickers)',
          '• Live Exchange Portfolio Sync (Binance/Bybit/Alpaca)',
          '• Institutional CSV/PDF Compliance Reports & Priority Quota',
        ],
        accent: C.emerald,
      },
    ];

    plans.forEach((pl, idx) => {
      const x = 0.65 + idx * 4.1;
      addCard(pptx, s, { x, y: 1.5, w: 3.85, h: 4.15, topAccent: pl.accent });
      s.addText(pl.name, {
        x: x + 0.24,
        y: 1.74,
        w: 3.37,
        h: 0.25,
        fontFace: FONT_MONO,
        fontSize: 10,
        bold: true,
        color: pl.accent,
      });
      s.addText(pl.price, {
        x: x + 0.24,
        y: 2.04,
        w: 3.37,
        h: 0.5,
        fontFace: FONT_HEAD,
        fontSize: 28,
        bold: true,
        color: C.white,
      });
      s.addText(pl.quota, {
        x: x + 0.24,
        y: 2.6,
        w: 3.37,
        h: 0.34,
        fontFace: FONT_BODY,
        fontSize: 10.5,
        bold: true,
        color: C.slate400,
      });
      s.addText(pl.bullets.join('\n\n'), {
        x: x + 0.24,
        y: 3.1,
        w: 3.37,
        h: 2.35,
        fontFace: FONT_BODY,
        fontSize: 11.5,
        color: C.slate200,
      });
    });

    addCard(pptx, s, { x: 0.65, y: 5.85, w: 12.03, h: 0.92, fill: C.bgAlt });
    s.addText('AUTOMATED DUAL BILLING RAILS:  Stripe Card Checkout (HMAC Webhook Auto-Activation)  +  On-Chain EVM USDC (Base / Arbitrum / ETH JSON-RPC Receipt Verification)', {
      x: 0.85,
      y: 6.08,
      w: 11.6,
      h: 0.45,
      align: 'center',
      fontFace: FONT_MONO,
      fontSize: 10.5,
      bold: true,
      color: C.cyan,
    });
    s.addNotes(
      'Walk investors through the pricing tiers directly matching our production Cloud SQL packages, plus global payment reach via Stripe and instant on-chain USDC settlement.'
    );
  }

  // SLIDE 7: UNIT ECONOMICS
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '06  |  Unit Economics & Margin Profile',
      title: 'Software-Grade 84% Gross Margin & 15.6x Target LTV:CAC',
      subtitle:
        'Performance-based agency & affiliate distribution keeps upfront CAC disciplined while recurring SaaS compounds LTV.',
      slideNum: 7,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const kpis = [
      ['BLENDED PAID ARPU', '$68.00 / mo', '80% Pro ($49) + 20% VIP ($149), incl. annual discounts', C.cyan],
      ['GROSS MARGIN', '84.0%', 'Deterministic quant math + strict per-tier AI quota ceilings', C.emerald],
      ['TARGET BLENDED CAC', '$42.00', 'PLG Free Funnel + Rev-Share Agencies + Creator Coupons', C.amber],
      ['LTV : CAC RATIO', '15.6x', '$657 Gross LTV over 11.5-mo avg life (< 1 mo CAC payback)', C.indigo],
    ] as const;

    kpis.forEach(([k, v, sub, accent], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 0.65 + col * 3.12;
      const y = 1.52 + row * 2.52;
      addCard(pptx, s, { x, y, w: 2.92, h: 2.3, topAccent: accent });
      s.addText(k, {
        x: x + 0.18,
        y: y + 0.2,
        w: 2.56,
        h: 0.25,
        fontFace: FONT_MONO,
        fontSize: 9,
        bold: true,
        color: accent,
      });
      s.addText(v, {
        x: x + 0.18,
        y: y + 0.52,
        w: 2.56,
        h: 0.5,
        fontFace: FONT_HEAD,
        fontSize: 25,
        bold: true,
        color: C.white,
      });
      s.addText(sub, {
        x: x + 0.18,
        y: y + 1.15,
        w: 2.56,
        h: 0.95,
        fontFace: FONT_BODY,
        fontSize: 11,
        color: C.slate300,
      });
    });

    // Right: Unit Economics Breakdown Chart ($ per Pro/VIP blended user/mo)
    addCard(pptx, s, { x: 7.05, y: 1.52, w: 5.63, h: 4.82 });
    s.addText('MONTHLY REVENUE ALLOCATION PER PAID SEAT ($68 ARPU)', {
      x: 7.28,
      y: 1.72,
      w: 5.2,
      h: 0.3,
      fontFace: FONT_MONO,
      fontSize: 9.5,
      bold: true,
      color: C.slate300,
    });
    s.addChart(
      pptx.ChartType.bar,
      [
        {
          name: 'USD / Seat / Mo',
          labels: ['Blended ARPU', 'Gross Profit', 'Partner Rev-Share', 'Infra & AI Cost', 'Payment Fees'],
          values: [68, 57.1, 20.4, 8.8, 2.1],
        },
      ],
      {
        x: 7.2,
        y: 2.12,
        w: 5.3,
        h: 3.95,
        barDir: 'col',
        chartColors: [C.cyan],
        showLegend: false,
        showValue: true,
        dataLabelColor: C.white,
        dataLabelFontSize: 11,
        catAxisLabelColor: C.slate300,
        catAxisLabelFontSize: 9.5,
        valAxisLabelColor: C.slate400,
        valGridLine: { color: C.cardBorder },
      }
    );
    s.addNotes(
      'Notice that even after paying a 30% agency/partner commission ($20.40/mo on referred seats), Qubrix retains ~$36.70/mo net contribution per seat with zero upfront cash risk.'
    );
  }

  // SLIDE 8: GO-TO-MARKET ENGINE
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '07  |  Go-To-Market Strategy',
      title: 'Three-Layer Capital-Efficient Acquisition Flywheel',
      subtitle:
        'Combining Product-Led Growth, Zero-Retainer Agency Rev-Share Partnerships, and Creator Referral Codes.',
      slideNum: 8,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const layers = [
      {
        title: '1. Product-Led Trust Funnel (PLG)',
        metric: 'Free Starter -> Pro/VIP',
        points:
          '• Live Forward Accuracy Scorecard & Track Record prove edge publicly.\n• Traders start free in Longs-Only mode, hit daily AI quota or want Short/Stock MTF alerts -> upgrade seamlessly.',
        accent: C.cyan,
      },
      {
        title: '2. Performance Marketing Agency Rev-Share',
        metric: 'Zero Upfront Cash Burn',
        points:
          '• Dedicated Agency Partnership Offers (30%–40% Monthly Sales / Net Profit Share).\n• Agencies bring paid social, YouTube, & search traffic in exchange for verified recurring payouts.',
        accent: C.emerald,
      },
      {
        title: '3. Trading Communities & Affiliate Codes',
        metric: 'Built-In Invite & Coupon System',
        points:
          '• Native Invite Links, Referral Bonus Days (+7d), & Custom Coupon Campaigns built directly into Qubrix.\n• FinTwit analysts, Discord trading rooms, & newsletter operators earn recurring bounties.',
        accent: C.indigo,
      },
    ];

    layers.forEach((l, idx) => {
      const y = 1.5 + idx * 1.76;
      addCard(pptx, s, { x: 0.65, y, w: 12.03, h: 1.54, topAccent: l.accent });
      s.addText(l.title, {
        x: 0.9,
        y: y + 0.2,
        w: 4.5,
        h: 0.36,
        fontFace: FONT_HEAD,
        fontSize: 16,
        bold: true,
        color: C.white,
      });
      s.addText(l.metric, {
        x: 0.9,
        y: y + 0.62,
        w: 3.4,
        h: 0.28,
        fontFace: FONT_MONO,
        fontSize: 10.5,
        bold: true,
        color: l.accent,
      });
      s.addText(l.points, {
        x: 4.85,
        y: y + 0.24,
        w: 7.55,
        h: 1.12,
        fontFace: FONT_BODY,
        fontSize: 12,
        color: C.slate200,
      });
    });
    s.addNotes(
      'Highlight that the marketing agency rev-share structure (presented in our companion partner deck) protects investor seed capital by tying marketing cost strictly to collected monthly SaaS revenue.'
    );
  }

  // SLIDE 9: COMPETITIVE LANDSCAPE
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '08  |  Competitive Advantage',
      title: 'Why Qubrix Wins Against Single-Purpose Terminals & Signal Bots',
      subtitle:
        'Existing platforms force traders to choose between raw charts with no signals, or unverified signal bots with zero transparency.',
      slideNum: 9,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const matrix: PptxGenJSType.TableRow[] = [
      [
        { text: 'PLATFORM CAPABILITY', options: { bold: true, color: C.cyan, fill: { color: '0D1A2D' } } },
        { text: 'QUBRIX (OURS)', options: { bold: true, color: C.emerald, align: 'center', fill: { color: '0B241E' } } },
        { text: 'TradingView', options: { bold: true, color: C.slate300, align: 'center', fill: { color: '0D1A2D' } } },
        { text: 'Coinglass / Flow', options: { bold: true, color: C.slate300, align: 'center', fill: { color: '0D1A2D' } } },
        { text: 'Signal Bots / Discord', options: { bold: true, color: C.slate300, align: 'center', fill: { color: '0D1A2D' } } },
      ],
      [
        { text: 'Crypto + US Equities Unified', options: { color: C.white } },
        { text: 'YES (Full Dual Suite)', options: { bold: true, color: C.emerald, align: 'center' } },
        { text: 'Charts Only', options: { color: C.slate400, align: 'center' } },
        { text: 'Crypto Only', options: { color: C.slate400, align: 'center' } },
        { text: 'Rarely / Fragmented', options: { color: C.rose, align: 'center' } },
      ],
      [
        { text: '6-TF Consensus Entry / TP1 / TP2 / SL', options: { color: C.white } },
        { text: 'YES (Chop-Gated)', options: { bold: true, color: C.emerald, align: 'center' } },
        { text: 'Manual Scripts', options: { color: C.slate400, align: 'center' } },
        { text: 'NO', options: { color: C.rose, align: 'center' } },
        { text: 'Opaque / Single-TF', options: { color: C.amber, align: 'center' } },
      ],
      [
        { text: 'Audited Forward Accuracy Scorecard', options: { color: C.white } },
        { text: 'YES (Auto-Graded)', options: { bold: true, color: C.emerald, align: 'center' } },
        { text: 'NO', options: { color: C.rose, align: 'center' } },
        { text: 'NO', options: { color: C.rose, align: 'center' } },
        { text: 'Cherry-Picked', options: { color: C.rose, align: 'center' } },
      ],
      [
        { text: 'Portfolio Heat + Correlation Guard', options: { color: C.white } },
        { text: 'YES (Paper + Exchange)', options: { bold: true, color: C.emerald, align: 'center' } },
        { text: 'NO', options: { color: C.rose, align: 'center' } },
        { text: 'NO', options: { color: C.rose, align: 'center' } },
        { text: 'NO', options: { color: C.rose, align: 'center' } },
      ],
      [
        { text: 'Walk-Forward Multi-Asset Backtester', options: { color: C.white } },
        { text: 'YES (Zero-Hindsight)', options: { bold: true, color: C.emerald, align: 'center' } },
        { text: 'Pine Script Only', options: { color: C.slate400, align: 'center' } },
        { text: 'NO', options: { color: C.rose, align: 'center' } },
        { text: 'NO', options: { color: C.rose, align: 'center' } },
      ],
      [
        { text: 'Monthly Pricing', options: { color: C.white } },
        { text: '$49 – $149 / mo', options: { bold: true, color: C.cyan, align: 'center' } },
        { text: '$15 – $60 / mo (+Add-ons)', options: { color: C.slate400, align: 'center' } },
        { text: '$49 – $299 / mo', options: { color: C.slate400, align: 'center' } },
        { text: '$50 – $300 / mo', options: { color: C.slate400, align: 'center' } },
      ],
    ];

    s.addTable(matrix, {
      x: 0.65,
      y: 1.48,
      w: 12.03,
      colW: [3.43, 2.35, 2.15, 2.05, 2.05],
      rowH: [0.5, 0.76, 0.76, 0.76, 0.76, 0.76, 0.76],
      fontFace: FONT_BODY,
      fontSize: 11,
      valign: 'middle',
      fill: { color: C.card },
      border: { type: 'solid', color: C.cardBorder, pt: 1 },
    });
    s.addNotes(
      'Reinforce our unique value wedge: nobody combines Multi-Timeframe Consensus trade planning + Live Audited Accuracy + Dual Market Intelligence + Execution Risk Guard under $150/mo.'
    );
  }

  // SLIDE 10: 24-MONTH FINANCIAL PROJECTIONS + CHART
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '09  |  Financial Projections (Base Case)',
      title: 'Path to $1.80M Year-1 Exit ARR & $6.12M Year-2 Run-Rate',
      subtitle:
        'Conservative base-case ramp assuming $68 blended ARPU, 7.5% monthly logo churn improving to 4.5%, and agency scaling.',
      slideNum: 10,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    addCard(pptx, s, { x: 0.65, y: 1.48, w: 7.4, h: 5.25 });
    s.addText('QUARTERLY MRR ($K) & PAID SUBSCRIBER RAMP', {
      x: 0.88,
      y: 1.66,
      w: 6.9,
      h: 0.28,
      fontFace: FONT_MONO,
      fontSize: 10,
      bold: true,
      color: C.cyan,
    });
    s.addChart(
      pptx.ChartType.bar,
      [
        {
          name: 'MRR ($K)',
          labels: ['Q1 Y1', 'Q2 Y1', 'Q3 Y1', 'Q4 Y1', 'Q1 Y2', 'Q2 Y2', 'Q3 Y2', 'Q4 Y2'],
          values: [10.2, 30.6, 74.8, 149.6, 224.4, 319.6, 414.8, 510.0],
        },
      ],
      {
        x: 0.85,
        y: 2.04,
        w: 7.0,
        h: 4.48,
        barDir: 'col',
        chartColors: [C.emerald],
        showLegend: false,
        showValue: true,
        dataLabelColor: C.white,
        dataLabelFontSize: 10,
        catAxisLabelColor: C.slate300,
        catAxisLabelFontSize: 10,
        valAxisLabelColor: C.slate400,
        valGridLine: { color: C.cardBorder },
      }
    );

    const milestones = [
      ['Q4 YEAR 1 EXIT', '2,200 Paid Seats\n$149.6K MRR  ($1.80M ARR)', C.cyan],
      ['Q4 YEAR 2 EXIT', '7,500 Paid Seats\n$510.0K MRR  ($6.12M ARR)', C.emerald],
      ['CASHFLOW BREAK-EVEN', 'Month 10 Post-Seed\n~1,450 Active Paid Seats', C.amber],
    ] as const;

    milestones.forEach(([title, body, accent], idx) => {
      const y = 1.48 + idx * 1.81;
      addCard(pptx, s, { x: 8.3, y, w: 4.38, h: 1.62, topAccent: accent });
      s.addText(title, {
        x: 8.5,
        y: y + 0.2,
        w: 3.98,
        h: 0.26,
        fontFace: FONT_MONO,
        fontSize: 9.5,
        bold: true,
        color: accent,
      });
      s.addText(body, {
        x: 8.5,
        y: y + 0.54,
        w: 3.98,
        h: 0.88,
        fontFace: FONT_HEAD,
        fontSize: 16,
        bold: true,
        color: C.white,
      });
    });
    s.addNotes(
      'Walk through the quarterly progression: Q1 focuses on early adopter conversion, Q2 activates 2–3 rev-share marketing agencies, Q3–Q4 compound recurring Pro & VIP renewals.'
    );
  }

  // SLIDE 11: PRODUCT ROADMAP
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '10  |  Execution Roadmap',
      title: '12-Month Post-Seed Product & Distribution Milestones',
      subtitle:
        'Transitioning from Production Intelligence Terminal -> Native Broker Order Routing -> Quant Strategy Marketplace.',
      slideNum: 11,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const phases = [
      {
        phase: 'SHIPPED NOW  (MVP LIVE)',
        items: [
          '• Full Crypto & US Equity Intelligence Engines',
          '• 6-Timeframe Consensus + Custom MTF Filtering',
          '• Walk-Forward ML + Live Forward Grader',
          '• Paper Trading Auto-Settlement + Portfolio Sync',
          '• Stripe HMAC & EVM USDC Self-Serve Billing',
          '• PWA Web Push + Telegram/Discord Delivery',
        ],
        accent: C.emerald,
      },
      {
        phase: 'H1 2027  (Q1 – Q2)',
        items: [
          '• One-Click Semi-Auto Execution Routing (Binance, Bybit, Alpaca API)',
          '• Native iOS & Android App Store Releases',
          '• Institutional OPRA Options Sweep & Dark Pool Prints',
          '• Public Verified Signal Track-Record API & Widgets',
          '• Multi-Agency Affiliate Self-Serve Dashboard',
        ],
        accent: C.cyan,
      },
      {
        phase: 'H2 2027  (Q3 – Q4)',
        items: [
          '• Marketplace for Audited Quant Pillar Weight Packs',
          '• Multi-Exchange Order-Book Heatmap & Liquidity Replay',
          '• B2B White-Label Desk Licensing for Trading Prop Firms',
          '• SOC2 Type II & Enterprise Compliance Readiness',
        ],
        accent: C.indigo,
      },
    ];

    phases.forEach((ph, idx) => {
      const x = 0.65 + idx * 4.1;
      addCard(pptx, s, { x, y: 1.5, w: 3.85, h: 5.2, topAccent: ph.accent });
      s.addText(ph.phase, {
        x: x + 0.22,
        y: 1.74,
        w: 3.4,
        h: 0.34,
        fontFace: FONT_MONO,
        fontSize: 11,
        bold: true,
        color: ph.accent,
      });
      s.addText(ph.items.join('\n\n'), {
        x: x + 0.22,
        y: 2.24,
        w: 3.4,
        h: 4.25,
        fontFace: FONT_BODY,
        fontSize: 12,
        color: C.slate200,
      });
    });
    s.addNotes(
      'Emphasize execution velocity: everything in Column 1 is already live in production, so investor capital funds growth, institutional market feeds, and semi-automated broker execution.'
    );
  }

  // SLIDE 12: GOVERNANCE, SECURITY & TEAM PHILOSOPHY
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '11  |  Governance & Operational Rigor',
      title: 'Zorted Labs: Institutional Controls & Compliance First',
      subtitle:
        'Built from Day 1 with strict role separation, non-custodial architecture, and transparent disclaimers.',
      slideNum: 12,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const cards = [
      {
        title: 'Non-Custodial & Read-Only By Design',
        body: 'Qubrix never takes custody of client funds. Exchange portfolio sync operates strictly with read-only API keys encrypted via AES-256-GCM in Cloud SQL.',
        accent: C.emerald,
      },
      {
        title: 'Granular RBAC & Instant Kill-Switches',
        body: 'Four isolated privilege roles (Owner Admin, AppTester QA, Support Ops, Member). Admins can toggle Crypto or Stock suites globally or per member in milliseconds.',
        accent: C.cyan,
      },
      {
        title: 'Hardened Billing & Webhooks',
        body: 'HMAC-SHA256 verified Stripe webhooks, on-chain ERC-20 USDC Transfer log verification, SSRF-protected alert webhooks, and immutable admin audit logs.',
        accent: C.indigo,
      },
      {
        title: 'Honest Quant Research Positioning',
        body: 'Qubrix operates as a Quantitative Research & Analytics SaaS (non-advisory), backed by verifiable historical and live out-of-sample grading rather than hype.',
        accent: C.amber,
      },
    ];

    cards.forEach((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 0.65 + col * 6.12;
      const y = 1.52 + row * 2.65;
      addCard(pptx, s, { x, y, w: 5.9, h: 2.4, topAccent: c.accent });
      s.addText(c.title, {
        x: x + 0.24,
        y: y + 0.28,
        w: 5.42,
        h: 0.4,
        fontFace: FONT_HEAD,
        fontSize: 16.5,
        bold: true,
        color: C.white,
      });
      s.addText(c.body, {
        x: x + 0.24,
        y: y + 0.82,
        w: 5.42,
        h: 1.35,
        fontFace: FONT_BODY,
        fontSize: 12.5,
        color: C.slate300,
      });
    });
    s.addNotes(
      'Institutional investors care deeply about regulatory posture and security. Stress that Qubrix is non-custodial quantitative analytics SaaS with read-only keys and audit trails.'
    );
  }

  // SLIDE 13: THE ASK & USE OF FUNDS + CHART
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '12  |  The Investment Ask',
      title: 'Raising $500K Seed Round for 18-Month Scale Runway',
      subtitle:
        'Capital accelerates institutional data feeds, semi-auto execution routing, and co-funded agency/creator distribution.',
      slideNum: 13,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    addCard(pptx, s, { x: 0.65, y: 1.5, w: 5.5, h: 5.15, topAccent: C.cyan });
    s.addText('SEED ROUND ALLOCATION ($500,000)', {
      x: 0.88,
      y: 1.72,
      w: 5.0,
      h: 0.3,
      fontFace: FONT_MONO,
      fontSize: 10,
      bold: true,
      color: C.cyan,
    });
    s.addChart(
      pptx.ChartType.doughnut,
      [
        {
          name: 'Use of Funds (%)',
          labels: ['Quant Feeds & Infra (40%)', 'Product & Mobile Eng (30%)', 'Growth & Partner Co-Op (20%)', 'Legal & Ops Reserve (10%)'],
          values: [40, 30, 20, 10],
        },
      ],
      {
        x: 0.85,
        y: 2.12,
        w: 5.1,
        h: 4.3,
        chartColors: [C.cyan, C.emerald, C.indigo, C.amber],
        showLegend: true,
        legendPos: 'b',
        legendColor: C.slate300,
        legendFontSize: 10,
        showPercent: true,
        dataLabelColor: C.white,
        dataLabelFontSize: 11,
      }
    );

    const askDetails = [
      ['40% ($200K) — Quant Data & Low-Latency Infra', 'Institutional US Equity/OPRA options feeds, multi-region exchange WS clusters, & Cloud SQL scaling.', C.cyan],
      ['30% ($150K) — Engineering & Mobile Apps', 'One-click broker order-routing with Risk Guard enforcement + native iOS & Android apps.', C.emerald],
      ['20% ($100K) — Growth Co-Op & Creator Seeding', 'Co-funded creative testing with our performance rev-share agencies & top finance creators.', C.indigo],
      ['10% ($50K) — Legal, Security & Reserve', 'Global FinTech SaaS compliance reviews, SOC2 prep, & operating buffer.', C.amber],
    ] as const;

    askDetails.forEach(([head, desc, accent], idx) => {
      const y = 1.5 + idx * 1.32;
      addCard(pptx, s, { x: 6.4, y, w: 6.28, h: 1.15, topAccent: accent });
      s.addText(head, {
        x: 6.62,
        y: y + 0.16,
        w: 5.84,
        h: 0.28,
        fontFace: FONT_HEAD,
        fontSize: 13.5,
        bold: true,
        color: accent,
      });
      s.addText(desc, {
        x: 6.62,
        y: y + 0.5,
        w: 5.84,
        h: 0.55,
        fontFace: FONT_BODY,
        fontSize: 11.5,
        color: C.slate200,
      });
    });

    s.addNotes(
      'Close with confidence: The product is live, unit economics carry an 84% gross margin, and our rev-share agency model ensures every growth dollar scales efficiently toward $1.8M+ ARR.'
    );
  }

  const outFile = path.join(OUT_DIR, 'Qubrix_Investor_Pitch_Deck.pptx');
  await pptx.writeFile({ fileName: outFile });
  return outFile;
}

// ============================================================================
// DECK 2: MARKETING AGENCY REV-SHARE & MONTHLY SALES PROFIT OFFERS (12 SLIDES)
// ============================================================================
async function buildAgencyProposalDeck() {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'Zorted Labs';
  pptx.company = 'Qubrix by Zorted Labs';
  pptx.subject = 'Marketing Agency Performance Partnership & Profit-Share Offers';
  pptx.title = 'Qubrix — Marketing Agency Profit-Share Proposal';

  const TOTAL = 12;
  const FOOTER = 'Qubrix × Agency Growth Partnership  |  Select Offer A, B, C, or D  |  Zorted Labs';

  // SLIDE 1: COVER
  {
    const s = pptx.addSlide();
    s.background = { color: C.bg };
    s.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 0.22,
      h: 7.5,
      fill: { color: C.emerald },
      line: { type: 'none' },
    });

    s.addShape(pptx.ShapeType.roundRect, {
      x: 0.85,
      y: 1.05,
      w: 4.15,
      h: 0.38,
      rectRadius: 0.06,
      fill: { color: '082A24' },
      line: { color: C.emerald, width: 1 },
    });
    s.addText('STRATEGIC AGENCY GROWTH PARTNERSHIP', {
      x: 0.85,
      y: 1.07,
      w: 4.15,
      h: 0.34,
      align: 'center',
      valign: 'middle',
      fontFace: FONT_MONO,
      fontSize: 9.5,
      bold: true,
      color: C.emerald,
    });

    s.addText('GROW QUBRIX.\nSHARE THE MONTHLY PROFITS.', {
      x: 0.85,
      y: 1.72,
      w: 11.4,
      h: 1.55,
      fontFace: FONT_HEAD,
      fontSize: 40,
      bold: true,
      color: C.white,
    });

    s.addText(
      'Performance-Based Marketing Partnership Proposal — Drive Paid Crypto & Stock Trader Subscriptions in Exchange for Verified Monthly Sales / Net Profit Share.',
      {
        x: 0.85,
        y: 3.45,
        w: 10.6,
        h: 0.72,
        fontFace: FONT_BODY,
        fontSize: 15,
        color: C.slate300,
      }
    );

    const pills = [
      ['PRODUCT READY NOW', 'Crypto + US Stocks Live SaaS', C.cyan],
      ['HIGH-TICKET RECURRING', '$49 Pro & $149 VIP / mo', C.emerald],
      ['4 FLEXIBLE OFFERS', 'Pick Option A, B, C, or D', C.amber],
      ['FULL ATTRIBUTION', 'Cloud SQL Tracked Codes', C.indigo],
    ] as const;

    pills.forEach(([k, v, acc], idx) => {
      const cx = 0.85 + idx * 2.95;
      addCard(pptx, s, { x: cx, y: 4.85, w: 2.75, h: 1.2, topAccent: acc });
      s.addText(k, {
        x: cx + 0.16,
        y: 5.02,
        w: 2.43,
        h: 0.24,
        fontFace: FONT_MONO,
        fontSize: 8.5,
        bold: true,
        color: acc,
      });
      s.addText(v, {
        x: cx + 0.16,
        y: 5.34,
        w: 2.43,
        h: 0.5,
        fontFace: FONT_HEAD,
        fontSize: 13.5,
        bold: true,
        color: C.white,
      });
    });

    s.addText('Prepared by Zorted Labs  ·  Review All 4 Partnership Models Inside & Choose Your Best Fit', {
      x: 0.85,
      y: 6.65,
      w: 11.2,
      h: 0.3,
      fontFace: FONT_BODY,
      fontSize: 11,
      color: C.slate400,
    });
    s.addNotes(
      'Set the stage clearly: Instead of a typical client-agency retainer argument, we are offering a true long-term revenue/profit-share partnership with 4 clear packages the agency can choose from.'
    );
  }

  // SLIDE 2: WHY QUBRIX IS A GOLDMINE FOR AN AGENCY TO MARKET
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '01  |  Why Agencies Love Marketing Qubrix',
      title: 'A High-Converting Dual-Market SaaS Built for Sticky Retention',
      subtitle:
        'You are not promoting an empty hype course — you are marketing a live institutional-grade trading terminal with built-in proof.',
      slideNum: 2,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const reasons = [
      {
        tag: 'MASSIVE EVERGREEN DEMAND',
        title: 'Crypto + US Stocks Together',
        body: 'Targets two of the highest-intent paid digital audiences globally: active crypto futures/spot traders AND US equity/options traders (NVDA, SPY, TSLA, QQQ).',
        accent: C.cyan,
      },
      {
        tag: 'HIGH ARPU & 84% MARGIN',
        title: '$49/mo Pro & $149/mo VIP Tiers',
        body: 'High software margins mean massive room for recurring 25%–40% monthly payouts. Just 300 active subscribers generate ~$20,400/mo in gross recurring sales.',
        accent: C.emerald,
      },
      {
        tag: 'BUILT-IN CONVERSION HOOKS',
        title: 'Free Trial + Audited Accuracy',
        body: 'Prospects enter via Free Starter ($0) or discount promo codes, test live MTF Consensus Entry/TP/SL signals & Paper Trading, and upgrade automatically.',
        accent: C.indigo,
      },
      {
        tag: 'FRICTIONLESS GLOBAL CHECKOUT',
        title: 'Stripe Cards + Instant USDC',
        body: 'Zero checkout drop-off globally: users pay via Stripe (card/Apple Pay) OR send USDC on Base/Arbitrum/ETH with automated instant plan unlock.',
        accent: C.amber,
      },
    ];

    reasons.forEach((r, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 0.65 + col * 6.12;
      const y = 1.48 + row * 2.68;
      addCard(pptx, s, { x, y, w: 5.9, h: 2.42, topAccent: r.accent });
      s.addText(r.tag, {
        x: x + 0.24,
        y: y + 0.22,
        w: 5.4,
        h: 0.25,
        fontFace: FONT_MONO,
        fontSize: 9.5,
        bold: true,
        color: r.accent,
      });
      s.addText(r.title, {
        x: x + 0.24,
        y: y + 0.54,
        w: 5.4,
        h: 0.42,
        fontFace: FONT_HEAD,
        fontSize: 17,
        bold: true,
        color: C.white,
      });
      s.addText(r.body, {
        x: x + 0.24,
        y: y + 1.05,
        w: 5.4,
        h: 1.15,
        fontFace: FONT_BODY,
        fontSize: 12.5,
        color: C.slate300,
      });
    });
    s.addNotes(
      'Explain why conversion and retention are strong: live alerts (Telegram/Discord/Web Push) keep users subscribed month after month, directly multiplying the agency’s recurring share.'
    );
  }

  // SLIDE 3: PARTNERSHIP PHILOSOPHY
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '02  |  Aligned Incentives Model',
      title: 'How Monthly Sales & Profit-Share Works Between Us',
      subtitle:
        'We invest 100% into product engineering & retention; you drive qualified trader growth and share in recurring monthly upside.',
      slideNum: 3,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const cols = [
      {
        head: 'WHAT ZORTED LABS BRINGS',
        items: [
          '• Live, production-verified Crypto + Stock Quant Terminal',
          '• Automated Stripe & On-Chain USDC Checkout',
          '• Dedicated Agency Invite Links & Promo Coupons',
          '• Free Starter Funnel & Lifecycle Email Retention',
          '• AppTester Demo Accounts for Creative Video Filming',
          '• Transparent Monthly Revenue & Churn Audit Logs',
        ],
        accent: C.cyan,
      },
      {
        head: 'WHAT YOUR AGENCY BRINGS',
        items: [
          '• Performance Paid Media (Meta, X, Google, YouTube, TikTok)',
          '• Short-Form Video / UGC Creatives & Trader Landing Funnels',
          '• FinTwit, Trading Discord & YouTube Creator Seeding',
          '• CRO Testing (Free-to-Pro trial optimization)',
          '• Compliant Financial Analytics Messaging (Zero Spam)',
          '• Weekly Growth Reporting & Cohort CAC Tracking',
        ],
        accent: C.emerald,
      },
    ];

    cols.forEach((c, idx) => {
      const x = 0.65 + idx * 6.12;
      addCard(pptx, s, { x, y: 1.52, w: 5.9, h: 4.15, topAccent: c.accent });
      s.addText(c.head, {
        x: x + 0.25,
        y: 1.78,
        w: 5.4,
        h: 0.34,
        fontFace: FONT_MONO,
        fontSize: 11.5,
        bold: true,
        color: c.accent,
      });
      s.addText(c.items.join('\n\n'), {
        x: x + 0.25,
        y: 2.28,
        w: 5.4,
        h: 3.15,
        fontFace: FONT_BODY,
        fontSize: 12.5,
        color: C.slate200,
      });
    });

    addCard(pptx, s, { x: 0.65, y: 5.88, w: 12.03, h: 0.9, fill: '0B1D1A', border: C.emerald });
    s.addText(
      'YOUR CHOICE:  On the next 5 slides, review our 4 structured Partnership Offers (Option A, B, C, or D) and choose the exact model that fits your agency best.',
      {
        x: 0.9,
        y: 6.1,
        w: 11.5,
        h: 0.45,
        align: 'center',
        fontFace: FONT_HEAD,
        fontSize: 13.5,
        bold: true,
        color: C.emerald,
      }
    );
    s.addNotes(
      'Reassure the agency that tracking is built right into Cloud SQL — every subscriber they refer carries their agency invite code or promo coupon permanently.'
    );
  }

  // SLIDE 4: SIDE-BY-SIDE COMPARISON OF ALL 4 OFFERS
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '03  |  Select Your Partnership Offer',
      title: '4 Structured Agency Compensation Offers — Choose One',
      subtitle:
        'Pick between Pure Revenue Share, High-Margin Net Profit Share, Hybrid Retainer + Profit Share, or Tiered Volume Escalators.',
      slideNum: 4,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const offers = [
      {
        code: 'OFFER A',
        name: 'Pure Gross Sales Share',
        pct: '30% – 35%',
        basis: 'Of Net Collected Monthly Sales',
        retainer: '$0 Base Retainer',
        tail: '12 Months Recurring / Seat',
        bestFor: 'Performance agencies funding ads or creator traffic seeking simple top-line cut.',
        accent: C.cyan,
      },
      {
        code: 'OFFER B  ★ POPULAR',
        name: 'Recurring Net-Profit Partner',
        pct: '35% – 40%',
        basis: 'Of Monthly Net Cohort Profit',
        retainer: '$0 Base Retainer',
        tail: '24 Months Recurring Tail',
        bestFor: 'Strategic growth partners wanting maximum long-term equity-like cashflow.',
        accent: C.emerald,
      },
      {
        code: 'OFFER C',
        name: 'Hybrid Base + Profit Share',
        pct: '$1,250 + 20%',
        basis: 'Monthly Base + Net Profit Share',
        retainer: 'Base Sunsets at $5K Share',
        tail: '18 Months Recurring / Seat',
        bestFor: 'Full-service creative & media buying teams needing initial production coverage.',
        accent: C.indigo,
      },
      {
        code: 'OFFER D',
        name: 'Tiered Volume Accelerator',
        pct: '25% → 40%',
        basis: 'Escalating Profit-Share Slabs',
        retainer: '$0 Base Retainer',
        tail: '18 Months Recurring / Seat',
        bestFor: 'Aggressive scale agencies aiming for 500+ active subscribers & top payout tier.',
        accent: C.amber,
      },
    ];

    offers.forEach((o, idx) => {
      const x = 0.65 + idx * 3.07;
      addCard(pptx, s, {
        x,
        y: 1.5,
        w: 2.86,
        h: 5.15,
        fill: idx === 1 ? '0B1C1B' : C.card,
        border: idx === 1 ? C.emerald : C.cardBorder,
        topAccent: o.accent,
      });
      s.addText(o.code, {
        x: x + 0.18,
        y: 1.72,
        w: 2.5,
        h: 0.25,
        fontFace: FONT_MONO,
        fontSize: 9.5,
        bold: true,
        color: o.accent,
      });
      s.addText(o.name, {
        x: x + 0.18,
        y: 2.02,
        w: 2.5,
        h: 0.54,
        fontFace: FONT_HEAD,
        fontSize: 15.5,
        bold: true,
        color: C.white,
      });
      s.addText(o.pct, {
        x: x + 0.18,
        y: 2.68,
        w: 2.5,
        h: 0.5,
        fontFace: FONT_HEAD,
        fontSize: 25,
        bold: true,
        color: o.accent,
      });
      s.addText(o.basis, {
        x: x + 0.18,
        y: 3.22,
        w: 2.5,
        h: 0.34,
        fontFace: FONT_BODY,
        fontSize: 10.5,
        bold: true,
        color: C.slate200,
      });

      s.addShape(pptx.ShapeType.line, {
        x: x + 0.18,
        y: 3.7,
        w: 2.5,
        h: 0,
        line: { color: C.cardBorder, width: 1 },
      });

      s.addText(`Retainer: ${o.retainer}\n\nPayout Tail: ${o.tail}\n\nIdeal For:\n${o.bestFor}`, {
        x: x + 0.18,
        y: 3.88,
        w: 2.5,
        h: 2.5,
        fontFace: FONT_BODY,
        fontSize: 11,
        color: C.slate300,
      });
    });
    s.addNotes(
      'Pause here with the agency directors. Let them see all 4 options side-by-side before walking through the exact math of each offer on Slides 5–8.'
    );
  }

  // SLIDE 5: DEEP DIVE OFFER A
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '04  |  Option A Deep Dive',
      title: 'Offer A: Pure Gross Monthly Sales Share (30% – 35%)',
      subtitle:
        'Cleanest, zero-deduction formula calculated directly on collected net-of-refund subscription sales.',
      slideNum: 5,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    addCard(pptx, s, { x: 0.65, y: 1.52, w: 6.2, h: 5.05, topAccent: C.cyan });
    s.addText('EXACT TERMS & COMMISSION SCHEDULE', {
      x: 0.9,
      y: 1.78,
      w: 5.7,
      h: 0.28,
      fontFace: FONT_MONO,
      fontSize: 10,
      bold: true,
      color: C.cyan,
    });
    s.addText(
      '• 30% Commission on all Pro Trader ($49/mo) & annual plans referred by your agency.\n\n' +
        '• 35% Commission Accelerator on VIP Institutional ($149/mo) conversions.\n\n' +
        '• Recurring Payout Window: Paid every month for up to 12 consecutive billing cycles per active user.\n\n' +
        '• Upfront Retainer: $0 (Zero cap on total monthly commissions earned).\n\n' +
        '• Ad Spend Options: Agency-funded performance OR 50/50 co-op test budget after first 50 paid seats.',
      {
        x: 0.9,
        y: 2.22,
        w: 5.7,
        h: 4.1,
        fontFace: FONT_BODY,
        fontSize: 12.5,
        color: C.slate200,
      }
    );

    addCard(pptx, s, { x: 7.1, y: 1.52, w: 5.58, h: 5.05 });
    s.addText('MONTHLY EARNINGS EXAMPLE (AT $68 BLENDED ARPU)', {
      x: 7.35,
      y: 1.78,
      w: 5.1,
      h: 0.28,
      fontFace: FONT_MONO,
      fontSize: 10,
      bold: true,
      color: C.slate300,
    });
    const tblA: PptxGenJSType.TableRow[] = [
      [
        { text: 'Active Seats', options: { bold: true, color: C.cyan, fill: { color: '0D1A2D' } } },
        { text: 'Monthly Sales', options: { bold: true, color: C.cyan, align: 'right', fill: { color: '0D1A2D' } } },
        { text: 'Agency Payout (31% avg)', options: { bold: true, color: C.emerald, align: 'right', fill: { color: '0B241E' } } },
      ],
      [
        { text: '100 Users', options: { color: C.white } },
        { text: '$6,800 / mo', options: { color: C.slate300, align: 'right' } },
        { text: '$2,108 / mo', options: { bold: true, color: C.emerald, align: 'right' } },
      ],
      [
        { text: '300 Users', options: { color: C.white } },
        { text: '$20,400 / mo', options: { color: C.slate300, align: 'right' } },
        { text: '$6,324 / mo', options: { bold: true, color: C.emerald, align: 'right' } },
      ],
      [
        { text: '600 Users', options: { color: C.white } },
        { text: '$40,800 / mo', options: { color: C.slate300, align: 'right' } },
        { text: '$12,648 / mo', options: { bold: true, color: C.emerald, align: 'right' } },
      ],
      [
        { text: '1,200 Users', options: { color: C.white } },
        { text: '$81,600 / mo', options: { color: C.slate300, align: 'right' } },
        { text: '$25,296 / mo', options: { bold: true, color: C.emerald, align: 'right' } },
      ],
    ];
    s.addTable(tblA, {
      x: 7.35,
      y: 2.25,
      w: 5.08,
      colW: [1.5, 1.65, 1.93],
      rowH: [0.5, 0.72, 0.72, 0.72, 0.72],
      fontFace: FONT_BODY,
      fontSize: 11.5,
      valign: 'middle',
      fill: { color: C.bgAlt },
      border: { type: 'solid', color: C.cardBorder, pt: 1 },
    });
    s.addNotes(
      'Offer A is ideal for agencies that dislike complex cost accounting — it is pure 30%–35% off top-line collected monthly subscription revenue.'
    );
  }

  // SLIDE 6: DEEP DIVE OFFER B
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '05  |  Option B Deep Dive  (Recommended Co-Partner Model)',
      title: 'Offer B: Recurring Monthly Net-Profit Share (35% – 40%)',
      subtitle:
        'Because Qubrix operates at ~84% gross software margin, sharing Net Profit gives the agency higher recurring payouts over 24 months.',
      slideNum: 6,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    addCard(pptx, s, { x: 0.65, y: 1.52, w: 6.2, h: 5.05, border: C.emerald, topAccent: C.emerald });
    s.addText('TRANSPARENT NET PROFIT FORMULA', {
      x: 0.9,
      y: 1.78,
      w: 5.7,
      h: 0.28,
      fontFace: FONT_MONO,
      fontSize: 10,
      bold: true,
      color: C.emerald,
    });
    s.addText(
      'Net Cohort Profit =\n  Collected Gross Sales (Stripe + USDC)\n  − Payment Gateway Fees (~2.9%)\n  − Direct Per-Seat AI/Data Cost (~$3.50/user)\n  − Any Co-Funded Ad Spend (if Qubrix funds media)\n\n' +
        '• Agency Share: 35% baseline  →  40% once active cohort reaches 400+ paid users.\n\n' +
        '• Extended 24-Month Tail: Earn recurring profit share for 2 full years on every retained subscriber.\n\n' +
        '• Category Exclusivity: Protected channel exclusivity if quarterly minimums are met.',
      {
        x: 0.9,
        y: 2.18,
        w: 5.7,
        h: 4.15,
        fontFace: FONT_BODY,
        fontSize: 12,
        color: C.slate200,
      }
    );

    addCard(pptx, s, { x: 7.1, y: 1.52, w: 5.58, h: 5.05 });
    s.addText('PROFIT SHARE WATERFALL EXAMPLE (500 ACTIVE SEATS)', {
      x: 7.35,
      y: 1.78,
      w: 5.1,
      h: 0.28,
      fontFace: FONT_MONO,
      fontSize: 9.5,
      bold: true,
      color: C.slate300,
    });
    const tblB: PptxGenJSType.TableRow[] = [
      [
        { text: 'Line Item', options: { bold: true, color: C.emerald, fill: { color: '0B241E' } } },
        { text: 'Monthly USD', options: { bold: true, color: C.emerald, align: 'right', fill: { color: '0B241E' } } },
      ],
      [
        { text: '500 Active Seats × $68 ARPU', options: { color: C.white } },
        { text: '$34,000', options: { bold: true, color: C.white, align: 'right' } },
      ],
      [
        { text: '(-) Stripe / Payment Processing (~2.9%)', options: { color: C.slate400 } },
        { text: '-$986', options: { color: C.rose, align: 'right' } },
      ],
      [
        { text: '(-) Direct AI & Server Telemetry ($3.50/user)', options: { color: C.slate400 } },
        { text: '-$1,750', options: { color: C.rose, align: 'right' } },
      ],
      [
        { text: '= Distributable Net Profit Pool', options: { bold: true, color: C.cyan } },
        { text: '$31,264', options: { bold: true, color: C.cyan, align: 'right' } },
      ],
      [
        { text: 'AGENCY PAYOUT AT 40% TIER', options: { bold: true, color: C.emerald } },
        { text: '$12,505 / mo  ($150K/yr)', options: { bold: true, color: C.emerald, align: 'right' } },
      ],
    ];
    s.addTable(tblB, {
      x: 7.35,
      y: 2.24,
      w: 5.08,
      colW: [3.15, 1.93],
      rowH: [0.46, 0.62, 0.62, 0.62, 0.64, 0.72],
      fontFace: FONT_BODY,
      fontSize: 11.5,
      valign: 'middle',
      fill: { color: C.bgAlt },
      border: { type: 'solid', color: C.cardBorder, pt: 1 },
    });
    s.addNotes(
      'Offer B aligns completely with the user prompt: "doing marketing for our company in exchange of the profit of the monthly sales". High 84% margins make the net profit pool nearly as large as gross sales.'
    );
  }

  // SLIDE 7: DEEP DIVE OFFER C (HYBRID)
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '06  |  Option C Deep Dive',
      title: 'Offer C: Hybrid Base Retainer + 20% Monthly Profit Share',
      subtitle:
        'Designed for full-service agencies deploying dedicated editors, landing page CRO, and media buyers from Week 1.',
      slideNum: 7,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const cardsC = [
      {
        head: 'MODEST BASE COVERAGE',
        val: '$1,250 / mo',
        desc: 'Covers dedicated account management, weekly UGC/demo ad editing, landing-page A/B testing, and media buying setup during the 90-day launch ramp.',
        accent: C.indigo,
      },
      {
        head: 'MONTHLY PROFIT SHARE',
        val: '+ 20% Net Profit',
        desc: 'Paid every month on top of the base retainer across all agency-attributed subscribers for 18 recurring months per seat.',
        accent: C.emerald,
      },
      {
        head: 'PERFORMANCE SUNSET CLAUSE',
        val: 'Auto-Scales to 30%',
        desc: 'Once monthly 20% profit share crosses $5,000/mo, the fixed base sunsets cleanly and commission upgrades to 30% uncapped net profit share.',
        accent: C.cyan,
      },
    ];

    cardsC.forEach((c, idx) => {
      const x = 0.65 + idx * 4.1;
      addCard(pptx, s, { x, y: 1.54, w: 3.85, h: 3.7, topAccent: c.accent });
      s.addText(c.head, {
        x: x + 0.22,
        y: 1.8,
        w: 3.4,
        h: 0.25,
        fontFace: FONT_MONO,
        fontSize: 9.5,
        bold: true,
        color: c.accent,
      });
      s.addText(c.val, {
        x: x + 0.22,
        y: 2.15,
        w: 3.4,
        h: 0.52,
        fontFace: FONT_HEAD,
        fontSize: 24,
        bold: true,
        color: C.white,
      });
      s.addText(c.desc, {
        x: x + 0.22,
        y: 2.84,
        w: 3.4,
        h: 2.15,
        fontFace: FONT_BODY,
        fontSize: 12,
        color: C.slate200,
      });
    });

    addCard(pptx, s, { x: 0.65, y: 5.5, w: 12.03, h: 1.15, fill: C.bgAlt });
    s.addText('MILESTONE GUARDRAIL FOR OPTION C', {
      x: 0.9,
      y: 5.66,
      w: 11.5,
      h: 0.26,
      fontFace: FONT_MONO,
      fontSize: 9.5,
      bold: true,
      color: C.amber,
    });
    s.addText(
      'Requires minimum deliverables: 8 high-converting video/motion creatives per month, active Meta/YouTube/X campaign management, and 30+ qualified paid conversions by Month 3 to keep base active.',
      {
        x: 0.9,
        y: 5.98,
        w: 11.5,
        h: 0.52,
        fontFace: FONT_BODY,
        fontSize: 12,
        color: C.slate300,
      }
    );
    s.addNotes(
      'Many serious agencies won’t work for $0 upfront because their editors/media buyers have salaries. Option C gives them a small base fee with accountability deliverables and an automatic transition to pure profit-share once they hit scale.'
    );
  }

  // SLIDE 8: DEEP DIVE OFFER D (TIERED ACCELERATOR SLABS)
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '07  |  Option D Deep Dive',
      title: 'Offer D: Volume Accelerator Slabs (25% → 32% → 40%)',
      subtitle:
        'Rewarding velocity: the higher the monthly attributed sales pool climbs, the larger the percentage unlocked across the tier.',
      slideNum: 8,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const slabs: PptxGenJSType.TableRow[] = [
      [
        { text: 'MONTHLY ATTRIBUTED SALES TIER', options: { bold: true, color: C.cyan, fill: { color: '0D1A2D' } } },
        { text: 'EST. ACTIVE PAID USERS', options: { bold: true, color: C.cyan, align: 'center', fill: { color: '0D1A2D' } } },
        { text: 'PROFIT SHARE %', options: { bold: true, color: C.amber, align: 'center', fill: { color: '0D1A2D' } } },
        { text: 'EST. AGENCY MONTHLY PAYOUT', options: { bold: true, color: C.emerald, align: 'right', fill: { color: '0B241E' } } },
        { text: 'BONUS PERK UNLOCKED', options: { bold: true, color: C.white, fill: { color: '0D1A2D' } } },
      ],
      [
        { text: 'Tier 1: Foundation  ($0 – $10K / mo)', options: { bold: true, color: C.white } },
        { text: '1 – 145 Users', options: { color: C.slate300, align: 'center' } },
        { text: '25%', options: { bold: true, color: C.cyan, align: 'center' } },
        { text: 'Up to $2,300 / mo', options: { bold: true, color: C.emerald, align: 'right' } },
        { text: 'Custom Promo Codes + Creator Demo Seats', options: { color: C.slate300 } },
      ],
      [
        { text: 'Tier 2: Growth Engine  ($10K – $30K / mo)', options: { bold: true, color: C.white } },
        { text: '146 – 440 Users', options: { color: C.slate300, align: 'center' } },
        { text: '32%', options: { bold: true, color: C.amber, align: 'center' } },
        { text: '$2,950 – $8,850 / mo', options: { bold: true, color: C.emerald, align: 'right' } },
        { text: 'Custom Landing Page + Co-Branded Webinar', options: { color: C.slate300 } },
      ],
      [
        { text: 'Tier 3: Scale Partner  ($30K+ / mo)', options: { bold: true, color: C.white } },
        { text: '441+ Users', options: { color: C.slate300, align: 'center' } },
        { text: '40%', options: { bold: true, color: C.emerald, align: 'center' } },
        { text: '$11,000 – $35,000+ / mo', options: { bold: true, color: C.emerald, align: 'right' } },
        { text: 'Priority Engineering Funnel Requests + Ad Co-Op', options: { color: C.emerald } },
      ],
    ];

    s.addTable(slabs, {
      x: 0.65,
      y: 1.56,
      w: 12.03,
      colW: [3.1, 1.9, 1.5, 2.35, 3.18],
      rowH: [0.55, 1.15, 1.15, 1.15],
      fontFace: FONT_BODY,
      fontSize: 11.5,
      valign: 'middle',
      fill: { color: C.card },
      border: { type: 'solid', color: C.cardBorder, pt: 1 },
    });

    addCard(pptx, s, { x: 0.65, y: 5.82, w: 12.03, h: 0.92, fill: C.bgAlt });
    s.addText(
      'ZERO PENALTY ON CHURN: Tier calculation evaluates total active recurring revenue across ALL previously acquired agency cohorts — compounding every month!',
      {
        x: 0.9,
        y: 6.06,
        w: 11.5,
        h: 0.44,
        align: 'center',
        fontFace: FONT_BODY,
        fontSize: 12.5,
        bold: true,
        color: C.cyan,
      }
    );
    s.addNotes(
      'Option D gamifies growth: as recurring MRR from Month 1–4 stacks together, crossing $10K and $30K/mo automatically boosts the agency percentage.'
    );
  }

  // SLIDE 9: COMPOUNDING AGENCY INCOME PROJECTION + NATIVE CHART
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '08  |  Agency Earnings Simulator',
      title: 'How Recurring SaaS Compounds Your Agency Monthly Payouts',
      subtitle:
        'Unlike one-time eCommerce CPA, every trader you acquire continues paying your agency share month after month.',
      slideNum: 9,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    addCard(pptx, s, { x: 0.65, y: 1.48, w: 7.8, h: 5.22 });
    s.addText('PROJECTED MONTHLY AGENCY PAYOUT ($ USD) AT 35% SHARE', {
      x: 0.88,
      y: 1.66,
      w: 7.3,
      h: 0.28,
      fontFace: FONT_MONO,
      fontSize: 10,
      bold: true,
      color: C.emerald,
    });
    s.addChart(
      pptx.ChartType.bar,
      [
        {
          name: 'Conservative (35 new/mo)',
          labels: ['Month 1', 'Month 3', 'Month 6', 'Month 9', 'Month 12'],
          values: [830, 2260, 4050, 5450, 6680],
        },
        {
          name: 'Growth (85 new/mo)',
          labels: ['Month 1', 'Month 3', 'Month 6', 'Month 9', 'Month 12'],
          values: [2020, 5480, 9840, 13250, 16220],
        },
        {
          name: 'Scale (160 new/mo)',
          labels: ['Month 1', 'Month 3', 'Month 6', 'Month 9', 'Month 12'],
          values: [3810, 10320, 18520, 24940, 30540],
        },
      ],
      {
        x: 0.85,
        y: 2.04,
        w: 7.4,
        h: 4.46,
        barDir: 'col',
        chartColors: [C.cyan, C.indigo, C.emerald],
        showLegend: true,
        legendPos: 't',
        legendColor: C.slate200,
        legendFontSize: 10,
        showValue: false,
        catAxisLabelColor: C.slate300,
        catAxisLabelFontSize: 10,
        valAxisLabelColor: C.slate400,
        valGridLine: { color: C.cardBorder },
      }
    );

    const summaries = [
      ['CONSERVATIVE CASE', '$6,680 / mo by Mo 12\n~$48K Year-1 Cumulative Payout', C.cyan],
      ['GROWTH CASE', '$16,220 / mo by Mo 12\n~$117K Year-1 Cumulative Payout', C.indigo],
      ['SCALE CASE', '$30,540 / mo by Mo 12\n~$221K Year-1 Cumulative Payout', C.emerald],
    ] as const;

    summaries.forEach(([title, body, acc], idx) => {
      const y = 1.48 + idx * 1.8;
      addCard(pptx, s, { x: 8.7, y, w: 3.98, h: 1.6, topAccent: acc });
      s.addText(title, {
        x: 8.9,
        y: y + 0.18,
        w: 3.58,
        h: 0.25,
        fontFace: FONT_MONO,
        fontSize: 9.5,
        bold: true,
        color: acc,
      });
      s.addText(body, {
        x: 8.9,
        y: y + 0.52,
        w: 3.58,
        h: 0.9,
        fontFace: FONT_HEAD,
        fontSize: 14.5,
        bold: true,
        color: C.white,
      });
    });
    s.addNotes(
      'Walk the agency through why SaaS recurring profit-share beats traditional retainers: by Month 12 under the Growth scenario, they collect $16K/month on autopilot.'
    );
  }

  // SLIDE 10: ATTRIBUTION & TRANSPARENT PAYOUT SYSTEM
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '09  |  100% Verifiable Tracking & Payouts',
      title: 'Zero Blind Spots: Cloud SQL Attribution & Monthly Settlement',
      subtitle:
        'Built-in database tracking guarantees every signup, promo code, and renewal is credited accurately to your agency.',
      slideNum: 10,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const steps = [
      {
        num: 'STEP 1',
        title: 'Dedicated Invite Links & Coupons',
        body: 'We issue your custom Invite URL (?invite=AGENCY) and Promo Coupon codes (e.g., 20% off Pro/VIP). Both bind directly to the user’s permanent Cloud SQL profile.',
        accent: C.cyan,
      },
      {
        num: 'STEP 2',
        title: 'Immutable Payment Ledger',
        body: 'Every Stripe invoice webhook & on-chain EVM USDC checkout transaction logs userId, amountUsd, method, and timestamp in our audited ledger.',
        accent: C.indigo,
      },
      {
        num: 'STEP 3',
        title: 'Monthly Statement (3rd Business Day)',
        body: 'You receive a line-by-line CSV cohort report showing New Paid Signups, Renewals, Refunds/Chargebacks, and Net Profit calculation.',
        accent: C.amber,
      },
      {
        num: 'STEP 4',
        title: 'Instant Payout (5th Business Day)',
        body: 'Net payouts settle via Bank Wire / Wise USD OR Instant USDC on Base / Arbitrum / Ethereum — zero payment delays.',
        accent: C.emerald,
      },
    ];

    steps.forEach((st, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 0.65 + col * 6.12;
      const y = 1.52 + row * 2.65;
      addCard(pptx, s, { x, y, w: 5.9, h: 2.4, topAccent: st.accent });
      s.addText(st.num, {
        x: x + 0.24,
        y: y + 0.22,
        w: 5.4,
        h: 0.24,
        fontFace: FONT_MONO,
        fontSize: 9.5,
        bold: true,
        color: st.accent,
      });
      s.addText(st.title, {
        x: x + 0.24,
        y: y + 0.52,
        w: 5.4,
        h: 0.38,
        fontFace: FONT_HEAD,
        fontSize: 16.5,
        bold: true,
        color: C.white,
      });
      s.addText(st.body, {
        x: x + 0.24,
        y: y + 1.0,
        w: 5.4,
        h: 1.2,
        fontFace: FONT_BODY,
        fontSize: 12,
        color: C.slate300,
      });
    });
    s.addNotes(
      'Agencies often fear brands hiding renewals. Explain that Qubrix already logs every user’s invitedByCode and subscriptionPayments table in Cloud SQL, making cohort auditing trivial and verifiable.'
    );
  }

  // SLIDE 11: COMPLIANCE & CAMPAIGN GUIDELINES
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '10  |  Brand & Ad-Account Protection',
      title: 'Marketing Playbook & Compliance Guardrails',
      subtitle:
        'Keeping ad accounts (Meta, Google, TikTok, YouTube) healthy while maximizing high-intent trader conversions.',
      slideNum: 11,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const columns = [
      {
        head: 'HIGH-CONVERTING ANGLES (DOs)',
        items: [
          '✓  "Stop checking 1H Short & 4H Long — use 6-TF Consensus Plans"',
          '✓  Live screen-recordings of Entry / TP1 / TP2 / SL & Paper Journal',
          '✓  FOMC / CPI / Earnings Macro Gate alerts before big market moves',
          '✓  Crypto + US Stocks (BTC, SOL, NVDA, SPY) in a single AI terminal',
          '✓  Audited Walk-Forward Backtesting & Real Accuracy Scorecards',
        ],
        accent: C.emerald,
      },
      {
        head: 'STRICT GUARDRAILS (DON’Ts)',
        items: [
          '✕  Zero "Guaranteed Profits", "Get Rich Quick", or fake PnL claims',
          '✕  Never position Qubrix as regulated financial or investment advice',
          '✕  No incentivized fake signups or multi-account coupon abuse',
          '✕  No unauthorized brand bidding on "Qubrix" exact match keywords',
          '✕  Always include standard quantitative research disclaimer on landing pages',
        ],
        accent: C.rose,
      },
    ];

    columns.forEach((col, idx) => {
      const x = 0.65 + idx * 6.12;
      addCard(pptx, s, { x, y: 1.54, w: 5.9, h: 4.9, topAccent: col.accent });
      s.addText(col.head, {
        x: x + 0.24,
        y: 1.82,
        w: 5.4,
        h: 0.34,
        fontFace: FONT_MONO,
        fontSize: 11,
        bold: true,
        color: col.accent,
      });
      s.addText(col.items.join('\n\n'), {
        x: x + 0.24,
        y: 2.34,
        w: 5.4,
        h: 3.85,
        fontFace: FONT_BODY,
        fontSize: 12.5,
        color: C.slate200,
      });
    });
    s.addNotes(
      'Strong compliance keeps Meta/Google ad accounts from getting banned — positioning Qubrix honestly as a Quant Research & Risk Management SaaS passes ad review smoothly.'
    );
  }

  // SLIDE 12: NEXT STEPS & OFFER SELECTION
  {
    const s = pptx.addSlide();
    applySlideChrome(pptx, s, {
      kicker: '11  |  Launch Timeline & Offer Selection',
      title: 'Ready to Launch in 48 Hours — Choose Your Offer Today',
      subtitle:
        'Pick Option A, B, C, or D — we provision your tracking codes, demo seats, and launch creative pack within 24 hours.',
      slideNum: 12,
      totalSlides: TOTAL,
      footerText: FOOTER,
    });

    const timeline = [
      ['DAY 1', 'Choose Offer (A / B / C / D)', 'Select your preferred monthly sales / profit-share model and sign 1-page 90-day pilot MOU.', C.cyan],
      ['DAY 2', 'Tracking & Demo Access', 'Receive custom Agency Invite Link, Promo Coupon Codes, & full AppTester VIP accounts for video ads.', C.indigo],
      ['DAY 3–7', 'Creative & Funnel Sprint', 'Launch initial UGC/screen-capture creatives targeting active Crypto & US Equities traders.', C.amber],
      ['MONTH 1+', 'Scale & Monthly Payouts', 'Review cohort conversion rates weekly; collect verified recurring payouts every 5th business day.', C.emerald],
    ] as const;

    timeline.forEach(([day, title, desc, acc], idx) => {
      const x = 0.65 + idx * 3.07;
      addCard(pptx, s, { x, y: 1.55, w: 2.86, h: 3.45, topAccent: acc });
      s.addText(day, {
        x: x + 0.2,
        y: 1.8,
        w: 2.46,
        h: 0.28,
        fontFace: FONT_MONO,
        fontSize: 11,
        bold: true,
        color: acc,
      });
      s.addText(title, {
        x: x + 0.2,
        y: 2.18,
        w: 2.46,
        h: 0.56,
        fontFace: FONT_HEAD,
        fontSize: 15.5,
        bold: true,
        color: C.white,
      });
      s.addText(desc, {
        x: x + 0.2,
        y: 2.88,
        w: 2.46,
        h: 1.85,
        fontFace: FONT_BODY,
        fontSize: 11.5,
        color: C.slate300,
      });
    });

    addCard(pptx, s, { x: 0.65, y: 5.3, w: 12.03, h: 1.38, fill: '08201E', border: C.emerald });
    s.addText('LET’S LOCK IN YOUR OFFER', {
      x: 0.9,
      y: 5.48,
      w: 11.5,
      h: 0.28,
      fontFace: FONT_MONO,
      fontSize: 10,
      bold: true,
      color: C.emerald,
    });
    s.addText(
      'Reply with your chosen model (Offer A: 30–35% Sales  |  Offer B: 35–40% Net Profit  |  Offer C: $1.25K + 20% Profit  |  Offer D: 25–40% Tiered Slabs)\nPartner Contact: Zorted Labs  ·  sashadab06@gmail.com',
      {
        x: 0.9,
        y: 5.84,
        w: 11.5,
        h: 0.68,
        fontFace: FONT_BODY,
        fontSize: 13,
        bold: true,
        color: C.white,
      }
    );
    s.addNotes(
      'Close with a clear action item: ask the agency directly which of the 4 offers aligns with their business model so onboarding can begin within 24 hours.'
    );
  }

  const outFile = path.join(OUT_DIR, 'Qubrix_Marketing_Agency_RevShare_Offers.pptx');
  await pptx.writeFile({ fileName: outFile });
  return outFile;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const investorPath = await buildInvestorPitchDeck();
  const agencyPath = await buildAgencyProposalDeck();
  const invSize = fs.statSync(investorPath).size;
  const agSize = fs.statSync(agencyPath).size;
  console.log(`Generated ${investorPath} (${invSize} bytes)`);
  console.log(`Generated ${agencyPath} (${agSize} bytes)`);
}

main().catch((err) => {
  console.error('Failed to generate PPTX decks:', err);
  process.exit(1);
});
