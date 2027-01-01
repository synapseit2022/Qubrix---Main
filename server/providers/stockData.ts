import {
  Candle,
  MarketSessionState,
  StockFundamentals,
  StockMacroTicker,
  StockOptionsFlowMetrics,
  StockSectorItem,
  StockSessionInfo,
} from '../../src/types/quant.ts';

export interface StockUniverseSeed {
  symbol: string;
  name: string;
  sector: string;
  sectorEtf: string;
  instrumentType: 'EQUITY' | 'ETF';
}

export const STOCK_UNIVERSE: StockUniverseSeed[] = [
  { symbol: 'NVDA', name: 'NVIDIA Corporation', sector: 'Semiconductors', sectorEtf: 'SMH', instrumentType: 'EQUITY' },
  { symbol: 'AAPL', name: 'Apple Inc.', sector: 'Technology', sectorEtf: 'XLK', instrumentType: 'EQUITY' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', sector: 'Technology', sectorEtf: 'XLK', instrumentType: 'EQUITY' },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', sector: 'Consumer Cyclical', sectorEtf: 'XLY', instrumentType: 'EQUITY' },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', sector: 'Communication Services', sectorEtf: 'XLC', instrumentType: 'EQUITY' },
  { symbol: 'META', name: 'Meta Platforms Inc.', sector: 'Communication Services', sectorEtf: 'XLC', instrumentType: 'EQUITY' },
  { symbol: 'TSLA', name: 'Tesla Inc.', sector: 'Consumer Cyclical', sectorEtf: 'XLY', instrumentType: 'EQUITY' },
  { symbol: 'AMD', name: 'Advanced Micro Devices', sector: 'Semiconductors', sectorEtf: 'SMH', instrumentType: 'EQUITY' },
  { symbol: 'AVGO', name: 'Broadcom Inc.', sector: 'Semiconductors', sectorEtf: 'SMH', instrumentType: 'EQUITY' },
  { symbol: 'NFLX', name: 'Netflix Inc.', sector: 'Communication Services', sectorEtf: 'XLC', instrumentType: 'EQUITY' },
  { symbol: 'PLTR', name: 'Palantir Technologies', sector: 'Technology', sectorEtf: 'XLK', instrumentType: 'EQUITY' },
  { symbol: 'JPM', name: 'JPMorgan Chase & Co.', sector: 'Financials', sectorEtf: 'XLF', instrumentType: 'EQUITY' },
  { symbol: 'GS', name: 'Goldman Sachs Group', sector: 'Financials', sectorEtf: 'XLF', instrumentType: 'EQUITY' },
  { symbol: 'V', name: 'Visa Inc.', sector: 'Financials', sectorEtf: 'XLF', instrumentType: 'EQUITY' },
  { symbol: 'XOM', name: 'Exxon Mobil Corp.', sector: 'Energy', sectorEtf: 'XLE', instrumentType: 'EQUITY' },
  { symbol: 'LLY', name: 'Eli Lilly and Co.', sector: 'Healthcare', sectorEtf: 'XLV', instrumentType: 'EQUITY' },
  { symbol: 'UNH', name: 'UnitedHealth Group', sector: 'Healthcare', sectorEtf: 'XLV', instrumentType: 'EQUITY' },
  { symbol: 'COST', name: 'Costco Wholesale', sector: 'Consumer Defensive', sectorEtf: 'XLP', instrumentType: 'EQUITY' },
  { symbol: 'COIN', name: 'Coinbase Global Inc.', sector: 'Financials', sectorEtf: 'XLF', instrumentType: 'EQUITY' },
  { symbol: 'MSTR', name: 'Strategy (MicroStrategy)', sector: 'Technology', sectorEtf: 'XLK', instrumentType: 'EQUITY' },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF', sector: 'Broad Market', sectorEtf: 'SPY', instrumentType: 'ETF' },
  { symbol: 'QQQ', name: 'Invesco QQQ Nasdaq 100', sector: 'Broad Tech ETF', sectorEtf: 'QQQ', instrumentType: 'ETF' },
  { symbol: 'IWM', name: 'iShares Russell 2000', sector: 'Small Cap ETF', sectorEtf: 'IWM', instrumentType: 'ETF' },
  { symbol: 'DIA', name: 'SPDR Dow Jones ETF', sector: 'Blue Chip ETF', sectorEtf: 'DIA', instrumentType: 'ETF' },
];

