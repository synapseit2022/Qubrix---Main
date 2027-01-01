import WebSocket from 'ws';
import {
  AlphaKlineBar,
  AlphaMarketOverview,
  AlphaPriceSourceReading,
  AlphaPriceVerification,
  AlphaTokenRecord,
  Candle,
  CoinAsset,
  DerivativesAnalysis,
  GlobalMarketOverview,
  TradingPairInfo,
} from '../../src/types/quant.ts';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
  fetchedAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const providerStatus: Record<string, { ok: boolean; latencyMs: number; message?: string }> = {
  Binance: { ok: true, latencyMs: 0 },
  Bybit: { ok: true, latencyMs: 0 },
};

const KNOWN_ASSET_NAMES: Record<string, string> = {
  BTC: 'Bitcoin',
  ETH: 'Ethereum',
  SOL: 'Solana',
  BNB: 'BNB',
  XRP: 'XRP',
  DOGE: 'Dogecoin',
  ADA: 'Cardano',
  AVAX: 'Avalanche',
  LINK: 'Chainlink',
  DOT: 'Polkadot',
  TON: 'Toncoin',
  SUI: 'Sui',
  TRX: 'TRON',
  SHIB: 'Shiba Inu',
  LTC: 'Litecoin',
  BCH: 'Bitcoin Cash',
  NEAR: 'NEAR Protocol',
  UNI: 'Uniswap',
  APT: 'Aptos',
  ATOM: 'Cosmos',
  ARB: 'Arbitrum',
  OP: 'Optimism',
  PEPE: 'Pepe',
  FIL: 'Filecoin',
  ICP: 'Internet Computer',
  INJ: 'Injective',
  RENDER: 'Render',
  FET: 'Artificial Superintelligence Alliance',
  AAVE: 'Aave',
  ETC: 'Ethereum Classic',
  XLM: 'Stellar',
  HBAR: 'Hedera',
  VET: 'VeChain',
  ALGO: 'Algorand',
  TAO: 'Bittensor',
  WIF: 'dogwifhat',
  BONK: 'Bonk',
  JUP: 'Jupiter',
  SEI: 'Sei',
  TIA: 'Celestia',
  STX: 'Stacks',
  RUNE: 'THORChain',
  IMX: 'Immutable',
  LDO: 'Lido DAO',
  MKR: 'Maker',
  GRT: 'The Graph',
  SAND: 'The Sandbox',
  MANA: 'Decentraland',
  AXS: 'Axie Infinity',
  ENA: 'Ethena',
  WLD: 'Worldcoin',
  ORDI: 'ORDI',
  FLOKI: 'FLOKI',
  PENGU: 'Pudgy Penguins',
  TRUMP: 'OFFICIAL TRUMP',
};

const STABLE_BASES = new Set([
  'USDT',
  'USDC',
  'FDUSD',
  'BUSD',
  'DAI',
  'TUSD',
  'USDE',
  'PYUSD',
  'USDP',
  'USD1',
  'EUR',
  'TRY',
]);

async function fetchJsonWithTimeout<T>(
  url: string,
  providerName: string,
  timeoutMs = 5500,
  trackHealthOnError = true
): Promise<T | null> {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Qubrix-Terminal/1.0',
      },
      signal: controller.signal,
    });
    const latencyMs = Date.now() - start;
    if (!res.ok) {
      if (trackHealthOnError) {
        providerStatus[providerName] = {
          ok: false,
          latencyMs,
          message: `HTTP ${res.status}`,
        };
      }
      return null;
    }
    const json = (await res.json()) as T;
    providerStatus[providerName] = { ok: true, latencyMs };
    return json;
  } catch (err) {
    if (trackHealthOnError) {
      providerStatus[providerName] = {
        ok: false,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Network error',
      };
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function getCached<T>(key: string): T | null {
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data as T;
  }
  return null;
}

function getStaleCached<T>(key: string, maxAgeMs = 20 * 60_000): T | null {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.fetchedAt <= maxAgeMs) {
    return hit.data as T;
  }
  return null;
}

function setCached<T>(key: string, data: T, ttlMs: number): T {
  cache.set(key, {
    data,
    fetchedAt: Date.now(),
    expiresAt: Date.now() + ttlMs,
  });
  return data;
}

const inFlightRequests = new Map<string, Promise<unknown>>();
let preferredBinanceHostIdx = 0; // api-gcp.binance.com lowest latency, auto-adjusts via live fallback
let preferredBybitHostIdx = 1; // api.bytick.com lowest latency on Cloud
let binanceHostProven = false;
let bybitHostProven = false;
const hostCooldownUntil = new Map<string, number>();
const hostFailStreak = new Map<string, number>();

function isHostCooledDown(host: string): boolean {
  const until = hostCooldownUntil.get(host) ?? 0;
  return until > Date.now();
}

function markHostCooldown(host: string, durationMs = 20_000): void {
  const streak = (hostFailStreak.get(host) ?? 0) + 1;
  hostFailStreak.set(host, streak);
  if (streak >= 2) {
    hostCooldownUntil.set(host, Date.now() + durationMs);
  }
}

function clearHostCooldown(host: string): void {
  hostFailStreak.delete(host);
  hostCooldownUntil.delete(host);
}

function coalesceInFlight<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const pending = loader().finally(() => {
    if (inFlightRequests.get(key) === pending) {
      inFlightRequests.delete(key);
    }
  });
  inFlightRequests.set(key, pending);
  return pending;
}

export async function fetchBinancePublicJson<T>(
  pathAndQuery: string,
  providerLabel = 'Binance',
  timeoutMs = 7000,
  trackHealthOnError = false,
  includeUsFallback = false
): Promise<T | null> {
  const cleanPath = pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`;
  const baseHosts = includeUsFallback
    ? [
        'https://api-gcp.binance.com',
        'https://api1.binance.com',
        'https://api2.binance.com',
        'https://data-api.binance.vision',
        'https://api.binance.com',
        'https://api.binance.us',
      ]
    : [
        'https://api-gcp.binance.com',
        'https://api1.binance.com',
        'https://api2.binance.com',
        'https://data-api.binance.vision',
        'https://api.binance.com',
      ];

  const startIdx = preferredBinanceHostIdx < baseHosts.length ? preferredBinanceHostIdx : 0;

  if (!isHostCooledDown(baseHosts[startIdx])) {
    const primaryRes = await fetchJsonWithTimeout<T>(
      `${baseHosts[startIdx]}${cleanPath}`,
      providerLabel,
      timeoutMs,
      false
    );
    if (primaryRes !== null) {
      clearHostCooldown(baseHosts[startIdx]);
      binanceHostProven = true;
      return primaryRes;
    }
    markHostCooldown(baseHosts[startIdx], 25_000);
  }

  const candidateIndices = baseHosts
    .map((_, idx) => idx)
    .filter((idx) => idx !== startIdx && !isHostCooledDown(baseHosts[idx]));
  const ordered =
    candidateIndices.length > 0
      ? candidateIndices
      : baseHosts.map((_, idx) => idx).filter((idx) => idx !== startIdx);

  // Try mirrors in order to avoid congesting outbound proxy tunnels
  for (let i = 0; i < ordered.length; i += 1) {
    const idx = ordered[i];
    const res = await fetchJsonWithTimeout<T>(
      `${baseHosts[idx]}${cleanPath}`,
      providerLabel,
      timeoutMs,
      trackHealthOnError && i === ordered.length - 1
    );
    if (res !== null) {
      clearHostCooldown(baseHosts[idx]);
      preferredBinanceHostIdx = idx;
      binanceHostProven = true;
      return res;
    }
    markHostCooldown(baseHosts[idx], 25_000);
  }
  return null;
}

const LEVERAGED_BASE_SUFFIX = /(UP|DOWN|BULL|BEAR|[235][LS])$/;

function upsertExchangeAsset(
  assetMap: Map<string, CoinAsset>,
  params: {
    base: string;
    exchange: TradingPairInfo['exchange'];
    exchangeBadge: string;
    pairSymbol: string;
    quoteAsset?: string;
    price: number;
    volumeUsd: number;
    change24hPct: number;
    now: number;
    allowNew: boolean;
    preferPrice?: boolean;
  }
) {
  const {
    base,
    exchange,
    exchangeBadge,
    pairSymbol,
    quoteAsset = 'USDT',
    price,
    volumeUsd,
    change24hPct,
    now,
    allowNew,
    preferPrice = false,
  } = params;
  if (
    !base ||
    STABLE_BASES.has(base) ||
    LEVERAGED_BASE_SUFFIX.test(base) ||
    !Number.isFinite(price) ||
    price <= 0
  ) {
    return;
  }

  const pairInfo: TradingPairInfo = {
    exchange,
    pair: `${base}/${quoteAsset}`,
    symbol: pairSymbol,
    quoteAsset,
    lastPrice: price,
    volume24hUsd: Number.isFinite(volumeUsd) ? volumeUsd : 0,
    priceChange24hPct: Number((Number.isFinite(change24hPct) ? change24hPct : 0).toFixed(2)),
  };

  const existing = assetMap.get(base);
  if (existing) {
    if (!existing.exchanges.includes(exchangeBadge)) {
      existing.exchanges.push(exchangeBadge);
    }
    const alreadyHasExchange = existing.pairs.some((p) => p.exchange === exchange);
    if (!alreadyHasExchange) {
      existing.pairs.push(pairInfo);
    }
    if (preferPrice) {
      existing.currentPrice = price;
      existing.change24hPct = pairInfo.priceChange24hPct;
    }
    if (pairInfo.volume24hUsd > existing.volume24h && !existing.marketCap) {
      existing.volume24h = pairInfo.volume24hUsd;
    }
    return;
  }

  if (!allowNew) return;
  assetMap.set(base, {
    id: base.toLowerCase(),
    symbol: base,
    name: KNOWN_ASSET_NAMES[base] ?? base,
    currentPrice: price,
    marketCap: null,
    volume24h: pairInfo.volume24hUsd,
    circulatingSupply: null,
    totalSupply: null,
    maxSupply: null,
    fdv: null,
    change24hPct: pairInfo.priceChange24hPct,
    change7dPct: null,
    change30dPct: null,
    ath: null,
    atl: null,
    exchanges: [exchangeBadge],
    primaryPair: `${base}/${quoteAsset}`,
    pairs: [pairInfo],
    lastUpdated: now,
    dataSource: exchangeBadge,
  });
}

// Live WebSocket Price Map updated by open Binance / Bybit streams (no API keys required)
const livePrices = new Map<
  string,
  { price: number; change24hPct: number; volume24h: number; updatedAt: number }
>();
const wsSubscribers = new Set<
  (update: { symbol: string; price: number; change24hPct: number; updatedAt: number }) => void
>();
let activeWs: WebSocket | null = null;
let activeBybitSpotWs: WebSocket | null = null;
let activeBybitLinearWs: WebSocket | null = null;
let wsConnected = false;
let bybitSpotConnected = false;
let bybitLinearConnected = false;
let wsStartedAt: number | null = null;
let binanceTickMsgs = 0;
let bybitTickMsgs = 0;

export interface PendingMarketTick1m {
  symbol: string;
  exchange: 'Binance' | 'Bybit';
  bucketTs: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
  cvdDeltaUsd: number;
  fundingRatePct: number | null;
  openInterestUsd: number | null;
}

const pending1mTicks = new Map<string, PendingMarketTick1m>();

const CORE_COLLECTED_SYMBOLS = new Set([
  'BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'SUI',
  'TON', 'DOT', 'TRX', 'NEAR', 'APT', 'ARB', 'OP', 'INJ', 'RENDER', 'TAO',
  'AAVE', 'UNI', 'LTC', 'BCH', 'PEPE', 'WIF', 'BONK', 'ENA', 'FET', 'HBAR',
]);

function record1mTick(params: {
  symbol: string;
  exchange: 'Binance' | 'Bybit';
  price: number;
  volumeUsd: number;
  fundingRatePct?: number | null;
  openInterestUsd?: number | null;
  nowMs?: number;
}) {
  if (!CORE_COLLECTED_SYMBOLS.has(params.symbol)) return;
  if (!Number.isFinite(params.price) || params.price <= 0) return;
  const now = params.nowMs ?? Date.now();
  const bucketTs = Math.floor(now / 60_000) * 60_000;
  const key = `${params.exchange}:${params.symbol}:${bucketTs}`;
  const cvd = getLiveCvdFlow(params.symbol);
  const existing = pending1mTicks.get(key);
  if (existing) {
    existing.high = Math.max(existing.high, params.price);
    existing.low = Math.min(existing.low, params.price);
    existing.close = params.price;
    existing.volumeUsd = Math.max(existing.volumeUsd, params.volumeUsd);
    existing.cvdDeltaUsd = cvd.cvd15mUsd;
    if (params.fundingRatePct != null) existing.fundingRatePct = params.fundingRatePct;
    if (params.openInterestUsd != null) existing.openInterestUsd = params.openInterestUsd;
  } else {
    pending1mTicks.set(key, {
      symbol: params.symbol,
      exchange: params.exchange,
      bucketTs,
      open: params.price,
      high: params.price,
      low: params.price,
      close: params.price,
      volumeUsd: Number.isFinite(params.volumeUsd) ? params.volumeUsd : 0,
      cvdDeltaUsd: cvd.cvd15mUsd,
      fundingRatePct: params.fundingRatePct ?? null,
      openInterestUsd: params.openInterestUsd ?? null,
    });
  }
  if (pending1mTicks.size > 4000) {
    const oldestKeys = Array.from(pending1mTicks.keys()).slice(0, 500);
    for (const k of oldestKeys) pending1mTicks.delete(k);
  }
}

export function drainPending1mTicks(maxAgeFlush = true): PendingMarketTick1m[] {
  const currentBucket = Math.floor(Date.now() / 60_000) * 60_000;
  const out: PendingMarketTick1m[] = [];
  for (const [key, tick] of pending1mTicks.entries()) {
    if (!maxAgeFlush || tick.bucketTs < currentBucket) {
      out.push(tick);
      pending1mTicks.delete(key);
    }
  }
  return out;
}

export function getWsCollectorTelemetry() {
  return {
    binanceConnected: wsConnected,
    bybitConnected: bybitSpotConnected || bybitLinearConnected,
    bybitSpotConnected,
    bybitLinearConnected,
    wsStartedAt,
    uptimeSec: wsStartedAt ? Math.round((Date.now() - wsStartedAt) / 1000) : 0,
    binanceTickMsgs,
    bybitTickMsgs,
    liveSymbolsTracked: livePrices.size,
    buffered1mTicks: pending1mTicks.size,
    collectedCoreUniverseCount: CORE_COLLECTED_SYMBOLS.size,
  };
}

export function isLiveWsConnected(): boolean {
  return wsConnected || bybitSpotConnected || bybitLinearConnected;
}

export function subscribeLivePrices(
  cb: (update: { symbol: string; price: number; change24hPct: number; updatedAt: number }) => void
): () => void {
  wsSubscribers.add(cb);
  return () => {
    wsSubscribers.delete(cb);
  };
}

// Live Forced Liquidation Buffer from Binance Futures public !forceOrder@arr stream (0 API keys)
interface LiquidationEvent {
  ts: number;
  side: 'long_liq' | 'short_liq';
  usd: number;
}
const liquidationBuffer = new Map<string, LiquidationEvent[]>();
let activeForceOrderWs: WebSocket | null = null;

export function getLiveLiquidationFlow(symbol: string): {
  longLiqUsd1h: number;
  shortLiqUsd1h: number;
  netImbalancePct: number | null;
  eventCount1h: number;
} {
  const cleanSym = symbol.toUpperCase();
  const list = liquidationBuffer.get(cleanSym);
  if (!list || list.length === 0) {
    return { longLiqUsd1h: 0, shortLiqUsd1h: 0, netImbalancePct: null, eventCount1h: 0 };
  }
  const cutoff = Date.now() - 3_600_000;
  const fresh = list.filter((e) => e.ts >= cutoff);
  if (fresh.length !== list.length) {
    liquidationBuffer.set(cleanSym, fresh);
  }
  let longLiqUsd1h = 0;
  let shortLiqUsd1h = 0;
  for (const e of fresh) {
    if (e.side === 'long_liq') longLiqUsd1h += e.usd;
    else shortLiqUsd1h += e.usd;
  }
  const total = longLiqUsd1h + shortLiqUsd1h;
  const netImbalancePct =
    total > 0 ? Number((((shortLiqUsd1h - longLiqUsd1h) / total) * 100).toFixed(1)) : null;
  return {
    longLiqUsd1h: Number(longLiqUsd1h.toFixed(0)),
    shortLiqUsd1h: Number(shortLiqUsd1h.toFixed(0)),
    netImbalancePct,
    eventCount1h: fresh.length,
  };
}

function startFuturesLiquidationStream() {
  if (activeForceOrderWs) return;
  const connect = () => {
    try {
      const ws = new WebSocket('wss://fstream.binance.com/ws/!forceOrder@arr');
      activeForceOrderWs = ws;

      ws.on('message', (raw) => {
        try {
          const payload = JSON.parse(raw.toString()) as {
            o?: { s?: string; S?: string; ap?: string; q?: string; T?: number };
          };
          const o = payload?.o;
          if (!o?.s || !o.s.endsWith('USDT')) return;
          const base = o.s.slice(0, -4);
          if (STABLE_BASES.has(base)) return;
          const price = Number(o.ap ?? 0);
          const qty = Number(o.q ?? 0);
          const usd = price * qty;
          if (!Number.isFinite(usd) || usd <= 0) return;

          // S === 'SELL' means a forced sell order closing a Long position; 'BUY' closes a Short
          const side: 'long_liq' | 'short_liq' = o.S === 'BUY' ? 'short_liq' : 'long_liq';
          const ts = Number(o.T || Date.now());
          const arr = liquidationBuffer.get(base) ?? [];
          arr.push({ ts, side, usd });
          if (arr.length > 180) arr.splice(0, arr.length - 180);
          liquidationBuffer.set(base, arr);
        } catch {
          // ignore malformed liquidation tick
        }
      });

      ws.on('close', () => {
        activeForceOrderWs = null;
        setTimeout(connect, 15000);
      });

      ws.on('error', () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      });
    } catch {
      activeForceOrderWs = null;
      setTimeout(connect, 15000);
    }
  };
  connect();
}

// Live @aggTrade Cumulative Volume Delta (CVD) Buffer for Top 20 Liquid Pairs (0 API keys)
interface CvdBucket {
  ts: number; // minute timestamp
  buyUsd: number;
  sellUsd: number;
  count: number;
  firstPrice: number;
  lastPrice: number;
}
const CVD_TRACKED_SYMBOLS = [
  'BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'DOT',
  'TON', 'SUI', 'ARB', 'OP', 'NEAR', 'APT', 'ATOM', 'LTC', 'UNI', 'PEPE',
];
const cvdMinuteBuckets = new Map<string, CvdBucket[]>();
let activeAggTradeWs: WebSocket | null = null;

export function getLiveCvdFlow(symbol: string): {
  cvd15mUsd: number;
  cvd1hUsd: number;
  cvdImbalance15mPct: number | null;
  cvdDivergence: 'bullish' | 'bearish' | 'none';
  tradeCount15m: number;
} {
  const cleanSym = symbol.toUpperCase();
  const buckets = cvdMinuteBuckets.get(cleanSym);
  if (!buckets || buckets.length === 0) {
    return {
      cvd15mUsd: 0,
      cvd1hUsd: 0,
      cvdImbalance15mPct: null,
      cvdDivergence: 'none',
      tradeCount15m: 0,
    };
  }
  const now = Date.now();
  const cutoff1h = now - 3_600_000;
  const cutoff15m = now - 900_000;
  const fresh = buckets.filter((b) => b.ts >= cutoff1h);
  if (fresh.length !== buckets.length) {
    cvdMinuteBuckets.set(cleanSym, fresh);
  }

  let buy15 = 0;
  let sell15 = 0;
  let count15 = 0;
  let cvd1hUsd = 0;
  let firstP15 = 0;
  let lastP15 = 0;

  for (const b of fresh) {
    cvd1hUsd += b.buyUsd - b.sellUsd;
    if (b.ts >= cutoff15m) {
      buy15 += b.buyUsd;
      sell15 += b.sellUsd;
      count15 += b.count;
      if (firstP15 === 0) firstP15 = b.firstPrice;
      lastP15 = b.lastPrice;
    }
  }

  const cvd15mUsd = buy15 - sell15;
  const tot15 = buy15 + sell15;
  const cvdImbalance15mPct =
    tot15 > 0 ? Number((((buy15 - sell15) / tot15) * 100).toFixed(1)) : null;

  let cvdDivergence: 'bullish' | 'bearish' | 'none' = 'none';
  if (firstP15 > 0 && lastP15 > 0 && tot15 > 10_000 && cvdImbalance15mPct !== null) {
    const pxChgPct = ((lastP15 - firstP15) / firstP15) * 100;
    if (pxChgPct < -0.1 && cvdImbalance15mPct > 8) cvdDivergence = 'bullish';
    else if (pxChgPct > 0.1 && cvdImbalance15mPct < -8) cvdDivergence = 'bearish';
  }

  return {
    cvd15mUsd: Number(cvd15mUsd.toFixed(0)),
    cvd1hUsd: Number(cvd1hUsd.toFixed(0)),
    cvdImbalance15mPct,
    cvdDivergence,
    tradeCount15m: count15,
  };
}

function startAggTradeCvdStream() {
  if (activeAggTradeWs) return;
  const streams = CVD_TRACKED_SYMBOLS.map((s) => `${s.toLowerCase()}usdt@aggTrade`).join('/');
  const connect = () => {
    try {
      const ws = new WebSocket(`wss://fstream.binance.com/stream?streams=${streams}`);
      activeAggTradeWs = ws;

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as {
            data?: { s?: string; p?: string; q?: string; m?: boolean; T?: number };
          };
          const d = msg?.data;
          if (!d?.s || !d.s.endsWith('USDT')) return;
          const base = d.s.slice(0, -4);
          const price = Number(d.p ?? 0);
          const qty = Number(d.q ?? 0);
          const usd = price * qty;
          if (!Number.isFinite(usd) || usd <= 0) return;

          const ts = Number(d.T || Date.now());
          const minTs = Math.floor(ts / 60_000) * 60_000;
          const list = cvdMinuteBuckets.get(base) ?? [];
          const last = list[list.length - 1];
          // m === false -> aggressive market BUY; m === true -> aggressive market SELL
          const isBuy = d.m === false;

          if (last && last.ts === minTs) {
            if (isBuy) last.buyUsd += usd;
            else last.sellUsd += usd;
            last.count += 1;
            last.lastPrice = price;
          } else {
            list.push({
              ts: minTs,
              buyUsd: isBuy ? usd : 0,
              sellUsd: isBuy ? 0 : usd,
              count: 1,
              firstPrice: price,
              lastPrice: price,
            });
            if (list.length > 75) list.splice(0, list.length - 75);
            cvdMinuteBuckets.set(base, list);
          }
        } catch {
          // ignore malformed aggTrade frame
        }
      });

      ws.on('close', () => {
        activeAggTradeWs = null;
        setTimeout(connect, 15000);
      });

      ws.on('error', () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      });
    } catch {
      activeAggTradeWs = null;
      setTimeout(connect, 15000);
    }
  };
  connect();
}

