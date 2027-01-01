import {
  ChainTvlSnapshot,
  OnChainAssetFlow,
  OnChainFlowDayPoint,
  OnChainWhaleOverview,
  StablecoinFlowItem,
  WhaleTapeSummary,
  WhaleTradePrint,
} from '../../src/types/quant.ts';
import { fetchBinancePublicJson, fetchBybitPublicJson } from '../providers/marketData.ts';
import {
  detectIsolationForestWashAndSmartWallet,
  detectStablecoinAndCexDepositAnomaly,
} from '../quant/nextGenMlSuite.ts';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data as T;
  }
  return null;
}

function setCached<T>(key: string, data: T, ttlMs: number): T {
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
  return data;
}

async function fetchJsonSafe<T>(url: string, timeoutMs = 9000): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Qubrix-Terminal/1.0',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

const ONCHAIN_ASSETS: Array<{ cmId: string; symbol: string; name: string }> = [
  { cmId: 'btc', symbol: 'BTC', name: 'Bitcoin' },
  { cmId: 'eth', symbol: 'ETH', name: 'Ethereum' },
  { cmId: 'xrp', symbol: 'XRP', name: 'XRP' },
  { cmId: 'ltc', symbol: 'LTC', name: 'Litecoin' },
  { cmId: 'bch', symbol: 'BCH', name: 'Bitcoin Cash' },
  { cmId: 'doge', symbol: 'DOGE', name: 'Dogecoin' },
  { cmId: 'ada', symbol: 'ADA', name: 'Cardano' },
  { cmId: 'link', symbol: 'LINK', name: 'Chainlink' },
  { cmId: 'uni', symbol: 'UNI', name: 'Uniswap' },
  { cmId: 'aave', symbol: 'AAVE', name: 'Aave' },
  { cmId: 'usdt', symbol: 'USDT', name: 'Tether USD' },
  { cmId: 'usdc', symbol: 'USDC', name: 'USD Coin' },
];

interface CoinMetricsRow {
  asset: string;
  time: string;
  AdrActCnt?: string;
  TxCnt?: string;
  FlowInExUSD?: string;
  FlowOutExUSD?: string;
  SplyExNtv?: string;
}

