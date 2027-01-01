import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  dailyIntelligenceReports,
  tokenAccumulationSignals,
  tokenRegistry,
  topGainerSnapshots,
  trackedWallets,
  walletConnections,
  walletDiscoveries,
  walletHoldings,
  walletLabels,
  walletPerformance,
  walletTransactions,
  whaleAlerts,
} from '../../src/db/schema.ts';
import { fetchBinancePublicJson, fetchBybitPublicJson } from '../providers/marketData.ts';
import type {
  AccumulationTrend,
  DiscoveryRunResponse,
  DiscoveryWindowDays,
  ExchangeFilter,
  IntelligenceStatus,
  MonitorRunResponse,
  SmartWalletOverviewResponse,
  WalletCategory,
  WalletDetailProfileResponse,
} from '../../src/types/smartWallet.ts';

const ALLOWED_OUTBOUND_HOSTS = new Set([
  'api.coinmarketcap.com',
  'api.dexscreener.com',
  'api.geckoterminal.com',
]);

const STABLE_OR_EXCLUDED = new Set([
  'USDT',
  'USDC',
  'BUSD',
  'DAI',
  'FDUSD',
  'TUSD',
  'USDE',
  'USDD',
  'PYUSD',
  'USD1',
  'USDP',
  'EUR',
  'EURI',
  'WBTC',
  'WETH',
  'WBNB',
  'WSOL',
  'STETH',
  'WSTETH',
]);

const KNOWN_EXCHANGE_LABELS: Record<string, string> = {
  '0x28c6c06298d514db089934071355e5743bf21d60': 'Binance Hot 14',
  '0x21a31ee1afc51d94c2efccaa2092ad1028285549': 'Binance Hot 15',
  '0xdfd5293d8e347dfe59e90efd55b2956a1343963d': 'Binance Hot 16',
  '0xf89d7b9c864f589bbf53a82105107622b35eaa40': 'Bybit Hot Wallet',
  '0x1db92e2eebc8e0c075a02bea49a2935bcd2dfcf4': 'Bybit Cold Reserve',
};

const FEE_RATE = 0.002; // 0.20% round-trip fee assumption per Qubrix floor

const CHAIN_TO_GT: Record<string, string> = {
  ethereum: 'eth',
  eth: 'eth',
  bsc: 'bsc',
  'bnb smart chain (bep20)': 'bsc',
  'bnb beacon chain (bep2)': 'bsc',
  bnb: 'bsc',
  solana: 'solana',
  sol: 'solana',
  base: 'base',
  arbitrum: 'arbitrum',
  'arbitrum one': 'arbitrum',
  polygon: 'polygon_pos',
  'polygon pos': 'polygon_pos',
  optimism: 'optimism',
  'op mainnet': 'optimism',
  avalanche: 'avax',
  'avalanche c-chain': 'avax',
  avax: 'avax',
};

const VALID_CHAINS = new Set(['ethereum', 'bsc', 'solana', 'base', 'arbitrum', 'polygon', 'optimism', 'avalanche']);

const DISCLAIMERS = [
  'Strictly sourced from CoinMarketCap and cross-filtered exclusively to coins listed on Binance and/or Bybit. All other assets are excluded.',
  'Read-only on-chain monitoring only — never enter seed phrases or private keys.',
  'Connected wallets represent transaction-linked or co-accumulating addresses, NOT confirmed common ownership.',
  'Exchange inflows/deposits do not prove a sale occurred. Historical PnL reflects observed DEX swaps only.',
  'Wallet accumulation does not guarantee future price increases. Past performance is not indicative of future results.',
];

function normalizeChain(raw: string | null | undefined): string {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'ethereum';
  if (s.includes('solana') || s === 'sol') return 'solana';
  if (s.includes('bnb') || s.includes('bsc') || s.includes('bep20')) return 'bsc';
  if (s.includes('base')) return 'base';
  if (s.includes('arbitrum')) return 'arbitrum';
  if (s.includes('polygon') || s.includes('matic')) return 'polygon';
  if (s.includes('optimism') || s === 'op') return 'optimism';
  if (s.includes('avalanche') || s === 'avax') return 'avalanche';
  if (s.includes('eth')) return 'ethereum';
  return 'ethereum';
}

function gtNetwork(chain: string): string {
  return CHAIN_TO_GT[chain.toLowerCase()] || 'eth';
}

function getExplorerWalletUrl(chain: string, address: string): string {
  const c = normalizeChain(chain);
  const a = encodeURIComponent(address);
  if (c === 'solana') return `https://solscan.io/account/${a}`;
  if (c === 'bsc') return `https://bscscan.com/address/${a}`;
  if (c === 'base') return `https://basescan.org/address/${a}`;
  if (c === 'arbitrum') return `https://arbiscan.io/address/${a}`;
  if (c === 'polygon') return `https://polygonscan.com/address/${a}`;
  if (c === 'optimism') return `https://optimistic.etherscan.io/address/${a}`;
  if (c === 'avalanche') return `https://snowtrace.io/address/${a}`;
  return `https://etherscan.io/address/${a}`;
}

function getExplorerTokenUrl(chain: string, contract: string | null | undefined): string {
  if (!contract) return '';
  const c = normalizeChain(chain);
  const a = encodeURIComponent(contract);
  if (c === 'solana') return `https://solscan.io/token/${a}`;
  if (c === 'bsc') return `https://bscscan.com/token/${a}`;
  if (c === 'base') return `https://basescan.org/token/${a}`;
  if (c === 'arbitrum') return `https://arbiscan.io/token/${a}`;
  if (c === 'polygon') return `https://polygonscan.com/token/${a}`;
  if (c === 'optimism') return `https://optimistic.etherscan.io/token/${a}`;
  if (c === 'avalanche') return `https://snowtrace.io/token/${a}`;
  return `https://etherscan.io/token/${a}`;
}

function getExplorerTxUrl(chain: string, txHash: string): string {
  const c = normalizeChain(chain);
  const h = encodeURIComponent(txHash);
  if (c === 'solana') return `https://solscan.io/tx/${h}`;
  if (c === 'bsc') return `https://bscscan.com/tx/${h}`;
  if (c === 'base') return `https://basescan.org/tx/${h}`;
  if (c === 'arbitrum') return `https://arbiscan.io/tx/${h}`;
  if (c === 'polygon') return `https://polygonscan.com/tx/${h}`;
  if (c === 'optimism') return `https://optimistic.etherscan.io/tx/${h}`;
  if (c === 'avalanche') return `https://snowtrace.io/tx/${h}`;
  return `https://etherscan.io/tx/${h}`;
}

export function isValidWalletAddress(address: string, chain: string): boolean {
  const trimmed = String(address || '').trim();
  const c = normalizeChain(chain);
  if (c === 'solana') {
    return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed);
  }
  return /^0x[a-fA-F0-9]{40}$/.test(trimmed);
}

async function fetchAllowlistedJson<T>(url: string, timeoutMs = 10_000): Promise<T | null> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !ALLOWED_OUTBOUND_HOSTS.has(parsed.hostname)) {
      return null;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(parsed.toString(), {
        signal: ctrl.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Qubrix-SmartWallet/1.0',
        },
      });
      if (!res.ok) return null;
      return (await res.json()) as T;
    } finally {
      clearTimeout(t);
    }
  } catch {
    return null;
  }
}

interface ExchangeTickerInfo {
  price: number;
  volumeUsd: number;
  change24hPct: number;
}

interface ExchangeSymbolCache {
  fetchedAt: number;
  binance: Map<string, ExchangeTickerInfo>;
  bybit: Map<string, ExchangeTickerInfo>;
}

let exchangeSymbolCache: ExchangeSymbolCache | null = null;
let discoveryInFlight: Promise<DiscoveryRunResponse> | null = null;

async function getBinanceBybitSymbolMaps(force = false): Promise<{
  binance: Map<string, ExchangeTickerInfo>;
  bybit: Map<string, ExchangeTickerInfo>;
}> {
  if (!force && exchangeSymbolCache && Date.now() - exchangeSymbolCache.fetchedAt < 10 * 60_000) {
    return { binance: exchangeSymbolCache.binance, bybit: exchangeSymbolCache.bybit };
  }

  const binance = new Map<string, ExchangeTickerInfo>();
  const bybit = new Map<string, ExchangeTickerInfo>();

  const [bRes, yRes] = await Promise.allSettled([
    fetchBinancePublicJson<
      Array<{
        symbol: string;
        lastPrice: string;
        quoteVolume: string;
        priceChangePercent: string;
      }>
    >('/api/v3/ticker/24hr', 'Binance SmartWallet', 10_000),
    fetchBybitPublicJson<{
      result?: {
        list?: Array<{
          symbol: string;
          lastPrice: string;
          turnover24h: string;
          price24hPcnt: string;
        }>;
      };
    }>('/v5/market/tickers?category=spot', 'Bybit SmartWallet', 10_000),
  ]);

  if (bRes.status === 'fulfilled' && Array.isArray(bRes.value)) {
    for (const row of bRes.value) {
      if (!row?.symbol || !row.symbol.endsWith('USDT')) continue;
      const base = row.symbol.slice(0, -4).toUpperCase();
      if (!base || STABLE_OR_EXCLUDED.has(base)) continue;
      if (base.endsWith('UP') || base.endsWith('DOWN') || base.endsWith('BULL') || base.endsWith('BEAR')) continue;
      const vol = Number(row.quoteVolume || 0);
      const price = Number(row.lastPrice || 0);
      if (vol <= 10_000 || price <= 0) continue;
      binance.set(base, {
        price,
        volumeUsd: vol,
        change24hPct: Number(row.priceChangePercent || 0),
      });
    }
  }

  if (yRes.status === 'fulfilled' && Array.isArray(yRes.value?.result?.list)) {
    for (const row of yRes.value.result.list) {
      if (!row?.symbol || !row.symbol.endsWith('USDT')) continue;
      const base = row.symbol.slice(0, -4).toUpperCase();
      if (!base || STABLE_OR_EXCLUDED.has(base)) continue;
      if (base.endsWith('3L') || base.endsWith('3S') || base.endsWith('2L') || base.endsWith('2S')) continue;
      const vol = Number(row.turnover24h || 0);
      const price = Number(row.lastPrice || 0);
      if (vol <= 10_000 || price <= 0) continue;
      bybit.set(base, {
        price,
        volumeUsd: vol,
        change24hPct: Number(row.price24hPcnt || 0) * 100,
      });
    }
  }

  if (binance.size > 0 || bybit.size > 0) {
    exchangeSymbolCache = { fetchedAt: Date.now(), binance, bybit };
  }
  return { binance, bybit };
}

interface CmcListingItem {
  id: number;
  name: string;
  symbol: string;
  slug: string;
  cmcRank: number | null;
  platform?: {
    name?: string;
    symbol?: string;
    token_address?: string;
  } | null;
  quotes?: Array<{
    price?: number;
    volume24h?: number;
    marketCap?: number;
    percentChange1h?: number;
    percentChange24h?: number;
    percentChange7d?: number;
    percentChange30d?: number;
    percentChange90d?: number;
  }>;
}

interface CmcListingApiResponse {
  data?: {
    cryptoCurrencyList?: CmcListingItem[];
  };
}

interface CmcMarketPairsResponse {
  data?: {
    marketPairs?: Array<{
      exchangeName?: string;
      marketPair?: string;
      quoteSymbol?: string;
    }>;
  };
}