export const SECTOR_ETFS: Array<{ symbol: string; sector: string }> = [
  { symbol: 'XLK', sector: 'Technology' },
  { symbol: 'SMH', sector: 'Semiconductors' },
  { symbol: 'XLF', sector: 'Financials' },
  { symbol: 'XLV', sector: 'Healthcare' },
  { symbol: 'XLY', sector: 'Consumer Cyclical' },
  { symbol: 'XLC', sector: 'Communication' },
  { symbol: 'XLE', sector: 'Energy' },
  { symbol: 'XLI', sector: 'Industrials' },
  { symbol: 'XLP', sector: 'Consumer Staples' },
  { symbol: 'XLRE', sector: 'Real Estate' },
  { symbol: 'XLU', sector: 'Utilities' },
];

export const MACRO_BENCHMARKS: Array<{
  symbol: string;
  name: string;
  role: 'index' | 'volatility' | 'rates' | 'dollar';
}> = [
  { symbol: 'SPY', name: 'S&P 500 ETF', role: 'index' },
  { symbol: 'QQQ', name: 'Nasdaq 100 ETF', role: 'index' },
  { symbol: 'IWM', name: 'Russell 2000 ETF', role: 'index' },
  { symbol: '^VIX', name: 'CBOE VIX Index', role: 'volatility' },
  { symbol: '^TNX', name: 'US 10Y Yield (%)', role: 'rates' },
  { symbol: 'DX-Y.NYB', name: 'US Dollar Index', role: 'dollar' },
];

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const TICKER_REGEX = /^[A-Z0-9.\-^]{1,14}$/;

export function sanitizeStockTicker(raw: string): string | null {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\/USD(T)?$/, '')
    .replace(/\s+/g, '');
  if (!TICKER_REGEX.test(cleaned)) return null;
  return cleaned;
}

export function getUsMarketSessionInfo(): {
  state: MarketSessionState;
  label: string;
  isRegularHours: boolean;
} {
  try {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = fmt.formatToParts(now);
    const weekday = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

    if (weekday === 'Sat' || weekday === 'Sun') {
      return { state: 'CLOSED', label: 'US Equities Closed (Weekend)', isRegularHours: false };
    }
    const mins = hour * 60 + minute;
    if (mins >= 240 && mins < 570) {
      return { state: 'PRE_MARKET', label: 'Pre-Market Session (ET)', isRegularHours: false };
    }
    if (mins >= 570 && mins < 960) {
      return { state: 'REGULAR_OPEN', label: 'US Regular Market Open (ET)', isRegularHours: true };
    }
    if (mins >= 960 && mins < 1200) {
      return { state: 'AFTER_HOURS', label: 'After-Hours Session (ET)', isRegularHours: false };
    }
    return { state: 'CLOSED', label: 'Overnight Closed (ET)', isRegularHours: false };
  } catch {
    return { state: 'CLOSED', label: 'US Session', isRegularHours: false };
  }
}

let yahooAuthCache: { cookie: string; crumb: string; expiresAt: number } | null = null;
let yahooAuthPending: Promise<{ cookie: string; crumb: string } | null> | null = null;

async function getYahooAuth(forceRefresh = false): Promise<{ cookie: string; crumb: string } | null> {
  if (!forceRefresh && yahooAuthCache && yahooAuthCache.expiresAt > Date.now()) {
    return { cookie: yahooAuthCache.cookie, crumb: yahooAuthCache.crumb };
  }
  if (!forceRefresh && yahooAuthPending) return yahooAuthPending;

  yahooAuthPending = (async () => {
    try {
      const r0 = await fetch('https://fc.yahoo.com', {
        headers: { 'User-Agent': UA },
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
      });
      const rawCookie = r0.headers.get('set-cookie') || '';
      const cookie = rawCookie
        .split(',')
        .map((c) => c.split(';')[0].trim())
        .filter((c) => c.includes('='))
        .join('; ');

      const r1 = await fetch('https://query2.finance.yahoo.com/v1/test/getcrumb', {
        headers: { 'User-Agent': UA, ...(cookie ? { Cookie: cookie } : {}) },
        signal: AbortSignal.timeout(9000),
      });
      if (!r1.ok) return null;
      const crumb = (await r1.text()).trim();
      if (!crumb || crumb.startsWith('<')) return null;

      yahooAuthCache = {
        cookie,
        crumb,
        expiresAt: Date.now() + 20 * 60_000,
      };
      return { cookie, crumb };
    } catch {
      return null;
    } finally {
      yahooAuthPending = null;
    }
  })();

  return yahooAuthPending;
}