// Time-Weighted Order-Book Imbalance Persistence (Anti-Spoofing EMA)
const orderBookEmaMap = new Map<string, { imbEma: number; slopeEma: number }>();

export function smoothOrderBookMetrics(
  symbol: string,
  rawImb: number,
  rawSlope: number | null
): { smoothedImb: number; smoothedSlope: number | null } {
  const cleanSym = symbol.toUpperCase();
  const prev = orderBookEmaMap.get(cleanSym);
  const alpha = 0.45;
  if (!prev) {
    const slopeVal = rawSlope ?? rawImb;
    orderBookEmaMap.set(cleanSym, { imbEma: rawImb, slopeEma: slopeVal });
    return {
      smoothedImb: Number(rawImb.toFixed(4)),
      smoothedSlope: rawSlope !== null ? Number(slopeVal.toFixed(4)) : null,
    };
  }
  const imbEma = alpha * rawImb + (1 - alpha) * prev.imbEma;
  const nextSlopeInput = rawSlope ?? prev.slopeEma;
  const slopeEma = alpha * nextSlopeInput + (1 - alpha) * prev.slopeEma;
  orderBookEmaMap.set(cleanSym, { imbEma, slopeEma });
  return {
    smoothedImb: Number(imbEma.toFixed(4)),
    smoothedSlope: rawSlope !== null ? Number(slopeEma.toFixed(4)) : null,
  };
}

export function startMarketWebSocketStream() {
  if (activeWs) return;
  if (!wsStartedAt) wsStartedAt = Date.now();

  const connectBinance = (useVisionMirror = false) => {
    try {
      const wsUrl = useVisionMirror
        ? 'wss://data-stream.binance.vision/ws/!miniTicker@arr'
        : 'wss://stream.binance.com:9443/ws/!miniTicker@arr';
      const ws = new WebSocket(wsUrl);
      activeWs = ws;

      ws.on('open', () => {
        wsConnected = true;
      });

      ws.on('message', (raw) => {
        try {
          const arr = JSON.parse(raw.toString()) as Array<{
            s: string;
            c: string;
            o: string;
            q: string;
          }>;
          if (!Array.isArray(arr)) return;
          binanceTickMsgs += 1;
          const now = Date.now();
          for (const item of arr) {
            if (!item.s.endsWith('USDT')) continue;
            const base = item.s.slice(0, -4);
            if (STABLE_BASES.has(base)) continue;
            const close = Number(item.c);
            const open = Number(item.o);
            const vol = Number(item.q);
            if (!Number.isFinite(close) || close <= 0) continue;
            const change24hPct = open > 0 ? ((close - open) / open) * 100 : 0;
            livePrices.set(base, { price: close, change24hPct, volume24h: vol, updatedAt: now });
            record1mTick({
              symbol: base,
              exchange: 'Binance',
              price: close,
              volumeUsd: vol,
              nowMs: now,
            });
            if (wsSubscribers.size > 0) {
              for (const sub of wsSubscribers) {
                sub({ symbol: base, price: close, change24hPct, updatedAt: now });
              }
            }
          }
        } catch {
          // Ignore malformed frame
        }
      });

      ws.on('close', () => {
        wsConnected = false;
        activeWs = null;
        setTimeout(() => connectBinance(!useVisionMirror), 5000);
      });

      ws.on('error', () => {
        wsConnected = false;
        try {
          ws.close();
        } catch {
          // ignore
        }
      });
    } catch {
      wsConnected = false;
      setTimeout(() => connectBinance(!useVisionMirror), 5000);
    }
  };

  const bybitTopics = Array.from(CORE_COLLECTED_SYMBOLS)
    .slice(0, 20)
    .map((s) => `tickers.${s}USDT`);

  const connectBybitStream = (category: 'spot' | 'linear') => {
    if (category === 'spot' && activeBybitSpotWs) return;
    if (category === 'linear' && activeBybitLinearWs) return;
    try {
      const ws = new WebSocket(`wss://stream.bybit.com/v5/public/${category}`);
      if (category === 'spot') activeBybitSpotWs = ws;
      else activeBybitLinearWs = ws;

      ws.on('open', () => {
        if (category === 'spot') bybitSpotConnected = true;
        else bybitLinearConnected = true;
        ws.send(JSON.stringify({ op: 'subscribe', args: bybitTopics }));
      });

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as {
            topic?: string;
            data?: {
              symbol?: string;
              lastPrice?: string;
              price24hPcnt?: string;
              turnover24h?: string;
              fundingRate?: string;
              openInterestValue?: string;
            };
          };
          if (msg.data?.symbol && msg.data.symbol.endsWith('USDT')) {
            const base = msg.data.symbol.slice(0, -4);
            const close = Number(msg.data.lastPrice);
            const chg = Number(msg.data.price24hPcnt ?? 0) * 100;
            const vol = Number(msg.data.turnover24h ?? 0);
            const funding =
              msg.data.fundingRate !== undefined ? Number(msg.data.fundingRate) * 100 : null;
            const oi =
              msg.data.openInterestValue !== undefined ? Number(msg.data.openInterestValue) : null;
            const now = Date.now();
            bybitTickMsgs += 1;
            if (Number.isFinite(close) && close > 0) {
              if (!wsConnected) {
                livePrices.set(base, { price: close, change24hPct: chg, volume24h: vol, updatedAt: now });
                for (const sub of wsSubscribers) {
                  sub({ symbol: base, price: close, change24hPct: chg, updatedAt: now });
                }
              }
              record1mTick({
                symbol: base,
                exchange: 'Bybit',
                price: close,
                volumeUsd: vol,
                fundingRatePct: Number.isFinite(funding) ? funding : null,
                openInterestUsd: Number.isFinite(oi) ? oi : null,
                nowMs: now,
              });
            }
          }
        } catch {
          // ignore
        }
      });

      ws.on('close', () => {
        if (category === 'spot') {
          bybitSpotConnected = false;
          activeBybitSpotWs = null;
        } else {
          bybitLinearConnected = false;
          activeBybitLinearWs = null;
        }
        setTimeout(() => connectBybitStream(category), 10_000);
      });

      ws.on('error', () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      });
    } catch {
      setTimeout(() => connectBybitStream(category), 10_000);
    }
  };

  connectBinance();
  connectBybitStream('spot');
  connectBybitStream('linear');
  startFuturesLiquidationStream();
  startAggTradeCvdStream();
}