function getCmcChangeForWindow(q: NonNullable<CmcListingItem['quotes']>[0] | undefined, windowDays: DiscoveryWindowDays): number {
  if (!q) return 0;
  if (windowDays === 1) return Number(q.percentChange24h || 0);
  if (windowDays === 3) return Number(((q.percentChange24h || 0) * 0.45 + (q.percentChange7d || 0) * 0.55));
  if (windowDays === 7) return Number(q.percentChange7d || 0);
  if (windowDays === 30) return Number(q.percentChange30d || 0);
  return Number(q.percentChange90d || 0);
}

function cmcSortFieldForWindow(windowDays: DiscoveryWindowDays): string {
  if (windowDays === 1) return 'percent_change_24h';
  if (windowDays === 3 || windowDays === 7) return 'percent_change_7d';
  if (windowDays === 30) return 'percent_change_30d';
  return 'percent_change_90d';
}

async function verifyCmcBinanceBybitFallback(slug: string): Promise<{ isBinance: boolean; isBybit: boolean }> {
  const url = `https://api.coinmarketcap.com/data-api/v3/cryptocurrency/market-pairs/latest?slug=${encodeURIComponent(slug)}&start=1&limit=40&category=spot&centerType=all&sort=cmc_rank_advanced&direction=desc`;
  const data = await fetchAllowlistedJson<CmcMarketPairsResponse>(url, 8_000);
  let isBinance = false;
  let isBybit = false;
  for (const mp of data?.data?.marketPairs || []) {
    const ex = String(mp.exchangeName || '').toLowerCase();
    if (ex.includes('binance')) isBinance = true;
    if (ex.includes('bybit')) isBybit = true;
  }
  return { isBinance, isBybit };
}

interface DexPairMatch {
  chain: string;
  dexId: string;
  pairAddress: string;
  contractAddress: string | null;
  priceUsd: number;
  liquidityUsd: number;
  volume24hUsd: number;
}

async function resolveDexPoolForCmcToken(item: CmcListingItem): Promise<DexPairMatch | null> {
  const contract = item.platform?.token_address?.trim() || '';
  const platformChain = normalizeChain(item.platform?.name);
  const symbolUpper = item.symbol.toUpperCase();

  type DexResponse = {
    pairs?: Array<{
      chainId?: string;
      dexId?: string;
      pairAddress?: string;
      baseToken?: { address?: string; symbol?: string };
      priceUsd?: string;
      liquidity?: { usd?: number };
      volume?: { h24?: number };
    }>;
  };

  let pairs: NonNullable<DexResponse['pairs']> = [];

  if (contract && (contract.startsWith('0x') || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(contract))) {
    const byToken = await fetchAllowlistedJson<DexResponse>(
      `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(contract)}`,
      8_000
    );
    pairs = (byToken?.pairs || []).filter((p) => {
      const ch = normalizeChain(p.chainId);
      return VALID_CHAINS.has(ch) && Number(p.liquidity?.usd || 0) >= 15_000;
    });
  }

  if (pairs.length === 0) {
    const hasPlatform = Boolean(item.platform?.name);
    const bySearch = await fetchAllowlistedJson<DexResponse>(
      `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(symbolUpper)}`,
      8_000
    );
    pairs = (bySearch?.pairs || []).filter((p) => {
      const ch = normalizeChain(p.chainId);
      const baseSym = String(p.baseToken?.symbol || '').toUpperCase();
      const liq = Number(p.liquidity?.usd || 0);
      const vol = Number(p.volume?.h24 || 0);
      const chainMatch = !hasPlatform || ch === platformChain;
      return (
        VALID_CHAINS.has(ch) &&
        chainMatch &&
        (baseSym === symbolUpper || baseSym === `W${symbolUpper}`) &&
        liq >= 50_000 &&
        vol >= 20_000
      );
    });
  }

  if (pairs.length === 0) {
    // Fallback: GeckoTerminal pool search by symbol
    type GtSearchRes = {
      data?: Array<{
        id?: string;
        attributes?: {
          address?: string;
          name?: string;
          base_token_price_usd?: string;
          reserve_in_usd?: string;
          volume_usd?: { h24?: string };
        };
      }>;
    };
    const gtSearch = await fetchAllowlistedJson<GtSearchRes>(
      `https://api.geckoterminal.com/api/v2/search/pools?query=${encodeURIComponent(symbolUpper)}&page=1`,
      8_000
    );
    const gtCandidates = (gtSearch?.data || [])
      .map((row) => {
        const idParts = String(row.id || '').split('_');
        const net = idParts[0] || '';
        const ch = normalizeChain(net);
        const liq = Number(row.attributes?.reserve_in_usd || 0);
        const vol = Number(row.attributes?.volume_usd?.h24 || 0);
        const nameSym = String(row.attributes?.name || '').split('/')[0]?.trim().toUpperCase() || '';
        return { row, ch, liq, vol, nameSym };
      })
      .filter(
        (x) =>
          VALID_CHAINS.has(x.ch) &&
          (x.nameSym === symbolUpper || x.nameSym === `W${symbolUpper}`) &&
          x.liq >= 25_000 &&
          x.vol >= 10_000 &&
          Boolean(x.row.attributes?.address)
      )
      .sort((a, b) => b.vol * 0.6 + b.liq * 0.4 - (a.vol * 0.6 + a.liq * 0.4));

    if (gtCandidates.length > 0) {
      const top = gtCandidates[0];
      return {
        chain: top.ch,
        dexId: 'geckoterminal',
        pairAddress: String(top.row.attributes?.address || ''),
        contractAddress: contract || null,
        priceUsd: Number(top.row.attributes?.base_token_price_usd || 0),
        liquidityUsd: top.liq,
        volume24hUsd: top.vol,
      };
    }
    return null;
  }

  pairs.sort(
    (a, b) =>
      Number(b.volume?.h24 || 0) * 0.6 +
      Number(b.liquidity?.usd || 0) * 0.4 -
      (Number(a.volume?.h24 || 0) * 0.6 + Number(a.liquidity?.usd || 0) * 0.4)
  );
  const best = pairs[0];
  if (!best?.pairAddress) return null;

  return {
    chain: normalizeChain(best.chainId || platformChain),
    dexId: String(best.dexId || 'dex'),
    pairAddress: best.pairAddress,
    contractAddress: best.baseToken?.address || contract || null,
    priceUsd: Number(best.priceUsd || 0),
    liquidityUsd: Number(best.liquidity?.usd || 0),
    volume24hUsd: Number(best.volume?.h24 || 0),
  };
}

interface GtTradeRow {
  txHash: string;
  walletAddress: string;
  side: 'buy' | 'sell';
  tokenAmount: number;
  usdValue: number;
  priceUsd: number;
  timestamp: Date;
}

async function fetchGeckoTerminalPoolTrades(chain: string, pairAddress: string): Promise<GtTradeRow[]> {
  const net = gtNetwork(chain);
  const url = `https://api.geckoterminal.com/api/v2/networks/${encodeURIComponent(net)}/pools/${encodeURIComponent(pairAddress)}/trades?trade_volume_in_usd_greater_than=25`;
  type GtRes = {
    data?: Array<{
      attributes?: {
        tx_hash?: string;
        tx_from_address?: string;
        kind?: string;
        volume_in_usd?: string;
        to_token_amount?: string;
        from_token_amount?: string;
        price_to_in_usd?: string;
        price_from_in_usd?: string;
        block_timestamp?: string;
      };
    }>;
  };
  const res = await fetchAllowlistedJson<GtRes>(url, 9_000);
  const rows: GtTradeRow[] = [];
  for (const item of res?.data || []) {
    const attr = item?.attributes;
    if (!attr?.tx_hash || !attr?.tx_from_address) continue;
    const side = String(attr.kind || '').toLowerCase() === 'sell' ? 'sell' : 'buy';
    const usdValue = Number(attr.volume_in_usd || 0);
    if (!Number.isFinite(usdValue) || usdValue < 25) continue;
    const tokenAmount = side === 'buy' ? Number(attr.to_token_amount || 0) : Number(attr.from_token_amount || 0);
    const rawPrice = side === 'buy' ? Number(attr.price_to_in_usd || 0) : Number(attr.price_from_in_usd || 0);
    const priceUsd = rawPrice > 0 ? rawPrice : tokenAmount > 0 ? usdValue / tokenAmount : 0;
    const ts = attr.block_timestamp ? new Date(attr.block_timestamp) : new Date();
    rows.push({
      txHash: attr.tx_hash,
      walletAddress: attr.tx_from_address,
      side,
      tokenAmount: Number.isFinite(tokenAmount) ? tokenAmount : 0,
      usdValue,
      priceUsd: Number.isFinite(priceUsd) ? priceUsd : 0,
      timestamp: Number.isNaN(ts.getTime()) ? new Date() : ts,
    });
  }
  return rows;
}

function classifyWallet(params: {
  totalBuyUsd: number;
  totalSellUsd: number;
  netAccumUsd: number;
  realizedPnlUsd: number;
  tradeCount: number;
  tokensSeen: number;
  wasEarlyBuyer: boolean;
  lastActiveMs: number;
  winRatePct: number;
}): { primary: WalletCategory; labels: Array<{ label: string; score: number; reason: string }>; intelScore: number } {
  const labels: Array<{ label: string; score: number; reason: string }> = [];
  const totalVol = params.totalBuyUsd + params.totalSellUsd;
  const daysSinceActive = (Date.now() - params.lastActiveMs) / 86_400_000;

  if (totalVol >= 50_000 || params.netAccumUsd >= 25_000) {
    labels.push({
      label: 'Whale Wallet',
      score: Math.min(98, 70 + totalVol / 10_000),
      reason: `Substantial observed DEX flow ($${Math.round(totalVol).toLocaleString('en-US')})`,
    });
  }
  if (params.tokensSeen >= 2 || (params.wasEarlyBuyer && params.realizedPnlUsd > 0)) {
    labels.push({
      label: 'Smart Money Wallet',
      score: Math.min(96, 68 + params.tokensSeen * 7 + (params.realizedPnlUsd > 0 ? 10 : 0)),
      reason: `Repeated participation across ${params.tokensSeen} Binance/Bybit mover(s)`,
    });
  }
  if (params.wasEarlyBuyer) {
    labels.push({
      label: 'Early Buyer Wallet',
      score: 78,
      reason: 'Entered below peak observed swap price on a gaining Binance/Bybit token',
    });
  }
  if (params.realizedPnlUsd > 250 || params.winRatePct >= 60) {
    labels.push({
      label: 'Profitable Trader Wallet',
      score: Math.min(95, 65 + params.winRatePct * 0.3),
      reason: `Positive observed realized/mark PnL ($${Math.round(params.realizedPnlUsd).toLocaleString('en-US')})`,
    });
  }
  if (params.tradeCount >= 5) {
    labels.push({
      label: 'High-Activity Wallet',
      score: Math.min(90, 55 + params.tradeCount * 3),
      reason: `${params.tradeCount} observed swaps across tracked pools`,
    });
  }
  if (daysSinceActive >= 30) {
    labels.push({
      label: 'Dormant Wallet',
      score: 60,
      reason: `No observed activity for ${Math.round(daysSinceActive)} days`,
    });
  }

  if (labels.length === 0) {
    labels.push({
      label: 'Early Buyer Wallet',
      score: 52,
      reason: 'Discovered on a gaining CoinMarketCap token listed on Binance/Bybit',
    });
  }

  const primary = (labels[0].label as WalletCategory) || 'Early Buyer Wallet';
  const intelScore = Math.max(
    25,
    Math.min(
      99,
      Math.round(
        38 +
          Math.min(22, totalVol / 4_000) +
          (params.wasEarlyBuyer ? 12 : 0) +
          (params.tokensSeen > 1 ? Math.min(14, (params.tokensSeen - 1) * 7) : 0) +
          (params.realizedPnlUsd > 0 ? 10 : 0) +
          Math.min(8, params.tradeCount)
      )
    )
  );

  return { primary, labels, intelScore };
}