function toFiniteOrNull(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

async function fetchCoinMetricsFlows(): Promise<OnChainAssetFlow[]> {
  const cached = getCached<OnChainAssetFlow[]>('onchain:cm_flows');
  if (cached) return cached;

  const startDate = new Date(Date.now() - 10 * 86_400_000).toISOString().slice(0, 10);
  const assetList = ONCHAIN_ASSETS.map((a) => a.cmId).join(',');
  const url = `https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=${assetList}&metrics=AdrActCnt,TxCnt,FlowInExUSD,FlowOutExUSD,SplyExNtv&start_time=${startDate}&page_size=500`;

  const res = await fetchJsonSafe<{ data?: CoinMetricsRow[] }>(url, 7000);
  const rows = res?.data ?? [];
  if (rows.length === 0) return [];

  const byAsset = new Map<string, CoinMetricsRow[]>();
  for (const r of rows) {
    const key = r.asset.toLowerCase();
    const list = byAsset.get(key) ?? [];
    list.push(r);
    byAsset.set(key, list);
  }

  const out: OnChainAssetFlow[] = [];
  for (const meta of ONCHAIN_ASSETS) {
    const assetRows = (byAsset.get(meta.cmId) ?? []).sort((a, b) =>
      a.time.localeCompare(b.time)
    );
    if (assetRows.length === 0) continue;

    const history: OnChainFlowDayPoint[] = assetRows.slice(-8).map((row) => {
      const inflowUsd = toFiniteOrNull(row.FlowInExUSD);
      const outflowUsd = toFiniteOrNull(row.FlowOutExUSD);
      const netflowUsd =
        inflowUsd !== null && outflowUsd !== null ? inflowUsd - outflowUsd : null;
      return {
        date: row.time.slice(0, 10),
        inflowUsd,
        outflowUsd,
        netflowUsd,
        activeAddresses: toFiniteOrNull(row.AdrActCnt),
        txCount: toFiniteOrNull(row.TxCnt),
        exchangeReserveNative: toFiniteOrNull(row.SplyExNtv),
      };
    });

    const latest = history[history.length - 1];
    const last7 = history.slice(-7);
    const earliest = last7[0];

    const inflow24h = latest?.inflowUsd ?? null;
    const outflow24h = latest?.outflowUsd ?? null;
    const netflow24h = latest?.netflowUsd ?? null;

    const validNet7 = last7
      .map((d) => d.netflowUsd)
      .filter((v): v is number => v !== null);
    const netflow7dUsd =
      validNet7.length > 0 ? validNet7.reduce((acc, v) => acc + v, 0) : null;

    let activeAddrPct7d: number | null = null;
    if (
      latest?.activeAddresses != null &&
      earliest?.activeAddresses != null &&
      earliest.activeAddresses > 0
    ) {
      activeAddrPct7d = Number(
        (((latest.activeAddresses - earliest.activeAddresses) / earliest.activeAddresses) * 100).toFixed(2)
      );
    }

    let reservePct7d: number | null = null;
    if (
      latest?.exchangeReserveNative != null &&
      earliest?.exchangeReserveNative != null &&
      earliest.exchangeReserveNative > 0
    ) {
      reservePct7d = Number(
        (
          ((latest.exchangeReserveNative - earliest.exchangeReserveNative) /
            earliest.exchangeReserveNative) *
          100
        ).toFixed(2)
      );
    }

    let flowBias: OnChainAssetFlow['flowBias'] = 'Balanced';
    if (netflow24h !== null && inflow24h !== null && outflow24h !== null) {
      const gross = inflow24h + outflow24h;
      const ratio = gross > 0 ? netflow24h / gross : 0;
      if (ratio <= -0.05) {
        flowBias = 'Accumulation (Outflow)';
      } else if (ratio >= 0.05) {
        flowBias = 'Distribution (Inflow)';
      }
    }

    out.push({
      symbol: meta.symbol,
      name: meta.name,
      asOfDate: latest.date,
      inflowExUsd24h: inflow24h,
      outflowExUsd24h: outflow24h,
      netflowExUsd24h: netflow24h,
      netflow7dUsd,
      exchangeReserveNative: latest?.exchangeReserveNative ?? null,
      exchangeReserveChange7dPct: reservePct7d,
      activeAddresses24h: latest?.activeAddresses ?? null,
      activeAddressesChange7dPct: activeAddrPct7d,
      txCount24h: latest?.txCount ?? null,
      flowBias,
      history: last7,
    });
  }

  return setCached('onchain:cm_flows', out, 90_000);
}

interface DeFiLlamaStableAsset {
  name?: string;
  symbol?: string;
  pegMechanism?: string;
  circulating?: { peggedUSD?: number };
  circulatingPrevDay?: { peggedUSD?: number };
  circulatingPrevWeek?: { peggedUSD?: number };
  circulatingPrevMonth?: { peggedUSD?: number };
}

async function fetchStablecoinLiquidity() {
  const cached = getCached<OnChainWhaleOverview['stablecoinsSummary']>('onchain:stables');
  if (cached) return cached;

  const res = await fetchJsonSafe<{ peggedAssets?: DeFiLlamaStableAsset[] }>(
    'https://stablecoins.llama.fi/stablecoins?includePrices=true',
    9500
  );

  const assets = (res?.peggedAssets ?? []).filter(
    (a) => (a.circulating?.peggedUSD ?? 0) > 50_000_000
  );

  let totalCap = 0;
  let totalPrevDay = 0;
  let totalPrevWeek = 0;
  let totalPrevMonth = 0;

  for (const a of assets) {
    const cur = a.circulating?.peggedUSD ?? 0;
    const prevD = a.circulatingPrevDay?.peggedUSD ?? cur;
    const prevW = a.circulatingPrevWeek?.peggedUSD ?? cur;
    const prevM = a.circulatingPrevMonth?.peggedUSD ?? cur;
    totalCap += cur;
    totalPrevDay += prevD;
    totalPrevWeek += prevW;
    totalPrevMonth += prevM;
  }

  const netMint24hUsd = totalCap - totalPrevDay;
  const netMint7dUsd = totalCap - totalPrevWeek;
  const netMint30dUsd = totalCap - totalPrevMonth;

  const topStablecoins: StablecoinFlowItem[] = [...assets]
    .sort((a, b) => (b.circulating?.peggedUSD ?? 0) - (a.circulating?.peggedUSD ?? 0))
    .slice(0, 10)
    .map((a) => {
      const cur = a.circulating?.peggedUSD ?? 0;
      const prevD = a.circulatingPrevDay?.peggedUSD ?? cur;
      const prevW = a.circulatingPrevWeek?.peggedUSD ?? cur;
      const prevM = a.circulatingPrevMonth?.peggedUSD ?? cur;
      const ch7d = cur - prevW;
      return {
        symbol: (a.symbol || 'USD').toUpperCase(),
        name: a.name || a.symbol || 'Stablecoin',
        pegMechanism: a.pegMechanism || 'fiat-backed',
        circulatingUsd: cur,
        change24hUsd: cur - prevD,
        change7dUsd: ch7d,
        change30dUsd: cur - prevM,
        change7dPct: prevW > 0 ? Number(((ch7d / prevW) * 100).toFixed(2)) : 0,
        dominancePct: totalCap > 0 ? Number(((cur / totalCap) * 100).toFixed(2)) : 0,
      };
    });

  const regime: OnChainWhaleOverview['stablecoinsSummary']['regime'] =
    netMint7dUsd >= 250_000_000
      ? 'Expansion (Bullish Dry Powder)'
      : netMint7dUsd <= -250_000_000
        ? 'Contraction (Outflow)'
        : 'Neutral';

  const summary = {
    totalMarketCapUsd: totalCap,
    netMint24hUsd,
    netMint7dUsd,
    netMint30dUsd,
    regime,
    topStablecoins,
  };

  if (topStablecoins.length === 0) {
    return summary;
  }

  return setCached('onchain:stables', summary, 120_000);
}

async function fetchTopChainsTvl(): Promise<ChainTvlSnapshot[]> {
  const cached = getCached<ChainTvlSnapshot[]>('onchain:chains');
  if (cached) return cached;

  const res = await fetchJsonSafe<Array<{ name?: string; tokenSymbol?: string | null; tvl?: number }>>(
    'https://api.llama.fi/v2/chains',
    9000
  );
  if (!Array.isArray(res) || res.length === 0) return [];

  const totalTvl = res.reduce((acc, c) => acc + (Number.isFinite(c.tvl) ? Number(c.tvl) : 0), 0);
  const top = [...res]
    .filter((c) => c.name && typeof c.tvl === 'number' && c.tvl > 0)
    .sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0))
    .slice(0, 8)
    .map((c) => ({
      name: c.name!,
      tokenSymbol: c.tokenSymbol ?? null,
      tvlUsd: c.tvl!,
      sharePct: totalTvl > 0 ? Number(((c.tvl! / totalTvl) * 100).toFixed(2)) : 0,
    }));

  return setCached('onchain:chains', top, 180_000);
}