export async function discoverCoinsUniverse(limit = 300, forceRefresh = false): Promise<CoinAsset[]> {
  const cacheKey = `universe:${limit}`;
  if (!forceRefresh) {
    const cached = getCached<CoinAsset[]>(cacheKey);
    if (cached) {
      return cached.map((coin) => {
        const lp = livePrices.get(coin.symbol);
        if (lp && lp.updatedAt > coin.lastUpdated) {
          return {
            ...coin,
            currentPrice: lp.price,
            change24hPct: Number(lp.change24hPct.toFixed(2)),
            lastUpdated: lp.updatedAt,
          };
        }
        return coin;
      });
    }
  }

  return coalesceInFlight(`inflight:${cacheKey}:${forceRefresh ? 'force' : 'norm'}`, async () => {
    if (!forceRefresh) {
      const doubleCheck = getCached<CoinAsset[]>(cacheKey);
      if (doubleCheck) return doubleCheck;
    }

  const assetMap = new Map<string, CoinAsset>();
  const now = Date.now();
  const maxPoolSize = Math.max(limit + 100, 400);

  // Fetch Binance Spot and Bybit Spot tickers in parallel; if one succeeds fast with full data, cap extra wait for the other at 1800ms
  const binancePromise = fetchBinancePublicJson<
    Array<{
      symbol: string;
      lastPrice: string;
      priceChangePercent: string;
      quoteVolume: string;
    }>
  >('/api/v3/ticker/24hr', 'Binance', 5500, true, true);

  const bybitPromise = fetchBybitPublicJson<{
    result?: {
      list?: Array<{
        symbol: string;
        lastPrice: string;
        price24hPcnt: string;
        turnover24h: string;
      }>;
    };
  }>('/v5/market/tickers?category=spot', 'Bybit', 5500, true);

  const bothSettled = Promise.all([binancePromise, bybitPromise]);
  const firstFastRace = Promise.any([
    binancePromise.then((res) => (Array.isArray(res) && res.length >= 100 ? 'binance' : Promise.reject())),
    bybitPromise.then((res) =>
      Array.isArray(res?.result?.list) && res.result.list.length >= 100 ? 'bybit' : Promise.reject()
    ),
  ])
    .then(
      () =>
        new Promise<[Awaited<typeof binancePromise>, Awaited<typeof bybitPromise>]>((resolve) => {
          let settled = false;
          void bothSettled.then((pairRes) => {
            if (!settled) {
              settled = true;
              resolve(pairRes);
            }
          });
          setTimeout(async () => {
            if (settled) return;
            settled = true;
            const b = await Promise.race([binancePromise, Promise.resolve(null)]);
            const y = await Promise.race([bybitPromise, Promise.resolve(null)]);
            resolve([b, y]);
          }, 1800);
        })
    )
    .catch(() => bothSettled);

  const [binanceTickers, bybitSpotRes] = await Promise.race([bothSettled, firstFastRace]);

  // 1. Binance Spot 24hr Ticker Discovery (USDT pairs)
  if (Array.isArray(binanceTickers)) {
    const usdtPairs = binanceTickers
      .filter((t) => t.symbol.endsWith('USDT') && Number(t.lastPrice) > 0 && Number(t.quoteVolume) > 0)
      .sort((a, b) => Number(b.quoteVolume) - Number(a.quoteVolume));

    for (const t of usdtPairs) {
      const base = t.symbol.slice(0, -4);
      upsertExchangeAsset(assetMap, {
        base,
        exchange: 'Binance',
        exchangeBadge: 'Binance',
        pairSymbol: t.symbol,
        quoteAsset: 'USDT',
        price: Number(t.lastPrice),
        volumeUsd: Number(t.quoteVolume),
        change24hPct: Number(t.priceChangePercent),
        now,
        allowNew: assetMap.size < maxPoolSize,
        preferPrice: true,
      });
    }
  }

  // 2. Bybit Spot 24hr Ticker Discovery (USDT pairs)
  const bybitSpotList = bybitSpotRes?.result?.list;
  if (Array.isArray(bybitSpotList)) {
    const usdtBybit = bybitSpotList
      .filter((t) => t.symbol.endsWith('USDT') && Number(t.lastPrice) > 0 && Number(t.turnover24h) > 0)
      .sort((a, b) => Number(b.turnover24h) - Number(a.turnover24h));

    for (const t of usdtBybit) {
      const base = t.symbol.slice(0, -4);
      const existing = assetMap.get(base);
      upsertExchangeAsset(assetMap, {
        base,
        exchange: 'Bybit',
        exchangeBadge: 'Bybit',
        pairSymbol: t.symbol,
        quoteAsset: 'USDT',
        price: Number(t.lastPrice),
        volumeUsd: Number(t.turnover24h),
        change24hPct: Number(t.price24hPcnt) * 100,
        now,
        allowNew: assetMap.size < maxPoolSize,
        preferPrice: !existing?.exchanges.includes('Binance'),
      });
    }
  }

  // Fallback to CoinGecko live markets if both Binance & Bybit were unreachable/empty
  if (assetMap.size === 0) {
    const cgList = await fetchJsonWithTimeout<
      Array<{
        id?: string;
        symbol?: string;
        name?: string;
        image?: string;
        current_price?: number;
        market_cap?: number;
        total_volume?: number;
        price_change_percentage_24h?: number;
        circulating_supply?: number;
        total_supply?: number;
        max_supply?: number;
        fully_diluted_valuation?: number;
        ath?: number;
        atl?: number;
      }>
    >(
      'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=false&price_change_percentage=24h',
      'CoinGecko Fallback',
      6500,
      false
    );
    if (Array.isArray(cgList)) {
      for (const cg of cgList) {
        const base = String(cg.symbol || '').trim().toUpperCase();
        const price = Number(cg.current_price || 0);
        if (!base || STABLE_BASES.has(base) || !Number.isFinite(price) || price <= 0) continue;
        upsertExchangeAsset(assetMap, {
          base,
          exchange: 'Binance',
          exchangeBadge: 'Aggregated Spot',
          pairSymbol: `${base}USDT`,
          price,
          volumeUsd: Number(cg.total_volume || 0),
          change24hPct: Number(cg.price_change_percentage_24h || 0),
          now,
          allowNew: assetMap.size < maxPoolSize,
          preferPrice: true,
        });
        const item = assetMap.get(base);
        if (item) {
          if (cg.name) item.name = cg.name;
          if (cg.image) item.image = cg.image;
          if (cg.market_cap) item.marketCap = cg.market_cap;
          if (cg.circulating_supply) item.circulatingSupply = cg.circulating_supply;
          if (cg.total_supply) item.totalSupply = cg.total_supply;
          if (cg.max_supply) item.maxSupply = cg.max_supply;
          if (cg.fully_diluted_valuation) item.fdv = cg.fully_diluted_valuation;
          if (cg.ath) item.ath = cg.ath;
          if (cg.atl) item.atl = cg.atl;
        }
      }
    }
  }

  const deduped = Array.from(assetMap.values())
    .map((c) => {
      // Binance + Bybit Volume-Weighted Composite Price with +/-1.5% Median Outlier Rejection
      const spotPairs = c.pairs.filter(
        (p) => p.exchange !== 'Bybit Perp' && p.exchange !== 'Binance Perp' && p.lastPrice > 0
      );
      const pricePool = spotPairs.length >= 2 ? spotPairs : c.pairs.filter((p) => p.lastPrice > 0);

      let compositePrice = c.currentPrice;
      let priceDispersionPct: number | null = null;
      let outliersExcluded = 0;

      if (pricePool.length >= 2) {
        const sortedPrices = [...pricePool].map((p) => p.lastPrice).sort((a, b) => a - b);
        const mid = Math.floor(sortedPrices.length / 2);
        const medianPrice =
          sortedPrices.length % 2 === 0
            ? (sortedPrices[mid - 1] + sortedPrices[mid]) / 2
            : sortedPrices[mid];

        const filtered = pricePool.filter((p) => {
          const dev = medianPrice > 0 ? Math.abs(p.lastPrice - medianPrice) / medianPrice : 0;
          const keep = dev <= 0.015;
          if (!keep) outliersExcluded++;
          return keep;
        });

        const validPairs = filtered.length > 0 ? filtered : pricePool;
        let weightedSum = 0;
        let weightTotal = 0;
        let minP = Infinity;
        let maxP = -Infinity;
        for (const vp of validPairs) {
          const w = Math.max(10_000, vp.volume24hUsd);
          weightedSum += vp.lastPrice * w;
          weightTotal += w;
          if (vp.lastPrice < minP) minP = vp.lastPrice;
          if (vp.lastPrice > maxP) maxP = vp.lastPrice;
        }
        if (weightTotal > 0) {
          compositePrice = weightedSum / weightTotal;
        }
        if (medianPrice > 0 && Number.isFinite(minP) && Number.isFinite(maxP)) {
          priceDispersionPct = Number((((maxP - minP) / medianPrice) * 100).toFixed(3));
        }
      }

      const finalPrice = pricePool.length >= 2 ? compositePrice : c.currentPrice;
      const totalSpotVolume = c.pairs.reduce(
        (acc, p) => (p.exchange === 'Bybit Perp' || p.exchange === 'Binance Perp' ? acc : acc + p.volume24hUsd),
        0
      );
      const totalAnyVolume = c.pairs.reduce((acc, p) => acc + p.volume24hUsd, 0);
      return {
        ...c,
        currentPrice: finalPrice,
        volume24h: totalSpotVolume > 0 ? totalSpotVolume : totalAnyVolume > 0 ? totalAnyVolume : c.volume24h,
        compositePrice: Number(compositePrice.toPrecision(8)),
        priceDispersionPct,
        outliersExcluded,
        dataSource: c.exchanges.slice(0, 2).join(' + '),
      };
    })
    .sort((a, b) => b.volume24h - a.volume24h)
    .slice(0, limit);

  if (deduped.length > 0) {
    setCached(cacheKey, deduped, 60_000);
    return deduped;
  }

  const stale = getStaleCached<CoinAsset[]>(cacheKey, 30 * 60_000);
  if (stale && stale.length > 0) {
    return stale;
  }
  return [];
  });
}

export async function fetchCandles(
  symbol: string,
  timeframe: string = '1h',
  limit = 220
): Promise<{ candles: Candle[]; source: string }> {
  const cleanSym = symbol.toUpperCase().replace('/USDT', '');
  const cacheKey = `candles:${cleanSym}:${timeframe}:${limit}`;
  const ttl = timeframe === '15m' ? 30_000 : timeframe === '1h' ? 60_000 : 120_000;
  const cached = getCached<{ candles: Candle[]; source: string }>(cacheKey);
  if (cached) return cached;

  return coalesceInFlight(`inflight:${cacheKey}`, async () => {
    const doubleCheck = getCached<{ candles: Candle[]; source: string }>(cacheKey);
    if (doubleCheck) return doubleCheck;

  const pair = `${cleanSym}USDT`;

  const binanceInterval =
    timeframe === '15m'
      ? '15m'
      : timeframe === '30m'
        ? '30m'
        : timeframe === '2h'
          ? '2h'
          : timeframe === '4h'
            ? '4h'
            : timeframe === '6h'
              ? '6h'
              : timeframe === '12h'
                ? '12h'
                : timeframe === '1d'
                  ? '1d'
                  : '1h';

  const fetchBinance = async (): Promise<{ candles: Candle[]; source: string }> => {
    const klines = await fetchBinancePublicJson<
      Array<[number, string, string, string, string, string]>
    >(
      `/api/v3/klines?symbol=${pair}&interval=${binanceInterval}&limit=${limit}`,
      'Binance',
      2600,
      false,
      true
    );
    if (!Array.isArray(klines) || klines.length <= 20) throw new Error('Binance empty');
    const candles: Candle[] = klines
      .map((k) => ({
        timestamp: Number(k[0]),
        open: Number(k[1]),
        high: Number(k[2]),
        low: Number(k[3]),
        close: Number(k[4]),
        volume: Number(k[5]),
      }))
      .sort((a, b) => a.timestamp - b.timestamp);
    return { candles, source: 'Binance' };
  };

  const bybitInterval =
    timeframe === '15m'
      ? '15'
      : timeframe === '30m'
        ? '30'
        : timeframe === '2h'
          ? '120'
          : timeframe === '4h'
            ? '240'
            : timeframe === '6h'
              ? '360'
              : timeframe === '12h'
                ? '720'
                : timeframe === '1d'
                  ? 'D'
                  : '60';

  const fetchBybitSpot = async (): Promise<{ candles: Candle[]; source: string }> => {
    const res = await fetchBybitPublicJson<{
      result?: { list?: Array<[string, string, string, string, string, string]> };
    }>(
      `/v5/market/kline?category=spot&symbol=${pair}&interval=${bybitInterval}&limit=${limit}`,
      'Bybit',
      2500
    );
    const list = res?.result?.list;
    if (!Array.isArray(list) || list.length <= 20) throw new Error('Bybit Spot empty');
    const candles: Candle[] = [...list]
      .map((k) => ({
        timestamp: Number(k[0]),
        open: Number(k[1]),
        high: Number(k[2]),
        low: Number(k[3]),
        close: Number(k[4]),
        volume: Number(k[5]),
      }))
      .sort((a, b) => a.timestamp - b.timestamp);
    return { candles, source: 'Bybit Spot' };
  };

  const fetchBybitPerp = async (): Promise<{ candles: Candle[]; source: string }> => {
    const res = await fetchBybitPublicJson<{
      result?: { list?: Array<[string, string, string, string, string, string]> };
    }>(
      `/v5/market/kline?category=linear&symbol=${pair}&interval=${bybitInterval}&limit=${limit}`,
      'Bybit',
      2500
    );
    const list = res?.result?.list;
    if (!Array.isArray(list) || list.length <= 20) throw new Error('Bybit Perp empty');
    const candles: Candle[] = [...list]
      .map((k) => ({
        timestamp: Number(k[0]),
        open: Number(k[1]),
        high: Number(k[2]),
        low: Number(k[3]),
        close: Number(k[4]),
        volume: Number(k[5]),
      }))
      .sort((a, b) => a.timestamp - b.timestamp);
    return { candles, source: 'Bybit Perp' };
  };

  const fetchBinancePerp = async (): Promise<{ candles: Candle[]; source: string }> => {
    if (isHostCooledDown('https://fapi.binance.com')) throw new Error('Binance FAPI cooldown');
    const klines = await fetchJsonWithTimeout<
      Array<[number, string, string, string, string, string]>
    >(
      `https://fapi.binance.com/fapi/v1/klines?symbol=${pair}&interval=${binanceInterval}&limit=${limit}`,
      'Binance',
      2200,
      false
    );
    if (!Array.isArray(klines) || klines.length <= 20) {
      markHostCooldown('https://fapi.binance.com', 60_000);
      throw new Error('Binance Perp empty');
    }
    clearHostCooldown('https://fapi.binance.com');
    const candles: Candle[] = klines
      .map((k) => ({
        timestamp: Number(k[0]),
        open: Number(k[1]),
        high: Number(k[2]),
        low: Number(k[3]),
        close: Number(k[4]),
        volume: Number(k[5]),
      }))
      .sort((a, b) => a.timestamp - b.timestamp);
    return { candles, source: 'Binance Perp' };
  };

  const fetchUsdcSpotFallback = async (): Promise<{ candles: Candle[]; source: string }> => {
    const usdcPair = `${cleanSym}USDC`;
    const klines = await fetchBinancePublicJson<
      Array<[number, string, string, string, string, string]>
    >(
      `/api/v3/klines?symbol=${usdcPair}&interval=${binanceInterval}&limit=${limit}`,
      'Binance',
      2500,
      false,
      true
    );
    if (Array.isArray(klines) && klines.length > 15) {
      const candles: Candle[] = klines
        .map((k) => ({
          timestamp: Number(k[0]),
          open: Number(k[1]),
          high: Number(k[2]),
          low: Number(k[3]),
          close: Number(k[4]),
          volume: Number(k[5]),
        }))
        .sort((a, b) => a.timestamp - b.timestamp);
      return { candles, source: 'Binance USDC' };
    }
    const bb = await fetchBybitPublicJson<{
      result?: { list?: Array<[string, string, string, string, string, string]> };
    }>(
      `/v5/market/kline?category=spot&symbol=${usdcPair}&interval=${bybitInterval}&limit=${limit}`,
      'Bybit',
      2500
    );
    const list = bb?.result?.list;
    if (Array.isArray(list) && list.length > 15) {
      const candles: Candle[] = [...list]
        .map((k) => ({
          timestamp: Number(k[0]),
          open: Number(k[1]),
          high: Number(k[2]),
          low: Number(k[3]),
          close: Number(k[4]),
          volume: Number(k[5]),
        }))
        .sort((a, b) => a.timestamp - b.timestamp);
      return { candles, source: 'Bybit USDC' };
    }
    throw new Error('USDC empty');
  };

  try {
    const winner = await Promise.any([fetchBinance(), fetchBybitSpot()]);
    return setCached(cacheKey, winner, ttl);
  } catch {
    try {
      const fallback = await Promise.any([fetchBinancePerp(), fetchBybitPerp(), fetchUsdcSpotFallback()]);
      return setCached(cacheKey, fallback, ttl);
    } catch {
      const stale = getStaleCached<{ candles: Candle[]; source: string }>(cacheKey, 20 * 60_000);
      if (stale && stale.candles.length > 0) return stale;
      return { candles: [], source: 'Unavailable' };
    }
  }
  });
}