function buildGainDriverSummary(params: {
  symbol: string;
  exchange: string;
  changePct: number;
  volume24hUsd: number;
  liquidityUsd: number;
  earlyBuyers: number;
  netBuyUsd: number;
  windowDays: number;
}): string {
  const exLabel =
    params.exchange === 'both' ? 'Binance & Bybit' : params.exchange === 'binance' ? 'Binance' : 'Bybit';
  const volToLiq = params.liquidityUsd > 0 ? params.volume24hUsd / params.liquidityUsd : 0;
  const parts: string[] = [
    `${params.symbol} (${exLabel}) moved ${params.changePct >= 0 ? '+' : ''}${params.changePct.toFixed(1)}% over ${params.windowDays}D`,
  ];
  if (params.netBuyUsd > 0) {
    parts.push(`net DEX accumulation ~$${Math.round(params.netBuyUsd).toLocaleString('en-US')}`);
  }
  if (params.earlyBuyers > 0) {
    parts.push(`${params.earlyBuyers} early buyer wallet(s) flagged`);
  }
  if (volToLiq >= 1.5) {
    parts.push(`elevated volume/liquidity turnover (${volToLiq.toFixed(1)}x)`);
  }
  return parts.join(' · ');
}

export async function runCmcBinanceBybitDiscovery(params?: {
  windowDays?: number;
  exchange?: ExchangeFilter;
  maxTokens?: number;
}): Promise<DiscoveryRunResponse> {
  if (discoveryInFlight) {
    return discoveryInFlight;
  }

  discoveryInFlight = (async (): Promise<DiscoveryRunResponse> => {
    const startMs = Date.now();
    const rawWindow = Number(params?.windowDays || 1);
    const windowDays: DiscoveryWindowDays =
      rawWindow === 3 || rawWindow === 7 || rawWindow === 30 || rawWindow === 90 ? rawWindow : 1;
    const exchangeFilter: ExchangeFilter =
      params?.exchange === 'binance' || params?.exchange === 'bybit' || params?.exchange === 'both'
        ? params.exchange
        : 'all';
    const maxTokens = Math.min(18, Math.max(4, Number(params?.maxTokens || 10)));

    const sourcesUsed = ['CoinMarketCap data-api v3'];
    const { binance, bybit } = await getBinanceBybitSymbolMaps(false);
    if (binance.size > 0) sourcesUsed.push('Binance Spot 24h Tickers');
    if (bybit.size > 0) sourcesUsed.push('Bybit Spot v5 Tickers');

    const sortField = cmcSortFieldForWindow(windowDays);
    const [mcapList, gainersList] = await Promise.all([
      fetchAllowlistedJson<CmcListingApiResponse>(
        'https://api.coinmarketcap.com/data-api/v3/cryptocurrency/listing?start=1&limit=350&sortBy=market_cap&sortType=desc&convert=USD&cryptoType=all&tagType=all&audited=false&aux=cmc_rank,volume_24h,platform',
        12_000
      ),
      fetchAllowlistedJson<CmcListingApiResponse>(
        `https://api.coinmarketcap.com/data-api/v3/cryptocurrency/listing?start=1&limit=200&sortBy=${sortField}&sortType=desc&convert=USD&cryptoType=all&tagType=all&audited=false&aux=cmc_rank,volume_24h,platform`,
        12_000
      ),
    ]);

    const cmcBySymbol = new Map<string, CmcListingItem>();
    for (const item of [
      ...(mcapList?.data?.cryptoCurrencyList || []),
      ...(gainersList?.data?.cryptoCurrencyList || []),
    ]) {
      const sym = String(item?.symbol || '').toUpperCase();
      if (!sym || STABLE_OR_EXCLUDED.has(sym)) continue;
      if (!cmcBySymbol.has(sym)) {
        cmcBySymbol.set(sym, item);
      }
    }

    const cmcFetchedCount = cmcBySymbol.size;
    let binanceMatchedCount = 0;
    let bybitMatchedCount = 0;

    type MatchedCandidate = {
      item: CmcListingItem;
      symbol: string;
      isBinance: boolean;
      isBybit: boolean;
      exchange: 'binance' | 'bybit' | 'both';
      priceUsd: number;
      volume24hUsd: number;
      marketCapUsd: number;
      changePct: number;
      change24hPct: number;
    };

    const matched: MatchedCandidate[] = [];
    const useDirectExchangeFilter = binance.size > 0 || bybit.size > 0;

    if (useDirectExchangeFilter) {
      for (const [sym, item] of cmcBySymbol.entries()) {
        const isBinance = binance.has(sym);
        const isBybit = bybit.has(sym);
        if (!isBinance && !isBybit) continue;
        if (isBinance) binanceMatchedCount += 1;
        if (isBybit) bybitMatchedCount += 1;

        const ex: 'binance' | 'bybit' | 'both' = isBinance && isBybit ? 'both' : isBinance ? 'binance' : 'bybit';
        if (exchangeFilter === 'binance' && !isBinance) continue;
        if (exchangeFilter === 'bybit' && !isBybit) continue;
        if (exchangeFilter === 'both' && ex !== 'both') continue;

        const q = item.quotes?.[0];
        const bInfo = binance.get(sym);
        const yInfo = bybit.get(sym);
        const priceUsd = Number(q?.price || bInfo?.price || yInfo?.price || 0);
        const vol = Number(q?.volume24h || Math.max(bInfo?.volumeUsd || 0, yInfo?.volumeUsd || 0));
        if (priceUsd <= 0 || vol < 500_000) continue;

        const change24hPct = Number(q?.percentChange24h ?? bInfo?.change24hPct ?? yInfo?.change24hPct ?? 0);
        const changePct = getCmcChangeForWindow(q, windowDays);

        matched.push({
          item,
          symbol: sym,
          isBinance,
          isBybit,
          exchange: ex,
          priceUsd,
          volume24hUsd: vol,
          marketCapUsd: Number(q?.marketCap || 0),
          changePct,
          change24hPct,
        });
      }
    } else {
      // Fallback: check top CMC movers via market-pairs/latest for Binance/Bybit listings
      const topCandidates = [...cmcBySymbol.values()]
        .filter((c) => Number(c.quotes?.[0]?.volume24h || 0) >= 1_000_000)
        .sort((a, b) => getCmcChangeForWindow(b.quotes?.[0], windowDays) - getCmcChangeForWindow(a.quotes?.[0], windowDays))
        .slice(0, 24);
      for (const item of topCandidates) {
        const pairCheck = await verifyCmcBinanceBybitFallback(item.slug);
        if (!pairCheck.isBinance && !pairCheck.isBybit) continue;
        if (pairCheck.isBinance) binanceMatchedCount += 1;
        if (pairCheck.isBybit) bybitMatchedCount += 1;
        const ex: 'binance' | 'bybit' | 'both' =
          pairCheck.isBinance && pairCheck.isBybit ? 'both' : pairCheck.isBinance ? 'binance' : 'bybit';
        if (exchangeFilter === 'binance' && !pairCheck.isBinance) continue;
        if (exchangeFilter === 'bybit' && !pairCheck.isBybit) continue;
        if (exchangeFilter === 'both' && ex !== 'both') continue;
        const q = item.quotes?.[0];
        matched.push({
          item,
          symbol: item.symbol.toUpperCase(),
          isBinance: pairCheck.isBinance,
          isBybit: pairCheck.isBybit,
          exchange: ex,
          priceUsd: Number(q?.price || 0),
          volume24hUsd: Number(q?.volume24h || 0),
          marketCapUsd: Number(q?.marketCap || 0),
          changePct: getCmcChangeForWindow(q, windowDays),
          change24hPct: Number(q?.percentChange24h || 0),
        });
      }
    }

    // Prioritize real liquid positive gainers with on-chain contract addresses (avoiding anomalous delisted spikes)
    matched.sort((a, b) => {
      const aOkVol = a.volume24hUsd >= 5_000_000 ? 1 : 0;
      const bOkVol = b.volume24hUsd >= 5_000_000 ? 1 : 0;
      const aHasPlatform = a.item.platform?.token_address ? 1 : 0;
      const bHasPlatform = b.item.platform?.token_address ? 1 : 0;
      const aAnom = Math.abs(a.changePct) > 400 ? 1 : 0;
      const bAnom = Math.abs(b.changePct) > 400 ? 1 : 0;
      if (aAnom !== bAnom) return aAnom - bAnom;
      if (bHasPlatform !== aHasPlatform) return bHasPlatform - aHasPlatform;
      if (bOkVol !== aOkVol) return bOkVol - aOkVol;
      if (b.changePct !== a.changePct) return b.changePct - a.changePct;
      return b.volume24hUsd - a.volume24hUsd;
    });

    const selected = matched.slice(0, maxTokens);
    const snapshotDate = new Date().toISOString().slice(0, 10);

    // Preload existing tracked wallet keys to count newly discovered wallets accurately
    const existingWalletRows = await db
      .select({ address: trackedWallets.address, chain: trackedWallets.chain })
      .from(trackedWallets);
    const existingWalletSet = new Set(existingWalletRows.map((w) => `${w.address.toLowerCase()}|${w.chain}`));

    let tokensSaved = 0;
    let walletsDiscovered = 0;
    let newWalletsSaved = 0;
    let transactionsSaved = 0;
    let alertsCreated = 0;
    let connectionsCreated = 0;

    if (selected.length > 0) {
      sourcesUsed.push('DexScreener Pair Resolver', 'GeckoTerminal On-Chain Swaps');
    }

    // Process tokens in small batches of 3 to respect upstream rate limits
    for (let i = 0; i < selected.length; i += 3) {
      const batch = selected.slice(i, i + 3);
      await Promise.all(
        batch.map(async (cand) => {
          const dexMatch = await resolveDexPoolForCmcToken(cand.item);
          const chain = dexMatch?.chain || normalizeChain(cand.item.platform?.name);
          const contract = dexMatch?.contractAddress || cand.item.platform?.token_address || null;
          const listedExchanges = [
            ...(cand.isBinance ? ['Binance'] : []),
            ...(cand.isBybit ? ['Bybit'] : []),
          ];

          await db
            .insert(tokenRegistry)
            .values({
              symbol: cand.symbol,
              name: cand.item.name,
              cmcId: cand.item.id,
              cmcSlug: cand.item.slug,
              cmcRank: cand.item.cmcRank,
              chain,
              contractAddress: contract,
              dexPairAddress: dexMatch?.pairAddress || null,
              dexId: dexMatch?.dexId || null,
              listedExchanges,
              isBinanceListed: cand.isBinance,
              isBybitListed: cand.isBybit,
              priceUsd: dexMatch?.priceUsd || cand.priceUsd,
              marketCapUsd: cand.marketCapUsd,
              volume24hUsd: cand.volume24hUsd,
              liquidityUsd: dexMatch?.liquidityUsd || 0,
              change24hPct: cand.change24hPct,
              sourcePlatform: 'coinmarketcap',
              metadataJson: {
                cmcPlatformName: cand.item.platform?.name || null,
                windowDays,
                lastChangePct: cand.changePct,
              },
              lastSyncedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [tokenRegistry.symbol, tokenRegistry.chain],
              set: {
                name: cand.item.name,
                cmcId: cand.item.id,
                cmcSlug: cand.item.slug,
                cmcRank: cand.item.cmcRank,
                contractAddress: contract,
                dexPairAddress: dexMatch?.pairAddress || null,
                dexId: dexMatch?.dexId || null,
                listedExchanges,
                isBinanceListed: cand.isBinance,
                isBybitListed: cand.isBybit,
                priceUsd: dexMatch?.priceUsd || cand.priceUsd,
                marketCapUsd: cand.marketCapUsd,
                volume24hUsd: cand.volume24hUsd,
                liquidityUsd: dexMatch?.liquidityUsd || 0,
                change24hPct: cand.change24hPct,
                lastSyncedAt: new Date(),
              },
            });
          tokensSaved += 1;

          const trades = dexMatch ? await fetchGeckoTerminalPoolTrades(chain, dexMatch.pairAddress) : [];

          // Aggregate per wallet
          const walletAgg = new Map<
            string,
            {
              buyTokens: number;
              buyUsd: number;
              sellTokens: number;
              sellUsd: number;
              buyCount: number;
              sellCount: number;
              firstTs: Date;
              lastTs: Date;
              minBuyPrice: number;
              maxSellPrice: number;
            }
          >();
          let peakPrice = dexMatch?.priceUsd || cand.priceUsd;
          let netBuyUsdTotal = 0;

          for (const tr of trades) {
            if (tr.priceUsd > peakPrice) peakPrice = tr.priceUsd;
            const key = tr.walletAddress;
            const cur = walletAgg.get(key) || {
              buyTokens: 0,
              buyUsd: 0,
              sellTokens: 0,
              sellUsd: 0,
              buyCount: 0,
              sellCount: 0,
              firstTs: tr.timestamp,
              lastTs: tr.timestamp,
              minBuyPrice: Infinity,
              maxSellPrice: 0,
            };
            if (tr.timestamp < cur.firstTs) cur.firstTs = tr.timestamp;
            if (tr.timestamp > cur.lastTs) cur.lastTs = tr.timestamp;
            if (tr.side === 'buy') {
              cur.buyTokens += tr.tokenAmount;
              cur.buyUsd += tr.usdValue;
              cur.buyCount += 1;
              netBuyUsdTotal += tr.usdValue;
              if (tr.priceUsd > 0 && tr.priceUsd < cur.minBuyPrice) cur.minBuyPrice = tr.priceUsd;
            } else {
              cur.sellTokens += tr.tokenAmount;
              cur.sellUsd += tr.usdValue;
              cur.sellCount += 1;
              netBuyUsdTotal -= tr.usdValue;
              if (tr.priceUsd > cur.maxSellPrice) cur.maxSellPrice = tr.priceUsd;
            }
            walletAgg.set(key, cur);
          }

          // Top wallets by total USD volume (buy + sell), keep up to 18 per token
          const topWallets = [...walletAgg.entries()]
            .sort((a, b) => b[1].buyUsd + b[1].sellUsd - (a[1].buyUsd + a[1].sellUsd))
            .slice(0, 18);

          let earlyBuyersCount = 0;
          const accumulatingAddresses: Array<{ addr: string; usd: number }> = [];
          const currentPrice = dexMatch?.priceUsd || cand.priceUsd;

          for (const [walletAddr, agg] of topWallets) {
            const addrNorm = chain === 'solana' ? walletAddr : walletAddr.toLowerCase();
            const exTag = KNOWN_EXCHANGE_LABELS[addrNorm.toLowerCase()] || null;
            const avgBuyPrice = agg.buyTokens > 0 ? agg.buyUsd / agg.buyTokens : currentPrice;
            const avgSellPrice = agg.sellTokens > 0 ? agg.sellUsd / agg.sellTokens : 0;
            const wasEarlyBuyer =
              agg.buyCount > 0 &&
              peakPrice > 0 &&
              (avgBuyPrice <= peakPrice * 0.96 || (agg.minBuyPrice !== Infinity && agg.minBuyPrice <= peakPrice * 0.92));
            const matchedQty = Math.min(agg.buyTokens, agg.sellTokens);
            const rawRealized =
              matchedQty > 0 && avgSellPrice > 0
                ? matchedQty * (avgSellPrice - avgBuyPrice) - (agg.buyUsd + agg.sellUsd) * (FEE_RATE / 2)
                : 0;
            const netQty = Math.max(0, agg.buyTokens - agg.sellTokens);
            const unrealizedPnl = netQty > 0 ? netQty * (currentPrice - avgBuyPrice) : 0;
            const wasProfitableSeller = agg.sellCount > 0 && rawRealized > 0;
            const netAccumUsd = agg.buyUsd - agg.sellUsd;
            const estValueUsd = netQty * currentPrice;

            if (wasEarlyBuyer) earlyBuyersCount += 1;
            if (netAccumUsd >= 1_000) accumulatingAddresses.push({ addr: addrNorm, usd: netAccumUsd });

            const existingKey = `${addrNorm.toLowerCase()}|${chain}`;
            const isNew = !existingWalletSet.has(existingKey);

            const classification = classifyWallet({
              totalBuyUsd: agg.buyUsd,
              totalSellUsd: agg.sellUsd,
              netAccumUsd,
              realizedPnlUsd: rawRealized,
              tradeCount: agg.buyCount + agg.sellCount,
              tokensSeen: 1,
              wasEarlyBuyer,
              lastActiveMs: agg.lastTs.getTime(),
              winRatePct: rawRealized > 0 ? 68 : unrealizedPnl > 0 ? 58 : 42,
            });

            await db
              .insert(trackedWallets)
              .values({
                address: addrNorm,
                chain,
                primaryCategory: classification.primary,
                intelligenceScore: classification.intelScore,
                estimatedPortfolioUsd: Math.max(estValueUsd, Math.max(0, netAccumUsd)),
                totalBuyVolumeUsd: agg.buyUsd,
                totalSellVolumeUsd: agg.sellUsd,
                netAccumulatedUsd: netAccumUsd,
                tokenConcentrationPct: 100,
                tradeCount: agg.buyCount + agg.sellCount,
                tokensSeenCount: 1,
                repeatTokenWins: rawRealized > 0 ? 1 : 0,
                isExchangeWallet: Boolean(exTag),
                exchangeTag: exTag,
                explorerUrl: getExplorerWalletUrl(chain, addrNorm),
                firstSeenAt: agg.firstTs,
                lastActiveAt: agg.lastTs,
                lastMonitoredAt: new Date(),
              })
              .onConflictDoUpdate({
                target: [trackedWallets.address, trackedWallets.chain],
                set: {
                  totalBuyVolumeUsd: sql`GREATEST(${trackedWallets.totalBuyVolumeUsd}, ${agg.buyUsd})`,
                  totalSellVolumeUsd: sql`GREATEST(${trackedWallets.totalSellVolumeUsd}, ${agg.sellUsd})`,
                  netAccumulatedUsd: sql`${trackedWallets.netAccumulatedUsd} + ${netAccumUsd * 0.25}`,
                  tradeCount: sql`GREATEST(${trackedWallets.tradeCount}, ${agg.buyCount + agg.sellCount})`,
                  intelligenceScore: sql`GREATEST(${trackedWallets.intelligenceScore}, ${classification.intelScore})`,
                  lastActiveAt: agg.lastTs,
                  lastMonitoredAt: new Date(),
                  updatedAt: new Date(),
                },
              });

            if (isNew) {
              existingWalletSet.add(existingKey);
              newWalletsSaved += 1;
            }
            walletsDiscovered += 1;

            for (const lbl of classification.labels) {
              await db
                .insert(walletLabels)
                .values({
                  walletAddress: addrNorm,
                  chain,
                  label: lbl.label,
                  confidenceScore: lbl.score,
                  reason: lbl.reason,
                  assignedBy: 'system',
                })
                .onConflictDoUpdate({
                  target: [walletLabels.walletAddress, walletLabels.chain, walletLabels.label],
                  set: {
                    confidenceScore: sql`GREATEST(${walletLabels.confidenceScore}, ${lbl.score})`,
                    reason: lbl.reason,
                    updatedAt: new Date(),
                  },
                });
            }

            await db
              .insert(walletDiscoveries)
              .values({
                walletAddress: addrNorm,
                chain,
                tokenSymbol: cand.symbol,
                tokenContract: contract,
                exchange: cand.exchange,
                windowDays,
                buyAmountTokens: agg.buyTokens,
                buyAmountUsd: agg.buyUsd,
                sellAmountUsd: agg.sellUsd,
                netAccumulatedUsd: netAccumUsd,
                estimatedRealizedPnlUsd: rawRealized,
                avgBuyPriceUsd: avgBuyPrice,
                peakPriceUsd: peakPrice,
                wasEarlyBuyer,
                wasProfitableSeller,
                tokenGainPctAtDiscovery: cand.changePct,
                discoveryReason: wasEarlyBuyer
                  ? `Early buyer on ${cand.symbol} (${cand.exchange.toUpperCase()}) during ${cand.changePct >= 0 ? '+' : ''}${cand.changePct.toFixed(1)}% ${windowDays}D move`
                  : `High-volume trader on ${cand.symbol} (${cand.exchange.toUpperCase()})`,
              })
              .onConflictDoUpdate({
                target: [
                  walletDiscoveries.walletAddress,
                  walletDiscoveries.chain,
                  walletDiscoveries.tokenSymbol,
                  walletDiscoveries.windowDays,
                ],
                set: {
                  buyAmountTokens: agg.buyTokens,
                  buyAmountUsd: agg.buyUsd,
                  sellAmountUsd: agg.sellUsd,
                  netAccumulatedUsd: netAccumUsd,
                  estimatedRealizedPnlUsd: rawRealized,
                  avgBuyPriceUsd: avgBuyPrice,
                  peakPriceUsd: peakPrice,
                  wasEarlyBuyer,
                  wasProfitableSeller,
                  tokenGainPctAtDiscovery: cand.changePct,
                  discoveredAt: new Date(),
                },
              });

            const trend: AccumulationTrend =
              netAccumUsd >= 10_000
                ? 'Strong increase'
                : netAccumUsd >= 2_000
                ? 'Increasing'
                : netAccumUsd < -2_000
                ? 'Distributing'
                : 'Stable';

            await db
              .insert(walletHoldings)
              .values({
                walletAddress: addrNorm,
                chain,
                tokenSymbol: cand.symbol,
                tokenContract: contract,
                estimatedQty: netQty,
                avgEntryPriceUsd: avgBuyPrice,
                currentPriceUsd: currentPrice,
                estimatedValueUsd: estValueUsd,
                unrealizedPnlUsd: unrealizedPnl,
                unrealizedPnlPct: avgBuyPrice > 0 ? ((currentPrice - avgBuyPrice) / avgBuyPrice) * 100 : 0,
                realizedPnlUsd: rawRealized,
                buyTxCount: agg.buyCount,
                sellTxCount: agg.sellCount,
                concentrationPct: 100,
                accumulationTrend: trend,
                firstBoughtAt: agg.firstTs,
                lastTxAt: agg.lastTs,
              })
              .onConflictDoUpdate({
                target: [walletHoldings.walletAddress, walletHoldings.chain, walletHoldings.tokenSymbol],
                set: {
                  estimatedQty: netQty,
                  avgEntryPriceUsd: avgBuyPrice,
                  currentPriceUsd: currentPrice,
                  estimatedValueUsd: estValueUsd,
                  unrealizedPnlUsd: unrealizedPnl,
                  unrealizedPnlPct: avgBuyPrice > 0 ? ((currentPrice - avgBuyPrice) / avgBuyPrice) * 100 : 0,
                  realizedPnlUsd: rawRealized,
                  buyTxCount: agg.buyCount,
                  sellTxCount: agg.sellCount,
                  accumulationTrend: trend,
                  lastTxAt: agg.lastTs,
                  updatedAt: new Date(),
                },
              });

            // Save notable alerts (whale accumulation / exchange movements)
            if (Math.abs(netAccumUsd) >= 15_000 || exTag) {
              const alertType = exTag
                ? netAccumUsd >= 0
                  ? 'exchange_outflow'
                  : 'exchange_inflow'
                : netAccumUsd > 0
                ? 'whale_accumulation'
                : 'wallet_transfer';
              const usdVal = Math.max(agg.buyUsd, agg.sellUsd);
              const alertKey = `${alertType}|${chain}|${cand.symbol}|${addrNorm}|${snapshotDate}`;
              await db
                .insert(whaleAlerts)
                .values({
                  alertKey,
                  alertType,
                  severity: usdVal >= 50_000 ? 'critical' : usdVal >= 20_000 ? 'high' : 'medium',
                  chain,
                  tokenSymbol: cand.symbol,
                  walletAddress: addrNorm,
                  exchangeTag: exTag,
                  amountTokens: agg.buyTokens > agg.sellTokens ? agg.buyTokens : agg.sellTokens,
                  usdValue: usdVal,
                  title: exTag
                    ? `${exTag} ${alertType === 'exchange_outflow' ? 'outflow' : 'inflow'} on ${cand.symbol}`
                    : `${netAccumUsd > 0 ? 'Smart accumulation' : 'Large movement'} on ${cand.symbol}`,
                  summary: `Wallet ${addrNorm.slice(0, 8)}...${addrNorm.slice(-6)} recorded $${Math.round(usdVal).toLocaleString('en-US')} flow (${cand.exchange.toUpperCase()} listed coin via CMC).`,
                  interpretationNote:
                    'On-chain swap/movement signal; exchange deposits do not prove a sale occurred.',
                  explorerUrl: getExplorerWalletUrl(chain, addrNorm),
                })
                .onConflictDoNothing();
              alertsCreated += 1;
            }
          }

          // Persist individual recent swaps (up to 40 largest per token)
          const topSwaps = [...trades].sort((a, b) => b.usdValue - a.usdValue).slice(0, 40);
          for (const tr of topSwaps) {
            const addrNorm = chain === 'solana' ? tr.walletAddress : tr.walletAddress.toLowerCase();
            const exTag = KNOWN_EXCHANGE_LABELS[addrNorm.toLowerCase()] || null;
            const txType = exTag
              ? tr.side === 'buy'
                ? 'exchange_outflow'
                : 'exchange_inflow'
              : tr.side;
            await db
              .insert(walletTransactions)
              .values({
                txHash: tr.txHash,
                chain,
                walletAddress: addrNorm,
                tokenSymbol: cand.symbol,
                tokenContract: contract,
                pairAddress: dexMatch?.pairAddress || null,
                txType,
                tokenAmount: tr.tokenAmount,
                usdValue: tr.usdValue,
                pricePerTokenUsd: tr.priceUsd,
                isEarlyEntry: tr.side === 'buy' && peakPrice > 0 && tr.priceUsd <= peakPrice * 0.94,
                isPeakExit: tr.side === 'sell' && peakPrice > 0 && tr.priceUsd >= peakPrice * 0.96,
                exchangeTag: exTag,
                explorerTxUrl: getExplorerTxUrl(chain, tr.txHash),
                blockTimestamp: tr.timestamp,
                source: 'geckoterminal',
              })
              .onConflictDoNothing();
            transactionsSaved += 1;
          }

          // Persist co-accumulation links among top accumulating wallets on the same token
          if (accumulatingAddresses.length >= 2) {
            const sortedAcc = accumulatingAddresses.sort((a, b) => b.usd - a.usd).slice(0, 5);
            for (let x = 0; x < sortedAcc.length; x++) {
              for (let y = x + 1; y < sortedAcc.length; y++) {
                const [src, dst] =
                  sortedAcc[x].addr < sortedAcc[y].addr
                    ? [sortedAcc[x], sortedAcc[y]]
                    : [sortedAcc[y], sortedAcc[x]];
                await db
                  .insert(walletConnections)
                  .values({
                    sourceWallet: src.addr,
                    targetWallet: dst.addr,
                    chain,
                    tokenSymbol: cand.symbol,
                    relationType: 'co_accumulated',
                    transferCount: 1,
                    totalUsdMoved: src.usd + dst.usd,
                    confidenceNote: 'Transaction-linked / co-accumulating addresses (not confirmed common ownership)',
                  })
                  .onConflictDoUpdate({
                    target: [
                      walletConnections.sourceWallet,
                      walletConnections.targetWallet,
                      walletConnections.chain,
                      walletConnections.tokenSymbol,
                      walletConnections.relationType,
                    ],
                    set: {
                      transferCount: sql`${walletConnections.transferCount} + 1`,
                      totalUsdMoved: sql`GREATEST(${walletConnections.totalUsdMoved}, ${src.usd + dst.usd})`,
                      lastSeenAt: new Date(),
                    },
                  });
                connectionsCreated += 1;
              }
            }
          }

          const driverSummary = buildGainDriverSummary({
            symbol: cand.symbol,
            exchange: cand.exchange,
            changePct: cand.changePct,
            volume24hUsd: cand.volume24hUsd,
            liquidityUsd: dexMatch?.liquidityUsd || 0,
            earlyBuyers: earlyBuyersCount,
            netBuyUsd: netBuyUsdTotal,
            windowDays,
          });

          await db
            .insert(topGainerSnapshots)
            .values({
              snapshotDate,
              windowDays,
              exchange: cand.exchange,
              symbol: cand.symbol,
              tokenName: cand.item.name,
              chain,
              contractAddress: contract,
              dexPairAddress: dexMatch?.pairAddress || null,
              cmcId: cand.item.id,
              cmcRank: cand.item.cmcRank,
              priceUsd: currentPrice,
              changePct: cand.changePct,
              volume24hUsd: cand.volume24hUsd,
              liquidityUsd: dexMatch?.liquidityUsd || 0,
              gainDriverSummary: driverSummary,
              source: 'coinmarketcap',
            })
            .onConflictDoUpdate({
              target: [
                topGainerSnapshots.snapshotDate,
                topGainerSnapshots.windowDays,
                topGainerSnapshots.symbol,
                topGainerSnapshots.chain,
              ],
              set: {
                priceUsd: currentPrice,
                changePct: cand.changePct,
                volume24hUsd: cand.volume24hUsd,
                liquidityUsd: dexMatch?.liquidityUsd || 0,
                gainDriverSummary: driverSummary,
                capturedAt: new Date(),
              },
            });
        })
      );
    }

    // Recompute wallet cross-token counts, accumulation signals, and performance metrics
    await rebuildAccumulationSignalsAndPerformance();

    const durationMs = Date.now() - startMs;
    return {
      ok: true,
      windowDays,
      exchangeFilter,
      cmcFetchedCount,
      binanceMatchedCount,
      bybitMatchedCount,
      tokensSaved,
      walletsDiscovered,
      newWalletsSaved,
      transactionsSaved,
      alertsCreated,
      connectionsCreated,
      durationMs,
      sourcesUsed,
      message: `Synced ${tokensSaved} CoinMarketCap tokens strictly listed on Binance/Bybit and persisted ${walletsDiscovered} buyer/holder wallets (${newWalletsSaved} newly discovered).`,
    };
  })().finally(() => {
    discoveryInFlight = null;
  });

  return discoveryInFlight;
}