async function fetchBtcNetworkTelemetry() {
  const cached = getCached<OnChainWhaleOverview['btcNetwork']>('onchain:btc_net');
  if (cached) return cached;

  const [bcStats, mempoolFees, bcAddrs] = await Promise.all([
    fetchJsonSafe<{
      n_tx?: number;
      estimated_transaction_volume_usd?: number;
      hash_rate?: number;
    }>('https://api.blockchain.info/stats', 7000),
    fetchJsonSafe<{
      fastestFee?: number;
      halfHourFee?: number;
      hourFee?: number;
    }>('https://mempool.space/api/v1/fees/recommended', 7000),
    fetchJsonSafe<{ values?: Array<{ x: number; y: number }> }>(
      'https://api.blockchain.info/charts/n-unique-addresses?timespan=4days&format=json',
      7500
    ),
  ]);

  const addrValues = bcAddrs?.values ?? [];
  const latestAddr = addrValues.length > 0 ? addrValues[addrValues.length - 1].y : null;

  const result: OnChainWhaleOverview['btcNetwork'] = {
    activeAddresses24h: latestAddr,
    txCount24h: typeof bcStats?.n_tx === 'number' ? bcStats.n_tx : null,
    estimatedTxVolumeUsd:
      typeof bcStats?.estimated_transaction_volume_usd === 'number'
        ? bcStats.estimated_transaction_volume_usd
        : null,
    hashRateEh:
      typeof bcStats?.hash_rate === 'number'
        ? Number((bcStats.hash_rate / 1e9).toFixed(1))
        : null,
    mempoolFastSatVb: mempoolFees?.fastestFee ?? null,
    mempoolHalfHourSatVb: mempoolFees?.halfHourFee ?? null,
    mempoolHourSatVb: mempoolFees?.hourFee ?? null,
  };

  if (result.txCount24h === null && result.mempoolFastSatVb === null) {
    return result;
  }

  return setCached('onchain:btc_net', result, 60_000);
}