export async function fetchRawDerivativesAndOrderBook(
  symbol: string,
  spotPrice: number,
  options?: { lightweight?: boolean }
) {
  const cleanSym = symbol.toUpperCase().replace('/USDT', '');
  const pair = `${cleanSym}USDT`;
  const lightweight = Boolean(options?.lightweight);
  const fullCacheKey = `deriv:${cleanSym}`;
  const liteCacheKey = `deriv:lite:${cleanSym}`;
  type DerivRawResult = {
    exchangeSource: string;
    perpPrice: number | null;
    openInterestUsd: number | null;
    openInterestHistory: Array<{ timestamp: number; openInterestUsd: number }>;
    fundingRatePct: number | null;
    fundingHistory: Array<{ timestamp: number; fundingRatePct: number }>;
    longShortRatio: number | null;
    takerBuySellRatio: number | null;
    perpVolume24hUsd: number | null;
    spotVolume24hUsd: number | null;
    crossExchangeFundingMeanPct: number | null;
    optionsTelemetry: DerivativesAnalysis['optionsTelemetry'];
    orderBook: DerivativesAnalysis['orderBook'];
    takerRatioHistory: Array<{ timestamp: number; buySellRatio: number }>;
    basisHistory: Array<{ timestamp: number; basisPct: number }>;
    whaleRatioHistory: Array<{ timestamp: number; longShortRatio: number }>;
    venueLeadExchange: 'Binance' | 'Bybit' | 'Parity';
    venueLeadBps: number | null;
  };
  const fullCached = getCached<DerivRawResult>(fullCacheKey);
  if (fullCached) return fullCached;
  if (lightweight) {
    const liteCached = getCached<DerivRawResult>(liteCacheKey);
    if (liteCached) return liteCached;
  }

  return coalesceInFlight(`inflight:${lightweight ? liteCacheKey : fullCacheKey}`, async () => {
    const doubleCheckFull = getCached<DerivRawResult>(fullCacheKey);
    if (doubleCheckFull) return doubleCheckFull;
    if (lightweight) {
      const doubleCheckLite = getCached<DerivRawResult>(liteCacheKey);
      if (doubleCheckLite) return doubleCheckLite;
    }

  const [
    bybitPerpTicker,
    bybitSpotTicker,
    bybitFunding,
    bybitOI,
    bybitAccountRatio,
    bybitOrderBook,
    bybitPerpOrderBook,
    binanceDepth,
    binanceSpotTicker,
    binanceTaker,
    binancePremiumIndex,
    binanceBasisKlines,
  ] = lightweight
    ? await (async () => {
        const pBybitPerp = fetchBybitPublicJson<{
          result?: {
            list?: Array<{
              lastPrice: string;
              openInterestValue: string;
              fundingRate: string;
              turnover24h: string;
            }>;
          };
        }>(`/v5/market/tickers?category=linear&symbol=${pair}`, 'Bybit', 1600);
        const pBybitOb = fetchBybitPublicJson<{
          result?: { b?: Array<[string, string]>; a?: Array<[string, string]> };
        }>(`/v5/market/orderbook?category=spot&symbol=${pair}&limit=20`, 'Bybit', 1600);
        const pBinanceDepth = isHostCooledDown('https://api.binance.com')
          ? Promise.resolve(null)
          : fetchBinancePublicJson<{
              bids?: Array<[string, string]>;
              asks?: Array<[string, string]>;
            }>(`/api/v3/depth?symbol=${pair}&limit=20`, 'Binance', 1400, false);
        const pBinancePrem = isHostCooledDown('https://fapi.binance.com')
          ? Promise.resolve(null)
          : fetchJsonWithTimeout<{ lastFundingRate?: string }>(
              `https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${pair}`,
              'Binance',
              1200,
              false
            ).then((res) => {
              if (!res) markHostCooldown('https://fapi.binance.com', 30_000);
              else clearHostCooldown('https://fapi.binance.com');
              return res;
            });

        // Settle cleanly in <=1.6s or within 350ms after primary Bybit ticker+OB respond
        let bTicker: Awaited<typeof pBybitPerp> = null;
        let bOb: Awaited<typeof pBybitOb> = null;
        let binDepth: Awaited<typeof pBinanceDepth> = null;
        let binPrem: Awaited<typeof pBinancePrem> = null;
        void pBybitPerp.then((v) => {
          bTicker = v;
        });
        void pBybitOb.then((v) => {
          bOb = v;
        });
        void pBinanceDepth.then((v) => {
          binDepth = v;
        });
        void pBinancePrem.then((v) => {
          binPrem = v;
        });

        await Promise.race([
          Promise.all([pBybitPerp, pBybitOb, pBinanceDepth, pBinancePrem]),
          Promise.all([pBybitPerp, pBybitOb]).then(
            () => new Promise<void>((resolve) => setTimeout(resolve, 350))
          ),
          new Promise<void>((resolve) => setTimeout(resolve, 1800)),
        ]);

        return [
          bTicker,
          null,
          null,
          null,
          null,
          bOb,
          null,
          binDepth,
          null,
          null,
          binPrem,
          null,
        ] as const;
      })()
    : await Promise.all([
        fetchBybitPublicJson<{
          result?: {
            list?: Array<{
              lastPrice: string;
              openInterestValue: string;
              fundingRate: string;
              turnover24h: string;
            }>;
          };
        }>(`/v5/market/tickers?category=linear&symbol=${pair}`, 'Bybit', 3500),
        fetchBybitPublicJson<{
          result?: { list?: Array<{ lastPrice: string }> };
        }>(`/v5/market/tickers?category=spot&symbol=${pair}`, 'Bybit', 3000),
        fetchBybitPublicJson<{
          result?: { list?: Array<{ fundingRateTimestamp: string; fundingRate: string }> };
        }>(`/v5/market/funding/history?category=linear&symbol=${pair}&limit=24`, 'Bybit', 3500),
        fetchBybitPublicJson<{
          result?: { list?: Array<{ timestamp: string; openInterest: string }> };
        }>(
          `/v5/market/open-interest?category=linear&symbol=${pair}&intervalTime=1h&limit=24`,
          'Bybit',
          3500
        ),
        fetchBybitPublicJson<{
          result?: { list?: Array<{ buyRatio: string; sellRatio: string; timestamp: string }> };
        }>(
          `/v5/market/account-ratio?category=linear&symbol=${pair}&period=1h&limit=24`,
          'Bybit',
          3500
        ),
        fetchBybitPublicJson<{
          result?: { b?: Array<[string, string]>; a?: Array<[string, string]> };
        }>(`/v5/market/orderbook?category=spot&symbol=${pair}&limit=20`, 'Bybit', 3500),
        fetchBybitPublicJson<{
          result?: { b?: Array<[string, string]>; a?: Array<[string, string]> };
        }>(`/v5/market/orderbook?category=linear&symbol=${pair}&limit=20`, 'Bybit', 3500),
        fetchBinancePublicJson<{
          bids?: Array<[string, string]>;
          asks?: Array<[string, string]>;
        }>(`/api/v3/depth?symbol=${pair}&limit=20`, 'Binance', 3500, false),
        fetchBinancePublicJson<{ quoteVolume?: string; lastPrice?: string }>(
          `/api/v3/ticker/24hr?symbol=${pair}`,
          'Binance',
          3500,
          false
        ),
        fetchJsonWithTimeout<Array<{ buySellRatio: string; timestamp?: string | number }>>(
          `https://fapi.binance.com/futures/data/takerlongshortRatio?symbol=${pair}&period=1h&limit=24`,
          'Binance',
          2800,
          false
        ),
        fetchJsonWithTimeout<{ lastFundingRate?: string }>(
          `https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${pair}`,
          'Binance',
          2400,
          false
        ),
        fetchJsonWithTimeout<Array<[number, string, string, string, string]>>(
          `https://fapi.binance.com/fapi/v1/premiumIndexKlines?symbol=${pair}&interval=1h&limit=24`,
          'Binance',
          2800,
          false
        ),
      ]);

  const perpItem = bybitPerpTicker?.result?.list?.[0];
  const perpPrice = perpItem ? Number(perpItem.lastPrice) : null;
  const openInterestUsd = perpItem ? Number(perpItem.openInterestValue) : null;
  const bybitFundingPct = perpItem ? Number((Number(perpItem.fundingRate) * 100).toFixed(5)) : null;
  const binanceFundingPct = binancePremiumIndex?.lastFundingRate
    ? Number((Number(binancePremiumIndex.lastFundingRate) * 100).toFixed(5))
    : null;

  const fundingPool = [bybitFundingPct, binanceFundingPct].filter(
    (v): v is number => v !== null && Number.isFinite(v)
  );
  const crossExchangeFundingMeanPct =
    fundingPool.length > 0
      ? Number((fundingPool.reduce((a, b) => a + b, 0) / fundingPool.length).toFixed(5))
      : null;

  const fundingRatePct = bybitFundingPct ?? binanceFundingPct ?? null;
  const perpVolume24hUsd = perpItem ? Number(perpItem.turnover24h) : null;
  const spotVolume24hUsd = binanceSpotTicker?.quoteVolume ? Number(binanceSpotTicker.quoteVolume) : null;
  const optionsTelemetry: DerivativesAnalysis['optionsTelemetry'] = null;

  const binanceSpotPx = binanceSpotTicker?.lastPrice ? Number(binanceSpotTicker.lastPrice) : 0;
  const bybitSpotPx = bybitSpotTicker?.result?.list?.[0]?.lastPrice
    ? Number(bybitSpotTicker.result.list[0].lastPrice)
    : 0;
  let venueLeadBps: number | null = null;
  let venueLeadExchange: 'Binance' | 'Bybit' | 'Parity' = 'Parity';
  if (binanceSpotPx > 0 && bybitSpotPx > 0) {
    venueLeadBps = Number((((binanceSpotPx - bybitSpotPx) / bybitSpotPx) * 10_000).toFixed(2));
    if (venueLeadBps >= 3) venueLeadExchange = 'Binance';
    else if (venueLeadBps <= -3) venueLeadExchange = 'Bybit';
  }

  const fundingHistory = (bybitFunding?.result?.list ?? [])
    .map((f) => ({
      timestamp: Number(f.fundingRateTimestamp),
      fundingRatePct: Number((Number(f.fundingRate) * 100).toFixed(5)),
    }))
    .reverse();

  const refPrice = perpPrice ?? spotPrice;
  const openInterestHistory = (bybitOI?.result?.list ?? [])
    .map((o) => ({
      timestamp: Number(o.timestamp),
      openInterestUsd: Number(o.openInterest) * refPrice,
    }))
    .reverse();

  const whaleRatioHistory = (bybitAccountRatio?.result?.list ?? [])
    .filter((r) => Number(r.sellRatio) > 0 && Number(r.buyRatio) > 0)
    .map((r) => ({
      timestamp: Number(r.timestamp),
      longShortRatio: Number((Number(r.buyRatio) / Number(r.sellRatio)).toFixed(3)),
    }))
    .sort((a, b) => a.timestamp - b.timestamp);

  const ratioItem = bybitAccountRatio?.result?.list?.[0];
  const longShortRatio =
    ratioItem && Number(ratioItem.sellRatio) > 0
      ? Number((Number(ratioItem.buyRatio) / Number(ratioItem.sellRatio)).toFixed(3))
      : null;

  const takerRatioHistory = Array.isArray(binanceTaker)
    ? binanceTaker
        .map((t) => ({
          timestamp: Number(t.timestamp ?? 0),
          buySellRatio: Number(Number(t.buySellRatio).toFixed(3)),
        }))
        .filter((t) => t.timestamp > 0 && Number.isFinite(t.buySellRatio))
        .sort((a, b) => a.timestamp - b.timestamp)
    : [];

  const basisHistory = Array.isArray(binanceBasisKlines)
    ? binanceBasisKlines
        .map((k) => ({
          timestamp: Number(k[0]),
          basisPct: Number((Number(k[4]) * 100).toFixed(4)),
        }))
        .filter((b) => b.timestamp > 0 && Number.isFinite(b.basisPct) && Math.abs(b.basisPct) <= 5)
        .sort((a, b) => a.timestamp - b.timestamp)
    : [];

  // Order book assembly strictly across Binance Spot -> Bybit Spot -> Bybit Perp
  const rawBids = binanceDepth?.bids?.length
    ? binanceDepth.bids
    : bybitOrderBook?.result?.b?.length
      ? bybitOrderBook.result.b
      : bybitPerpOrderBook?.result?.b ?? [];
  const rawAsks = binanceDepth?.asks?.length
    ? binanceDepth.asks
    : bybitOrderBook?.result?.a?.length
      ? bybitOrderBook.result.a
      : bybitPerpOrderBook?.result?.a ?? [];

  let orderBook: DerivativesAnalysis['orderBook'] = null;
  if (rawBids.length > 0 && rawAsks.length > 0) {
    const topBids = rawBids.slice(0, 12).map(([p, q]) => {
      const price = Number(p);
      const quantity = Number(q);
      return { price, quantity, totalUsd: price * quantity };
    });
    const topAsks = rawAsks.slice(0, 12).map(([p, q]) => {
      const price = Number(p);
      const quantity = Number(q);
      return { price, quantity, totalUsd: price * quantity };
    });
    const bidDepthUsd = topBids.reduce((a, b) => a + b.totalUsd, 0);
    const askDepthUsd = topAsks.reduce((a, b) => a + b.totalUsd, 0);
    const bestBid = topBids[0].price;
    const bestAsk = topAsks[0].price;
    const mid = (bestBid + bestAsk) / 2;
    const bidAskImbalance =
      bidDepthUsd + askDepthUsd > 0 ? (bidDepthUsd - askDepthUsd) / (bidDepthUsd + askDepthUsd) : 0;

    orderBook = {
      bidDepthUsd,
      askDepthUsd,
      bidAskImbalance: Number(bidAskImbalance.toFixed(4)),
      bestBid,
      bestAsk,
      spreadBps: mid > 0 ? Number((((bestAsk - bestBid) / mid) * 10000).toFixed(2)) : 0,
      topBids,
      topAsks,
    };
  }

  let takerBuySellRatio: number | null = null;
  if (takerRatioHistory.length > 0) {
    takerBuySellRatio = takerRatioHistory[takerRatioHistory.length - 1].buySellRatio;
  } else if (Array.isArray(binanceTaker) && binanceTaker[0]) {
    takerBuySellRatio = Number(Number(binanceTaker[0].buySellRatio).toFixed(3));
  } else if (longShortRatio !== null) {
    takerBuySellRatio = longShortRatio;
  }

  const result = {
    exchangeSource: perpItem
      ? binanceDepth?.bids?.length
        ? 'Bybit Linear + Binance'
        : 'Bybit Linear + Spot'
      : binanceDepth?.bids?.length
        ? 'Binance Spot'
        : bybitOrderBook?.result?.b?.length
          ? 'Bybit Spot'
          : 'Spot Only',
    perpPrice,
    openInterestUsd,
    openInterestHistory,
    fundingRatePct,
    crossExchangeFundingMeanPct,
    fundingHistory,
    longShortRatio,
    takerBuySellRatio,
    perpVolume24hUsd,
    spotVolume24hUsd,
    optionsTelemetry,
    orderBook,
    takerRatioHistory,
    basisHistory,
    whaleRatioHistory,
    venueLeadExchange,
    venueLeadBps,
  };

  return setCached(lightweight ? liteCacheKey : fullCacheKey, result, 75_000);
  });
}

