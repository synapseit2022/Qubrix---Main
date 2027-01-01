import type {
  ConfluenceEdgeItem,
  ConfluenceEdgeResponse,
  ConfluenceLayerStatus,
  ExchangeFlowAlertRow,
  WhaleAlertCategory,
  WhaleAlertItem,
  WhaleAlertSeverity,
  WhaleAlertsResponse,
} from '../../src/types/whaleAlerts.ts';
import { getNext7DaysGainersForecast } from './gainerForecastService.ts';
import { fetchWhaleTapeForSymbol, getOnChainWhaleOverview } from './onChainService.ts';

const ALLOWED_GT_HOST = 'api.geckoterminal.com';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const memCache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const hit = memCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.data as T;
  return null;
}
function setCached<T>(key: string, data: T, ttlMs: number): T {
  memCache.set(key, { data, expiresAt: Date.now() + ttlMs });
  return data;
}

function fmtCompactUsd(v: number): string {
  const abs = Math.abs(v);
  const s = v < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${s}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${s}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${s}$${(abs / 1_000).toFixed(1)}K`;
  return `${s}$${abs.toFixed(0)}`;
}

function explorerTxUrl(chain: string, txHash: string): string {
  const c = chain.toLowerCase();
  if (c === 'solana') return `https://solscan.io/tx/${encodeURIComponent(txHash)}`;
  if (c === 'base') return `https://basescan.org/tx/${encodeURIComponent(txHash)}`;
  if (c === 'bsc') return `https://bscscan.com/tx/${encodeURIComponent(txHash)}`;
  if (c === 'arbitrum') return `https://arbiscan.io/tx/${encodeURIComponent(txHash)}`;
  return `https://etherscan.io/tx/${encodeURIComponent(txHash)}`;
}

function explorerWalletUrl(chain: string, addr: string): string {
  const c = chain.toLowerCase();
  if (c === 'solana') return `https://solscan.io/account/${encodeURIComponent(addr)}`;
  if (c === 'base') return `https://basescan.org/address/${encodeURIComponent(addr)}`;
  if (c === 'bsc') return `https://bscscan.com/address/${encodeURIComponent(addr)}`;
  if (c === 'arbitrum') return `https://arbiscan.io/address/${encodeURIComponent(addr)}`;
  return `https://etherscan.io/address/${encodeURIComponent(addr)}`;
}