function aggregateHourlyCandles(hourly: Candle[], hoursPerBar: number): Candle[] {
  if (hoursPerBar <= 1 || hourly.length === 0) return hourly;
  const bucketMs = hoursPerBar * 3_600_000;
  const buckets = new Map<number, Candle>();
  for (const c of hourly) {
    const key = Math.floor(c.timestamp / bucketMs) * bucketMs;
    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, {
        timestamp: key,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.timestamp - b.timestamp);
}

export interface StockChartFetchResult {
  candles: Candle[];
  source: string;
  meta: {
    symbol: string;
    name: string;
    exchange: string;
    instrumentType: 'EQUITY' | 'ETF';
    currentPrice: number;
    previousClose: number;
    change1dPct: number;
    change5dPct: number | null;
    volume: number;
    avgVolume: number | null;
    relativeVolume: number | null;
    overnightGapPct: number | null;
    preMarketPrice: number | null;
    preMarketChangePct: number | null;
    postMarketPrice: number | null;
    postMarketChangePct: number | null;
    fiftyTwoWeekHigh: number | null;
    fiftyTwoWeekLow: number | null;
  };
}

const stockChartCache = new Map<string, { data: StockChartFetchResult; expiresAt: number }>();

export async function fetchStockCandles(
  rawSymbol: string,
  timeframe = '1h',
  limit = 260
): Promise<StockChartFetchResult | null> {
  const sym = sanitizeStockTicker(rawSymbol);
  if (!sym) return null;

  const cacheKey = `${sym}:${timeframe}:${limit}`;
  const cached = stockChartCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let yahooInterval = '1h';
  let yahooRange = '3mo';
  let resampleHours = 1;

  if (timeframe === '15m') {
    yahooInterval = '15m';
    yahooRange = '1mo';
  } else if (timeframe === '30m') {
    yahooInterval = '30m';
    yahooRange = '1mo';
  } else if (timeframe === '1h') {
    yahooInterval = '1h';
    yahooRange = '3mo';
  } else if (timeframe === '2h' || timeframe === '4h' || timeframe === '6h' || timeframe === '12h') {
    yahooInterval = '1h';
    yahooRange = '6mo';
    resampleHours = timeframe === '2h' ? 2 : timeframe === '4h' ? 4 : timeframe === '6h' ? 6 : 12;
  } else if (timeframe === '1d') {
    yahooInterval = '1d';
    yahooRange = '2y';
  }

  const hosts = ['query2.finance.yahoo.com', 'query1.finance.yahoo.com'];
  let payload: any = null;

  for (const host of hosts) {
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(sym)}?interval=${yahooInterval}&range=${yahooRange}&includePrePost=false&events=div,split`;
      const res = await fetch(url, {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) continue;
      const json = await res.json();
      if (json?.chart?.result?.[0]) {
        payload = json.chart.result[0];
        break;
      }
    } catch {
      // try fallback host
    }
  }

  if (!payload) return null;

  const meta = payload.meta || {};
  const timestamps: number[] = Array.isArray(payload.timestamp) ? payload.timestamp : [];
  const quote = payload.indicators?.quote?.[0] || {};
  const adjCloses: number[] = Array.isArray(payload.indicators?.adjclose?.[0]?.adjclose)
    ? payload.indicators.adjclose[0].adjclose
    : [];

  const opens: number[] = Array.isArray(quote.open) ? quote.open : [];
  const highs: number[] = Array.isArray(quote.high) ? quote.high : [];
  const lows: number[] = Array.isArray(quote.low) ? quote.low : [];
  const closes: number[] = Array.isArray(quote.close) ? quote.close : [];
  const volumes: number[] = Array.isArray(quote.volume) ? quote.volume : [];

  const rawCandles: Candle[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const o = Number(opens[i]);
    const h = Number(highs[i]);
    const l = Number(lows[i]);
    const c = Number(closes[i]);
    const v = Number(volumes[i] ?? 0);
    if (!Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c) || c <= 0) {
      continue;
    }

    // Apply split/dividend adjustment factor on daily candles so splits never look like -90% crashes
    let factor = 1;
    if (yahooInterval === '1d' && Number.isFinite(adjCloses[i]) && adjCloses[i] > 0) {
      const ratio = adjCloses[i] / c;
      if (Number.isFinite(ratio) && ratio > 0.05 && ratio < 20) {
        factor = ratio;
      }
    }

    rawCandles.push({
      timestamp: timestamps[i] * 1000,
      open: o * factor,
      high: h * factor,
      low: l * factor,
      close: c * factor,
      volume: Number.isFinite(v) && v >= 0 ? v : 0,
    });
  }

  if (rawCandles.length < 8) return null;

  const candles = (resampleHours > 1 ? aggregateHourlyCandles(rawCandles, resampleHours) : rawCandles).slice(
    -limit
  );

  const currentPrice = Number(meta.regularMarketPrice) || candles[candles.length - 1].close;
  const previousClose =
    Number(meta.chartPreviousClose) ||
    Number(meta.previousClose) ||
    (candles.length >= 2 ? candles[candles.length - 2].close : currentPrice);

  const change1dPct =
    previousClose > 0 ? Number((((currentPrice - previousClose) / previousClose) * 100).toFixed(2)) : 0;

  let change5dPct: number | null = null;
  const lookbackBars = yahooInterval === '1d' ? 5 : Math.min(candles.length - 1, 32);
  if (candles.length > lookbackBars && candles[candles.length - 1 - lookbackBars].close > 0) {
    const base = candles[candles.length - 1 - lookbackBars].close;
    change5dPct = Number((((currentPrice - base) / base) * 100).toFixed(2));
  }

  // Overnight Gap % using latest distinct trading day's open vs previous day's close
  let overnightGapPct: number | null = null;
  if (candles.length >= 2) {
    const latestDayStr = new Date(candles[candles.length - 1].timestamp).toISOString().slice(0, 10);
    let firstBarOfDay = candles[candles.length - 1];
    let prevDayClose: number | null = null;
    for (let i = candles.length - 1; i >= 0; i--) {
      const d = new Date(candles[i].timestamp).toISOString().slice(0, 10);
      if (d === latestDayStr) {
        firstBarOfDay = candles[i];
      } else {
        prevDayClose = candles[i].close;
        break;
      }
    }
    if (prevDayClose && prevDayClose > 0 && firstBarOfDay.open > 0) {
      overnightGapPct = Number((((firstBarOfDay.open - prevDayClose) / prevDayClose) * 100).toFixed(2));
    }
  }

  // Compute Relative Volume (RVOL) from trailing bars vs latest volume
  const validVols = candles
    .slice(Math.max(0, candles.length - 25), Math.max(0, candles.length - 1))
    .map((c) => c.volume)
    .filter((v) => v > 0);
  const avgBarVol = validVols.length >= 5 ? validVols.reduce((a, b) => a + b, 0) / validVols.length : null;
  const latestVol = candles[candles.length - 1].volume;
  const relativeVolume =
    avgBarVol && avgBarVol > 0 && latestVol > 0
      ? Number((latestVol / avgBarVol).toFixed(2))
      : null;

  const regVol = Number(meta.regularMarketVolume) || latestVol;
  const prePrice = Number.isFinite(Number(meta.preMarketPrice)) ? Number(meta.preMarketPrice) : null;
  const postPrice = Number.isFinite(Number(meta.postMarketPrice)) ? Number(meta.postMarketPrice) : null;

  const seed = STOCK_UNIVERSE.find((s) => s.symbol === sym);
  const result: StockChartFetchResult = {
    candles,
    source: 'Yahoo Finance (Split-Adjusted)',
    meta: {
      symbol: sym,
      name: String(meta.shortName || meta.longName || seed?.name || sym),
      exchange: String(meta.fullExchangeName || meta.exchangeName || 'US Equities'),
      instrumentType:
        String(meta.instrumentType || seed?.instrumentType || 'EQUITY').toUpperCase() === 'ETF'
          ? 'ETF'
          : 'EQUITY',
      currentPrice,
      previousClose,
      change1dPct,
      change5dPct,
      volume: regVol,
      avgVolume: avgBarVol ? Math.round(avgBarVol) : null,
      relativeVolume,
      overnightGapPct,
      preMarketPrice: prePrice,
      preMarketChangePct:
        prePrice && previousClose > 0
          ? Number((((prePrice - previousClose) / previousClose) * 100).toFixed(2))
          : null,
      postMarketPrice: postPrice,
      postMarketChangePct:
        postPrice && currentPrice > 0
          ? Number((((postPrice - currentPrice) / currentPrice) * 100).toFixed(2))
          : null,
      fiftyTwoWeekHigh: Number.isFinite(Number(meta.fiftyTwoWeekHigh))
        ? Number(meta.fiftyTwoWeekHigh)
        : null,
      fiftyTwoWeekLow: Number.isFinite(Number(meta.fiftyTwoWeekLow))
        ? Number(meta.fiftyTwoWeekLow)
        : null,
    },
  };

  stockChartCache.set(cacheKey, { data: result, expiresAt: Date.now() + 60_000 });
  return result;
}

function rawNum(val: any): number | null {
  if (val == null) return null;
  const n = typeof val === 'object' && 'raw' in val ? Number(val.raw) : Number(val);
  return Number.isFinite(n) ? n : null;
}

const fundamentalsCache = new Map<string, { data: StockFundamentals; expiresAt: number }>();

export async function fetchStockFundamentals(
  rawSymbol: string,
  spotPrice?: number
): Promise<StockFundamentals | null> {
  const sym = sanitizeStockTicker(rawSymbol);
  if (!sym) return null;

  const cached = fundamentalsCache.get(sym);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const auth = await getYahooAuth(attempt === 1);
    if (!auth) continue;

    try {
      const modules = 'price,summaryDetail,defaultKeyStatistics,financialData,calendarEvents,earningsHistory,assetProfile';
      const url = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(sym)}?modules=${modules}&crumb=${encodeURIComponent(auth.crumb)}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': UA,
          ...(auth.cookie ? { Cookie: auth.cookie } : {}),
        },
        signal: AbortSignal.timeout(7000),
      });
      if (res.status === 401) {
        yahooAuthCache = null;
        continue;
      }
      if (!res.ok) return null;

      const json = await res.json();
      const root = json?.quoteSummary?.result?.[0];
      if (!root) return null;

      const sd = root.summaryDetail || {};
      const ks = root.defaultKeyStatistics || {};
      const fd = root.financialData || {};
      const cal = root.calendarEvents || {};
      const pr = root.price || {};
      const ap = root.assetProfile || {};
      const eh = root.earningsHistory?.history;

      const liveP = spotPrice || rawNum(fd.currentPrice) || rawNum(pr.regularMarketPrice) || 0;
      const targetMean = rawNum(fd.targetMeanPrice);
      const analystUpsidePct =
        targetMean && liveP > 0 ? Number((((targetMean - liveP) / liveP) * 100).toFixed(2)) : null;

      // Next earnings date
      let nextEarningsDate: string | null = null;
      let daysToEarnings: number | null = null;
      const earningsDates: any[] = Array.isArray(cal?.earnings?.earningsDate)
        ? cal.earnings.earningsDate
        : [];
      if (earningsDates.length > 0) {
        const tsSec = rawNum(earningsDates[0]);
        if (tsSec && tsSec > 0) {
          const dt = new Date(tsSec * 1000);
          nextEarningsDate = dt.toISOString().slice(0, 10);
          daysToEarnings = Math.ceil((dt.getTime() - Date.now()) / 86_400_000);
        }
      }

      // Latest EPS surprise %
      let lastEpsSurprisePct: number | null = null;
      if (Array.isArray(eh) && eh.length > 0) {
        const latest = eh[eh.length - 1];
        const sp = rawNum(latest?.surprisePercent);
        if (sp !== null) {
          lastEpsSurprisePct = Number((sp * 100).toFixed(2));
        }
      }

      const exDivSec = rawNum(sd.exDividendDate);
      const exDividendDate = exDivSec ? new Date(exDivSec * 1000).toISOString().slice(0, 10) : null;

      const seed = STOCK_UNIVERSE.find((s) => s.symbol === sym);
      const divYieldRaw = rawNum(sd.dividendYield);
      const revGrowthRaw = rawNum(fd.revenueGrowth);
      const earnGrowthRaw = rawNum(fd.earningsGrowth);
      const marginRaw = rawNum(fd.profitMargins);
      const shortFloatRaw = rawNum(ks.shortPercentOfFloat);

      const result: StockFundamentals = {
        sector: String(ap.sector || seed?.sector || 'Equities'),
        industry: String(ap.industry || pr.quoteType || 'Public Equity'),
        marketCap: rawNum(pr.marketCap) ?? rawNum(sd.marketCap),
        peRatio: rawNum(sd.trailingPE),
        forwardPe: rawNum(sd.forwardPE) ?? rawNum(ks.forwardPE),
        pegRatio: rawNum(ks.pegRatio),
        priceToBook: rawNum(ks.priceToBook),
        evToEbitda: rawNum(ks.enterpriseToEbitda),
        epsTrailing: rawNum(ks.trailingEps),
        epsForward: rawNum(ks.forwardEps),
        revenueGrowthPct: revGrowthRaw !== null ? Number((revGrowthRaw * 100).toFixed(2)) : null,
        earningsGrowthPct: earnGrowthRaw !== null ? Number((earnGrowthRaw * 100).toFixed(2)) : null,
        profitMarginPct: marginRaw !== null ? Number((marginRaw * 100).toFixed(2)) : null,
        freeCashFlow: rawNum(fd.freeCashflow),
        dividendYieldPct: divYieldRaw !== null ? Number((divYieldRaw * 100).toFixed(2)) : null,
        exDividendDate,
        shortPercentOfFloat:
          shortFloatRaw !== null ? Number((shortFloatRaw * 100).toFixed(2)) : null,
        shortRatioDays: rawNum(ks.shortRatio),
        beta: rawNum(sd.beta) ?? rawNum(ks.beta),
        fiftyTwoWeekHigh: rawNum(sd.fiftyTwoWeekHigh),
        fiftyTwoWeekLow: rawNum(sd.fiftyTwoWeekLow),
        analystTargetMean: targetMean,
        analystTargetHigh: rawNum(fd.targetHighPrice),
        analystTargetLow: rawNum(fd.targetLowPrice),
        analystUpsidePct,
        analystRecommendation: fd.recommendationKey ? String(fd.recommendationKey).toUpperCase() : null,
        analystCount: rawNum(fd.numberOfAnalystOpinions),
        nextEarningsDate,
        daysToEarnings,
        lastEpsSurprisePct,
      };

      fundamentalsCache.set(sym, { data: result, expiresAt: Date.now() + 10 * 60_000 });
      return result;
    } catch {
      return null;
    }
  }

  return null;
}

const optionsCache = new Map<string, { data: StockOptionsFlowMetrics; expiresAt: number }>();

export async function fetchStockOptionsFlow(
  rawSymbol: string,
  spotPrice: number
): Promise<StockOptionsFlowMetrics> {
  const empty: StockOptionsFlowMetrics = {
    available: false,
    nearestExpiration: null,
    putCallVolumeRatio: null,
    putCallOiRatio: null,
    totalCallVolume: 0,
    totalPutVolume: 0,
    totalCallOi: 0,
    totalPutOi: 0,
    atmImpliedVolPct: null,
    expectedMove1dPct: null,
    expectedMove7dPct: null,
    maxPainStrike: null,
    callWallStrike: null,
    putWallStrike: null,
    optionsBias: 'Balanced',
  };

  const sym = sanitizeStockTicker(rawSymbol);
  if (!sym || sym.startsWith('^') || spotPrice <= 0) return empty;

  const cached = optionsCache.get(sym);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const auth = await getYahooAuth(attempt === 1);
    if (!auth) continue;

    try {
      const url = `https://query1.finance.yahoo.com/v7/finance/options/${encodeURIComponent(sym)}?crumb=${encodeURIComponent(auth.crumb)}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': UA,
          ...(auth.cookie ? { Cookie: auth.cookie } : {}),
        },
        signal: AbortSignal.timeout(7000),
      });
      if (res.status === 401) {
        yahooAuthCache = null;
        continue;
      }
      if (!res.ok) return empty;

      const json = await res.json();
      const result = json?.optionChain?.result?.[0];
      const chain = result?.options?.[0];
      if (!chain) return empty;

      const calls: any[] = Array.isArray(chain.calls) ? chain.calls : [];
      const puts: any[] = Array.isArray(chain.puts) ? chain.puts : [];
      if (calls.length === 0 && puts.length === 0) return empty;

      let totalCallVolume = 0;
      let totalPutVolume = 0;
      let totalCallOi = 0;
      let totalPutOi = 0;
      let callWallStrike: number | null = null;
      let maxCallOi = -1;
      let putWallStrike: number | null = null;
      let maxPutOi = -1;

      const atmIvs: number[] = [];
      const strikeMap = new Map<number, { callOi: number; putOi: number }>();

      for (const c of calls) {
        const strike = Number(c.strike);
        const vol = Number(c.volume) || 0;
        const oi = Number(c.openInterest) || 0;
        const iv = Number(c.impliedVolatility);
        totalCallVolume += vol;
        totalCallOi += oi;
        if (Number.isFinite(strike)) {
          if (oi > maxCallOi) {
            maxCallOi = oi;
            callWallStrike = strike;
          }
          const entry = strikeMap.get(strike) || { callOi: 0, putOi: 0 };
          entry.callOi += oi;
          strikeMap.set(strike, entry);
          if (Number.isFinite(iv) && iv > 0.01 && iv < 5 && Math.abs(strike - spotPrice) / spotPrice <= 0.04) {
            atmIvs.push(iv);
          }
        }
      }

      for (const p of puts) {
        const strike = Number(p.strike);
        const vol = Number(p.volume) || 0;
        const oi = Number(p.openInterest) || 0;
        const iv = Number(p.impliedVolatility);
        totalPutVolume += vol;
        totalPutOi += oi;
        if (Number.isFinite(strike)) {
          if (oi > maxPutOi) {
            maxPutOi = oi;
            putWallStrike = strike;
          }
          const entry = strikeMap.get(strike) || { callOi: 0, putOi: 0 };
          entry.putOi += oi;
          strikeMap.set(strike, entry);
          if (Number.isFinite(iv) && iv > 0.01 && iv < 5 && Math.abs(strike - spotPrice) / spotPrice <= 0.04) {
            atmIvs.push(iv);
          }
        }
      }

      // Compute Max Pain strike (strike minimizing total option buyer intrinsic payout)
      let maxPainStrike: number | null = null;
      let minPayout = Infinity;
      const strikes = Array.from(strikeMap.keys()).sort((a, b) => a - b);
      if (strikes.length >= 3 && strikes.length <= 200) {
        for (const testK of strikes) {
          let payout = 0;
          for (const [k, oi] of strikeMap.entries()) {
            if (testK > k) payout += (testK - k) * oi.callOi;
            if (testK < k) payout += (k - testK) * oi.putOi;
          }
          if (payout < minPayout) {
            minPayout = payout;
            maxPainStrike = testK;
          }
        }
      }

      const atmIvRaw = atmIvs.length > 0 ? atmIvs.reduce((a, b) => a + b, 0) / atmIvs.length : null;
      const atmImpliedVolPct = atmIvRaw !== null ? Number((atmIvRaw * 100).toFixed(2)) : null;
      const expectedMove1dPct =
        atmIvRaw !== null ? Number(((atmIvRaw / Math.sqrt(252)) * 100).toFixed(2)) : null;
      const expectedMove7dPct =
        atmIvRaw !== null ? Number(((atmIvRaw * Math.sqrt(5 / 252)) * 100).toFixed(2)) : null;

      const putCallVolumeRatio =
        totalCallVolume > 0 ? Number((totalPutVolume / totalCallVolume).toFixed(2)) : null;
      const putCallOiRatio =
        totalCallOi > 0 ? Number((totalPutOi / totalCallOi).toFixed(2)) : null;

      const optionsBias: StockOptionsFlowMetrics['optionsBias'] =
        putCallVolumeRatio !== null && putCallVolumeRatio <= 0.65
          ? 'Call-Heavy / Bullish'
          : putCallVolumeRatio !== null && putCallVolumeRatio >= 1.15
            ? 'Put-Heavy / Hedged'
            : 'Balanced';

      const expSec = Number(chain.expirationDate);
      const nearestExpiration =
        Number.isFinite(expSec) && expSec > 0 ? new Date(expSec * 1000).toISOString().slice(0, 10) : null;

      const out: StockOptionsFlowMetrics = {
        available: true,
        nearestExpiration,
        putCallVolumeRatio,
        putCallOiRatio,
        totalCallVolume,
        totalPutVolume,
        totalCallOi,
        totalPutOi,
        atmImpliedVolPct,
        expectedMove1dPct,
        expectedMove7dPct,
        maxPainStrike,
        callWallStrike,
        putWallStrike,
        optionsBias,
      };

      optionsCache.set(sym, { data: out, expiresAt: Date.now() + 5 * 60_000 });
      return out;
    } catch {
      return empty;
    }
  }

  return empty;
}