export async function fetchGlobalMarketStats(): Promise<{
  totalMarketCapUsd: number;
  totalVolume24hUsd: number;
  btcDominancePct: number;
  ethDominancePct: number;
  fearGreedIndex: GlobalMarketOverview['fearGreedIndex'];
}> {
  const cacheKey = 'global:stats';
  const cached = getCached<{
    totalMarketCapUsd: number;
    totalVolume24hUsd: number;
    btcDominancePct: number;
    ethDominancePct: number;
    fearGreedIndex: GlobalMarketOverview['fearGreedIndex'];
  }>(cacheKey);
  if (cached) return cached;

  // Derived strictly from Binance & Bybit universe volume, dominance, and market breadth (no external aggregators)
  const coins = await discoverCoinsUniverse(300);
  const totalVolume24hUsd = coins.reduce((acc, c) => acc + (c.volume24h ?? 0), 0);
  const totalMarketCapUsd = totalVolume24hUsd;

  const btcVol = coins.find((c) => c.symbol === 'BTC')?.volume24h ?? 0;
  const ethVol = coins.find((c) => c.symbol === 'ETH')?.volume24h ?? 0;
  const btcDominancePct = totalVolume24hUsd > 0 ? Number(((btcVol / totalVolume24hUsd) * 100).toFixed(2)) : 0;
  const ethDominancePct = totalVolume24hUsd > 0 ? Number(((ethVol / totalVolume24hUsd) * 100).toFixed(2)) : 0;

  let fearGreedIndex: GlobalMarketOverview['fearGreedIndex'] = null;
  if (coins.length > 0) {
    const advancing = coins.filter((c) => c.change24hPct > 0).length;
    const breadthRatio = advancing / coins.length;
    const btcChg = coins.find((c) => c.symbol === 'BTC')?.change24hPct ?? 0;
    const rawScore = 50 + (breadthRatio - 0.5) * 65 + Math.max(-20, Math.min(20, btcChg * 3.5));
    const score = Math.round(Math.max(5, Math.min(95, rawScore)));
    const classification =
      score >= 72
        ? 'Extreme Greed'
        : score >= 56
          ? 'Greed'
          : score >= 44
            ? 'Neutral'
            : score >= 28
              ? 'Fear'
              : 'Extreme Fear';
    fearGreedIndex = {
      value: score,
      classification,
      timestamp: Date.now(),
    };
  }

  const out = {
    totalMarketCapUsd,
    totalVolume24hUsd,
    btcDominancePct,
    ethDominancePct,
    fearGreedIndex,
  };

  return setCached(cacheKey, out, 120_000);
}

export function getProviderHealthSnapshot() {
  return { ...providerStatus };
}

interface RawBinanceAlphaToken {
  tokenId?: string;
  chainId?: string;
  chainName?: string;
  contractAddress?: string;
  name?: string;
  symbol?: string;
  iconUrl?: string;
  price?: string | number;
  percentChange24h?: string | number;
  volume24h?: string | number;
  marketCap?: string | number;
  fdv?: string | number;
  liquidity?: string | number;
  holders?: string | number;
  priceHigh24h?: string | number;
  priceLow24h?: string | number;
  count24h?: string | number;
  score?: string | number;
  hotTag?: boolean;
  listingCex?: boolean;
  bnExclusiveState?: boolean;
  onlineAirdrop?: boolean;
  onlineTge?: boolean;
  listingTime?: number;
  alphaId?: string;
  offline?: boolean;
  offsell?: boolean;
  fullyDelisted?: boolean;
}

interface RawBybitSpotInstrument {
  symbol: string;
  baseCoin: string;
  quoteCoin: string;
  innovation?: string;
  stTag?: string;
  status?: string;
}

interface RawBybitSpotTicker {
  symbol: string;
  lastPrice: string;
  bid1Price?: string;
  ask1Price?: string;
  price24hPcnt: string;
  turnover24h: string;
  highPrice24h?: string;
  lowPrice24h?: string;
}

interface RawBybitAnnouncementItem {
  title?: string;
  url?: string;
  publishTime?: number;
  dateTimestamp?: number;
}

const MAJOR_ESTABLISHED_COINS = new Set([
  'BTC', 'ETH', 'BNB', 'SOL', 'XRP', 'ADA', 'DOGE', 'AVAX', 'DOT', 'TRX', 'LINK', 'LTC', 'BCH',
  'UNI', 'ATOM', 'XLM', 'ETC', 'FIL', 'ICP', 'NEAR', 'APT', 'ARB', 'OP', 'TON', 'SUI', 'SHIB',
]);

export function parseBinanceAlphaTokens(rawList: RawBinanceAlphaToken[], limit = 180): AlphaTokenRecord[] {
  const out: AlphaTokenRecord[] = [];
  for (const item of rawList) {
    if (!item || item.offline || item.offsell || item.fullyDelisted) continue;
    const symbol = String(item.symbol || '').trim().toUpperCase();
    const price = Number(item.price || 0);
    if (!symbol || !Number.isFinite(price) || price <= 0) continue;

    const vol = Number(item.volume24h || 0);
    const chg = Number(item.percentChange24h || 0);
    const mcap = Number(item.marketCap || 0);
    const fdv = Number(item.fdv || 0);
    const liq = Number(item.liquidity || 0);
    const holders = Number(item.holders || 0);
    const high24 = Number(item.priceHigh24h || 0);
    const low24 = Number(item.priceLow24h || 0);
    const tx24 = Number(item.count24h || 0);
    const score = item.score != null ? Number(item.score) : null;
    const alphaId = String(item.alphaId || item.tokenId || symbol);

    out.push({
      id: `ba-${alphaId}-${symbol}`,
      venue: 'Binance Alpha',
      alphaId,
      symbol,
      name: String(item.name || symbol).trim(),
      chainName: String(item.chainName || 'Multi-Chain').trim(),
      contractAddress: item.contractAddress ? String(item.contractAddress).trim() : null,
      iconUrl: item.iconUrl ? String(item.iconUrl) : null,
      price,
      change24hPct: Number.isFinite(chg) ? Number(chg.toFixed(2)) : 0,
      volume24hUsd: Number.isFinite(vol) ? vol : 0,
      marketCapUsd: Number.isFinite(mcap) && mcap > 0 ? mcap : null,
      fdvUsd: Number.isFinite(fdv) && fdv > 0 ? fdv : null,
      liquidityUsd: Number.isFinite(liq) && liq > 0 ? liq : null,
      holders: Number.isFinite(holders) && holders > 0 ? holders : null,
      high24h: Number.isFinite(high24) && high24 > 0 ? high24 : null,
      low24h: Number.isFinite(low24) && low24 > 0 ? low24 : null,
      txCount24h: Number.isFinite(tx24) && tx24 > 0 ? tx24 : null,
      score: score !== null && Number.isFinite(score) ? score : null,
      hotTag: Boolean(item.hotTag),
      listingCex: Boolean(item.listingCex),
      bnExclusive: Boolean(item.bnExclusiveState),
      onlineAirdrop: Boolean(item.onlineAirdrop),
      onlineTge: Boolean(item.onlineTge),
      innovationTag: false,
      stTag: false,
      listingTime: typeof item.listingTime === 'number' && Number.isFinite(item.listingTime) ? item.listingTime : null,
      pairSymbol: `${alphaId}USDT`,
      annUrl: null,
    });
  }

  return out
    .sort((a, b) => b.volume24hUsd - a.volume24hUsd)
    .slice(0, limit);
}

export function buildBybitAlphaTokens(params: {
  instruments: RawBybitSpotInstrument[];
  tickers: RawBybitSpotTicker[];
  announcements: RawBybitAnnouncementItem[];
  limit?: number;
}): AlphaTokenRecord[] {
  const tickerBySymbol = new Map<string, RawBybitSpotTicker>();
  for (const t of params.tickers) {
    if (t?.symbol) tickerBySymbol.set(t.symbol.toUpperCase(), t);
  }

  const annByCoin = new Map<string, { url: string | null; listingTime: number | null }>();
  for (const ann of params.announcements) {
    const title = String(ann.title || '');
    const tokens = title.toUpperCase().match(/\b([A-Z0-9]{2,12})(?:USDT)?\b/g) || [];
    const listingTime = Number(ann.publishTime || ann.dateTimestamp || 0) || null;
    for (const rawTok of tokens) {
      const coin = rawTok.endsWith('USDT') && rawTok.length > 4 ? rawTok.slice(0, -4) : rawTok;
      if (['NEW', 'LISTING', 'BYBIT', 'SPOT', 'PERPETUAL', 'CONTRACT', 'WITH', 'UP', 'TO', 'ON', 'THE', 'AND', 'FOR', 'IN', 'OF', 'UTC', 'AM', 'PM', 'DEC', 'NOV', 'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'TRADFI', 'USDT', 'LEVERAGE', 'OPEN', 'IS', 'NOW', 'HAS', 'LISTED'].includes(coin)) {
        continue;
      }
      if (!annByCoin.has(coin)) {
        annByCoin.set(coin, { url: ann.url || null, listingTime });
      }
    }
  }

  const candidates: Array<AlphaTokenRecord & { priority: number }> = [];
  for (const inst of params.instruments) {
    if (!inst || inst.status !== 'Trading' || inst.quoteCoin !== 'USDT') continue;
    const base = String(inst.baseCoin || '').trim().toUpperCase();
    if (!base || STABLE_BASES.has(base)) continue;

    const tick = tickerBySymbol.get(inst.symbol.toUpperCase());
    if (!tick) continue;
    const lastP = Number(tick.lastPrice || 0);
    const bid1 = Number(tick.bid1Price || 0);
    const ask1 = Number(tick.ask1Price || 0);
    // Prefer live orderbook midpoint on Innovation pairs up to 4.5% symmetric mid-spread; blend lastPrice only when inside the spread and <= 1.5%
    const midCandidate = bid1 > 0 && ask1 >= bid1 ? (bid1 + ask1) / 2 : 0;
    const spreadRatio = midCandidate > 0 ? (ask1 - bid1) / midCandidate : Infinity;
    const hasBookMid = midCandidate > 0 && spreadRatio <= 0.045;
    const midP = hasBookMid ? midCandidate : lastP;
    const lastInsideSpread = lastP >= bid1 * 0.997 && lastP <= ask1 * 1.003;
    const price = hasBookMid
      ? spreadRatio <= 0.015 && lastInsideSpread && lastP > 0
        ? midP * 0.72 + lastP * 0.28
        : midP
      : lastP;
    if (!Number.isFinite(price) || price <= 0) continue;

    const innovationTag = inst.innovation === '1';
    const stTag = inst.stTag === '1';
    const annMatch = annByCoin.get(base) || null;
    const isMajor = MAJOR_ESTABLISHED_COINS.has(base);

    // Include Bybit Innovation zone, ST/early-stage pairs, or announcement new listings
    if (!innovationTag && !stTag && !annMatch) continue;

    const volume24hUsd = Number(tick.turnover24h || 0);
    const change24hPct = Number((Number(tick.price24hPcnt || 0) * 100).toFixed(2));
    const high24 = Number(tick.highPrice24h || 0);
    const low24 = Number(tick.lowPrice24h || 0);

    const priority = (innovationTag ? 4 : 0) + (annMatch ? 3 : 0) + (stTag ? 2 : 0) + (!isMajor ? 1 : 0);
    const chainLabel = innovationTag
      ? 'Bybit Innovation'
      : annMatch
      ? 'Bybit New Listing'
      : 'Bybit Pioneer';

    candidates.push({
      id: `bb-${inst.symbol.toUpperCase()}`,
      venue: 'Bybit Alpha',
      alphaId: inst.symbol.toUpperCase(),
      symbol: base,
      name: KNOWN_ASSET_NAMES[base] ?? base,
      chainName: chainLabel,
      contractAddress: null,
      iconUrl: null,
      price,
      change24hPct: Number.isFinite(change24hPct) ? change24hPct : 0,
      volume24hUsd: Number.isFinite(volume24hUsd) ? volume24hUsd : 0,
      marketCapUsd: null,
      fdvUsd: null,
      liquidityUsd: null,
      holders: null,
      high24h: Number.isFinite(high24) && high24 > 0 ? high24 : null,
      low24h: Number.isFinite(low24) && low24 > 0 ? low24 : null,
      txCount24h: null,
      score: null,
      hotTag: Boolean(annMatch || Math.abs(change24hPct) >= 8),
      listingCex: true,
      bnExclusive: false,
      onlineAirdrop: false,
      onlineTge: Boolean(annMatch),
      innovationTag,
      stTag,
      listingTime: annMatch?.listingTime ?? null,
      pairSymbol: inst.symbol.toUpperCase(),
      annUrl: annMatch?.url ?? null,
      verifiedPrice: price,
      priceConfidenceGrade: hasBookMid ? 'Verified Live' : null,
      priceSourceTag: hasBookMid ? 'Bybit Spot Book' : 'Bybit Spot Last',
      priority,
    });
  }

  return candidates
    .sort((a, b) => b.priority - a.priority || b.volume24hUsd - a.volume24hUsd)
    .slice(0, params.limit ?? 120)
    .map(({ priority: _p, ...rest }) => rest);
}

export async function fetchBybitPublicJson<T>(
  pathAndQuery: string,
  providerLabel = 'Bybit',
  timeoutMs = 9000,
  trackHealthOnError = false
): Promise<T | null> {
  const cleanPath = pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`;
  const bybitHosts = ['https://api.bybit.com', 'https://api.bybit.tr', 'https://api.bytick.com'];
  const primaryIdx = preferredBybitHostIdx < bybitHosts.length ? preferredBybitHostIdx : 0;

  if (!isHostCooledDown(bybitHosts[primaryIdx])) {
    const primary = await fetchJsonWithTimeout<T>(
      `${bybitHosts[primaryIdx]}${cleanPath}`,
      providerLabel,
      timeoutMs,
      false
    );
    if (primary !== null) {
      clearHostCooldown(bybitHosts[primaryIdx]);
      bybitHostProven = true;
      return primary;
    }
    markHostCooldown(bybitHosts[primaryIdx], 25_000);
  }

  const ordered = bybitHosts
    .map((_, idx) => idx)
    .filter((idx) => idx !== primaryIdx);

  for (let i = 0; i < ordered.length; i += 1) {
    const idx = ordered[i];
    const res = await fetchJsonWithTimeout<T>(
      `${bybitHosts[idx]}${cleanPath}`,
      providerLabel,
      timeoutMs,
      trackHealthOnError && i === ordered.length - 1
    );
    if (res !== null) {
      clearHostCooldown(bybitHosts[idx]);
      preferredBybitHostIdx = idx;
      bybitHostProven = true;
      return res;
    }
    markHostCooldown(bybitHosts[idx], 25_000);
  }
  return null;
}

export function dexChainMatchesTokenChain(dexChainId: string | undefined, tokenChainName: string): boolean {
  const dc = String(dexChainId || '').trim().toLowerCase();
  const tc = String(tokenChainName || '').trim().toLowerCase();
  if (!dc || !tc || tc === 'multi-chain') return true;
  if (tc === 'bsc' || tc.includes('bnb')) return dc === 'bsc';
  if (tc.includes('solana') || tc === 'sol') return dc === 'solana';
  if (tc.includes('ethereum') || tc === 'eth') return dc === 'ethereum';
  if (tc.includes('arbitrum')) return dc === 'arbitrum';
  if (tc.includes('polygon') || tc === 'matic') return dc === 'polygon';
  if (tc.includes('optimism')) return dc === 'optimism';
  if (tc.includes('avalanche') || tc === 'avax') return dc === 'avalanche';
  return dc.includes(tc) || tc.includes(dc);
}

async function fetchJupiterSolanaPrices(mints: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const clean = Array.from(new Set(mints.map((m) => m.trim()).filter(Boolean))).slice(0, 100);
  if (clean.length === 0) return out;
  try {
    const res = await fetchJsonWithTimeout<{
      data?: Record<string, { price?: string | number } | undefined>;
    }>(
      `https://api.jup.ag/price/v2?ids=${clean.map(encodeURIComponent).join(',')}`,
      'Jupiter V2 Price',
      3800,
      false
    );
    const data = res?.data;
    if (data && typeof data === 'object') {
      for (const mint of clean) {
        const raw = Number(data[mint]?.price || 0);
        if (Number.isFinite(raw) && raw > 0) {
          out.set(mint, raw);
        }
      }
    }
  } catch {
    // Jupiter optional enrichment
  }
  return out;
}