function shorten(addr: string): string {
  if (!addr || addr.length <= 12) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function scoreSeverity(usd: number, kind: WhaleAlertCategory): WhaleAlertSeverity {
  if (kind === 'exchange_inflow' || kind === 'exchange_outflow' || kind === 'stablecoin_mint_burn') {
    if (usd >= 50_000_000) return 'critical';
    if (usd >= 5_000_000) return 'high';
    return 'medium';
  }
  if (usd >= 250_000) return 'critical';
  if (usd >= 75_000) return 'high';
  return 'medium';
}

async function fetchAllowlistedGtJson<T>(path: string, timeoutMs = 8000): Promise<T | null> {
  try {
    const url = new URL(`https://${ALLOWED_GT_HOST}${path}`);
    if (url.hostname !== ALLOWED_GT_HOST || url.protocol !== 'https:') return null;
    const res = await fetch(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': 'Qubrix-Terminal/1.0' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

interface GtPoolItem {
  attributes?: {
    name?: string;
    address?: string;
    volume_usd?: { h24?: string };
  };
}

interface GtTradeItem {
  id?: string;
  attributes?: {
    tx_hash?: string;
    tx_from_address?: string;
    block_timestamp?: string;
    kind?: string;
    volume_in_usd?: string;
    from_token_amount?: string;
    to_token_amount?: string;
    price_to_in_usd?: string;
    price_from_in_usd?: string;
  };
}

async function fetchLiveDexWhaleSwaps(forceRefresh = false): Promise<WhaleAlertItem[]> {
  const key = 'whale_alerts:dex_swaps';
  if (!forceRefresh) {
    const hit = getCached<WhaleAlertItem[]>(key);
    if (hit) return hit;
  }

  const networks: Array<{ gt: string; label: string }> = [
    { gt: 'solana', label: 'Solana' },
    { gt: 'eth', label: 'Ethereum' },
    { gt: 'base', label: 'Base' },
    { gt: 'bsc', label: 'BSC' },
  ];

  const poolResults = await Promise.allSettled(
    networks.map(async (net) => {
      const poolsRes = await fetchAllowlistedGtJson<{ data?: GtPoolItem[] }>(
        `/api/v2/networks/${net.gt}/pools?sort=h24_volume_usd_desc&page=1`
      );
      const topPools = (poolsRes?.data || [])
        .filter((p) => p.attributes?.address)
        .slice(0, 3);

      const swapsPerPool = await Promise.allSettled(
        topPools.map(async (pool) => {
          const poolAddr = String(pool.attributes?.address || '').trim();
          if (!/^[a-zA-Z0-9_-]{16,90}$/.test(poolAddr)) return [] as WhaleAlertItem[];
          const poolName = String(pool.attributes?.name || 'DEX Pool');
          const baseSym = poolName.split('/')[0]?.trim().toUpperCase().slice(0, 14) || 'TOKEN';
          const tradesRes = await fetchAllowlistedGtJson<{ data?: GtTradeItem[] }>(
            `/api/v2/networks/${net.gt}/pools/${encodeURIComponent(poolAddr)}/trades?trade_volume_in_usd_greater_than=5000`
          );
          const out: WhaleAlertItem[] = [];
          for (const tr of (tradesRes?.data || []).slice(0, 12)) {
            const attr = tr.attributes;
            if (!attr) continue;
            const usd = Number(attr.volume_in_usd || 0);
            if (!Number.isFinite(usd) || usd < 5_000) continue;
            const isBuy = String(attr.kind || '').toLowerCase() === 'buy';
            const wallet = String(attr.tx_from_address || '').trim();
            const hash = String(attr.tx_hash || '').trim();
            const ts = attr.block_timestamp ? Date.parse(attr.block_timestamp) : Date.now();
            const tokenAmt = Number(isBuy ? attr.to_token_amount : attr.from_token_amount);
            const priceUsd = Number(isBuy ? attr.price_to_in_usd : attr.price_from_in_usd);
            out.push({
              id: `dex:${net.gt}:${hash || tr.id || `${poolAddr}-${ts}`}`,
              timestamp: Number.isFinite(ts) ? ts : Date.now(),
              isoTime: new Date(Number.isFinite(ts) ? ts : Date.now()).toISOString(),
              category: 'dex_whale_swap',
              severity: scoreSeverity(usd, 'dex_whale_swap'),
              direction: isBuy ? 'bullish' : 'bearish',
              asset: baseSym,
              chain: net.label,
              venue: `${net.label} DEX Pool`,
              amountUsd: Number(usd.toFixed(2)),
              tokenAmount: Number.isFinite(tokenAmt) && tokenAmt > 0 ? tokenAmt : null,
              priceUsd: Number.isFinite(priceUsd) && priceUsd > 0 ? priceUsd : null,
              fromLabel: isBuy ? (wallet ? `Whale ${shorten(wallet)}` : 'Whale Wallet') : poolName,
              toLabel: isBuy ? poolName : wallet ? `Whale ${shorten(wallet)}` : 'Whale Wallet',
              walletAddress: wallet || null,
              txHash: hash || null,
              explorerUrl: hash
                ? explorerTxUrl(net.gt === 'eth' ? 'ethereum' : net.gt, hash)
                : wallet
                ? explorerWalletUrl(net.gt === 'eth' ? 'ethereum' : net.gt, wallet)
                : null,
              headline: `${isBuy ? 'Whale BUY' : 'Whale SELL'} ${fmtCompactUsd(usd)} of ${baseSym} on ${net.label}`,
              interpretation: isBuy
                ? 'Large on-chain buyer absorbing DEX liquidity — signals active accumulation.'
                : 'Large on-chain sell hitting pool reserves — monitor for short-term pullback.',
              source: 'GeckoTerminal On-Chain',
            });
          }
          return out;
        })
      );

      const flat: WhaleAlertItem[] = [];
      for (const s of swapsPerPool) {
        if (s.status === 'fulfilled') flat.push(...s.value);
      }
      return flat;
    })
  );

  const all: WhaleAlertItem[] = [];
  for (const r of poolResults) {
    if (r.status === 'fulfilled') all.push(...r.value);
  }
  all.sort((a, b) => b.amountUsd - a.amountUsd);
  return setCached(key, all.slice(0, 60), 45_000);
}

export async function getWhaleTransferAlerts(opts?: {
  minUsd?: number;
  category?: WhaleAlertCategory | 'all';
  severity?: WhaleAlertSeverity | 'all';
  asset?: string;
  forceRefresh?: boolean;
}): Promise<WhaleAlertsResponse> {
  const minUsd = Math.max(0, Number(opts?.minUsd ?? 0) || 0);
  const category = opts?.category ?? 'all';
  const severity = opts?.severity ?? 'all';
  const assetFilter = String(opts?.asset || '').trim().toUpperCase().slice(0, 16);
  const forceRefresh = Boolean(opts?.forceRefresh);

  const baseKey = 'whale_alerts:base_snapshot';
  let baseData = !forceRefresh
    ? getCached<{
        alerts: WhaleAlertItem[];
        exchangeFlows: ExchangeFlowAlertRow[];
        stablecoins: WhaleAlertsResponse['stablecoins'];
        anomalyNotes: WhaleAlertsResponse['anomalyNotes'];
        stablecoinNetMint7dUsd: number;
        stablecoinRegime: string;
        totalExchangeInflow24hUsd: number;
        totalExchangeOutflow24hUsd: number;
        netExchangeFlow24hUsd: number;
        sourcesUsed: string[];
        lastUpdated: number;
      }>(baseKey)
    : null;

  if (!baseData) {
    const [overview, dexSwaps, ethTape, solTape, xrpTape] = await Promise.all([
      getOnChainWhaleOverview('BTC'),
      fetchLiveDexWhaleSwaps(forceRefresh),
      fetchWhaleTapeForSymbol('ETH').catch(() => null),
      fetchWhaleTapeForSymbol('SOL').catch(() => null),
      fetchWhaleTapeForSymbol('XRP').catch(() => null),
    ]);

    const rawAlerts: WhaleAlertItem[] = [];
    const exchangeFlows: ExchangeFlowAlertRow[] = [];
    let totalIn = 0;
    let totalOut = 0;

    // 1. CoinMetrics Exchange Inflows / Outflows (with direct fallback if shared overview timed out)
    let sourceFlows = overview.assetFlows;
    if (sourceFlows.length === 0) {
      try {
        const startDate = new Date(Date.now() - 8 * 86_400_000).toISOString().slice(0, 10);
        const cmUrl = `https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=btc,eth,xrp,doge,ada,link,uni,aave,ltc,bch&metrics=AdrActCnt,TxCnt,FlowInExUSD,FlowOutExUSD&start_time=${startDate}&page_size=200`;
        const cmRes = await fetch(cmUrl, {
          headers: { Accept: 'application/json', 'User-Agent': 'Qubrix-Terminal/1.0' },
          signal: AbortSignal.timeout(9000),
        });
        if (cmRes.ok) {
          const cmJson = (await cmRes.json()) as {
            data?: Array<{
              asset: string;
              time: string;
              AdrActCnt?: string;
              TxCnt?: string;
              FlowInExUSD?: string;
              FlowOutExUSD?: string;
            }>;
          };
          const byAsset = new Map<string, typeof cmJson.data>();
          for (const row of cmJson.data || []) {
            const k = row.asset.toLowerCase();
            const list = byAsset.get(k) || [];
            list.push(row);
            byAsset.set(k, list);
          }
          const nameMap: Record<string, string> = {
            btc: 'Bitcoin', eth: 'Ethereum', xrp: 'XRP', doge: 'Dogecoin', ada: 'Cardano',
            link: 'Chainlink', uni: 'Uniswap', aave: 'Aave', ltc: 'Litecoin', bch: 'Bitcoin Cash',
          };
          sourceFlows = Array.from(byAsset.entries()).map(([k, rows]) => {
            const sorted = (rows || []).sort((a, b) => a.time.localeCompare(b.time));
            const latest = sorted[sorted.length - 1];
            const inflow = latest?.FlowInExUSD ? Number(latest.FlowInExUSD) : null;
            const outflow = latest?.FlowOutExUSD ? Number(latest.FlowOutExUSD) : null;
            const net = inflow !== null && outflow !== null ? inflow - outflow : null;
            const net7 = sorted.reduce((acc, r) => {
              const i = r.FlowInExUSD ? Number(r.FlowInExUSD) : 0;
              const o = r.FlowOutExUSD ? Number(r.FlowOutExUSD) : 0;
              return acc + (i - o);
            }, 0);
            const gross = (inflow ?? 0) + (outflow ?? 0);
            const bias: ExchangeFlowAlertRow['flowBias'] =
              gross > 0 && (net ?? 0) / gross <= -0.05
                ? 'Accumulation (Outflow)'
                : gross > 0 && (net ?? 0) / gross >= 0.05
                ? 'Distribution (Inflow)'
                : 'Balanced';
            return {
              symbol: k.toUpperCase(),
              name: nameMap[k] || k.toUpperCase(),
              asOfDate: (latest?.time || new Date().toISOString()).slice(0, 10),
              inflowExUsd24h: Number.isFinite(inflow) ? inflow : null,
              outflowExUsd24h: Number.isFinite(outflow) ? outflow : null,
              netflowExUsd24h: Number.isFinite(net) ? net : null,
              netflow7dUsd: Number.isFinite(net7) ? net7 : null,
              exchangeReserveNative: null,
              exchangeReserveChange7dPct: null,
              activeAddresses24h: latest?.AdrActCnt ? Number(latest.AdrActCnt) : null,
              activeAddressesChange7dPct: null,
              txCount24h: latest?.TxCnt ? Number(latest.TxCnt) : null,
              flowBias: bias,
              history: [],
            };
          });
        }
      } catch {
        // Non-fatal fallback
      }
    }

    for (const f of sourceFlows) {
      const inflow = f.inflowExUsd24h ?? 0;
      const outflow = f.outflowExUsd24h ?? 0;
      const net = f.netflowExUsd24h ?? 0;
      totalIn += inflow;
      totalOut += outflow;

      const grossAbs = Math.max(Math.abs(inflow), Math.abs(outflow));
      const sev: WhaleAlertSeverity =
        grossAbs >= 50_000_000 || Math.abs(net) >= 20_000_000
          ? 'critical'
          : grossAbs >= 10_000_000 || Math.abs(net) >= 3_000_000
          ? 'high'
          : 'medium';

      const signalNote =
        f.flowBias === 'Accumulation (Outflow)'
          ? 'Coins leaving exchanges into self-custody — reduced sell-side supply.'
          : f.flowBias === 'Distribution (Inflow)'
          ? 'Net exchange deposits rising — watch for spot distribution / sell pressure.'
          : 'Inflows and outflows broadly balanced across monitored exchanges.';

      exchangeFlows.push({
        symbol: f.symbol,
        name: f.name,
        asOfDate: f.asOfDate,
        inflowExUsd24h: f.inflowExUsd24h,
        outflowExUsd24h: f.outflowExUsd24h,
        netflowExUsd24h: f.netflowExUsd24h,
        netflow7dUsd: f.netflow7dUsd,
        exchangeReserveChange7dPct: f.exchangeReserveChange7dPct,
        activeAddresses24h: f.activeAddresses24h,
        activeAddressesChange7dPct: f.activeAddressesChange7dPct,
        flowBias: f.flowBias,
        severity: sev,
        signalNote,
      });

      const ts = Date.parse(`${f.asOfDate}T23:59:00Z`) || Date.now();
      if (outflow >= 250_000) {
        rawAlerts.push({
          id: `cm:out:${f.symbol}:${f.asOfDate}`,
          timestamp: ts,
          isoTime: new Date(ts).toISOString(),
          category: 'exchange_outflow',
          severity: scoreSeverity(outflow, 'exchange_outflow'),
          direction: 'bullish',
          asset: f.symbol,
          chain: 'Multi-Exchange Ledger',
          venue: 'Major CEX Outflows',
          amountUsd: Number(outflow.toFixed(2)),
          tokenAmount: null,
          priceUsd: null,
          fromLabel: 'Centralized Exchanges',
          toLabel: 'Cold / Private Wallets',
          walletAddress: null,
          txHash: null,
          explorerUrl: null,
          headline: `${fmtCompactUsd(outflow)} ${f.symbol} withdrawn from exchanges (24H)`,
          interpretation: 'Outflow from exchanges removes immediate sell supply (typically bullish accumulation).',
          source: 'CoinMetrics v4',
        });
      }
      if (inflow >= 250_000) {
        rawAlerts.push({
          id: `cm:in:${f.symbol}:${f.asOfDate}`,
          timestamp: ts - 1000,
          isoTime: new Date(ts - 1000).toISOString(),
          category: 'exchange_inflow',
          severity: scoreSeverity(inflow, 'exchange_inflow'),
          direction: 'bearish',
          asset: f.symbol,
          chain: 'Multi-Exchange Ledger',
          venue: 'Major CEX Inflows',
          amountUsd: Number(inflow.toFixed(2)),
          tokenAmount: null,
          priceUsd: null,
          fromLabel: 'External / Whale Wallets',
          toLabel: 'Centralized Exchanges',
          walletAddress: null,
          txHash: null,
          explorerUrl: null,
          headline: `${fmtCompactUsd(inflow)} ${f.symbol} deposited into exchanges (24H)`,
          interpretation: 'Exchange inflows increase ready-to-sell inventory — monitor resistance & volatility.',
          source: 'CoinMetrics v4',
        });
      }
    }

    // 2. Stablecoin Mint / Burn dry-powder alerts (DefiLlama)
    for (const sc of overview.stablecoinsSummary.topStablecoins.slice(0, 6)) {
      if (Math.abs(sc.change24hUsd) >= 5_000_000) {
        const isMint = sc.change24hUsd > 0;
        rawAlerts.push({
          id: `llama:stable:${sc.symbol}:${new Date().toISOString().slice(0, 10)}`,
          timestamp: Date.now() - 120_000,
          isoTime: new Date(Date.now() - 120_000).toISOString(),
          category: 'stablecoin_mint_burn',
          severity: scoreSeverity(Math.abs(sc.change24hUsd), 'stablecoin_mint_burn'),
          direction: isMint ? 'bullish' : 'bearish',
          asset: sc.symbol,
          chain: 'Cross-Chain',
          venue: `${sc.name} Treasury`,
          amountUsd: Number(Math.abs(sc.change24hUsd).toFixed(2)),
          tokenAmount: Math.abs(sc.change24hUsd),
          priceUsd: 1,
          fromLabel: isMint ? 'Treasury Mint' : 'Circulating Supply',
          toLabel: isMint ? 'Crypto Liquidity Pool' : 'Treasury Redemption',
          walletAddress: null,
          txHash: null,
          explorerUrl: null,
          headline: `${sc.symbol} ${isMint ? 'MINT' : 'BURN'}: ${fmtCompactUsd(Math.abs(sc.change24hUsd))} (24H)`,
          interpretation: isMint
            ? 'Fresh stablecoin dry powder entering crypto — supportive for buying dips and breakouts.'
            : 'Stablecoin redemptions shrink available liquidity across exchanges.',
          source: 'DefiLlama Stablecoins',
        });
      }
    }

    // 3. Live CEX Institutional Block Trades (Binance & Bybit)
    const tapes = [overview.whaleTape, ethTape, solTape, xrpTape].filter(
      (t): t is NonNullable<typeof t> => Boolean(t && Array.isArray(t.prints))
    );
    for (const tape of tapes) {
      for (const p of tape.prints.slice(0, 12)) {
        if (p.notionalUsd < 20_000) continue;
        const isBuy = p.side === 'buy';
        rawAlerts.push({
          id: `cex:${p.exchange}:${p.symbol}:${p.timestamp}:${Math.round(p.notionalUsd)}`,
          timestamp: p.timestamp,
          isoTime: new Date(p.timestamp).toISOString(),
          category: 'cex_block_trade',
          severity: scoreSeverity(p.notionalUsd, 'cex_block_trade'),
          direction: isBuy ? 'bullish' : 'bearish',
          asset: p.symbol,
          chain: 'CEX Orderbook',
          venue: `${p.exchange} Spot`,
          amountUsd: Number(p.notionalUsd.toFixed(2)),
          tokenAmount: p.qty,
          priceUsd: p.price,
          fromLabel: isBuy ? 'Institutional Buyer' : 'Whale Seller',
          toLabel: `${p.exchange} ${p.symbol}/USDT`,
          walletAddress: null,
          txHash: null,
          explorerUrl: null,
          headline: `${p.exchange} Whale ${isBuy ? 'BUY' : 'SELL'} ${fmtCompactUsd(p.notionalUsd)} ${p.symbol}`,
          interpretation: isBuy
            ? 'Aggressive large market buy swept ask liquidity on centralized order book.'
            : 'Large market sell swept bid liquidity — watch for follow-through selling.',
          source: `${p.exchange} Live Tape`,
        });
      }
    }

    // 4. Live DEX On-Chain Whale Swaps (GeckoTerminal)
    rawAlerts.push(...dexSwaps);

    // Deduplicate & sort newest + largest impact
    const seen = new Set<string>();
    const deduped = rawAlerts.filter((a) => {
      if (seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    });
    deduped.sort((a, b) => b.timestamp - a.timestamp || b.amountUsd - a.amountUsd);

    const sourcesUsed: string[] = [];
    if (exchangeFlows.length > 0) sourcesUsed.push('CoinMetrics v4 Exchange Flows');
    if (overview.stablecoinsSummary.topStablecoins.length > 0) sourcesUsed.push('DefiLlama Stablecoins');
    if (tapes.some((t) => t.prints.length > 0)) sourcesUsed.push('Binance & Bybit Whale Tape');
    if (dexSwaps.length > 0) sourcesUsed.push('GeckoTerminal On-Chain DEX Swaps');

    const stablecoinAnomaly = overview.anomalyAlerts?.stablecoinCexWarning as
      | { alertLevel?: string; headline?: string; summary?: string }
      | undefined;
    const washAnomaly = overview.anomalyAlerts?.whaleTapeAnomaly as
      | { status?: string; headline?: string; summary?: string }
      | undefined;

    baseData = setCached(
      baseKey,
      {
        alerts: deduped,
        exchangeFlows,
        stablecoins: overview.stablecoinsSummary.topStablecoins.slice(0, 8).map((s) => ({
          symbol: s.symbol,
          name: s.name,
          circulatingUsd: s.circulatingUsd,
          change24hUsd: s.change24hUsd,
          change7dUsd: s.change7dUsd,
          change7dPct: s.change7dPct,
          dominancePct: s.dominancePct,
        })),
        anomalyNotes: {
          stablecoinCexStatus: String(stablecoinAnomaly?.alertLevel || 'NORMAL').toUpperCase(),
          stablecoinCexSummary: String(
            stablecoinAnomaly?.summary ||
              stablecoinAnomaly?.headline ||
              'Stablecoin mint/burn and CEX deposit ratios are within normal statistical ranges.'
          ),
          washSmartStatus: String(washAnomaly?.status || 'CLEAN').toUpperCase(),
          washSmartSummary: String(
            washAnomaly?.summary ||
              washAnomaly?.headline ||
              'Whale tape buy/sell velocity shows normal organic distribution.'
          ),
        },
        stablecoinNetMint7dUsd: overview.stablecoinsSummary.netMint7dUsd,
        stablecoinRegime: overview.stablecoinsSummary.regime,
        totalExchangeInflow24hUsd: totalIn,
        totalExchangeOutflow24hUsd: totalOut,
        netExchangeFlow24hUsd: totalIn - totalOut,
        sourcesUsed,
        lastUpdated: Date.now(),
      },
      30_000
    );
  }

  // Apply user filters
  const filteredAlerts = baseData.alerts.filter((a) => {
    if (a.amountUsd < minUsd) return false;
    if (category !== 'all' && a.category !== category) return false;
    if (severity !== 'all' && a.severity !== severity) return false;
    if (assetFilter && !a.asset.toUpperCase().includes(assetFilter)) return false;
    return true;
  });

  const largest = [...filteredAlerts].sort((a, b) => b.amountUsd - a.amountUsd)[0] ?? null;
  const totalTrackedVolumeUsd = filteredAlerts.reduce((acc, a) => acc + a.amountUsd, 0);
  const netFlow = baseData.netExchangeFlow24hUsd;
  const grossFlow = baseData.totalExchangeInflow24hUsd + baseData.totalExchangeOutflow24hUsd;
  const marketFlowBias: WhaleAlertsResponse['summary']['marketFlowBias'] =
    grossFlow > 0 && netFlow / grossFlow <= -0.05
      ? 'Accumulation (Outflow)'
      : grossFlow > 0 && netFlow / grossFlow >= 0.05
      ? 'Distribution (Inflow)'
      : 'Balanced';

  return {
    summary: {
      totalAlerts: filteredAlerts.length,
      criticalCount: filteredAlerts.filter((a) => a.severity === 'critical').length,
      bullishCount: filteredAlerts.filter((a) => a.direction === 'bullish').length,
      bearishCount: filteredAlerts.filter((a) => a.direction === 'bearish').length,
      totalTrackedVolumeUsd: Number(totalTrackedVolumeUsd.toFixed(2)),
      netExchangeFlow24hUsd: Number(netFlow.toFixed(2)),
      totalExchangeInflow24hUsd: Number(baseData.totalExchangeInflow24hUsd.toFixed(2)),
      totalExchangeOutflow24hUsd: Number(baseData.totalExchangeOutflow24hUsd.toFixed(2)),
      largestAlertUsd: largest?.amountUsd ?? 0,
      largestAlertLabel: largest ? `${largest.asset} (${fmtCompactUsd(largest.amountUsd)})` : '—',
      marketFlowBias,
      stablecoinNetMint7dUsd: baseData.stablecoinNetMint7dUsd,
      stablecoinRegime: baseData.stablecoinRegime,
    },
    alerts: filteredAlerts.slice(0, 120),
    exchangeFlows: baseData.exchangeFlows,
    stablecoins: baseData.stablecoins,
    anomalyNotes: baseData.anomalyNotes,
    sourcesUsed: baseData.sourcesUsed,
    lastUpdated: baseData.lastUpdated,
  };
}

// ============================================================================
// High-Conviction Confluence Engine ("Higher Possibilities" Multi-Layer Ranker)
// Combines: 1-7D Model Forecast + Whale/Exchange Flows + MTF/Tech + Historical Edge
// ============================================================================

export async function getHighConvictionConfluence(opts?: {
  minLayers?: number;
  forceRefresh?: boolean;
}): Promise<ConfluenceEdgeResponse> {
  const minLayers = Math.max(0, Math.min(4, Number(opts?.minLayers ?? 0) || 0));
  const forceRefresh = Boolean(opts?.forceRefresh);

  const [forecast, whaleAlerts] = await Promise.all([
    getNext7DaysGainersForecast({ day: 'all', sortBy: 'composite', forceRefresh }),
    getWhaleTransferAlerts({ minUsd: 0, forceRefresh }),
  ]);

  const flowBySym = new Map<string, ExchangeFlowAlertRow>();
  for (const r of whaleAlerts.exchangeFlows) flowBySym.set(r.symbol.toUpperCase(), r);

  const alertNetBySym = new Map<string, { bullUsd: number; bearUsd: number }>();
  for (const a of whaleAlerts.alerts) {
    const key = a.asset.toUpperCase();
    const cur = alertNetBySym.get(key) ?? { bullUsd: 0, bearUsd: 0 };
    if (a.direction === 'bullish') cur.bullUsd += a.amountUsd;
    else if (a.direction === 'bearish') cur.bearUsd += a.amountUsd;
    alertNetBySym.set(key, cur);
  }

  const stableTailwind = whaleAlerts.summary.stablecoinNetMint7dUsd > 0;

  const items: ConfluenceEdgeItem[] = forecast.items.map((c) => {
    const sym = c.symbol.toUpperCase();
    const exRow = flowBySym.get(sym) ?? null;
    const al = alertNetBySym.get(sym) ?? null;

    const peak = c.days[c.peakDay];
    const layer1Pass = peak.expectedGainPct >= 1.5 && peak.bullishProb >= 52;

    const hasOutflow = exRow?.flowBias === 'Accumulation (Outflow)';
    const hasInflow = exRow?.flowBias === 'Distribution (Inflow)';
    const hasBullWhaleTape = al ? al.bullUsd > al.bearUsd * 1.15 : false;
    const layer2Pass = hasOutflow || hasBullWhaleTape || (stableTailwind && !hasInflow);

    const whaleBiasLabel = exRow
      ? exRow.flowBias
      : hasBullWhaleTape
      ? 'Whale Net Buying'
      : al && al.bearUsd > al.bullUsd * 1.15
      ? 'Whale Net Selling'
      : stableTailwind
      ? 'Stablecoin Tailwind'
      : 'Neutral / Thin Data';

    const layer3Pass = c.mtfBullishCount >= Math.ceil(c.mtfTotalCount / 2) && c.compositeScore >= 52;

    const bestAcc = Math.max(c.backtestWinRatePct ?? 0, c.dbRecentWinRatePct ?? 0);
    const layer4Pass = bestAcc >= 52;

    const layers: ConfluenceLayerStatus[] = [
      {
        key: 'model_forecast',
        label: '1–7D Model Forecast',
        passed: layer1Pass,
        metric: `+${peak.expectedGainPct.toFixed(2)}% (D${c.peakDay}) · ${peak.bullishProb.toFixed(0)}% bull`,
        detail: layer1Pass
          ? 'Strong multi-horizon upside with bullish probability edge above fee floor.'
          : 'Moderate projected gain or probability below 52% conviction threshold.',
      },
      {
        key: 'whale_flow',
        label: 'Whale & Exchange Flow',
        passed: layer2Pass,
        metric: whaleBiasLabel,
        detail: exRow
          ? `24H CEX netflow: ${exRow.netflowExUsd24h !== null ? fmtCompactUsd(exRow.netflowExUsd24h) : 'N/A'} (${exRow.flowBias}).`
          : hasBullWhaleTape
          ? 'On-chain/CEX whale block buys outpace sells.'
          : 'No direct negative exchange inflow detected; using macro stablecoin regime.',
      },
      {
        key: 'mtf_technical',
        label: 'MTF & Technical Alignment',
        passed: layer3Pass,
        metric: `${c.mtfLabel} · Score ${c.compositeScore}`,
        detail: layer3Pass
          ? 'Trend structure and signal ensemble agree on upward momentum.'
          : 'Mixed timeframe alignment — wait for cleaner pullback or breakout confirmation.',
      },
      {
        key: 'historical_edge',
        label: 'Historical Accuracy Edge',
        passed: layer4Pass,
        metric:
          c.dbRecentWinRatePct !== null
            ? `30D Live ${c.dbRecentWinRatePct.toFixed(1)}% · BT ${c.backtestWinRatePct?.toFixed(1) ?? '—'}%`
            : `Backtest ${c.backtestWinRatePct?.toFixed(1) ?? '—'}%`,
        detail: layer4Pass
          ? 'Model has demonstrated >52% historical hit rate on this coin.'
          : 'Historical win rate below 52% — lower position sizing recommended.',
      },
    ];

    const layersPassed = layers.filter((l) => l.passed).length;
    const probabilityScore = Math.min(
      98,
      Math.max(
        18,
        Math.round(
          peak.bullishProb * 0.34 +
            c.compositeScore * 0.28 +
            layersPassed * 8 +
            (hasOutflow ? 6 : hasInflow ? -7 : 0) +
            (c.riskTier === 'low' ? 4 : c.riskTier === 'high' ? -4 : 0)
        )
      )
    );

    const convictionTier: ConfluenceEdgeItem['convictionTier'] =
      layersPassed === 4 || probabilityScore >= 78
        ? 'A+ Prime'
        : layersPassed >= 3 && probabilityScore >= 62
        ? 'A Strong'
        : layersPassed >= 2
        ? 'B Watch'
        : 'C Caution';

    const invalidationWarnings = [...c.riskFlags];
    if (hasInflow) invalidationWarnings.unshift('CoinMetrics shows net exchange INFLOW (potential sell supply).');
    if (al && al.bearUsd > al.bullUsd * 1.35) {
      invalidationWarnings.unshift('Live whale tape shows heavier sell blocks than buy blocks.');
    }

    return {
      symbol: c.symbol,
      name: c.name,
      imageUrl: c.imageUrl,
      currentPrice: c.currentPrice,
      probabilityScore,
      layersPassed,
      layersTotal: 4,
      convictionTier,
      peakDay: c.peakDay,
      d1GainPct: c.days[1].expectedGainPct,
      d3GainPct: c.days[3].expectedGainPct,
      d7GainPct: c.days[7].expectedGainPct,
      bullishProbPct: peak.bullishProb,
      stopLossPrice: c.stopLossPrice,
      stopLossPct: c.stopLossPct,
      rewardToRisk: c.rewardToRisk,
      whaleBiasLabel,
      exchangeNetflow24hUsd: exRow?.netflowExUsd24h ?? null,
      volume24hUsd: c.volume24hUsd,
      riskTier: c.riskTier,
      layers,
      invalidationWarnings: invalidationWarnings.slice(0, 5),
    };
  });

  const filtered = items
    .filter((i) => i.layersPassed >= minLayers)
    .sort((a, b) => b.probabilityScore - a.probabilityScore || b.layersPassed - a.layersPassed);

  const top = filtered[0] ?? null;

  return {
    summary: {
      totalEvaluated: items.length,
      primeCount: filtered.filter((i) => i.convictionTier === 'A+ Prime').length,
      strongCount: filtered.filter((i) => i.convictionTier === 'A Strong').length,
      topSymbol: top?.symbol || '—',
      topScore: top?.probabilityScore ?? 0,
      topPeakGainPct: top ? Math.max(top.d1GainPct, top.d3GainPct, top.d7GainPct) : 0,
      marketFlowBias: whaleAlerts.summary.marketFlowBias,
    },
    items: filtered,
    methodologyNote:
      'High-Conviction Confluence stacks 4 independent confirmation layers (1–7D Model Forecast > +0.20% fee floor, Whale & Exchange Outflow Bias, MTF Technical Alignment, and Backtest/30D Live Accuracy) to prioritize setups where multiple signals agree. Higher confluence raises analytical rigor but does not guarantee profits.',
    lastUpdated: Date.now(),
  };
}