async function rebuildAccumulationSignalsAndPerformance(): Promise<{
  walletsEvaluated: number;
  avgWinRatePct: number;
  totalTrackedPnlUsd: number;
}> {
  const [holdings, tokens, labels, wallets] = await Promise.all([
    db.select().from(walletHoldings),
    db.select().from(tokenRegistry),
    db.select().from(walletLabels),
    db.select().from(trackedWallets),
  ]);

  const tokenMap = new Map<string, (typeof tokens)[number]>();
  for (const t of tokens) tokenMap.set(`${t.symbol}|${t.chain}`, t);

  const labelMap = new Map<string, Set<string>>();
  for (const l of labels) {
    const k = `${l.walletAddress}|${l.chain}`;
    const s = labelMap.get(k) || new Set<string>();
    s.add(l.label);
    labelMap.set(k, s);
  }

  // Group holdings by token for multi-wallet accumulation radar
  const byToken = new Map<string, typeof holdings>();
  const byWallet = new Map<string, typeof holdings>();
  for (const h of holdings) {
    const tk = `${h.tokenSymbol}|${h.chain}`;
    const tl = byToken.get(tk) || [];
    tl.push(h);
    byToken.set(tk, tl);

    const wk = `${h.walletAddress}|${h.chain}`;
    const wl = byWallet.get(wk) || [];
    wl.push(h);
    byWallet.set(wk, wl);
  }

  for (const [tk, list] of byToken.entries()) {
    const token = tokenMap.get(tk);
    if (!token) continue;
    let smartCount = 0;
    let whaleCount = 0;
    let repeatBuyers = 0;
    let totalAccUsd = 0;
    let netFlowUsd = 0;

    for (const h of list) {
      const lbls = labelMap.get(`${h.walletAddress}|${h.chain}`);
      if (lbls?.has('Smart Money Wallet') || lbls?.has('Early Buyer Wallet')) smartCount += 1;
      if (lbls?.has('Whale Wallet')) whaleCount += 1;
      if (h.buyTxCount >= 2) repeatBuyers += 1;
      totalAccUsd += Math.max(0, h.estimatedValueUsd);
      netFlowUsd += h.estimatedValueUsd + h.realizedPnlUsd;
    }

    const trend: AccumulationTrend =
      smartCount >= 4 && netFlowUsd > 25_000
        ? 'Strong increase'
        : smartCount >= 2 && netFlowUsd > 5_000
        ? 'Increasing'
        : netFlowUsd < -5_000
        ? 'Distributing'
        : 'Stable';

    const status: IntelligenceStatus =
      trend === 'Strong increase' || (list.length >= 6 && whaleCount >= 2)
        ? 'High priority'
        : trend === 'Increasing' || list.length >= 3
        ? 'High interest'
        : 'Monitoring';

    const candidateScore = Math.max(
      10,
      Math.min(
        98,
        Math.round(
          25 +
            Math.min(28, list.length * 2.5) +
            Math.min(20, smartCount * 3.2) +
            Math.min(12, whaleCount * 3) +
            Math.min(10, repeatBuyers * 2) +
            (token.change24hPct > 0.2 ? 6 : 0)
        )
      )
    );

    const ex: 'binance' | 'bybit' | 'both' =
      token.isBinanceListed && token.isBybitListed
        ? 'both'
        : token.isBinanceListed
        ? 'binance'
        : 'bybit';

    await db
      .insert(tokenAccumulationSignals)
      .values({
        tokenSymbol: token.symbol,
        chain: token.chain,
        exchange: ex,
        trackedWalletsHolding: list.length,
        smartWalletsCount: smartCount,
        whaleWalletsCount: whaleCount,
        repeatBuyersCount: repeatBuyers,
        totalAccumulatedUsd: totalAccUsd,
        netFlow24hUsd: netFlowUsd,
        liquidityUsd: token.liquidityUsd,
        volume24hUsd: token.volume24hUsd,
        change24hPct: token.change24hPct,
        accumulationTrend: trend,
        intelligenceStatus: status,
        candidateScore,
        isNextDayCandidate: status !== 'Monitoring' && token.change24hPct >= -2,
        signalReason: `${list.length} tracked wallet(s) (${smartCount} smart/early, ${whaleCount} whale) active on ${ex.toUpperCase()}-listed ${token.symbol}`,
        evaluatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [tokenAccumulationSignals.tokenSymbol, tokenAccumulationSignals.chain],
        set: {
          trackedWalletsHolding: list.length,
          smartWalletsCount: smartCount,
          whaleWalletsCount: whaleCount,
          repeatBuyersCount: repeatBuyers,
          totalAccumulatedUsd: totalAccUsd,
          netFlow24hUsd: netFlowUsd,
          liquidityUsd: token.liquidityUsd,
          volume24hUsd: token.volume24hUsd,
          change24hPct: token.change24hPct,
          accumulationTrend: trend,
          intelligenceStatus: status,
          candidateScore,
          isNextDayCandidate: status !== 'Monitoring' && token.change24hPct >= -2,
          signalReason: `${list.length} tracked wallet(s) (${smartCount} smart/early, ${whaleCount} whale) active on ${ex.toUpperCase()}-listed ${token.symbol}`,
          evaluatedAt: new Date(),
          updatedAt: new Date(),
        },
      });
  }

  let winRateSum = 0;
  let totalPnlAll = 0;
  let walletsEvaluated = 0;

  for (const w of wallets) {
    const wk = `${w.address}|${w.chain}`;
    const list = byWallet.get(wk) || [];
    const tokensSeen = Math.max(1, list.length);
    let realizedSum = 0;
    let unrealizedSum = 0;
    let profitableCount = 0;
    let earlyCount = 0;
    let totalHoldingHours = 0;
    let estPortfolio = 0;

    for (const h of list) {
      realizedSum += h.realizedPnlUsd;
      unrealizedSum += h.unrealizedPnlUsd;
      estPortfolio += Math.max(0, h.estimatedValueUsd);
      if (h.realizedPnlUsd + h.unrealizedPnlUsd > 0) profitableCount += 1;
      if (h.avgEntryPriceUsd > 0 && h.currentPriceUsd >= h.avgEntryPriceUsd * 1.01) earlyCount += 1;
      const hrs = Math.max(0.25, (h.lastTxAt.getTime() - h.firstBoughtAt.getTime()) / 3_600_000);
      totalHoldingHours += hrs;
    }

    const winRatePct = list.length > 0 ? (profitableCount / list.length) * 100 : 0;
    const earlyRatePct = list.length > 0 ? (earlyCount / list.length) * 100 : 0;
    const avgHoldHrs = list.length > 0 ? totalHoldingHours / list.length : 0;
    const whaleScore = Math.min(
      100,
      Math.round((w.totalBuyVolumeUsd + w.totalSellVolumeUsd) / 2_000 + w.tradeCount * 2)
    );
    const histAccuracy = list.length > 0 ? Math.min(100, winRatePct * 0.65 + earlyRatePct * 0.35) : 0;

    await db
      .update(trackedWallets)
      .set({
        tokensSeenCount: tokensSeen,
        estimatedPortfolioUsd: Math.max(estPortfolio, Math.max(0, w.netAccumulatedUsd)),
        repeatTokenWins: profitableCount,
        lastMonitoredAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(trackedWallets.address, w.address), eq(trackedWallets.chain, w.chain)));

    await db
      .insert(walletPerformance)
      .values({
        walletAddress: w.address,
        chain: w.chain,
        winRatePct,
        realizedPnlUsd: realizedSum,
        unrealizedPnlUsd: unrealizedSum,
        earlyEntryRatePct: earlyRatePct,
        avgHoldingHours: avgHoldHrs,
        whaleActivityScore: whaleScore,
        historicalAccuracyPct: histAccuracy,
        evaluatedPositions: list.length,
        profitablePositions: profitableCount,
        evaluatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [walletPerformance.walletAddress, walletPerformance.chain],
        set: {
          winRatePct,
          realizedPnlUsd: realizedSum,
          unrealizedPnlUsd: unrealizedSum,
          earlyEntryRatePct: earlyRatePct,
          avgHoldingHours: avgHoldHrs,
          whaleActivityScore: whaleScore,
          historicalAccuracyPct: histAccuracy,
          evaluatedPositions: list.length,
          profitablePositions: profitableCount,
          evaluatedAt: new Date(),
          updatedAt: new Date(),
        },
      });

    winRateSum += winRatePct;
    totalPnlAll += realizedSum + unrealizedSum;
    walletsEvaluated += 1;
  }

  return {
    walletsEvaluated,
    avgWinRatePct: walletsEvaluated > 0 ? winRateSum / walletsEvaluated : 0,
    totalTrackedPnlUsd: totalPnlAll,
  };
}