async function enrichAlphaTokensWithDexBatch(tokens: AlphaTokenRecord[]): Promise<void> {
  const withAddr = tokens.filter((t) => Boolean(t.contractAddress));
  if (withAddr.length === 0) return;

  const uniqueAddrs = Array.from(
    new Set(withAddr.map((t) => String(t.contractAddress).trim()))
  ).slice(0, 180);

  const chunks: string[][] = [];
  for (let i = 0; i < uniqueAddrs.length; i += 30) {
    chunks.push(uniqueAddrs.slice(i, i + 30));
  }

  const solanaMints = Array.from(
    new Set(
      withAddr
        .filter((t) => dexChainMatchesTokenChain('solana', t.chainName) && t.contractAddress)
        .map((t) => String(t.contractAddress).trim())
    )
  ).slice(0, 100);

  interface DexPairItem {
    chainId?: string;
    baseToken?: { address?: string };
    priceUsd?: string;
    liquidity?: { usd?: number };
    priceChange?: { h24?: number };
    txns?: {
      m5?: { buys?: number; sells?: number };
      h1?: { buys?: number; sells?: number };
      h6?: { buys?: number; sells?: number };
      h24?: { buys?: number; sells?: number };
    };
    volume?: {
      m5?: number;
      h1?: number;
      h6?: number;
      h24?: number;
    };
  }

  const [pairResponses, jupiterPrices] = await Promise.all([
    Promise.all(
      chunks.map((chunk) =>
        fetchJsonWithTimeout<{ pairs?: DexPairItem[] }>(
          `https://api.dexscreener.com/latest/dex/tokens/${chunk.map(encodeURIComponent).join(',')}`,
          'DexScreener Batch',
          4500,
          false
        ).catch(() => null)
      )
    ),
    fetchJupiterSolanaPrices(solanaMints).catch(() => new Map<string, number>()),
  ]);

  const poolsByAddr = new Map<string, DexPairItem[]>();
  for (const res of pairResponses) {
    for (const p of res?.pairs ?? []) {
      const addrKey = String(p.baseToken?.address || '').trim().toLowerCase();
      if (!addrKey) continue;
      const arr = poolsByAddr.get(addrKey) ?? [];
      arr.push(p);
      poolsByAddr.set(addrKey, arr);
    }
  }

  for (const t of withAddr) {
    const rawAddr = String(t.contractAddress || '').trim();
    const candidatePools = poolsByAddr.get(rawAddr.toLowerCase()) ?? [];
    const jupPx = jupiterPrices.get(rawAddr) ?? null;

    const filteredByScale = candidatePools
      .filter((p) => {
        const px = Number(p.priceUsd || 0);
        const liq = Number(p.liquidity?.usd || 0);
        if (!Number.isFinite(px) || px <= 0 || liq < 12_000) return false;
        if (!dexChainMatchesTokenChain(p.chainId, t.chainName)) return false;
        if (t.price > 0) {
          const ratio = px / t.price;
          if ((ratio < 0.22 || ratio > 4.5) && liq < 350_000) return false;
        }
        return true;
      })
      .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));

    const topPoolPx = filteredByScale.length > 0 ? Number(filteredByScale[0].priceUsd || 0) : 0;
    const matched = filteredByScale
      .filter((p) => {
        const px = Number(p.priceUsd || 0);
        if (topPoolPx <= 0 || px <= 0) return false;
        const poolRatio = px / topPoolPx;
        return poolRatio >= 0.72 && poolRatio <= 1.38;
      })
      .slice(0, 3);

    let consensusPx: number | null = null;
    let totalLiq = 0;
    let sourceTag: string | null = null;
    let grade: AlphaTokenRecord['priceConfidenceGrade'] = null;

    if (matched.length > 0) {
      totalLiq = matched.reduce((acc, p) => acc + (p.liquidity?.usd ?? 0), 0);
      const dexPx =
        totalLiq > 0
          ? matched.reduce((acc, p) => acc + Number(p.priceUsd) * (p.liquidity?.usd ?? 0), 0) / totalLiq
          : Number(matched[0].priceUsd);
      if (jupPx && jupPx > 0) {
        const jupRatio = jupPx / dexPx;
        if (jupRatio >= 0.9 && jupRatio <= 1.1) {
          consensusPx = dexPx * 0.58 + jupPx * 0.42;
          sourceTag = `DexScreener (${matched.length}) + Jupiter`;
          grade = 'High Precision';
        } else {
          consensusPx = dexPx;
          sourceTag = `DexScreener (${matched.length})`;
          grade = 'DEX Consensus';
        }
      } else {
        consensusPx = dexPx;
        sourceTag = `DexScreener (${matched.length})`;
        grade = 'DEX Consensus';
      }

      // Cross-Chain Smart-Money DEX Flow Imbalance (1H buy vs sell pressure + turnover acceleration)
      let buys1h = 0;
      let sells1h = 0;
      let vol1h = 0;
      let vol24h = 0;
      for (const p of matched) {
        const b1 = Number(p.txns?.h1?.buys ?? 0);
        const s1 = Number(p.txns?.h1?.sells ?? 0);
        if (Number.isFinite(b1) && b1 >= 0) buys1h += b1;
        if (Number.isFinite(s1) && s1 >= 0) sells1h += s1;
        const v1 = Number(p.volume?.h1 ?? 0);
        const v24 = Number(p.volume?.h24 ?? 0);
        if (Number.isFinite(v1) && v1 > 0) vol1h += v1;
        if (Number.isFinite(v24) && v24 > 0) vol24h += v24;
      }
      if (buys1h + sells1h === 0) {
        for (const p of matched) {
          const bm = Number(p.txns?.m5?.buys ?? 0);
          const sm = Number(p.txns?.m5?.sells ?? 0);
          if (Number.isFinite(bm) && bm >= 0) buys1h += bm;
          if (Number.isFinite(sm) && sm >= 0) sells1h += sm;
        }
      }
      const totalTx1h = Math.round(buys1h + sells1h);
      if (totalTx1h > 0) {
        t.dexTxCount1h = totalTx1h;
        t.dexBuySellRatio1h = Number((buys1h / Math.max(1, sells1h)).toFixed(2));
        t.dexNetBuyShare1hPct = Number(((buys1h / totalTx1h) * 100).toFixed(1));
      }
      if (vol1h > 0 && vol24h > 0) {
        t.dexFlowAcceleration = Number(((vol1h * 24) / vol24h).toFixed(2));
      }
    } else if (jupPx && jupPx > 0 && (t.price <= 0 || (jupPx / t.price >= 0.25 && jupPx / t.price <= 4.0))) {
      consensusPx = jupPx;
      sourceTag = 'Jupiter V2';
      grade = 'DEX Consensus';
    }

    if (consensusPx && Number.isFinite(consensusPx) && consensusPx > 0) {
      const prevPrice = t.price;
      t.price = consensusPx;
      t.verifiedPrice = consensusPx;
      t.priceConfidenceGrade = grade;
      t.priceSourceTag = sourceTag;
      if (t.high24h !== null && consensusPx > t.high24h) {
        t.high24h = consensusPx;
      }
      if (t.low24h !== null && consensusPx < t.low24h) {
        t.low24h = consensusPx;
      }
      const dexChg = matched[0]?.priceChange?.h24;
      if (
        prevPrice > 0 &&
        Math.abs(consensusPx - prevPrice) / prevPrice >= 0.08 &&
        typeof dexChg === 'number' &&
        Number.isFinite(dexChg)
      ) {
        t.change24hPct = Number(dexChg.toFixed(2));
      }
      if (totalLiq > (t.liquidityUsd ?? 0)) {
        t.liquidityUsd = Math.round(totalLiq);
      }
    }
  }
}

let lastGoodBinanceAlphaTokens: AlphaTokenRecord[] = [];
let lastGoodBybitAlphaTokens: AlphaTokenRecord[] = [];