export async function fetchWhaleTapeForSymbol(symbol: string): Promise<WhaleTapeSummary> {
  const cleanSym = symbol.toUpperCase().replace('/USDT', '').trim() || 'BTC';
  const cacheKey = `onchain:whale_tape:${cleanSym}`;
  const cached = getCached<WhaleTapeSummary>(cacheKey);
  if (cached) return cached;

  const pair = `${cleanSym}USDT`;
  const [binanceTrades, bybitTradesRes, bybitAccountRatio] = await Promise.all([
    fetchBinancePublicJson<Array<{ p: string; q: string; T: number; m: boolean }>>(
      `/api/v3/aggTrades?symbol=${pair}&limit=250`,
      'Binance',
      8000,
      false
    ),
    fetchBybitPublicJson<{
      result?: {
        list?: Array<{ price: string; size: string; side: 'Buy' | 'Sell'; time: string }>;
      };
    }>(
      `/v5/market/recent-trade?category=spot&symbol=${pair}&limit=100`,
      'Bybit',
      8000
    ),
    fetchBybitPublicJson<{
      result?: { list?: Array<{ buyRatio: string; sellRatio: string }> };
    }>(
      `/v5/market/account-ratio?category=linear&symbol=${pair}&period=1h&limit=4`,
      'Bybit',
      7500
    ),
  ]);

  const rawPrints: WhaleTradePrint[] = [];

  if (Array.isArray(binanceTrades)) {
    for (const t of binanceTrades) {
      const price = Number(t.p);
      const qty = Number(t.q);
      const notional = price * qty;
      if (!Number.isFinite(notional) || notional <= 0) continue;
      rawPrints.push({
        exchange: 'Binance',
        symbol: cleanSym,
        side: t.m ? 'sell' : 'buy',
        price,
        qty,
        notionalUsd: notional,
        timestamp: Number(t.T) || Date.now(),
      });
    }
  }

  const bybitList = bybitTradesRes?.result?.list ?? [];
  for (const t of bybitList) {
    const price = Number(t.price);
    const qty = Number(t.size);
    const notional = price * qty;
    if (!Number.isFinite(notional) || notional <= 0) continue;
    rawPrints.push({
      exchange: 'Bybit',
      symbol: cleanSym,
      side: t.side === 'Sell' ? 'sell' : 'buy',
      price,
      qty,
      notionalUsd: notional,
      timestamp: Number(t.time) || Date.now(),
    });
  }

  // Adaptive institutional block threshold: $25,000 default for majors, $5,000 if fewer than 6 blocks qualify
  let thresholdUsd = 25_000;
  let whalePrints = rawPrints.filter((p) => p.notionalUsd >= thresholdUsd);
  if (whalePrints.length < 6 && rawPrints.length > 0) {
    thresholdUsd = 5_000;
    whalePrints = rawPrints.filter((p) => p.notionalUsd >= thresholdUsd);
  }
  if (whalePrints.length < 4 && rawPrints.length > 0) {
    thresholdUsd = 1_000;
    whalePrints = [...rawPrints].sort((a, b) => b.notionalUsd - a.notionalUsd).slice(0, 20);
  }

  whalePrints.sort((a, b) => b.timestamp - a.timestamp);

  let buyVolumeUsd = 0;
  let sellVolumeUsd = 0;
  for (const p of whalePrints) {
    if (p.side === 'buy') buyVolumeUsd += p.notionalUsd;
    else sellVolumeUsd += p.notionalUsd;
  }

  const latestRatioItem = bybitAccountRatio?.result?.list?.[0];
  const buyR = latestRatioItem ? Number(latestRatioItem.buyRatio) : NaN;
  const sellR = latestRatioItem ? Number(latestRatioItem.sellRatio) : NaN;
  const topTraderLongRatio =
    Number.isFinite(buyR) && Number.isFinite(sellR) && sellR > 0
      ? Number((buyR / sellR).toFixed(2))
      : null;

  const summary: WhaleTapeSummary = {
    symbol: cleanSym,
    buyVolumeUsd,
    sellVolumeUsd,
    netWhaleDeltaUsd: buyVolumeUsd - sellVolumeUsd,
    whalePrintCount: whalePrints.length,
    thresholdUsd,
    topTraderLongRatio,
    prints: whalePrints.slice(0, 30),
    lastUpdated: Date.now(),
  };

  return setCached(cacheKey, summary, 15_000);
}