export async function runDailyWalletMonitoring(): Promise<MonitorRunResponse> {
  const started = Date.now();
  const perfSummary = await rebuildAccumulationSignalsAndPerformance();

  const [tokens, signals, alerts, wallets, perfs] = await Promise.all([
    db.select().from(tokenRegistry),
    db.select().from(tokenAccumulationSignals),
    db.select().from(whaleAlerts),
    db.select().from(trackedWallets),
    db.select().from(walletPerformance),
  ]);

  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const weekKey = `${now.getUTCFullYear()}-W${String(Math.ceil((now.getUTCDate() + 6) / 7)).padStart(2, '0')}`;
  const monthKey = today.slice(0, 7);

  const binanceCount = tokens.filter((t) => t.isBinanceListed).length;
  const bybitCount = tokens.filter((t) => t.isBybitListed).length;
  const highPriority = signals.filter((s) => s.intelligenceStatus === 'High priority').length;
  const avgEarly =
    perfs.length > 0 ? perfs.reduce((a, b) => a + b.earlyEntryRatePct, 0) / perfs.length : 0;
  const avgHistAcc =
    perfs.length > 0 ? perfs.reduce((a, b) => a + b.historicalAccuracyPct, 0) / perfs.length : 0;
  const newToday = wallets.filter((w) => w.firstSeenAt.toISOString().slice(0, 10) === today).length;

  const periods: Array<{ period: 'daily' | 'weekly' | 'monthly'; key: string }> = [
    { period: 'daily', key: today },
    { period: 'weekly', key: weekKey },
    { period: 'monthly', key: monthKey },
  ];

  for (const p of periods) {
    await db
      .insert(dailyIntelligenceReports)
      .values({
        reportDate: p.key,
        periodType: p.period,
        trackedWalletsCount: wallets.length,
        newWalletsDiscovered: newToday,
        tokensTrackedCount: tokens.length,
        binanceTokensCount: binanceCount,
        bybitTokensCount: bybitCount,
        highPrioritySignals: highPriority,
        alertsGenerated: alerts.length,
        avgWinRatePct: perfSummary.avgWinRatePct,
        avgEarlyEntryRatePct: avgEarly,
        totalTrackedPnlUsd: perfSummary.totalTrackedPnlUsd,
        historicalAccuracyPct: avgHistAcc,
        summaryJson: {
          sourcePolicy: 'CoinMarketCap strictly filtered to Binance & Bybit listings',
          evaluatedAt: now.toISOString(),
        },
      })
      .onConflictDoUpdate({
        target: [dailyIntelligenceReports.reportDate, dailyIntelligenceReports.periodType],
        set: {
          trackedWalletsCount: wallets.length,
          newWalletsDiscovered: newToday,
          tokensTrackedCount: tokens.length,
          binanceTokensCount: binanceCount,
          bybitTokensCount: bybitCount,
          highPrioritySignals: highPriority,
          alertsGenerated: alerts.length,
          avgWinRatePct: perfSummary.avgWinRatePct,
          avgEarlyEntryRatePct: avgEarly,
          totalTrackedPnlUsd: perfSummary.totalTrackedPnlUsd,
          historicalAccuracyPct: avgHistAcc,
          createdAt: now,
        },
      });
  }

  return {
    ok: true,
    reportDate: today,
    walletsEvaluated: perfSummary.walletsEvaluated,
    reportsUpdated: periods.length,
    avgWinRatePct: perfSummary.avgWinRatePct,
    totalTrackedPnlUsd: perfSummary.totalTrackedPnlUsd,
    durationMs: Date.now() - started,
    message: `Evaluated ${perfSummary.walletsEvaluated} tracked wallets and updated daily, weekly, and monthly intelligence reports.`,
  };
}