export async function fetchAlphaMarketOverview(force = false): Promise<AlphaMarketOverview> {
  const cacheKey = 'alpha:universe:v1';
  if (!force) {
    const cached = getCached<AlphaMarketOverview>(cacheKey);
    if (cached && (cached.binanceAlphaCount > 0 || cached.bybitAlphaCount > 0)) return cached;
  }

  const baStart = Date.now();
  const bbStart = Date.now();

  const [baRes, bbInstRes, bbTickRes, bbAnnRes] = await Promise.all([
    fetchJsonWithTimeout<{ code?: string; data?: RawBinanceAlphaToken[] }>(
      'https://www.binance.com/bapi/defi/v1/public/wallet-direct/buw/wallet/cex/alpha/all/token/list',
      'Binance Alpha',
      9500,
      false
    ),
    fetchBybitPublicJson<{
      retCode?: number;
      result?: { list?: RawBybitSpotInstrument[]; nextPageCursor?: string };
    }>('/v5/market/instruments-info?category=spot&limit=1000', 'Bybit Alpha', 6500),
    fetchBybitPublicJson<{ retCode?: number; result?: { list?: RawBybitSpotTicker[] } }>(
      '/v5/market/tickers?category=spot',
      'Bybit Alpha',
      6500
    ),
    fetchBybitPublicJson<{ retCode?: number; result?: { list?: RawBybitAnnouncementItem[] } }>(
      '/v5/announcements/index?locale=en-US&type=new_crypto&limit=30',
      'Bybit Alpha',
      5500
    ),
  ]);

  const bybitInstruments: RawBybitSpotInstrument[] = Array.isArray(bbInstRes?.result?.list)
    ? [...bbInstRes.result.list]
    : [];

  const baLatencyMs = Date.now() - baStart;
  const bbLatencyMs = Date.now() - bbStart;

  const parsedBaTokens = Array.isArray(baRes?.data) ? parseBinanceAlphaTokens(baRes.data, 180) : [];
  if (parsedBaTokens.length > 0) {
    await enrichAlphaTokensWithDexBatch(parsedBaTokens).catch(() => {});
    lastGoodBinanceAlphaTokens = parsedBaTokens;
  }
  const baTokens = parsedBaTokens.length > 0 ? parsedBaTokens : lastGoodBinanceAlphaTokens;

  const parsedBbTokens =
    bybitInstruments.length > 0 && Array.isArray(bbTickRes?.result?.list)
      ? buildBybitAlphaTokens({
          instruments: bybitInstruments,
          tickers: bbTickRes.result.list,
          announcements: Array.isArray(bbAnnRes?.result?.list) ? bbAnnRes.result.list : [],
          limit: 120,
        })
      : [];
  if (parsedBbTokens.length > 0) {
    lastGoodBybitAlphaTokens = parsedBbTokens;
  }
  const bbTokens = parsedBbTokens.length > 0 ? parsedBbTokens : lastGoodBybitAlphaTokens;

  const tokens = [...baTokens, ...bbTokens].sort((a, b) => b.volume24hUsd - a.volume24hUsd);

  if (tokens.length === 0) {
    const stale = getStaleCached<AlphaMarketOverview>(cacheKey, 20 * 60_000);
    if (stale && stale.tokens.length > 0) {
      return stale;
    }
  }

  const chainMap = new Map<string, number>();
  for (const t of tokens) {
    chainMap.set(t.chainName, (chainMap.get(t.chainName) || 0) + 1);
  }
  const chainBreakdown = Array.from(chainMap.entries())
    .map(([chain, count]) => ({ chain, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const result: AlphaMarketOverview = {
    lastUpdated: Date.now(),
    totalCount: tokens.length,
    binanceAlphaCount: baTokens.length,
    bybitAlphaCount: bbTokens.length,
    chainBreakdown,
    tokens,
    sources: {
      binanceAlpha: { ok: baTokens.length > 0, count: baTokens.length, latencyMs: baLatencyMs },
      bybitAlpha: { ok: bbTokens.length > 0, count: bbTokens.length, latencyMs: bbLatencyMs },
    },
  };

  if (result.tokens.length > 0) {
    // Cache shorter if one venue transiently missed so it recovers promptly
    const ttl = parsedBaTokens.length > 0 && parsedBbTokens.length > 0 ? 30_000 : 10_000;
    return setCached(cacheKey, result, ttl);
  }
  return result;
}

export interface RawBybitSpotArbTicker extends RawBybitSpotTicker {
  bid1Price?: string;
  ask1Price?: string;
}


function mapChainToGeckoTerminalNetwork(chainName: string): string | null {
  const c = String(chainName || '').trim().toLowerCase();
  if (c === 'base') return 'base';
  if (c === 'bsc' || c === 'bnb' || c.includes('bnb')) return 'bsc';
  if (c === 'solana' || c === 'sol') return 'solana';
  if (c === 'ethereum' || c === 'eth') return 'eth';
  if (c === 'arbitrum' || c === 'arbitrum one') return 'arbitrum';
  if (c === 'polygon' || c === 'matic') return 'polygon_pos';
  if (c === 'optimism') return 'optimism';
  if (c === 'avalanche' || c === 'avax') return 'avax';
  if (c === 'sui') return 'sui-network';
  if (c === 'sonic') return 'sonic';
  return null;
}

async function fetchGeckoTerminalPoolKlines(params: {
  chainName?: string;
  contractAddress?: string | null;
  interval: string;
  limit: number;
  referencePrice?: number | null;
}): Promise<AlphaKlineBar[]> {
  const network = mapChainToGeckoTerminalNetwork(params.chainName || '');
  const addr = String(params.contractAddress || '').trim();
  if (!network || !addr) return [];

  try {
    const poolsRes = await fetchJsonWithTimeout<{
      data?: Array<{
        id?: string;
        attributes?: {
          address?: string;
          reserve_in_usd?: string;
          base_token_price_usd?: string;
        };
      }>;
    }>(
      `https://api.geckoterminal.com/api/v2/networks/${network}/tokens/${encodeURIComponent(addr)}/pools?page=1`,
      'GeckoTerminal Pools',
      4500,
      false
    );
    const refPx =
      params.referencePrice && Number.isFinite(params.referencePrice) && params.referencePrice > 0
        ? params.referencePrice
        : null;
    const sortedPools = [...(poolsRes?.data ?? [])]
      .filter((p) => Boolean(p?.attributes?.address))
      .sort(
        (a, b) =>
          Number(b.attributes?.reserve_in_usd || 0) - Number(a.attributes?.reserve_in_usd || 0)
      );
    const liquidPools = sortedPools.filter((p) => Number(p.attributes?.reserve_in_usd || 0) >= 8_000);
    const poolPool = liquidPools.length > 0 ? liquidPools : sortedPools;
    const matchedPool =
      (refPx
        ? poolPool.find((p) => {
            const bpx = Number(p.attributes?.base_token_price_usd || 0);
            if (!Number.isFinite(bpx) || bpx <= 0) return true;
            const r = bpx / refPx;
            return r >= 0.2 && r <= 5.0;
          })
        : undefined) ?? poolPool[0];

    const poolAddr = matchedPool?.attributes?.address;
    if (!poolAddr) return [];

    const tfMap: Record<string, { tf: string; agg: number }> = {
      '15m': { tf: 'minute', agg: 15 },
      '1h': { tf: 'hour', agg: 1 },
      '4h': { tf: 'hour', agg: 4 },
      '1d': { tf: 'day', agg: 1 },
    };
    const spec = tfMap[params.interval] ?? { tf: 'hour', agg: 1 };
    const ohlcvRes = await fetchJsonWithTimeout<{
      data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } };
    }>(
      `https://api.geckoterminal.com/api/v2/networks/${network}/pools/${encodeURIComponent(poolAddr)}/ohlcv/${spec.tf}?aggregate=${spec.agg}&limit=${Math.min(300, params.limit)}`,
      'GeckoTerminal OHLCV',
      5000,
      false
    );
    const list = ohlcvRes?.data?.attributes?.ohlcv_list;
    if (!Array.isArray(list)) return [];
    return list
      .map((row) => ({
        time: Number(row[0]) * 1000,
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5]),
      }))
      .filter((b) => Number.isFinite(b.time) && b.close > 0)
      .sort((a, b) => a.time - b.time);
  } catch {
    return [];
  }
}

export async function fetchAlphaLiveKlines(params: {
  venue: string;
  pairSymbol: string;
  symbol: string;
  interval?: string;
  limit?: number;
  contractAddress?: string | null;
  chainName?: string;
  referencePrice?: number | null;
  force?: boolean;
}): Promise<AlphaKlineBar[]> {
  const safeInterval = ['15m', '1h', '4h', '1d'].includes(String(params.interval || ''))
    ? String(params.interval)
    : '1h';
  const safeLimit = Math.min(300, Math.max(12, Number(params.limit) || 48));
  const cleanPair = String(params.pairSymbol || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '');
  const cleanSym = String(params.symbol || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  const cacheKey = `alpha:klines:${params.venue}:${cleanPair}:${safeInterval}:${safeLimit}`;
  if (!params.force) {
    const cached = getCached<AlphaKlineBar[]>(cacheKey);
    if (cached) return cached;
  }

  let bars: AlphaKlineBar[] = [];

  if (params.venue === 'Binance Alpha' && cleanPair) {
    const parseBnAlphaBars = (rawData: unknown): AlphaKlineBar[] => {
      if (!Array.isArray(rawData)) return [];
      return rawData
        .map((row) => ({
          time: Number(row[0]),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5]),
        }))
        .filter((b) => Number.isFinite(b.time) && b.close > 0)
        .sort((a, b) => a.time - b.time);
    };

    const resUsdt = await fetchJsonWithTimeout<{ code?: string; data?: Array<[string, string, string, string, string, string]> }>(
      `https://www.binance.com/bapi/defi/v1/public/alpha-trade/klines?symbol=${encodeURIComponent(cleanPair)}&interval=${safeInterval}&limit=${safeLimit}`,
      'Binance Alpha Klines',
      5500,
      false
    );
    bars = parseBnAlphaBars(resUsdt?.data);

    // Many Binance Alpha Base/Solana tokens quote against USDC (ALPHA_xxxUSDC) rather than USDT
    if (bars.length < 20 && cleanPair.endsWith('USDT')) {
      const usdcPair = `${cleanPair.slice(0, -4)}USDC`;
      const resUsdc = await fetchJsonWithTimeout<{ code?: string; data?: Array<[string, string, string, string, string, string]> }>(
        `https://www.binance.com/bapi/defi/v1/public/alpha-trade/klines?symbol=${encodeURIComponent(usdcPair)}&interval=${safeInterval}&limit=${safeLimit}`,
        'Binance Alpha USDC Klines',
        5500,
        false
      );
      const usdcBars = parseBnAlphaBars(resUsdc?.data);
      const usdtLatest = bars[bars.length - 1]?.time ?? 0;
      const usdcLatest = usdcBars[usdcBars.length - 1]?.time ?? 0;
      if (usdcBars.length > bars.length || (usdcBars.length > 0 && usdcLatest > usdtLatest)) {
        bars = usdcBars;
      }
    }

    // Fallback to on-chain DEX pool OHLCV via GeckoTerminal when Alpha CEX trade feed is missing, sparse (<24 bars), or stale (>6h old)
    const newestBarMs = bars.length > 0 ? bars[bars.length - 1].time : 0;
    const isStaleHistory = bars.length > 0 && Date.now() - newestBarMs > 6 * 3_600_000;
    if ((bars.length < 24 || isStaleHistory) && params.contractAddress) {
      const dexBars = await fetchGeckoTerminalPoolKlines({
        chainName: params.chainName,
        contractAddress: params.contractAddress,
        interval: safeInterval,
        limit: safeLimit,
        referencePrice: params.referencePrice,
      });
      if (dexBars.length >= bars.length || (dexBars.length > 0 && isStaleHistory)) {
        bars = dexBars;
      }
    }
  } else if (params.venue === 'Bybit Alpha' || params.venue === 'Bybit Spot') {
    const bybitInt =
      safeInterval === '15m' ? '15' : safeInterval === '4h' ? '240' : safeInterval === '1d' ? 'D' : '60';
    const targetPair = cleanPair || `${cleanSym}USDT`;
    const res = await fetchBybitPublicJson<{
      retCode?: number;
      result?: { list?: Array<[string, string, string, string, string, string]> };
    }>(
      `/v5/market/kline?category=spot&symbol=${encodeURIComponent(targetPair)}&interval=${bybitInt}&limit=${safeLimit}`,
      'Bybit Spot Klines',
      6000
    );
    if (Array.isArray(res?.result?.list)) {
      bars = res.result.list
        .map((row) => ({
          time: Number(row[0]),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5]),
        }))
        .filter((b) => Number.isFinite(b.time) && b.close > 0)
        .sort((a, b) => a.time - b.time);
    }
    if (bars.length < 24 && params.contractAddress) {
      const dexBars = await fetchGeckoTerminalPoolKlines({
        chainName: params.chainName,
        contractAddress: params.contractAddress,
        interval: safeInterval,
        limit: safeLimit,
        referencePrice: params.referencePrice,
      });
      if (dexBars.length > bars.length) {
        bars = dexBars;
      }
    }
  } else {
    const targetPair = cleanPair || `${cleanSym}USDT`;
    const res = await fetchBinancePublicJson<Array<[number, string, string, string, string, string]>>(
      `/api/v3/klines?symbol=${encodeURIComponent(targetPair)}&interval=${safeInterval}&limit=${safeLimit}`,
      'Binance Spot Klines',
      6000,
      false
    );
    if (Array.isArray(res)) {
      bars = res
        .map((row) => ({
          time: Number(row[0]),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5]),
        }))
        .filter((b) => Number.isFinite(b.time) && b.close > 0)
        .sort((a, b) => a.time - b.time);
    }
  }

  if (bars.length > 0) {
    return setCached(cacheKey, bars, 20_000);
  }
  return bars;
}

async function fetchGeckoTerminalTokenSpot(params: {
  chainName?: string;
  contractAddress?: string | null;
  referencePrice?: number | null;
}): Promise<{ price: number; liquidityUsd: number } | null> {
  const network = mapChainToGeckoTerminalNetwork(params.chainName || '');
  const addr = String(params.contractAddress || '').trim();
  if (!network || !addr) return null;
  try {
    const res = await fetchJsonWithTimeout<{
      data?: Array<{
        attributes?: {
          base_token_price_usd?: string;
          reserve_in_usd?: string;
        };
      }>;
    }>(
      `https://api.geckoterminal.com/api/v2/networks/${network}/tokens/${encodeURIComponent(addr)}/pools?page=1`,
      'GeckoTerminal Spot',
      3500,
      false
    );
    const refPx =
      params.referencePrice && Number.isFinite(params.referencePrice) && params.referencePrice > 0
        ? params.referencePrice
        : null;
    const sorted = [...(res?.data ?? [])]
      .map((item) => ({
        px: Number(item.attributes?.base_token_price_usd || 0),
        liq: Number(item.attributes?.reserve_in_usd || 0),
      }))
      .filter((p) => Number.isFinite(p.px) && p.px > 0 && p.liq >= 10_000)
      .sort((a, b) => b.liq - a.liq);
    const matched =
      (refPx
        ? sorted.find((p) => {
            const ratio = p.px / refPx;
            return ratio >= 0.2 && ratio <= 5.0;
          })
        : undefined) ?? sorted[0];
    if (matched) {
      return { price: matched.px, liquidityUsd: Math.round(matched.liq) };
    }
  } catch {
    // ignore GeckoTerminal miss
  }
  return null;
}