export async function getOnChainWhaleOverview(
  whaleSymbol = 'BTC'
): Promise<OnChainWhaleOverview> {
  const [assetFlows, stablecoinsSummary, topChains, btcNetwork, whaleTape] =
    await Promise.all([
      fetchCoinMetricsFlows(),
      fetchStablecoinLiquidity(),
      fetchTopChainsTvl(),
      fetchBtcNetworkTelemetry(),
      fetchWhaleTapeForSymbol(whaleSymbol),
    ]);

  const btcCm = assetFlows.find((a) => a.symbol === 'BTC');
  const mergedBtcNetwork = {
    ...btcNetwork,
    activeAddresses24h: btcNetwork.activeAddresses24h ?? btcCm?.activeAddresses24h ?? null,
    txCount24h: btcNetwork.txCount24h ?? btcCm?.txCount24h ?? null,
  };

  const stablecoinCexWarning = detectStablecoinAndCexDepositAnomaly({
    stablecoinTotalCapUsd: stablecoinsSummary.totalMarketCapUsd,
    stablecoinMint24hUsd: stablecoinsSummary.netMint24hUsd,
    stablecoinMint7dUsd: stablecoinsSummary.netMint7dUsd,
    assetFlows,
    whaleTape,
  });

  const buySellRatio =
    whaleTape.sellVolumeUsd > 0
      ? whaleTape.buyVolumeUsd / whaleTape.sellVolumeUsd
      : whaleTape.buyVolumeUsd > 0
        ? 2.0
        : 1.0;
  const whaleTapeAnomaly = detectIsolationForestWashAndSmartWallet({
    volume24hUsd: whaleTape.buyVolumeUsd + whaleTape.sellVolumeUsd,
    liquidityUsd: (whaleTape.buyVolumeUsd + whaleTape.sellVolumeUsd) * 0.65,
    txCount24h: Math.max(1, whaleTape.whalePrintCount),
    dexBuySellRatio1h: buySellRatio,
    dexFlowAcceleration: whaleTape.topTraderLongRatio ?? 1.0,
    crossSourceSpreadPct: 0.15,
  });

  return {
    lastUpdated: Date.now(),
    btcNetwork: mergedBtcNetwork,
    stablecoinsSummary,
    assetFlows,
    topChains,
    whaleTape,
    anomalyAlerts: {
      stablecoinCexWarning,
      whaleTapeAnomaly,
    },
  };
}