export async function addManualTrackedWallet(params: {
  address: string;
  chain: string;
  label?: string;
  notes?: string;
}): Promise<{ ok: boolean; address: string; chain: string }> {
  const chain = normalizeChain(params.chain);
  const rawAddr = String(params.address || '').trim();
  if (!isValidWalletAddress(rawAddr, chain)) {
    throw new Error(`Invalid ${chain} wallet address format.`);
  }
  const addr = chain === 'solana' ? rawAddr : rawAddr.toLowerCase();
  const safeLabel = String(params.label || 'Whale Wallet').trim().slice(0, 60);
  const safeNotes = String(params.notes || '').trim().slice(0, 400);

  await db
    .insert(trackedWallets)
    .values({
      address: addr,
      chain,
      primaryCategory: safeLabel || 'Whale Wallet',
      intelligenceScore: 65,
      isManualWatch: true,
      notes: safeNotes,
      explorerUrl: getExplorerWalletUrl(chain, addr),
      lastMonitoredAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [trackedWallets.address, trackedWallets.chain],
      set: {
        isManualWatch: true,
        notes: safeNotes || sql`${trackedWallets.notes}`,
        updatedAt: new Date(),
      },
    });

  await db
    .insert(walletLabels)
    .values({
      walletAddress: addr,
      chain,
      label: safeLabel || 'Whale Wallet',
      confidenceScore: 100,
      reason: 'Manually added to Qubrix read-only watchlist',
      assignedBy: 'user',
    })
    .onConflictDoNothing();

  return { ok: true, address: addr, chain };
}