export function reconcileAlphaPriceReadings(input: {
  rawListPrice: number;
  resolvedPairSymbol: string;
  readings: AlphaPriceSourceReading[];
  bidAskSpreadPct?: number | null;
}): AlphaPriceVerification {
  const valid = input.readings.filter((r) => Number.isFinite(r.price) && r.price > 0 && r.weight > 0);
  const rawListPrice = Number.isFinite(input.rawListPrice) && input.rawListPrice > 0
    ? input.rawListPrice
    : (valid[0]?.price ?? 0);

  if (valid.length === 0) {
    return {
      verifiedPrice: rawListPrice,
      rawListPrice,
      deviationVsListPct: 0,
      crossSourceSpreadPct: 0,
      bidAskSpreadPct: input.bidAskSpreadPct ?? null,
      confidenceGrade: 'Verified Live',
      primarySource: 'Venue List Feed',
      resolvedPairSymbol: input.resolvedPairSymbol,
      sources: rawListPrice > 0 ? [{ source: 'Venue List Feed', price: rawListPrice, weight: 1 }] : [],
      checkedAt: Date.now(),
    };
  }

  // Separate true live feeds from fallback Snapshot anchors so stale snapshot prices cannot pollute spread dispersion or force false Divergence Alerts
  const liveValid = valid.filter((r) => !r.source.endsWith('Snapshot'));
  const workingSet = liveValid.length > 0 ? liveValid : valid;

  const sortedPrices = workingSet.map((v) => v.price).sort((a, b) => a - b);
  const median = sortedPrices[Math.floor(sortedPrices.length / 2)];
  const rawMinP = Math.min(...sortedPrices);
  const rawMaxP = Math.max(...sortedPrices);
  const crossSourceSpreadPct =
    rawMinP > 0 ? Number((((rawMaxP - rawMinP) / rawMinP) * 100).toFixed(3)) : 0;

  // Outlier rejection & phantom midpoint prevention:
  // - With >=3 feeds, keep only sources within 14% of median (falling back to 22% only if needed)
  // - With 2 conflicting feeds (>12% spread), pick the highest-authority/weight source instead of averaging into an artificial midpoint
  let active: AlphaPriceSourceReading[] = workingSet;
  if (workingSet.length >= 3) {
    const tight = workingSet.filter(
      (v) => Math.abs(v.price - median) / Math.max(1e-12, median) <= 0.14
    );
    if (tight.length >= 2) {
      active = tight;
    } else {
      const relaxed = workingSet.filter(
        (v) => Math.abs(v.price - median) / Math.max(1e-12, median) <= 0.22
      );
      active =
        relaxed.length >= 2
          ? relaxed
          : [[...workingSet].sort((a, b) => b.weight - a.weight)[0]];
    }
  } else if (workingSet.length === 2) {
    const lo = Math.min(workingSet[0].price, workingSet[1].price);
    const hi = Math.max(workingSet[0].price, workingSet[1].price);
    if (lo > 0 && hi / lo > 1.12) {
      active = [[...workingSet].sort((a, b) => b.weight - a.weight)[0]];
    }
  }
  if (active.length === 0) active = workingSet;

  const weightSum = active.reduce((acc, s) => acc + s.weight, 0);
  const verifiedPrice =
    weightSum > 0 ? active.reduce((acc, s) => acc + s.price * s.weight, 0) / weightSum : median;

  const activePrices = active.map((v) => v.price);
  const actMinP = Math.min(...activePrices);
  const actMaxP = Math.max(...activePrices);
  const activeSpreadPct =
    actMinP > 0 ? Number((((actMaxP - actMinP) / actMinP) * 100).toFixed(3)) : 0;
  // When >=2 feeds formed an inlier consensus cluster (outlier dropped), report the consensus spread;
  // when sources failed quorum (e.g. 2 conflicting feeds), report full raw dispersion so Divergence Alert triggers.
  const effectiveSpreadPct = active.length >= 2 ? activeSpreadPct : crossSourceSpreadPct;

  const deviationVsListPct =
    rawListPrice > 0
      ? Number((((verifiedPrice - rawListPrice) / rawListPrice) * 100).toFixed(3))
      : 0;

  const sortedByWeight = [...active].sort((a, b) => b.weight - a.weight);
  const allByWeight = [...workingSet].sort((a, b) => b.weight - a.weight);
  const primarySource = sortedByWeight[0]?.source || 'Venue Live Feed';

  let confidenceGrade: AlphaPriceVerification['confidenceGrade'] = 'Verified Live';
  if (effectiveSpreadPct >= 2.2) {
    confidenceGrade = 'Divergence Alert';
  } else if (active.length >= 2 && effectiveSpreadPct <= 0.85) {
    confidenceGrade = 'High Precision';
  } else if (active.some((s) => s.source.includes('DexScreener') || s.source.includes('GeckoTerminal') || s.source.includes('Jupiter'))) {
    confidenceGrade = 'DEX Consensus';
  }

  return {
    verifiedPrice,
    rawListPrice,
    deviationVsListPct,
    crossSourceSpreadPct: effectiveSpreadPct,
    bidAskSpreadPct: input.bidAskSpreadPct ?? null,
    confidenceGrade,
    primarySource,
    resolvedPairSymbol: input.resolvedPairSymbol,
    sources: allByWeight,
    checkedAt: Date.now(),
  };
}

interface CachedAlphaLiveQuotes {
  readings: AlphaPriceSourceReading[];
  resolvedPairSymbol: string;
  bidAskSpreadPct: number | null;
  dexFound: boolean;
}

export async function verifyAlphaTokenLivePrice(
  token: AlphaTokenRecord,
  latestCandleClose?: number | null,
  force = false
): Promise<AlphaPriceVerification> {
  const quoteCacheKey = `alpha:verify-quotes:${token.id}`;
  const cachedQuotes = !force ? getCached<CachedAlphaLiveQuotes>(quoteCacheKey) : null;

  let readings: AlphaPriceSourceReading[] = [];
  let resolvedPairSymbol = token.pairSymbol || `${token.symbol}USDT`;
  let bidAskSpreadPct: number | null = null;
  let dexFound = false;

  if (cachedQuotes) {
    readings = cachedQuotes.readings.map((r) => ({ ...r }));
    resolvedPairSymbol = cachedQuotes.resolvedPairSymbol;
    bidAskSpreadPct = cachedQuotes.bidAskSpreadPct;
    dexFound = cachedQuotes.dexFound;
  } else {

  const tasks: Array<Promise<void>> = [];

  // 1. Live Exchange Ticker & Orderbook Depth (Binance Alpha Trade USDT -> USDC, or Bybit V5 Orderbook Ticker)
  if (token.venue === 'Binance Alpha' && token.alphaId) {
    tasks.push(
      (async () => {
        const tryPairs = resolvedPairSymbol.endsWith('USDT')
          ? [resolvedPairSymbol, `${resolvedPairSymbol.slice(0, -4)}USDC`]
          : [resolvedPairSymbol, `${resolvedPairSymbol.replace(/USDC$/, '')}USDT`];
        for (const candidatePair of Array.from(new Set(tryPairs))) {
          const [tick, depth] = await Promise.all([
            fetchJsonWithTimeout<{
              code?: string;
              data?: { lastPrice?: string; price?: string };
            }>(
              `https://www.binance.com/bapi/defi/v1/public/alpha-trade/ticker?symbol=${encodeURIComponent(candidatePair)}`,
              'Binance Alpha Ticker',
              3500,
              false
            ),
            fetchJsonWithTimeout<{
              code?: string;
              data?: { bids?: Array<[string, string]>; asks?: Array<[string, string]> };
            }>(
              `https://www.binance.com/bapi/defi/v1/public/alpha-trade/depth?symbol=${encodeURIComponent(candidatePair)}&limit=5`,
              'Binance Alpha Depth',
              3000,
              false
            ).catch(() => null),
          ]);
          const lastPx = Number(tick?.data?.lastPrice || tick?.data?.price || 0);
          const bestBid = Number(depth?.data?.bids?.[0]?.[0] || 0);
          const bestAsk = Number(depth?.data?.asks?.[0]?.[0] || 0);
          const hasValidBook = bestBid > 0 && bestAsk >= bestBid;
          if (hasValidBook) {
            const bookMid = (bestBid + bestAsk) / 2;
            const spreadPct = Number((((bestAsk - bestBid) / bookMid) * 100).toFixed(3));
            bidAskSpreadPct = spreadPct;
            const lastInside = lastPx > 0 && lastPx >= bestBid * 0.996 && lastPx <= bestAsk * 1.004;
            const effectiveBookPx =
              spreadPct <= 1.8 && lastInside ? bookMid * 0.65 + lastPx * 0.35 : bookMid;
            resolvedPairSymbol = candidatePair;
            readings.push({
              source: `Binance Alpha Book (${candidatePair.endsWith('USDC') ? 'USDC' : 'USDT'})`,
              price: effectiveBookPx,
              weight: spreadPct <= 2.2 ? 4.0 : 2.9,
              spreadPct,
            });
            break;
          }
          if (tick?.code === '000000' && Number.isFinite(lastPx) && lastPx > 0) {
            resolvedPairSymbol = candidatePair;
            readings.push({
              source: `Binance Alpha Trade (${candidatePair.endsWith('USDC') ? 'USDC' : 'USDT'})`,
              price: lastPx,
              weight: 3.6,
            });
            break;
          }
        }
      })()
    );
  } else if (token.venue === 'Bybit Alpha') {
    tasks.push(
      (async () => {
        const tick = await fetchBybitPublicJson<{
          retCode?: number;
          result?: { list?: RawBybitSpotArbTicker[] };
        }>(
          `/v5/market/tickers?category=spot&symbol=${encodeURIComponent(resolvedPairSymbol)}`,
          'Bybit Spot Live Ticker',
          3500
        );
        const item = tick?.result?.list?.[0];
        if (item) {
          const lastP = Number(item.lastPrice || 0);
          const bid1 = Number(item.bid1Price || 0);
          const ask1 = Number(item.ask1Price || 0);
          if (bid1 > 0 && ask1 > bid1) {
            const mid = (bid1 + ask1) / 2;
            bidAskSpreadPct = Number((((ask1 - bid1) / mid) * 100).toFixed(3));
            const lastInside = lastP >= bid1 * 0.997 && lastP <= ask1 * 1.003;
            const liveBookPx = bidAskSpreadPct <= 1.5 && lastInside ? mid * 0.72 + lastP * 0.28 : mid;
            readings.push({
              source: 'Bybit Spot Book Mid',
              price: liveBookPx,
              weight: bidAskSpreadPct <= 2.5 ? 3.8 : 2.8,
              spreadPct: bidAskSpreadPct,
            });
          } else if (lastP > 0) {
            readings.push({ source: 'Bybit Spot Live', price: lastP, weight: 3.2 });
          }
        }
      })()
    );
  }

  // 2. DexScreener On-Chain Liquidity-Weighted Consensus + Jupiter V2 (Solana) + GeckoTerminal fallback
  if (token.contractAddress) {
    tasks.push(
      (async () => {
        const isSolana = dexChainMatchesTokenChain('solana', token.chainName);
        const [ds, jupMap] = await Promise.all([
          fetchJsonWithTimeout<{
            pairs?: Array<{
              dexId?: string;
              chainId?: string;
              priceUsd?: string;
              liquidity?: { usd?: number };
            }>;
          }>(
            `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(token.contractAddress!)}`,
            'DexScreener Live Pool',
            3800,
            false
          ),
          isSolana ? fetchJupiterSolanaPrices([token.contractAddress!]) : Promise.resolve(new Map<string, number>()),
        ]);

        const jupPx = jupMap.get(token.contractAddress!) ?? null;
        if (jupPx && jupPx > 0) {
          const ratio = token.price > 0 ? jupPx / token.price : 1;
          if (ratio >= 0.22 && ratio <= 4.5) {
            dexFound = true;
            readings.push({
              source: 'Jupiter V2 Solana Oracle',
              price: jupPx,
              weight: 3.1,
            });
          }
        }

        const filteredPools = (ds?.pairs ?? [])
          .filter((p) => {
            const px = Number(p.priceUsd || 0);
            const liq = Number(p.liquidity?.usd || 0);
            if (!Number.isFinite(px) || px <= 0 || liq < 12_000) return false;
            if (!dexChainMatchesTokenChain(p.chainId, token.chainName)) return false;
            if (token.price > 0) {
              const ratio = px / token.price;
              if ((ratio < 0.22 || ratio > 4.5) && liq < 350_000) return false;
            }
            return true;
          })
          .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));

        const topPoolPx = Number(filteredPools[0]?.priceUsd || 0);
        const pools = filteredPools
          .filter((p) => {
            const px = Number(p.priceUsd || 0);
            if (topPoolPx <= 0 || px <= 0) return false;
            const r = px / topPoolPx;
            return r >= 0.72 && r <= 1.38;
          })
          .slice(0, 3);

        if (pools.length > 0) {
          dexFound = true;
          const totalLiq = pools.reduce((acc, p) => acc + (p.liquidity?.usd ?? 0), 0);
          const dexWeightedPrice =
            totalLiq > 0
              ? pools.reduce((acc, p) => acc + Number(p.priceUsd) * (p.liquidity?.usd ?? 0), 0) / totalLiq
              : Number(pools[0].priceUsd);
          const poolPrices = pools.map((p) => Number(p.priceUsd)).filter((p) => p > 0);
          const poolMin = Math.min(...poolPrices);
          const poolMax = Math.max(...poolPrices);
          const poolDispersionPct = poolMin > 0 ? Number((((poolMax - poolMin) / poolMin) * 100).toFixed(3)) : null;
          readings.push({
            source: `DexScreener (${pools.length} pool${pools.length > 1 ? 's' : ''})`,
            price: dexWeightedPrice,
            weight: totalLiq >= 250_000 ? 3.3 : totalLiq >= 50_000 ? 2.7 : 2.0,
            liquidityUsd: Math.round(totalLiq),
            spreadPct: poolDispersionPct,
          });
        } else {
          const gt = await fetchGeckoTerminalTokenSpot({
            chainName: token.chainName,
            contractAddress: token.contractAddress,
            referencePrice: token.price,
          });
          if (gt) {
            dexFound = true;
            readings.push({
              source: 'GeckoTerminal Pool',
              price: gt.price,
              weight: gt.liquidityUsd >= 100_000 ? 2.7 : 2.0,
              liquidityUsd: gt.liquidityUsd,
            });
          }
        }
      })()
    );
  }

  // 3. Cross-Exchange CEX Spot Book Check ONLY for confirmed CEX-listed tokens (prevents ticker collision)
  if (token.symbol && token.listingCex) {
    tasks.push(
      (async () => {
        const cleanSym = token.symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!cleanSym) return;
        const bt = await fetchBinancePublicJson<{ bidPrice?: string; askPrice?: string }>(
          `/api/v3/ticker/bookTicker?symbol=${encodeURIComponent(cleanSym)}USDT`,
          'Binance CEX Book Check',
          2800,
          false
        );
        const bid = Number(bt?.bidPrice || 0);
        const ask = Number(bt?.askPrice || 0);
        if (bid > 0 && ask >= bid) {
          const mid = (bid + ask) / 2;
          const ref = token.price > 0 ? token.price : mid;
          if (Math.abs(mid - ref) / ref <= 0.06) {
            readings.push({
              source: 'Binance Spot Book Mid',
              price: mid,
              weight: 2.2,
              spreadPct: Number((((ask - bid) / mid) * 100).toFixed(3)),
            });
          }
        }
      })()
    );
  }

  await Promise.all(tasks);

  if (!dexFound && readings.length === 0) {
    const recentBars = await fetchAlphaLiveKlines({
      venue: token.venue,
      pairSymbol: resolvedPairSymbol,
      symbol: token.symbol,
      interval: '15m',
      limit: 12,
      contractAddress: token.contractAddress,
      chainName: token.chainName,
      referencePrice: token.price,
      force,
    }).catch(() => []);
    const lastBarClose = recentBars[recentBars.length - 1]?.close;
    if (lastBarClose && lastBarClose > 0) {
      readings.push({
        source: 'Live OHLCV Close',
        price: lastBarClose,
        weight: 2.5,
      });
    }
  }

  setCached(
    quoteCacheKey,
    {
      readings: readings.map((r) => ({ ...r })),
      resolvedPairSymbol,
      bidAskSpreadPct,
      dexFound,
    },
    15_000
  );
  }

  if (latestCandleClose && Number.isFinite(latestCandleClose) && latestCandleClose > 0) {
    if (!readings.some((r) => r.source === 'Live OHLCV Close')) {
      readings.push({
        source: 'Live OHLCV Close',
        price: latestCandleClose,
        weight: 2.5,
      });
    }
  }

  // Only include cached venue list snapshot as weak anchor if <= 1 live feed responded
  if (token.price > 0 && readings.length <= 1) {
    readings.push({
      source: `${token.venue} Snapshot`,
      price: token.price,
      weight: readings.length > 0 ? 0.25 : 1.0,
    });
  }

  return reconcileAlphaPriceReadings({
    rawListPrice: token.price,
    resolvedPairSymbol,
    readings,
    bidAskSpreadPct,
  });
}