async function fetchQuickDailyStats(symbol: string): Promise<{
  price: number;
  change1dPct: number;
  change5dPct: number | null;
  change1mPct: number | null;
} | null> {
  const chart = await fetchStockCandles(symbol, '1d', 30);
  if (!chart || chart.candles.length === 0) return null;
  const c = chart.candles;
  const cur = chart.meta.currentPrice;
  let change1mPct: number | null = null;
  if (c.length >= 21 && c[c.length - 21].close > 0) {
    change1mPct = Number((((cur - c[c.length - 21].close) / c[c.length - 21].close) * 100).toFixed(2));
  }
  return {
    price: cur,
    change1dPct: chart.meta.change1dPct,
    change5dPct: chart.meta.change5dPct,
    change1mPct,
  };
}

let macroSectorsCache: {
  data: { macroTickers: StockMacroTicker[]; sectors: StockSectorItem[]; vixLevel: number | null };
  expiresAt: number;
} | null = null;

export async function fetchStockMacroAndSectors(): Promise<{
  macroTickers: StockMacroTicker[];
  sectors: StockSectorItem[];
  vixLevel: number | null;
}> {
  if (macroSectorsCache && macroSectorsCache.expiresAt > Date.now()) {
    return macroSectorsCache.data;
  }

  const macroResults = await Promise.all(
    MACRO_BENCHMARKS.map(async (b) => {
      const st = await fetchQuickDailyStats(b.symbol);
      if (!st) return null;
      return {
        symbol: b.symbol,
        name: b.name,
        price: st.price,
        change1dPct: st.change1dPct,
        change5dPct: st.change5dPct,
        role: b.role,
      } satisfies StockMacroTicker;
    })
  );

  const sectorResults = await Promise.all(
    SECTOR_ETFS.map(async (sec) => {
      const st = await fetchQuickDailyStats(sec.symbol);
      if (!st) return null;
      return {
        symbol: sec.symbol,
        sector: sec.sector,
        price: st.price,
        change1dPct: st.change1dPct,
        change5dPct: st.change5dPct,
        change1mPct: st.change1mPct,
      } satisfies StockSectorItem;
    })
  );

  const macroTickers = macroResults.filter((x): x is StockMacroTicker => x !== null);
  const sectors = sectorResults
    .filter((x): x is StockSectorItem => x !== null)
    .sort((a, b) => b.change1dPct - a.change1dPct);

  const vix = macroTickers.find((m) => m.symbol === '^VIX')?.price ?? null;
  const out = { macroTickers, sectors, vixLevel: vix };
  macroSectorsCache = { data: out, expiresAt: Date.now() + 90_000 };
  return out;
}