export async function getSmartWalletOverview(params?: {
  windowDays?: number;
  exchange?: ExchangeFilter;
  category?: string;
  search?: string;
}): Promise<SmartWalletOverviewResponse> {
  const rawWindow = Number(params?.windowDays || 1);
  const windowDays: DiscoveryWindowDays =
    rawWindow === 3 || rawWindow === 7 || rawWindow === 30 || rawWindow === 90 ? rawWindow : 1;
  const exchangeFilter: ExchangeFilter =
    params?.exchange === 'binance' || params?.exchange === 'bybit' || params?.exchange === 'both'
      ? params.exchange
      : 'all';
  const categoryFilter = String(params?.category || '').trim();
  const search = String(params?.search || '').trim().toLowerCase();

  let [
    tokenRows,
    snapshotRows,
    discoveryRows,
    walletRows,
    labelRows,
    perfRows,
    holdingRows,
    radarRows,
    alertRows,
    connRows,
    reportRows,
  ] = await Promise.all([
    db.select().from(tokenRegistry).orderBy(desc(tokenRegistry.lastSyncedAt)),
    db
      .select()
      .from(topGainerSnapshots)
      .where(eq(topGainerSnapshots.windowDays, windowDays))
      .orderBy(desc(topGainerSnapshots.capturedAt)),
    db
      .select()
      .from(walletDiscoveries)
      .orderBy(desc(walletDiscoveries.buyAmountUsd))
      .limit(200),
    db.select().from(trackedWallets).orderBy(desc(trackedWallets.intelligenceScore)).limit(250),
    db.select().from(walletLabels),
    db.select().from(walletPerformance),
    db.select().from(walletHoldings),
    db
      .select()
      .from(tokenAccumulationSignals)
      .orderBy(desc(tokenAccumulationSignals.candidateScore))
      .limit(100),
    db.select().from(whaleAlerts).orderBy(desc(whaleAlerts.detectedAt)).limit(100),
    db.select().from(walletConnections).orderBy(desc(walletConnections.totalUsdMoved)).limit(100),
    db
      .select()
      .from(dailyIntelligenceReports)
      .orderBy(desc(dailyIntelligenceReports.createdAt))
      .limit(30),
  ]);

  // Auto-bootstrap once if DB has no discoveries yet so users immediately see real CMC + Binance/Bybit data
  if ((tokenRows.length === 0 && walletRows.length === 0) || discoveryRows.length === 0) {
    await runCmcBinanceBybitDiscovery({ windowDays, exchange: 'all', maxTokens: 12 }).catch(() => null);
    await runDailyWalletMonitoring().catch(() => null);
    [
      tokenRows,
      snapshotRows,
      discoveryRows,
      walletRows,
      labelRows,
      perfRows,
      holdingRows,
      radarRows,
      alertRows,
      connRows,
      reportRows,
    ] = await Promise.all([
      db.select().from(tokenRegistry).orderBy(desc(tokenRegistry.lastSyncedAt)),
      db
        .select()
        .from(topGainerSnapshots)
        .where(eq(topGainerSnapshots.windowDays, windowDays))
        .orderBy(desc(topGainerSnapshots.capturedAt)),
      db
        .select()
        .from(walletDiscoveries)
        .orderBy(desc(walletDiscoveries.buyAmountUsd))
        .limit(200),
      db.select().from(trackedWallets).orderBy(desc(trackedWallets.intelligenceScore)).limit(250),
      db.select().from(walletLabels),
      db.select().from(walletPerformance),
      db.select().from(walletHoldings),
      db
        .select()
        .from(tokenAccumulationSignals)
        .orderBy(desc(tokenAccumulationSignals.candidateScore))
        .limit(100),
      db.select().from(whaleAlerts).orderBy(desc(whaleAlerts.detectedAt)).limit(100),
      db.select().from(walletConnections).orderBy(desc(walletConnections.totalUsdMoved)).limit(100),
      db
        .select()
        .from(dailyIntelligenceReports)
        .orderBy(desc(dailyIntelligenceReports.createdAt))
        .limit(30),
    ]);
  }

  const labelsByWallet = new Map<string, string[]>();
  for (const l of labelRows) {
    const k = `${l.walletAddress}|${l.chain}`;
    const arr = labelsByWallet.get(k) || [];
    arr.push(l.label);
    labelsByWallet.set(k, arr);
  }

  const perfByWallet = new Map<string, (typeof perfRows)[number]>();
  for (const p of perfRows) {
    perfByWallet.set(`${p.walletAddress}|${p.chain}`, p);
  }

  const topTokensByWallet = new Map<string, string[]>();
  for (const h of holdingRows) {
    const k = `${h.walletAddress}|${h.chain}`;
    const arr = topTokensByWallet.get(k) || [];
    if (!arr.includes(h.tokenSymbol)) arr.push(h.tokenSymbol);
    topTokensByWallet.set(k, arr);
  }

  const discByToken = new Map<string, { total: number; early: number; prof: number }>();
  for (const d of discoveryRows) {
    const k = `${d.tokenSymbol}|${d.chain}`;
    const cur = discByToken.get(k) || { total: 0, early: 0, prof: 0 };
    cur.total += 1;
    if (d.wasEarlyBuyer) cur.early += 1;
    if (d.wasProfitableSeller) cur.prof += 1;
    discByToken.set(k, cur);
  }

  const snapByToken = new Map<string, (typeof snapshotRows)[number]>();
  for (const s of snapshotRows) {
    const k = `${s.symbol}|${s.chain}`;
    if (!snapByToken.has(k)) snapByToken.set(k, s);
  }

  const radarByToken = new Map<string, (typeof radarRows)[number]>();
  for (const r of radarRows) radarByToken.set(`${r.tokenSymbol}|${r.chain}`, r);

  const tokens = tokenRows
    .map((t) => {
      const k = `${t.symbol}|${t.chain}`;
      const ex: 'binance' | 'bybit' | 'both' =
        t.isBinanceListed && t.isBybitListed ? 'both' : t.isBinanceListed ? 'binance' : 'bybit';
      const snap = snapByToken.get(k);
      const disc = discByToken.get(k) || { total: 0, early: 0, prof: 0 };
      const rad = radarByToken.get(k);
      return {
        symbol: t.symbol,
        name: t.name,
        cmcId: t.cmcId,
        cmcSlug: t.cmcSlug,
        cmcRank: t.cmcRank,
        chain: t.chain,
        contractAddress: t.contractAddress,
        dexPairAddress: t.dexPairAddress,
        dexId: t.dexId,
        listedExchanges: t.listedExchanges,
        isBinanceListed: t.isBinanceListed,
        isBybitListed: t.isBybitListed,
        exchange: ex,
        priceUsd: t.priceUsd,
        marketCapUsd: t.marketCapUsd,
        volume24hUsd: t.volume24hUsd,
        liquidityUsd: t.liquidityUsd,
        changePct: snap ? snap.changePct : t.change24hPct,
        change24hPct: t.change24hPct,
        gainDriverSummary:
          snap?.gainDriverSummary ||
          `${t.symbol} verified on CoinMarketCap (${ex.toUpperCase()} spot listing)`,
        walletsDiscovered: disc.total,
        earlyBuyersCount: disc.early,
        profitableSellersCount: disc.prof,
        smartWalletsHolding: rad?.smartWalletsCount || 0,
        explorerTokenUrl: getExplorerTokenUrl(t.chain, t.contractAddress),
        lastSyncedAt: t.lastSyncedAt.toISOString(),
      };
    })
    .filter((t) => {
      if (exchangeFilter === 'binance' && !t.isBinanceListed) return false;
      if (exchangeFilter === 'bybit' && !t.isBybitListed) return false;
      if (exchangeFilter === 'both' && t.exchange !== 'both') return false;
      if (search && !t.symbol.toLowerCase().includes(search) && !t.name.toLowerCase().includes(search)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.changePct - a.changePct);

  const wallets = walletRows
    .map((w) => {
      const k = `${w.address}|${w.chain}`;
      const p = perfByWallet.get(k);
      return {
        address: w.address,
        chain: w.chain,
        primaryCategory: w.primaryCategory,
        labels: labelsByWallet.get(k) || [w.primaryCategory],
        intelligenceScore: w.intelligenceScore,
        estimatedPortfolioUsd: w.estimatedPortfolioUsd,
        totalBuyVolumeUsd: w.totalBuyVolumeUsd,
        totalSellVolumeUsd: w.totalSellVolumeUsd,
        netAccumulatedUsd: w.netAccumulatedUsd,
        tokenConcentrationPct: w.tokenConcentrationPct,
        tradeCount: w.tradeCount,
        tokensSeenCount: w.tokensSeenCount,
        repeatTokenWins: w.repeatTokenWins,
        isManualWatch: w.isManualWatch,
        isExchangeWallet: w.isExchangeWallet,
        exchangeTag: w.exchangeTag,
        notes: w.notes,
        explorerUrl: w.explorerUrl || getExplorerWalletUrl(w.chain, w.address),
        firstSeenAt: w.firstSeenAt.toISOString(),
        lastActiveAt: w.lastActiveAt.toISOString(),
        lastMonitoredAt: w.lastMonitoredAt ? w.lastMonitoredAt.toISOString() : null,
        winRatePct: p?.winRatePct ?? 0,
        realizedPnlUsd: p?.realizedPnlUsd ?? 0,
        unrealizedPnlUsd: p?.unrealizedPnlUsd ?? 0,
        earlyEntryRatePct: p?.earlyEntryRatePct ?? 0,
        avgHoldingHours: p?.avgHoldingHours ?? 0,
        whaleActivityScore: p?.whaleActivityScore ?? 0,
        historicalAccuracyPct: p?.historicalAccuracyPct ?? 0,
        topTokens: (topTokensByWallet.get(k) || []).slice(0, 6),
      };
    })
    .filter((w) => {
      if (categoryFilter && !w.labels.includes(categoryFilter) && w.primaryCategory !== categoryFilter) {
        return false;
      }
      if (
        search &&
        !w.address.toLowerCase().includes(search) &&
        !w.topTokens.some((sym) => sym.toLowerCase().includes(search))
      ) {
        return false;
      }
      return true;
    });

  const whaleWallets = walletRows.filter((w) =>
    (labelsByWallet.get(`${w.address}|${w.chain}`) || []).includes('Whale Wallet')
  ).length;
  const smartMoneyWallets = walletRows.filter((w) =>
    (labelsByWallet.get(`${w.address}|${w.chain}`) || []).includes('Smart Money Wallet')
  ).length;
  const earlyBuyers = walletRows.filter((w) =>
    (labelsByWallet.get(`${w.address}|${w.chain}`) || []).includes('Early Buyer Wallet')
  ).length;
  const totalTrackedPnlUsd = perfRows.reduce((a, p) => a + p.realizedPnlUsd + p.unrealizedPnlUsd, 0);
  const avgWinRatePct =
    perfRows.length > 0 ? perfRows.reduce((a, p) => a + p.winRatePct, 0) / perfRows.length : 0;
  const avgEarlyEntryRatePct =
    perfRows.length > 0 ? perfRows.reduce((a, p) => a + p.earlyEntryRatePct, 0) / perfRows.length : 0;

  return {
    sourcePolicy: 'CoinMarketCap strictly cross-filtered to Binance & Bybit listings only',
    windowDays,
    exchangeFilter,
    stats: {
      trackedWallets: walletRows.length,
      whaleWallets,
      smartMoneyWallets,
      earlyBuyers,
      tokensTracked: tokenRows.length,
      binanceTokens: tokenRows.filter((t) => t.isBinanceListed).length,
      bybitTokens: tokenRows.filter((t) => t.isBybitListed).length,
      highPrioritySignals: radarRows.filter((r) => r.intelligenceStatus === 'High priority').length,
      alertsCount: alertRows.length,
      connectionsCount: connRows.length,
      totalTrackedPnlUsd,
      avgWinRatePct,
      avgEarlyEntryRatePct,
      discoveriesTotal: discoveryRows.length,
      lastSyncAt: tokenRows[0]?.lastSyncedAt ? tokenRows[0].lastSyncedAt.toISOString() : null,
    },
    tokens,
    discoveries: discoveryRows
      .filter((d) => {
        if (exchangeFilter === 'binance' && d.exchange === 'bybit') return false;
        if (exchangeFilter === 'bybit' && d.exchange === 'binance') return false;
        if (exchangeFilter === 'both' && d.exchange !== 'both') return false;
        if (
          search &&
          !d.tokenSymbol.toLowerCase().includes(search) &&
          !d.walletAddress.toLowerCase().includes(search) &&
          !d.chain.toLowerCase().includes(search) &&
          !d.exchange.toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aExact = a.windowDays === windowDays ? 1 : 0;
        const bExact = b.windowDays === windowDays ? 1 : 0;
        if (bExact !== aExact) return bExact - aExact;
        return b.buyAmountUsd - a.buyAmountUsd;
      })
      .map((d) => ({
        walletAddress: d.walletAddress,
        chain: d.chain,
        tokenSymbol: d.tokenSymbol,
        tokenContract: d.tokenContract,
        exchange: d.exchange,
        windowDays: d.windowDays,
        buyAmountTokens: d.buyAmountTokens,
        buyAmountUsd: d.buyAmountUsd,
        sellAmountUsd: d.sellAmountUsd,
        netAccumulatedUsd: d.netAccumulatedUsd,
        estimatedRealizedPnlUsd: d.estimatedRealizedPnlUsd,
        avgBuyPriceUsd: d.avgBuyPriceUsd,
        peakPriceUsd: d.peakPriceUsd,
        wasEarlyBuyer: d.wasEarlyBuyer,
        wasProfitableSeller: d.wasProfitableSeller,
        tokenGainPctAtDiscovery: d.tokenGainPctAtDiscovery,
        discoveryReason: d.discoveryReason,
        discoveredAt: d.discoveredAt.toISOString(),
        explorerWalletUrl: getExplorerWalletUrl(d.chain, d.walletAddress),
      })),
    wallets,
    radar: radarRows
      .filter((r) => {
        if (exchangeFilter === 'binance' && r.exchange === 'bybit') return false;
        if (exchangeFilter === 'bybit' && r.exchange === 'binance') return false;
        if (exchangeFilter === 'both' && r.exchange !== 'both') return false;
        return true;
      })
      .map((r) => ({
        tokenSymbol: r.tokenSymbol,
        chain: r.chain,
        exchange: r.exchange,
        trackedWalletsHolding: r.trackedWalletsHolding,
        smartWalletsCount: r.smartWalletsCount,
        whaleWalletsCount: r.whaleWalletsCount,
        repeatBuyersCount: r.repeatBuyersCount,
        totalAccumulatedUsd: r.totalAccumulatedUsd,
        netFlow24hUsd: r.netFlow24hUsd,
        liquidityUsd: r.liquidityUsd,
        volume24hUsd: r.volume24hUsd,
        change24hPct: r.change24hPct,
        accumulationTrend: r.accumulationTrend,
        intelligenceStatus: r.intelligenceStatus,
        candidateScore: r.candidateScore,
        isNextDayCandidate: r.isNextDayCandidate,
        signalReason: r.signalReason,
        evaluatedAt: r.evaluatedAt.toISOString(),
      })),
    alerts: alertRows.map((a) => ({
      alertKey: a.alertKey,
      alertType: a.alertType,
      severity: a.severity,
      chain: a.chain,
      tokenSymbol: a.tokenSymbol,
      walletAddress: a.walletAddress,
      counterpartyAddress: a.counterpartyAddress,
      exchangeTag: a.exchangeTag,
      amountTokens: a.amountTokens,
      usdValue: a.usdValue,
      title: a.title,
      summary: a.summary,
      interpretationNote: a.interpretationNote,
      txHash: a.txHash,
      explorerUrl: a.explorerUrl,
      detectedAt: a.detectedAt.toISOString(),
    })),
    connections: connRows.map((c) => ({
      sourceWallet: c.sourceWallet,
      targetWallet: c.targetWallet,
      chain: c.chain,
      tokenSymbol: c.tokenSymbol,
      relationType: c.relationType,
      transferCount: c.transferCount,
      totalUsdMoved: c.totalUsdMoved,
      confidenceNote: c.confidenceNote,
      lastSeenAt: c.lastSeenAt.toISOString(),
    })),
    reports: reportRows.map((r) => ({
      reportDate: r.reportDate,
      periodType: r.periodType,
      trackedWalletsCount: r.trackedWalletsCount,
      newWalletsDiscovered: r.newWalletsDiscovered,
      tokensTrackedCount: r.tokensTrackedCount,
      binanceTokensCount: r.binanceTokensCount,
      bybitTokensCount: r.bybitTokensCount,
      highPrioritySignals: r.highPrioritySignals,
      alertsGenerated: r.alertsGenerated,
      avgWinRatePct: r.avgWinRatePct,
      avgEarlyEntryRatePct: r.avgEarlyEntryRatePct,
      totalTrackedPnlUsd: r.totalTrackedPnlUsd,
      historicalAccuracyPct: r.historicalAccuracyPct,
      summaryJson: r.summaryJson,
      createdAt: r.createdAt.toISOString(),
    })),
    disclaimers: DISCLAIMERS,
  };
}

export async function getTrackedWalletProfile(address: string, chainParam?: string): Promise<WalletDetailProfileResponse | null> {
  const cleanChain = chainParam ? normalizeChain(chainParam) : '';
  const rawAddr = String(address || '').trim();
  const normalizedAddr = cleanChain === 'solana' ? rawAddr : rawAddr.toLowerCase();

  const whereClause = cleanChain
    ? and(eq(trackedWallets.address, normalizedAddr), eq(trackedWallets.chain, cleanChain))
    : inArray(trackedWallets.address, [rawAddr, rawAddr.toLowerCase()]);

  const [w] = await db.select().from(trackedWallets).where(whereClause).limit(1);
  if (!w) return null;

  const [lbls, perf, holdings, txs, conns, discs] = await Promise.all([
    db
      .select()
      .from(walletLabels)
      .where(and(eq(walletLabels.walletAddress, w.address), eq(walletLabels.chain, w.chain))),
    db
      .select()
      .from(walletPerformance)
      .where(and(eq(walletPerformance.walletAddress, w.address), eq(walletPerformance.chain, w.chain)))
      .limit(1),
    db
      .select()
      .from(walletHoldings)
      .where(and(eq(walletHoldings.walletAddress, w.address), eq(walletHoldings.chain, w.chain)))
      .orderBy(desc(walletHoldings.estimatedValueUsd)),
    db
      .select()
      .from(walletTransactions)
      .where(and(eq(walletTransactions.walletAddress, w.address), eq(walletTransactions.chain, w.chain)))
      .orderBy(desc(walletTransactions.blockTimestamp))
      .limit(100),
    db
      .select()
      .from(walletConnections)
      .where(
        and(
          eq(walletConnections.chain, w.chain),
          sql`(${walletConnections.sourceWallet} = ${w.address} OR ${walletConnections.targetWallet} = ${w.address})`
        )
      )
      .orderBy(desc(walletConnections.totalUsdMoved))
      .limit(40),
    db
      .select()
      .from(walletDiscoveries)
      .where(and(eq(walletDiscoveries.walletAddress, w.address), eq(walletDiscoveries.chain, w.chain)))
      .orderBy(desc(walletDiscoveries.discoveredAt)),
  ]);

  const p = perf[0];
  return {
    wallet: {
      address: w.address,
      chain: w.chain,
      primaryCategory: w.primaryCategory,
      labels: lbls.map((l) => l.label),
      intelligenceScore: w.intelligenceScore,
      estimatedPortfolioUsd: w.estimatedPortfolioUsd,
      totalBuyVolumeUsd: w.totalBuyVolumeUsd,
      totalSellVolumeUsd: w.totalSellVolumeUsd,
      netAccumulatedUsd: w.netAccumulatedUsd,
      tokenConcentrationPct: w.tokenConcentrationPct,
      tradeCount: w.tradeCount,
      tokensSeenCount: w.tokensSeenCount,
      repeatTokenWins: w.repeatTokenWins,
      isManualWatch: w.isManualWatch,
      isExchangeWallet: w.isExchangeWallet,
      exchangeTag: w.exchangeTag,
      notes: w.notes,
      explorerUrl: w.explorerUrl || getExplorerWalletUrl(w.chain, w.address),
      firstSeenAt: w.firstSeenAt.toISOString(),
      lastActiveAt: w.lastActiveAt.toISOString(),
      lastMonitoredAt: w.lastMonitoredAt ? w.lastMonitoredAt.toISOString() : null,
      winRatePct: p?.winRatePct ?? 0,
      realizedPnlUsd: p?.realizedPnlUsd ?? 0,
      unrealizedPnlUsd: p?.unrealizedPnlUsd ?? 0,
      earlyEntryRatePct: p?.earlyEntryRatePct ?? 0,
      avgHoldingHours: p?.avgHoldingHours ?? 0,
      whaleActivityScore: p?.whaleActivityScore ?? 0,
      historicalAccuracyPct: p?.historicalAccuracyPct ?? 0,
      topTokens: holdings.map((h) => h.tokenSymbol).slice(0, 6),
    },
    holdings: holdings.map((h) => ({
      tokenSymbol: h.tokenSymbol,
      chain: h.chain,
      tokenContract: h.tokenContract,
      estimatedQty: h.estimatedQty,
      avgEntryPriceUsd: h.avgEntryPriceUsd,
      currentPriceUsd: h.currentPriceUsd,
      estimatedValueUsd: h.estimatedValueUsd,
      unrealizedPnlUsd: h.unrealizedPnlUsd,
      unrealizedPnlPct: h.unrealizedPnlPct,
      realizedPnlUsd: h.realizedPnlUsd,
      buyTxCount: h.buyTxCount,
      sellTxCount: h.sellTxCount,
      concentrationPct: h.concentrationPct,
      accumulationTrend: h.accumulationTrend,
      firstBoughtAt: h.firstBoughtAt.toISOString(),
      lastTxAt: h.lastTxAt.toISOString(),
    })),
    transactions: txs.map((t) => ({
      txHash: t.txHash,
      chain: t.chain,
      tokenSymbol: t.tokenSymbol,
      txType: t.txType,
      tokenAmount: t.tokenAmount,
      usdValue: t.usdValue,
      pricePerTokenUsd: t.pricePerTokenUsd,
      isEarlyEntry: t.isEarlyEntry,
      isPeakExit: t.isPeakExit,
      exchangeTag: t.exchangeTag,
      explorerTxUrl: t.explorerTxUrl || getExplorerTxUrl(t.chain, t.txHash),
      blockTimestamp: t.blockTimestamp.toISOString(),
    })),
    connections: conns.map((c) => ({
      sourceWallet: c.sourceWallet,
      targetWallet: c.targetWallet,
      chain: c.chain,
      tokenSymbol: c.tokenSymbol,
      relationType: c.relationType,
      transferCount: c.transferCount,
      totalUsdMoved: c.totalUsdMoved,
      confidenceNote: c.confidenceNote,
      lastSeenAt: c.lastSeenAt.toISOString(),
    })),
    discoveries: discs.map((d) => ({
      walletAddress: d.walletAddress,
      chain: d.chain,
      tokenSymbol: d.tokenSymbol,
      tokenContract: d.tokenContract,
      exchange: d.exchange,
      windowDays: d.windowDays,
      buyAmountTokens: d.buyAmountTokens,
      buyAmountUsd: d.buyAmountUsd,
      sellAmountUsd: d.sellAmountUsd,
      netAccumulatedUsd: d.netAccumulatedUsd,
      estimatedRealizedPnlUsd: d.estimatedRealizedPnlUsd,
      avgBuyPriceUsd: d.avgBuyPriceUsd,
      peakPriceUsd: d.peakPriceUsd,
      wasEarlyBuyer: d.wasEarlyBuyer,
      wasProfitableSeller: d.wasProfitableSeller,
      tokenGainPctAtDiscovery: d.tokenGainPctAtDiscovery,
      discoveryReason: d.discoveryReason,
      discoveredAt: d.discoveredAt.toISOString(),
      explorerWalletUrl: getExplorerWalletUrl(d.chain, d.walletAddress),
    })),
    coverageNote:
      p?.coverageNote ||
      'Metrics reflect observed DEX swaps on Binance/Bybit-listed CoinMarketCap tokens. Off-chain centralized exchange trades are not visible.',
  };
}