export async function searchStockTickers(rawQuery: string): Promise<
  Array<{ symbol: string; name: string; exchange: string; type: string }>
> {
  const q = String(rawQuery || '').trim();
  if (!q || q.length > 40) return [];
  const hosts = ['query2.finance.yahoo.com', 'query1.finance.yahoo.com'];
  for (const host of hosts) {
    try {
      const url = `https://${host}/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=10&newsCount=0`;
      const res = await fetch(url, {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) continue;
      const json = await res.json();
      const quotes: any[] = Array.isArray(json.quotes) ? json.quotes : [];
      return quotes
        .filter((item) => {
          const qt = String(item.quoteType || '').toUpperCase();
          return (qt === 'EQUITY' || qt === 'ETF' || qt === 'INDEX') && sanitizeStockTicker(item.symbol);
        })
        .slice(0, 8)
        .map((item) => ({
          symbol: String(item.symbol).toUpperCase(),
          name: String(item.shortname || item.longname || item.symbol),
          exchange: String(item.exchDisp || item.exchange || 'US'),
          type: String(item.quoteType || 'EQUITY'),
        }));
    } catch {
      // try fallback host
    }
  }
  return [];
}

export function buildStockSessionInfo(chartMeta: StockChartFetchResult['meta']): StockSessionInfo {
  const sess = getUsMarketSessionInfo();
  return {
    state: sess.state,
    label: sess.label,
    exchangeTimezone: 'America/New_York',
    isRegularHours: sess.isRegularHours,
    preMarketPrice: chartMeta.preMarketPrice,
    preMarketChangePct: chartMeta.preMarketChangePct,
    postMarketPrice: chartMeta.postMarketPrice,
    postMarketChangePct: chartMeta.postMarketChangePct,
    overnightGapPct: chartMeta.overnightGapPct,
    relativeVolume: chartMeta.relativeVolume,
    previousClose: chartMeta.previousClose,
  };
}
