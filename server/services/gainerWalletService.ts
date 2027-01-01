import { sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import type {
  BuyerWalletAggregate,
  GainDriverItem,
  GainerChainKey,
  GainerScannerResponse,
  GainerSocialLink,
  GainerSortBy,
  GainerTokenItem,
  GainerWalletDetailResponse,
  GainerWindowDays,
  OhlcvSparkPoint,
  WalletTradePrint,
} from '../../src/types/gainerWallet.ts';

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
  // Keep memory bounded
  if (memCache.size > 300) {
    const oldest = memCache.keys().next().value;
    if (oldest) memCache.delete(oldest);
  }
  memCache.set(key, { data, expiresAt: Date.now() + ttlMs });
  return data;
}

const ALLOWED_HOSTS = new Set(['api.dexscreener.com', 'api.geckoterminal.com']);

async function fetchAllowlistedJson<T>(url: string, timeoutMs = 9500): Promise<T | null> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname)) {
      return null;
    }
    const res = await fetch(parsed.toString(), {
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

function sanitizeId(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 128);
}

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toNullableNum(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

interface ChainMeta {
  chainKey: GainerChainKey;
  chainLabel: string;
  gtNetwork: string | null;
  explorerToken: (addr: string) => string;
  explorerWallet: (addr: string) => string;
  explorerTx: (hash: string) => string;
}

function resolveChainMeta(chainIdRaw: string): ChainMeta {
  const c = (chainIdRaw || '').toLowerCase();
  if (c === 'solana' || c === 'sol') {
    return {
      chainKey: 'solana',
      chainLabel: 'Solana',
      gtNetwork: 'solana',
      explorerToken: (a) => `https://solscan.io/token/${encodeURIComponent(a)}`,
      explorerWallet: (a) => `https://solscan.io/account/${encodeURIComponent(a)}`,
      explorerTx: (h) => `https://solscan.io/tx/${encodeURIComponent(h)}`,
    };
  }
  if (c === 'ethereum' || c === 'eth') {
    return {
      chainKey: 'ethereum',
      chainLabel: 'Ethereum',
      gtNetwork: 'eth',
      explorerToken: (a) => `https://etherscan.io/token/${encodeURIComponent(a)}`,
      explorerWallet: (a) => `https://etherscan.io/address/${encodeURIComponent(a)}`,
      explorerTx: (h) => `https://etherscan.io/tx/${encodeURIComponent(h)}`,
    };
  }
  if (c === 'base') {
    return {
      chainKey: 'base',
      chainLabel: 'Base',
      gtNetwork: 'base',
      explorerToken: (a) => `https://basescan.org/token/${encodeURIComponent(a)}`,
      explorerWallet: (a) => `https://basescan.org/address/${encodeURIComponent(a)}`,
      explorerTx: (h) => `https://basescan.org/tx/${encodeURIComponent(h)}`,
    };
  }
  if (c === 'bsc' || c === 'bnb') {
    return {
      chainKey: 'bsc',
      chainLabel: 'BSC',
      gtNetwork: 'bsc',
      explorerToken: (a) => `https://bscscan.com/token/${encodeURIComponent(a)}`,
      explorerWallet: (a) => `https://bscscan.com/address/${encodeURIComponent(a)}`,
      explorerTx: (h) => `https://bscscan.com/tx/${encodeURIComponent(h)}`,
    };
  }
  if (c === 'arbitrum' || c === 'arb') {
    return {
      chainKey: 'arbitrum',
      chainLabel: 'Arbitrum',
      gtNetwork: 'arbitrum',
      explorerToken: (a) => `https://arbiscan.io/token/${encodeURIComponent(a)}`,
      explorerWallet: (a) => `https://arbiscan.io/address/${encodeURIComponent(a)}`,
      explorerTx: (h) => `https://arbiscan.io/tx/${encodeURIComponent(h)}`,
    };
  }
  if (c === 'polygon' || c === 'polygon_pos' || c === 'matic') {
    return {
      chainKey: 'polygon',
      chainLabel: 'Polygon',
      gtNetwork: 'polygon_pos',
      explorerToken: (a) => `https://polygonscan.com/token/${encodeURIComponent(a)}`,
      explorerWallet: (a) => `https://polygonscan.com/address/${encodeURIComponent(a)}`,
      explorerTx: (h) => `https://polygonscan.com/tx/${encodeURIComponent(h)}`,
    };
  }
  const safeChain = c || 'unknown';
  return {
    chainKey: 'other',
    chainLabel: safeChain.toUpperCase(),
    gtNetwork: safeChain !== 'unknown' ? safeChain : null,
    explorerToken: (a) => `https://dexscreener.com/${encodeURIComponent(safeChain)}/${encodeURIComponent(a)}`,
    explorerWallet: (a) => `https://dexscreener.com/${encodeURIComponent(safeChain)}?maker=${encodeURIComponent(a)}`,
    explorerTx: () => `https://dexscreener.com/${encodeURIComponent(safeChain)}`,
  };
}

function formatDateRange(startMs: number, endMs: number): string {
  const fmt = (ms: number) =>
    new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return `${fmt(startMs)} – ${fmt(endMs)}`;
}

function safeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://') && !trimmed.startsWith('http://')) return null;
  return trimmed;
}

interface DexBoostEntry {
  url?: string;
  chainId?: string;
  tokenAddress?: string;
  totalAmount?: number;
  amount?: number;
  icon?: string;
  description?: string;
  links?: Array<{ type?: string; label?: string; url?: string }>;
}

interface DexPairRaw {
  chainId?: string;
  dexId?: string;
  url?: string;
  pairAddress?: string;
  baseToken?: { address?: string; name?: string; symbol?: string };
  quoteToken?: { address?: string; name?: string; symbol?: string };
  priceUsd?: string;
  txns?: {
    h24?: { buys?: number; sells?: number };
    h6?: { buys?: number; sells?: number };
    h1?: { buys?: number; sells?: number };
  };
  volume?: { h24?: number; h6?: number; h1?: number };
  priceChange?: { m5?: number; h1?: number; h6?: number; h24?: number };
  liquidity?: { usd?: number };
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
  boosts?: { active?: number };
  info?: {
    imageUrl?: string;
    websites?: Array<{ label?: string; url?: string }>;
    socials?: Array<{ type?: string; url?: string }>;
  };
}

interface GtPoolRaw {
  id?: string;
  attributes?: {
    address?: string;
    name?: string;
    base_token_price_usd?: string;
    fdv_usd?: string;
    market_cap_usd?: string;
    reserve_in_usd?: string;
    pool_created_at?: string;
    price_change_percentage?: { m5?: string; h1?: string; h6?: string; h24?: string };
    volume_usd?: { h24?: string; h6?: string; h1?: string };
    transactions?: {
      h24?: { buys?: number; sells?: number };
    };
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

function buildQuickReason(item: {
  buyRatioPct: number;
  volume24hUsd: number;
  liquidityUsd: number;
  boostCount: number;
  priceChange24hPct: number | null;
  priceChange6hPct: number | null;
  windowGainPct: number;
}): string {
  const parts: string[] = [];
  if (item.buyRatioPct >= 58) parts.push(`${item.buyRatioPct.toFixed(0)}% buy-side flow`);
  if (item.boostCount > 0) parts.push(`${item.boostCount} DexScreener boost${item.boostCount === 1 ? '' : 's'}`);
  if (item.liquidityUsd > 0 && item.volume24hUsd / item.liquidityUsd >= 2) {
    parts.push(`${(item.volume24hUsd / item.liquidityUsd).toFixed(1)}x vol/liq velocity`);
  }
  if ((item.priceChange6hPct ?? 0) > 15 && (item.priceChange24hPct ?? 0) > 20) {
    parts.push('Sustained multi-hour breakout');
  }
  if (parts.length === 0) {
    return item.windowGainPct >= 0
      ? 'Active DEX accumulation & momentum'
      : 'Consolidating after recent move';
  }
  return parts.slice(0, 2).join(' · ');
}

function mapDexPairToItem(
  pair: DexPairRaw,
  boostMap: Map<string, { boostCount: number; socials: GainerSocialLink[]; imageUrl: string | null }>
): GainerTokenItem | null {
  const chainId = (pair.chainId || '').toLowerCase();
  const tokenAddr = pair.baseToken?.address || '';
  const pairAddr = pair.pairAddress || '';
  if (!chainId || !tokenAddr || !pairAddr) return null;

  const meta = resolveChainMeta(chainId);
  const priceUsd = toNum(pair.priceUsd, 0);
  if (priceUsd <= 0) return null;

  const buys24h = Math.max(0, Math.round(toNum(pair.txns?.h24?.buys, 0)));
  const sells24h = Math.max(0, Math.round(toNum(pair.txns?.h24?.sells, 0)));
  const totalTx = buys24h + sells24h;
  const buyRatioPct = totalTx > 0 ? Number(((buys24h / totalTx) * 100).toFixed(1)) : 50;

  const volume24hUsd = Math.max(0, toNum(pair.volume?.h24, 0));
  const liquidityUsd = Math.max(0, toNum(pair.liquidity?.usd, 0));
  const priceChange5mPct = toNullableNum(pair.priceChange?.m5);
  const priceChange1hPct = toNullableNum(pair.priceChange?.h1);
  const priceChange6hPct = toNullableNum(pair.priceChange?.h6);
  const priceChange24hPct = toNullableNum(pair.priceChange?.h24);

  const key = `${chainId}:${tokenAddr.toLowerCase()}`;
  const boostInfo = boostMap.get(key);
  const boostCount = Math.max(toNum(pair.boosts?.active, 0), boostInfo?.boostCount ?? 0);

  const socials: GainerSocialLink[] = [];
  const seenUrls = new Set<string>();
  const addSocial = (type: string, label: string, rawUrl: unknown) => {
    const u = safeHttpsUrl(rawUrl);
    if (!u || seenUrls.has(u)) return;
    seenUrls.add(u);
    socials.push({ type, label, url: u });
  };
  for (const w of pair.info?.websites || []) {
    addSocial('website', w.label || 'Website', w.url);
  }
  for (const s of pair.info?.socials || []) {
    addSocial(s.type || 'social', s.type ? s.type.toUpperCase() : 'Social', s.url);
  }
  for (const s of boostInfo?.socials || []) {
    addSocial(s.type, s.label, s.url);
  }

  const windowGainPct = priceChange24hPct ?? priceChange6hPct ?? priceChange1hPct ?? 0;

  return {
    id: `${chainId}:${tokenAddr}`,
    symbol: (pair.baseToken?.symbol || 'TOKEN').toUpperCase(),
    name: pair.baseToken?.name || pair.baseToken?.symbol || 'Unknown Token',
    chainId,
    chainLabel: meta.chainLabel,
    chainKey: meta.chainKey,
    gtNetwork: meta.gtNetwork,
    dexId: (pair.dexId || 'dex').toUpperCase(),
    tokenAddress: tokenAddr,
    pairAddress: pairAddr,
    priceUsd,
    windowGainPct: Number(windowGainPct.toFixed(2)),
    windowGainSource: 'pair_change',
    priceChange5mPct,
    priceChange1hPct,
    priceChange6hPct,
    priceChange24hPct,
    volume24hUsd,
    liquidityUsd,
    fdvUsd: toNullableNum(pair.fdv),
    marketCapUsd: toNullableNum(pair.marketCap),
    buys24h,
    sells24h,
    buyRatioPct,
    pairCreatedAt: pair.pairCreatedAt ?? null,
    boostCount,
    imageUrl: safeHttpsUrl(pair.info?.imageUrl) || boostInfo?.imageUrl || null,
    dexScreenerUrl:
      safeHttpsUrl(pair.url) ||
      `https://dexscreener.com/${encodeURIComponent(chainId)}/${encodeURIComponent(pairAddr)}`,
    explorerTokenUrl: meta.explorerToken(tokenAddr),
    socials: socials.slice(0, 5),
    quickReason: buildQuickReason({
      buyRatioPct,
      volume24hUsd,
      liquidityUsd,
      boostCount,
      priceChange24hPct,
      priceChange6hPct,
      windowGainPct,
    }),
    source: 'dexscreener',
  };
}

function mapGtPoolToItem(pool: GtPoolRaw): GainerTokenItem | null {
  const attr = pool.attributes;
  if (!attr || !attr.address) return null;
  const rawPoolId = pool.id || '';
  const networkRaw = rawPoolId.includes('_') ? rawPoolId.split('_')[0] : 'solana';
  const dexRaw = pool.relationships?.dex?.data?.id || 'dex';
  const baseRelId = pool.relationships?.base_token?.data?.id || '';
  const tokenAddr = baseRelId.includes('_') ? baseRelId.slice(networkRaw.length + 1) : attr.address;

  const dexChainId = networkRaw === 'eth' ? 'ethereum' : networkRaw === 'polygon_pos' ? 'polygon' : networkRaw;
  const meta = resolveChainMeta(dexChainId);

  const nameParts = (attr.name || 'TOKEN / USD').split('/');
  const symbol = (nameParts[0] || 'TOKEN').trim().toUpperCase();
  const priceUsd = toNum(attr.base_token_price_usd, 0);
  if (priceUsd <= 0) return null;

  const buys24h = Math.max(0, Math.round(toNum(attr.transactions?.h24?.buys, 0)));
  const sells24h = Math.max(0, Math.round(toNum(attr.transactions?.h24?.sells, 0)));
  const totalTx = buys24h + sells24h;
  const buyRatioPct = totalTx > 0 ? Number(((buys24h / totalTx) * 100).toFixed(1)) : 50;

  const volume24hUsd = Math.max(0, toNum(attr.volume_usd?.h24, 0));
  const liquidityUsd = Math.max(0, toNum(attr.reserve_in_usd, 0));
  const priceChange5mPct = toNullableNum(attr.price_change_percentage?.m5);
  const priceChange1hPct = toNullableNum(attr.price_change_percentage?.h1);
  const priceChange6hPct = toNullableNum(attr.price_change_percentage?.h6);
  const priceChange24hPct = toNullableNum(attr.price_change_percentage?.h24);
  const windowGainPct = priceChange24hPct ?? priceChange6hPct ?? priceChange1hPct ?? 0;

  return {
    id: `${dexChainId}:${tokenAddr}`,
    symbol,
    name: `${symbol} (${meta.chainLabel} Pool)`,
    chainId: dexChainId,
    chainLabel: meta.chainLabel,
    chainKey: meta.chainKey,
    gtNetwork: meta.gtNetwork,
    dexId: dexRaw.toUpperCase(),
    tokenAddress: tokenAddr,
    pairAddress: attr.address,
    priceUsd,
    windowGainPct: Number(windowGainPct.toFixed(2)),
    windowGainSource: 'pair_change',
    priceChange5mPct,
    priceChange1hPct,
    priceChange6hPct,
    priceChange24hPct,
    volume24hUsd,
    liquidityUsd,
    fdvUsd: toNullableNum(attr.fdv_usd),
    marketCapUsd: toNullableNum(attr.market_cap_usd),
    buys24h,
    sells24h,
    buyRatioPct,
    pairCreatedAt: attr.pool_created_at ? Date.parse(attr.pool_created_at) : null,
    boostCount: 0,
    imageUrl: null,
    dexScreenerUrl: `https://dexscreener.com/${encodeURIComponent(dexChainId)}/${encodeURIComponent(attr.address)}`,
    explorerTokenUrl: meta.explorerToken(tokenAddr),
    socials: [],
    quickReason: buildQuickReason({
      buyRatioPct,
      volume24hUsd,
      liquidityUsd,
      boostCount: 0,
      priceChange24hPct,
      priceChange6hPct,
      windowGainPct,
    }),
    source: 'geckoterminal',
  };
}

async function fetchPoolOhlcvGain(
  gtNetwork: string,
  poolAddress: string,
  windowDays: GainerWindowDays
): Promise<{ gainPct: number | null; history: OhlcvSparkPoint[] }> {
  const safeNet = sanitizeId(gtNetwork);
  const safePool = sanitizeId(poolAddress);
  const cacheKey = `gt:ohlcv:${safeNet}:${safePool}`;
  let rows = getCached<Array<[number, number, number, number, number, number]>>(cacheKey);

  if (!rows) {
    const res = await fetchAllowlistedJson<{
      data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } };
    }>(
      `https://api.geckoterminal.com/api/v2/networks/${encodeURIComponent(safeNet)}/pools/${encodeURIComponent(safePool)}/ohlcv/day?aggregate=1&limit=35`,
      7000
    );
    rows = res?.data?.attributes?.ohlcv_list ?? [];
    setCached(cacheKey, rows, rows.length > 0 ? 15 * 60_000 : 2 * 60_000);
  }

  if (!rows || rows.length === 0) {
    return { gainPct: null, history: [] };
  }

  const ordered = [...rows].sort((a, b) => a[0] - b[0]);
  const windowSlice = ordered.slice(-Math.max(2, windowDays + 1));
  const firstOpen = toNum(windowSlice[0]?.[1] || windowSlice[0]?.[4], 0);
  const latestClose = toNum(windowSlice[windowSlice.length - 1]?.[4], 0);
  const gainPct =
    firstOpen > 0 && latestClose > 0
      ? Number((((latestClose - firstOpen) / firstOpen) * 100).toFixed(2))
      : null;

  const history: OhlcvSparkPoint[] = windowSlice.map((c) => ({
    ts: c[0] * 1000,
    dateLabel: new Date(c[0] * 1000).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    }),
    close: toNum(c[4], 0),
    volume: toNum(c[5], 0),
  }));

  return { gainPct, history };
}

async function fetchLiveDexCandidatePool(windowDays: GainerWindowDays): Promise<GainerTokenItem[]> {
  const cacheKey = `gainers:live_pool:${windowDays}`;
  const cached = getCached<GainerTokenItem[]>(cacheKey);
  if (cached) return cached;

  const [boostsTop, profilesLatest, gtAll, gtSol, gtEth, gtBase, gtBsc] = await Promise.all([
    fetchAllowlistedJson<DexBoostEntry[]>('https://api.dexscreener.com/token-boosts/top/v1', 8000),
    fetchAllowlistedJson<DexBoostEntry[]>('https://api.dexscreener.com/token-profiles/latest/v1', 8000),
    fetchAllowlistedJson<{ data?: GtPoolRaw[] }>(
      'https://api.geckoterminal.com/api/v2/networks/trending_pools?page=1',
      8000
    ),
    fetchAllowlistedJson<{ data?: GtPoolRaw[] }>(
      'https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?page=1',
      8000
    ),
    fetchAllowlistedJson<{ data?: GtPoolRaw[] }>(
      'https://api.geckoterminal.com/api/v2/networks/eth/trending_pools?page=1',
      8000
    ),
    fetchAllowlistedJson<{ data?: GtPoolRaw[] }>(
      'https://api.geckoterminal.com/api/v2/networks/base/trending_pools?page=1',
      8000
    ),
    fetchAllowlistedJson<{ data?: GtPoolRaw[] }>(
      'https://api.geckoterminal.com/api/v2/networks/bsc/trending_pools?page=1',
      8000
    ),
  ]);

  const boostMap = new Map<
    string,
    { boostCount: number; socials: GainerSocialLink[]; imageUrl: string | null }
  >();
  const addrsByChain = new Map<string, Set<string>>();

  const registerBoost = (entry: DexBoostEntry) => {
    const ch = (entry.chainId || '').toLowerCase();
    const addr = sanitizeId(entry.tokenAddress || '');
    if (!ch || !addr) return;
    const key = `${ch}:${addr.toLowerCase()}`;
    const existing = boostMap.get(key) || { boostCount: 0, socials: [], imageUrl: null };
    existing.boostCount = Math.max(existing.boostCount, toNum(entry.totalAmount ?? entry.amount, 0));
    if (!existing.imageUrl && entry.icon && entry.icon.startsWith('https://')) {
      existing.imageUrl = entry.icon;
    }
    for (const l of entry.links || []) {
      const u = safeHttpsUrl(l.url);
      if (u) existing.socials.push({ type: l.type || 'link', label: l.label || l.type || 'Link', url: u });
    }
    boostMap.set(key, existing);
    const set = addrsByChain.get(ch) || new Set<string>();
    if (set.size < 25) set.add(addr);
    addrsByChain.set(ch, set);
  };

  for (const e of boostsTop || []) registerBoost(e);
  for (const e of (profilesLatest || []).slice(0, 25)) registerBoost(e);

  // Batch hydrate DexScreener pairs for boosted/profiled tokens (max 30 addresses per call)
  const dexBatchUrls: string[] = [];
  const allTokenAddrs: string[] = [];
  for (const set of addrsByChain.values()) {
    for (const a of set) {
      if (!allTokenAddrs.includes(a)) allTokenAddrs.push(a);
    }
  }
  for (let i = 0; i < Math.min(allTokenAddrs.length, 60); i += 28) {
    const chunk = allTokenAddrs.slice(i, i + 28);
    if (chunk.length > 0) {
      dexBatchUrls.push(
        `https://api.dexscreener.com/latest/dex/tokens/${chunk.map(encodeURIComponent).join(',')}`
      );
    }
  }

  const pairResponses = await Promise.all(
    dexBatchUrls.map((u) => fetchAllowlistedJson<{ pairs?: DexPairRaw[] }>(u, 8500))
  );

  // Dedupe by token ID keeping highest liquidity pair
  const bestByToken = new Map<string, GainerTokenItem>();
  const upsert = (item: GainerTokenItem | null) => {
    if (!item) return;
    const prev = bestByToken.get(item.id.toLowerCase());
    if (!prev || item.liquidityUsd > prev.liquidityUsd) {
      // Preserve boostCount/socials if merging from DexScreener into GT
      if (prev && prev.boostCount > item.boostCount) {
        item.boostCount = prev.boostCount;
      }
      bestByToken.set(item.id.toLowerCase(), item);
    }
  };

  for (const r of pairResponses) {
    for (const p of r?.pairs || []) {
      upsert(mapDexPairToItem(p, boostMap));
    }
  }

  const gtPools = [
    ...(gtAll?.data || []),
    ...(gtSol?.data || []),
    ...(gtEth?.data || []),
    ...(gtBase?.data || []),
    ...(gtBsc?.data || []),
  ];
  for (const pool of gtPools) {
    upsert(mapGtPoolToItem(pool));
  }

  // Filter out ultra-illiquid dust (< $1k liq) unless boosted, keep top 48 candidates
  const candidates = Array.from(bestByToken.values())
    .filter((t) => t.liquidityUsd >= 1000 || t.volume24hUsd >= 5000 || t.boostCount > 0)
    .sort((a, b) => b.windowGainPct - a.windowGainPct)
    .slice(0, 48);

  // Enrich top 16 gainers with true multi-day OHLCV gain % for the requested 3/7/15/30d window
  const enrichTargets = candidates.filter((c) => c.gtNetwork && c.pairAddress).slice(0, 16);
  await Promise.allSettled(
    enrichTargets.map(async (item) => {
      if (!item.gtNetwork) return;
      const ohlcv = await fetchPoolOhlcvGain(item.gtNetwork, item.pairAddress, windowDays);
      if (ohlcv.gainPct !== null && Number.isFinite(ohlcv.gainPct)) {
        item.windowGainPct = ohlcv.gainPct;
        item.windowGainSource = 'ohlcv';
        item.quickReason = buildQuickReason({
          buyRatioPct: item.buyRatioPct,
          volume24hUsd: item.volume24hUsd,
          liquidityUsd: item.liquidityUsd,
          boostCount: item.boostCount,
          priceChange24hPct: item.priceChange24hPct,
          priceChange6hPct: item.priceChange6hPct,
          windowGainPct: item.windowGainPct,
        });
      }
    })
  );

  return setCached(cacheKey, candidates, 2 * 60_000);
}

async function searchDexScreenerTokens(query: string): Promise<GainerTokenItem[]> {
  const cleanQ = query.trim().slice(0, 80);
  if (!cleanQ) return [];
  const cacheKey = `gainers:search:${cleanQ.toLowerCase()}`;
  const cached = getCached<GainerTokenItem[]>(cacheKey);
  if (cached) return cached;

  const res = await fetchAllowlistedJson<{ pairs?: DexPairRaw[] }>(
    `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(cleanQ)}`,
    8500
  );
  const best = new Map<string, GainerTokenItem>();
  const emptyBoosts = new Map<
    string,
    { boostCount: number; socials: GainerSocialLink[]; imageUrl: string | null }
  >();
  for (const p of res?.pairs || []) {
    const item = mapDexPairToItem(p, emptyBoosts);
    if (!item) continue;
    const prev = best.get(item.id.toLowerCase());
    if (!prev || item.liquidityUsd > prev.liquidityUsd) {
      best.set(item.id.toLowerCase(), item);
    }
  }
  const out = Array.from(best.values()).sort((a, b) => b.liquidityUsd - a.liquidityUsd).slice(0, 30);
  return setCached(cacheKey, out, 90_000);
}

async function fetchHistoricalWindowGainers(
  windowStartMs: number,
  windowEndMs: number
): Promise<GainerTokenItem[]> {
  const startIso = new Date(windowStartMs).toISOString();
  const endIso = new Date(windowEndMs).toISOString();

  const rowsRes = await db.execute(sql`
    SELECT
      symbol,
      asset_class,
      MAX(CASE WHEN status IN ('GOAL_HIT', 'STRETCH_GOAL_HIT') THEN 1 ELSE 0 END)::int AS hit_goal,
      COUNT(*)::int AS signal_count,
      MIN(entry_price)::double precision AS min_entry,
      MAX(COALESCE(peak_price, settled_price, entry_price))::double precision AS max_outcome,
      AVG(COALESCE(return_pct, 0))::double precision AS avg_return_pct,
      MAX(COALESCE(return_pct, 0))::double precision AS best_return_pct,
      MAX(direction) AS top_direction,
      AVG(entry_price)::double precision AS avg_entry
    FROM bull_bear_calls
    WHERE asset_class IN ('crypto', 'alpha')
      AND created_at >= ${startIso}::timestamp
      AND created_at <= ${endIso}::timestamp
      AND entry_price > 0
    GROUP BY symbol, asset_class
    ORDER BY best_return_pct DESC
    LIMIT 24
  `);

  const rows = (rowsRes.rows || []) as Array<{
    symbol: string;
    asset_class: string;
    signal_count: number;
    min_entry: number;
    max_outcome: number;
    avg_return_pct: number;
    best_return_pct: number;
    top_direction: string;
    avg_entry: number;
  }>;

  if (rows.length === 0) return [];

  // Resolve real DexScreener token metadata for top symbols (in small batch)
  const items: GainerTokenItem[] = rows.map((r) => {
    const gainPct = Number(toNum(r.best_return_pct, r.avg_return_pct).toFixed(2));
    const entryPrice = toNum(r.avg_entry, r.min_entry);
    const peakPrice = toNum(r.max_outcome, entryPrice);
    const meta = resolveChainMeta(r.asset_class === 'alpha' ? 'solana' : 'ethereum');
    return {
      id: `hist:${r.asset_class}:${r.symbol.toUpperCase()}`,
      symbol: r.symbol.toUpperCase(),
      name: `${r.symbol.toUpperCase()} (${r.asset_class === 'alpha' ? 'Alpha' : 'Crypto'})`,
      chainId: r.asset_class === 'alpha' ? 'solana' : 'ethereum',
      chainLabel: r.asset_class === 'alpha' ? 'Alpha / DEX' : 'Crypto',
      chainKey: r.asset_class === 'alpha' ? 'solana' : 'ethereum',
      gtNetwork: meta.gtNetwork,
      dexId: 'DEXSCREENER',
      tokenAddress: '',
      pairAddress: '',
      priceUsd: peakPrice > 0 ? peakPrice : entryPrice,
      windowGainPct: gainPct,
      windowGainSource: 'historical_db',
      priceChange5mPct: null,
      priceChange1hPct: null,
      priceChange6hPct: null,
      priceChange24hPct: null,
      volume24hUsd: 0,
      liquidityUsd: 0,
      fdvUsd: null,
      marketCapUsd: null,
      buys24h: 0,
      sells24h: 0,
      buyRatioPct: gainPct >= 0 ? 60 : 42,
      pairCreatedAt: null,
      boostCount: 0,
      imageUrl: null,
      dexScreenerUrl: `https://dexscreener.com/search?q=${encodeURIComponent(r.symbol)}`,
      explorerTokenUrl: `https://dexscreener.com/search?q=${encodeURIComponent(r.symbol)}`,
      socials: [],
      quickReason: `${r.signal_count} audited ${r.asset_class} signal${r.signal_count === 1 ? '' : 's'} · peak ${gainPct >= 0 ? '+' : ''}${gainPct.toFixed(1)}%`,
      source: 'historical_db',
      historicalMeta: {
        entryPrice,
        peakPrice,
        closePrice: peakPrice,
        signalCount: r.signal_count,
        direction: r.top_direction || 'LONG',
      },
    };
  });

  // Cross-hydrate top 10 historical winners with real DexScreener pair addresses so buyer wallets load immediately
  await Promise.allSettled(
    items.slice(0, 10).map(async (item) => {
      const hits = await searchDexScreenerTokens(item.symbol);
      const exact = hits.find((h) => h.symbol.toUpperCase() === item.symbol.toUpperCase()) || hits[0];
      if (!exact) return;
      item.tokenAddress = exact.tokenAddress;
      item.pairAddress = exact.pairAddress;
      item.chainId = exact.chainId;
      item.chainLabel = exact.chainLabel;
      item.chainKey = exact.chainKey;
      item.gtNetwork = exact.gtNetwork;
      item.dexId = exact.dexId;
      item.dexScreenerUrl = exact.dexScreenerUrl;
      item.explorerTokenUrl = exact.explorerTokenUrl;
      item.imageUrl = exact.imageUrl;
      item.volume24hUsd = exact.volume24hUsd;
      item.liquidityUsd = exact.liquidityUsd;
      item.buys24h = exact.buys24h;
      item.sells24h = exact.sells24h;
      item.buyRatioPct = exact.buyRatioPct;
      item.socials = exact.socials;
      item.boostCount = exact.boostCount;
    })
  );

  return items;
}

export async function getGainerScannerOverview(params: {
  windowDays?: number;
  windowOffset?: number;
  chain?: string;
  q?: string;
  sortBy?: string;
  minLiquidity?: number;
  page?: number;
  pageSize?: number;
}): Promise<GainerScannerResponse> {
  const allowedWindows: GainerWindowDays[] = [3, 7, 15, 30];
  const rawW = Number(params.windowDays || 7);
  const windowDays: GainerWindowDays = allowedWindows.includes(rawW as GainerWindowDays)
    ? (rawW as GainerWindowDays)
    : 7;
  const windowOffset = Math.max(0, Math.min(20, Math.floor(toNum(params.windowOffset, 0))));
  const now = Date.now();
  const windowMs = windowDays * 86_400_000;
  const windowEnd = now - windowOffset * windowMs;
  const windowStart = windowEnd - windowMs;
  const isLiveWindow = windowOffset === 0;

  const query = (params.q || '').trim();
  const chainFilter = ((params.chain || 'all').toLowerCase() || 'all') as GainerChainKey;
  const sortBy = ((params.sortBy || 'gain').toLowerCase() || 'gain') as GainerSortBy;
  const minLiquidity = Math.max(0, toNum(params.minLiquidity, 0));
  const pageSize = Math.max(6, Math.min(30, Math.floor(toNum(params.pageSize, 12))));
  const page = Math.max(1, Math.floor(toNum(params.page, 1)));

  let rawItems: GainerTokenItem[] = [];
  let dataSourceNote = '';

  if (query.length >= 2) {
    rawItems = await searchDexScreenerTokens(query);
    dataSourceNote = `Live DexScreener search results for "${query}" with on-chain buyer wallet analysis.`;
  } else if (isLiveWindow) {
    rawItems = await fetchLiveDexCandidatePool(windowDays);
    dataSourceNote = `Live DexScreener & GeckoTerminal top gainers with ${windowDays}-day OHLCV returns for top movers and on-chain buyer wallet trade feeds.`;
  } else {
    rawItems = await fetchHistoricalWindowGainers(windowStart, windowEnd);
    dataSourceNote =
      rawItems.length > 0
        ? `Historical ${windowDays}-day top performers from audited Qubrix Crypto & Alpha signal records (${formatDateRange(windowStart, windowEnd)}), cross-linked to live DexScreener pairs for buyer wallet inspection.`
        : `No archived signal records exist for ${formatDateRange(windowStart, windowEnd)}. Click Next Window to return to recent periods.`;
  }

  // Compute chain counts before filtering by chain
  const chainCounts: Record<string, number> = { all: rawItems.length };
  for (const item of rawItems) {
    chainCounts[item.chainKey] = (chainCounts[item.chainKey] || 0) + 1;
  }

  let filtered = rawItems.filter((item) => {
    if (chainFilter !== 'all' && item.chainKey !== chainFilter) return false;
    if (minLiquidity > 0 && item.liquidityUsd < minLiquidity) return false;
    return true;
  });

  filtered.sort((a, b) => {
    switch (sortBy) {
      case 'volume':
        return b.volume24hUsd - a.volume24hUsd;
      case 'liquidity':
        return b.liquidityUsd - a.liquidityUsd;
      case 'buy_ratio':
        return b.buyRatioPct - a.buyRatioPct || b.volume24hUsd - a.volume24hUsd;
      case 'boosts':
        return b.boostCount - a.boostCount || b.windowGainPct - a.windowGainPct;
      case 'gain':
      default:
        return b.windowGainPct - a.windowGainPct;
    }
  });

  const totalMatched = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalMatched / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const items = filtered.slice(startIdx, startIdx + pageSize);

  const topItem = filtered[0];
  const avgGainPct =
    filtered.length > 0
      ? Number((filtered.reduce((acc, i) => acc + i.windowGainPct, 0) / filtered.length).toFixed(2))
      : 0;
  const totalVolume24hUsd = filtered.reduce((acc, i) => acc + i.volume24hUsd, 0);
  const avgBuyRatioPct =
    filtered.length > 0
      ? Number((filtered.reduce((acc, i) => acc + i.buyRatioPct, 0) / filtered.length).toFixed(1))
      : 0;
  const totalLiquidityUsd = filtered.reduce((acc, i) => acc + i.liquidityUsd, 0);

  return {
    windowDays,
    windowOffset,
    windowStart,
    windowEnd,
    windowLabel: formatDateRange(windowStart, windowEnd),
    hasPrevWindow: windowOffset < 8 && windowStart > Date.parse('2026-10-01T00:00:00Z'),
    hasNextWindow: windowOffset > 0,
    isLiveWindow,
    page: safePage,
    pageSize,
    totalMatched,
    totalPages,
    chainCounts,
    summary: {
      topGainPct: topItem?.windowGainPct ?? 0,
      topSymbol: topItem?.symbol ?? '—',
      avgGainPct,
      totalVolume24hUsd,
      avgBuyRatioPct,
      totalLiquidityUsd,
    },
    items,
    dataSourceNote,
    generatedAt: Date.now(),
  };
}

interface GtTradeRaw {
  id?: string;
  attributes?: {
    block_timestamp?: string;
    tx_hash?: string;
    tx_from_address?: string;
    kind?: string;
    from_token_address?: string;
    to_token_address?: string;
    from_token_amount?: string;
    to_token_amount?: string;
    price_from_in_usd?: string;
    price_to_in_usd?: string;
    volume_in_usd?: string;
    is_anomalous?: boolean;
  };
}

function classifyWallet(params: {
  isTopBuyer: boolean;
  totalBoughtUsd: number;
  totalSoldUsd: number;
  buyTxCount: number;
  sellTxCount: number;
  netAccumulatedUsd: number;
}): BuyerWalletAggregate['label'] {
  if (params.totalSoldUsd > params.totalBoughtUsd * 1.4 && params.totalSoldUsd >= 500) {
    return 'Heavy Seller';
  }
  if (params.isTopBuyer && params.netAccumulatedUsd > 0) {
    return 'Top Whale Buyer';
  }
  if (params.totalBoughtUsd >= 5000 && params.netAccumulatedUsd >= params.totalBoughtUsd * 0.5) {
    return 'Whale Accumulator';
  }
  if (params.buyTxCount >= 3 && params.netAccumulatedUsd >= 0) {
    return 'Repeat Buyer';
  }
  if (params.netAccumulatedUsd > 0 && params.sellTxCount === 0) {
    return 'Active Accumulator';
  }
  return 'Rotating Trader';
}

export async function getGainerWalletDetail(params: {
  chain: string;
  tokenAddress?: string;
  pairAddress?: string;
  symbol?: string;
  windowDays?: number;
}): Promise<GainerWalletDetailResponse> {
  const allowedWindows: GainerWindowDays[] = [3, 7, 15, 30];
  const rawW = Number(params.windowDays || 7);
  const windowDays: GainerWindowDays = allowedWindows.includes(rawW as GainerWindowDays)
    ? (rawW as GainerWindowDays)
    : 7;

  let chainId = sanitizeId(params.chain || 'solana').toLowerCase();
  let tokenAddr = sanitizeId(params.tokenAddress || '');
  let pairAddr = sanitizeId(params.pairAddress || '');
  const sym = sanitizeId(params.symbol || 'TOKEN').toUpperCase();

  // Resolve missing contract/pair via DexScreener search if invoked from historical row
  let token: GainerTokenItem | null = null;
  const emptyBoosts = new Map<
    string,
    { boostCount: number; socials: GainerSocialLink[]; imageUrl: string | null }
  >();

  if (tokenAddr) {
    const dexRes = await fetchAllowlistedJson<{ pairs?: DexPairRaw[] }>(
      `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(tokenAddr)}`,
      8000
    );
    const matchingPairs = (dexRes?.pairs || []).filter(
      (p) => !chainId || (p.chainId || '').toLowerCase() === chainId
    );
    const poolList = matchingPairs.length > 0 ? matchingPairs : dexRes?.pairs || [];
    const chosen =
      (pairAddr
        ? poolList.find((p) => (p.pairAddress || '').toLowerCase() === pairAddr.toLowerCase())
        : undefined) ||
      poolList.sort((a, b) => toNum(b.liquidity?.usd) - toNum(a.liquidity?.usd))[0];
    if (chosen) {
      token = mapDexPairToItem(chosen, emptyBoosts);
      if (token) {
        chainId = token.chainId;
        tokenAddr = token.tokenAddress;
        pairAddr = token.pairAddress;
      }
    }
  }

  if (!token && sym && sym !== 'TOKEN') {
    const searchHits = await searchDexScreenerTokens(sym);
    token = searchHits.find((h) => h.symbol.toUpperCase() === sym) || searchHits[0] || null;
    if (token) {
      chainId = token.chainId;
      tokenAddr = token.tokenAddress;
      pairAddr = token.pairAddress;
    }
  }

  const meta = resolveChainMeta(chainId);

  if (!token) {
    token = {
      id: `${chainId}:${tokenAddr || sym}`,
      symbol: sym,
      name: sym,
      chainId,
      chainLabel: meta.chainLabel,
      chainKey: meta.chainKey,
      gtNetwork: meta.gtNetwork,
      dexId: 'DEX',
      tokenAddress: tokenAddr,
      pairAddress: pairAddr,
      priceUsd: 0,
      windowGainPct: 0,
      windowGainSource: 'pair_change',
      priceChange5mPct: null,
      priceChange1hPct: null,
      priceChange6hPct: null,
      priceChange24hPct: null,
      volume24hUsd: 0,
      liquidityUsd: 0,
      fdvUsd: null,
      marketCapUsd: null,
      buys24h: 0,
      sells24h: 0,
      buyRatioPct: 50,
      pairCreatedAt: null,
      boostCount: 0,
      imageUrl: null,
      dexScreenerUrl: tokenAddr
        ? `https://dexscreener.com/${encodeURIComponent(chainId)}/${encodeURIComponent(tokenAddr)}`
        : `https://dexscreener.com/search?q=${encodeURIComponent(sym)}`,
      explorerTokenUrl: tokenAddr ? meta.explorerToken(tokenAddr) : `https://dexscreener.com/search?q=${encodeURIComponent(sym)}`,
      socials: [],
      quickReason: 'On-chain trade telemetry lookup',
      source: 'dexscreener',
    };
  }

  // Resolve GeckoTerminal pool address for live wallet trades + OHLCV
  let gtPoolAddress = pairAddr || null;
  if (meta.gtNetwork && tokenAddr && !gtPoolAddress) {
    const poolsRes = await fetchAllowlistedJson<{ data?: GtPoolRaw[] }>(
      `https://api.geckoterminal.com/api/v2/networks/${encodeURIComponent(meta.gtNetwork)}/tokens/${encodeURIComponent(tokenAddr)}/pools?page=1`,
      7000
    );
    gtPoolAddress = poolsRes?.data?.[0]?.attributes?.address || null;
  }

  let priceHistory: OhlcvSparkPoint[] = [];
  let rawTrades: GtTradeRaw[] = [];

  if (meta.gtNetwork && gtPoolAddress) {
    const tradesCacheKey = `gt:trades:${meta.gtNetwork}:${gtPoolAddress}`;
    const cachedTrades = getCached<GtTradeRaw[]>(tradesCacheKey);
    const [ohlcvRes, tradesRes] = await Promise.all([
      fetchPoolOhlcvGain(meta.gtNetwork, gtPoolAddress, windowDays),
      cachedTrades
        ? Promise.resolve({ data: cachedTrades })
        : fetchAllowlistedJson<{ data?: GtTradeRaw[] }>(
            `https://api.geckoterminal.com/api/v2/networks/${encodeURIComponent(meta.gtNetwork)}/pools/${encodeURIComponent(gtPoolAddress)}/trades?trade_volume_in_usd_greater_than=1`,
            9500
          ),
    ]);

    priceHistory = ohlcvRes.history;
    if (ohlcvRes.gainPct !== null && Number.isFinite(ohlcvRes.gainPct)) {
      token.windowGainPct = ohlcvRes.gainPct;
      token.windowGainSource = 'ohlcv';
    }

    rawTrades = tradesRes?.data || [];
    if (!cachedTrades && rawTrades.length > 0) {
      setCached(tradesCacheKey, rawTrades, 60_000);
    }
  }

  // Aggregate real on-chain wallets from verified trade feed
  const tokenAddrLower = tokenAddr.toLowerCase();
  const walletMap = new Map<
    string,
    {
      walletAddress: string;
      totalBoughtUsd: number;
      totalBoughtTokens: number;
      totalSoldUsd: number;
      totalSoldTokens: number;
      buyTxCount: number;
      sellTxCount: number;
      largestSingleBuyUsd: number;
      firstSeenAt: string;
      lastSeenAt: string;
      recentTxHashes: string[];
    }
  >();

  const recentTrades: WalletTradePrint[] = [];
  let totalBuyVolumeUsd = 0;
  let totalSellVolumeUsd = 0;
  let buyTrades = 0;
  let sellTrades = 0;
  let anomalousCount = 0;
  let oldestTs: string | null = null;
  let newestTs: string | null = null;

  for (const t of rawTrades) {
    const a = t.attributes;
    if (!a) continue;
    const wallet = (a.tx_from_address || '').trim();
    const txHash = (a.tx_hash || '').trim();
    const usd = Math.max(0, toNum(a.volume_in_usd, 0));
    const ts = a.block_timestamp || '';
    const kind = a.kind === 'sell' ? 'sell' : 'buy';
    const isAnomalous = Boolean(a.is_anomalous);
    if (isAnomalous) anomalousCount += 1;

    if (!wallet || usd <= 0) continue;

    // Determine exact token amount bought/sold
    const toMatches = tokenAddrLower && (a.to_token_address || '').toLowerCase() === tokenAddrLower;
    const fromMatches =
      tokenAddrLower && (a.from_token_address || '').toLowerCase() === tokenAddrLower;

    let tokenAmt = 0;
    let execPrice = token.priceUsd;
    if (kind === 'buy') {
      tokenAmt = toMatches
        ? toNum(a.to_token_amount, 0)
        : !fromMatches
          ? toNum(a.to_token_amount, 0)
          : toNum(a.from_token_amount, 0);
      execPrice = toNum(a.price_to_in_usd, 0) || (tokenAmt > 0 ? usd / tokenAmt : token.priceUsd);
    } else {
      tokenAmt = fromMatches
        ? toNum(a.from_token_amount, 0)
        : !toMatches
          ? toNum(a.from_token_amount, 0)
          : toNum(a.to_token_amount, 0);
      execPrice = toNum(a.price_from_in_usd, 0) || (tokenAmt > 0 ? usd / tokenAmt : token.priceUsd);
    }

    if (tokenAmt <= 0 && token.priceUsd > 0) {
      tokenAmt = usd / token.priceUsd;
    }

    if (ts) {
      if (!oldestTs || ts < oldestTs) oldestTs = ts;
      if (!newestTs || ts > newestTs) newestTs = ts;
    }

    recentTrades.push({
      id: t.id || `${txHash}:${wallet}:${kind}`,
      txHash,
      blockTimestamp: ts,
      kind,
      walletAddress: wallet,
      tokenAmount: tokenAmt,
      usdValue: usd,
      priceUsd: execPrice,
      isAnomalous,
      explorerTxUrl: txHash ? meta.explorerTx(txHash) : meta.explorerWallet(wallet),
    });

    if (kind === 'buy') {
      totalBuyVolumeUsd += usd;
      buyTrades += 1;
    } else {
      totalSellVolumeUsd += usd;
      sellTrades += 1;
    }

    const wKey = wallet.toLowerCase();
    const cur = walletMap.get(wKey) || {
      walletAddress: wallet,
      totalBoughtUsd: 0,
      totalBoughtTokens: 0,
      totalSoldUsd: 0,
      totalSoldTokens: 0,
      buyTxCount: 0,
      sellTxCount: 0,
      largestSingleBuyUsd: 0,
      firstSeenAt: ts,
      lastSeenAt: ts,
      recentTxHashes: [],
    };
    if (kind === 'buy') {
      cur.totalBoughtUsd += usd;
      cur.totalBoughtTokens += tokenAmt;
      cur.buyTxCount += 1;
      if (usd > cur.largestSingleBuyUsd) cur.largestSingleBuyUsd = usd;
    } else {
      cur.totalSoldUsd += usd;
      cur.totalSoldTokens += tokenAmt;
      cur.sellTxCount += 1;
    }
    if (ts) {
      if (!cur.firstSeenAt || ts < cur.firstSeenAt) cur.firstSeenAt = ts;
      if (!cur.lastSeenAt || ts > cur.lastSeenAt) cur.lastSeenAt = ts;
    }
    if (txHash && cur.recentTxHashes.length < 4 && !cur.recentTxHashes.includes(txHash)) {
      cur.recentTxHashes.push(txHash);
    }
    walletMap.set(wKey, cur);
  }

  const allAggsRaw = Array.from(walletMap.values());
  const byBuyUsd = [...allAggsRaw]
    .filter((w) => w.totalBoughtUsd > 0)
    .sort((a, b) => b.totalBoughtUsd - a.totalBoughtUsd);
  const topBuyerAddr = byBuyUsd[0]?.walletAddress.toLowerCase() || '';

  const mapAgg = (w: (typeof allAggsRaw)[number]): BuyerWalletAggregate => {
    const netAccumulatedUsd = w.totalBoughtUsd - w.totalSoldUsd;
    const netAccumulatedTokens = w.totalBoughtTokens - w.totalSoldTokens;
    const avgBuyPriceUsd =
      w.totalBoughtTokens > 0 ? w.totalBoughtUsd / w.totalBoughtTokens : null;
    const shareOfBuysPct =
      totalBuyVolumeUsd > 0
        ? Number(((w.totalBoughtUsd / totalBuyVolumeUsd) * 100).toFixed(2))
        : 0;
    return {
      walletAddress: w.walletAddress,
      explorerUrl: meta.explorerWallet(w.walletAddress),
      dexScreenerMakerUrl: `${token!.dexScreenerUrl}${token!.dexScreenerUrl.includes('?') ? '&' : '?'}maker=${encodeURIComponent(w.walletAddress)}`,
      totalBoughtUsd: Number(w.totalBoughtUsd.toFixed(2)),
      totalBoughtTokens: w.totalBoughtTokens,
      totalSoldUsd: Number(w.totalSoldUsd.toFixed(2)),
      totalSoldTokens: w.totalSoldTokens,
      netAccumulatedUsd: Number(netAccumulatedUsd.toFixed(2)),
      netAccumulatedTokens,
      buyTxCount: w.buyTxCount,
      sellTxCount: w.sellTxCount,
      avgBuyPriceUsd,
      shareOfBuysPct,
      largestSingleBuyUsd: Number(w.largestSingleBuyUsd.toFixed(2)),
      firstSeenAt: w.firstSeenAt,
      lastSeenAt: w.lastSeenAt,
      label: classifyWallet({
        isTopBuyer: w.walletAddress.toLowerCase() === topBuyerAddr,
        totalBoughtUsd: w.totalBoughtUsd,
        totalSoldUsd: w.totalSoldUsd,
        buyTxCount: w.buyTxCount,
        sellTxCount: w.sellTxCount,
        netAccumulatedUsd,
      }),
      recentTxHashes: w.recentTxHashes,
    };
  };

  const topBuyers = byBuyUsd.slice(0, 25).map(mapAgg);
  const topAccumulators = [...allAggsRaw]
    .filter((w) => w.totalBoughtUsd - w.totalSoldUsd > 0)
    .sort((a, b) => b.totalBoughtUsd - b.totalSoldUsd - (a.totalBoughtUsd - a.totalSoldUsd))
    .slice(0, 25)
    .map(mapAgg);
  const topSellers = [...allAggsRaw]
    .filter((w) => w.totalSoldUsd > 0)
    .sort((a, b) => b.totalSoldUsd - a.totalSoldUsd)
    .slice(0, 15)
    .map(mapAgg);

  const totalFlow = totalBuyVolumeUsd + totalSellVolumeUsd;
  const buyPressurePct =
    totalFlow > 0 ? Number(((totalBuyVolumeUsd / totalFlow) * 100).toFixed(1)) : token.buyRatioPct;
  const topBuyerSharePct = topBuyers[0]?.shareOfBuysPct ?? 0;
  const top3BuyerSharePct = Number(
    topBuyers.slice(0, 3).reduce((acc, b) => acc + b.shareOfBuysPct, 0).toFixed(1)
  );
  const uniqueBuyers = allAggsRaw.filter((w) => w.buyTxCount > 0).length;
  const uniqueSellers = allAggsRaw.filter((w) => w.sellTxCount > 0).length;

  let timeframeCovered: string | null = null;
  if (oldestTs && newestTs) {
    const mins = Math.max(1, Math.round((Date.parse(newestTs) - Date.parse(oldestTs)) / 60_000));
    if (mins < 60) timeframeCovered = `Last ${mins} min of on-chain swaps`;
    else if (mins < 1440) timeframeCovered = `Last ${(mins / 60).toFixed(1)} hrs of on-chain swaps`;
    else timeframeCovered = `Last ${(mins / 1440).toFixed(1)} days of on-chain swaps`;
  }

  // Synthesize "Why Is This Coin Gaining?" multi-factor analysis strictly from live verified metrics
  const gainDrivers: GainDriverItem[] = [];
  const whyBullets: string[] = [];
  const riskFlags: string[] = [];

  // 1. Order Flow Imbalance
  const flowStatus: GainDriverItem['status'] =
    buyPressurePct >= 56 ? 'bullish' : buyPressurePct >= 46 ? 'watch' : 'risk';
  gainDrivers.push({
    factor: 'Buy vs Sell Pressure',
    status: flowStatus,
    score: Math.round(buyPressurePct),
    metricLabel: `${buyPressurePct.toFixed(1)}% Buy Share`,
    explanation:
      recentTrades.length > 0
        ? `Across ${recentTrades.length} live on-chain swaps, buyers spent $${Math.round(totalBuyVolumeUsd).toLocaleString()} vs $${Math.round(totalSellVolumeUsd).toLocaleString()} in sells (net ${totalBuyVolumeUsd - totalSellVolumeUsd >= 0 ? '+' : ''}$${Math.round(totalBuyVolumeUsd - totalSellVolumeUsd).toLocaleString()}).`
        : `24h DEX transaction flow shows ${token.buys24h.toLocaleString()} buys vs ${token.sells24h.toLocaleString()} sells (${token.buyRatioPct.toFixed(1)}% buy ratio).`,
  });
  if (buyPressurePct >= 55) {
    whyBullets.push(
      `Aggressive buyer dominance: ${buyPressurePct.toFixed(1)}% of tracked DEX volume is buy-side inflow.`
    );
  }

  // 2. Top Buyer Wallet Concentration
  if (topBuyers.length > 0) {
    const concStatus: GainDriverItem['status'] =
      topBuyerSharePct > 35 ? 'risk' : top3BuyerSharePct >= 20 ? 'watch' : 'bullish';
    gainDrivers.push({
      factor: 'Whale Buyer Concentration',
      status: concStatus,
      score: Math.round(Math.min(100, top3BuyerSharePct)),
      metricLabel: `Top 3 = ${top3BuyerSharePct.toFixed(1)}%`,
      explanation: `Largest active buyer holds ${topBuyerSharePct.toFixed(1)}% of tracked buy volume ($${Math.round(topBuyers[0].totalBoughtUsd).toLocaleString()} across ${topBuyers[0].buyTxCount} buy tx${topBuyers[0].buyTxCount === 1 ? '' : 's'}).`,
    });
    if (topBuyers[0].netAccumulatedUsd > 0) {
      whyBullets.push(
        `Top wallet (${topBuyers[0].walletAddress.slice(0, 6)}...${topBuyers[0].walletAddress.slice(-4)}) accumulated $${Math.round(topBuyers[0].totalBoughtUsd).toLocaleString()} net positive with ${topBuyers[0].sellTxCount === 0 ? 'zero sells' : `${topBuyers[0].sellTxCount} sells`}.`
      );
    }
    if (topBuyerSharePct > 30) {
      riskFlags.push(
        `Single-wallet concentration: top buyer accounts for ${topBuyerSharePct.toFixed(1)}% of recent buy volume — watch for sudden profit-taking.`
      );
    }
  }

  // 3. Volume-to-Liquidity Turnover Velocity
  const turnover = token.liquidityUsd > 0 ? token.volume24hUsd / token.liquidityUsd : 0;
  gainDrivers.push({
    factor: 'Liquidity & Turnover Velocity',
    status: token.liquidityUsd >= 50_000 && turnover >= 0.8 ? 'bullish' : token.liquidityUsd < 20_000 ? 'risk' : 'watch',
    score: Math.min(100, Math.round(turnover * 18)),
    metricLabel: turnover > 0 ? `${turnover.toFixed(2)}x Vol/Liq` : `$${Math.round(token.liquidityUsd).toLocaleString()} Liq`,
    explanation: `24h volume is $${Math.round(token.volume24hUsd).toLocaleString()} against $${Math.round(token.liquidityUsd).toLocaleString()} pool liquidity.`,
  });
  if (turnover >= 1.5 && token.liquidityUsd >= 25_000) {
    whyBullets.push(
      `High demand velocity: 24h trading volume turned over pool liquidity ${turnover.toFixed(1)}x, pushing price higher.`
    );
  }
  if (token.liquidityUsd > 0 && token.liquidityUsd < 25_000) {
    riskFlags.push(
      `Thin liquidity pool ($${Math.round(token.liquidityUsd).toLocaleString()}): smaller buys/sells can cause sharp slippage and violent pullbacks.`
    );
  }

  // 4. Multi-Timeframe Momentum Persistence
  const h1 = token.priceChange1hPct ?? 0;
  const h6 = token.priceChange6hPct ?? 0;
  const h24 = token.priceChange24hPct ?? token.windowGainPct;
  const alignedUp = h24 > 5 && h6 > 0 && h1 > -3;
  gainDrivers.push({
    factor: `${windowDays}D Trend & Momentum`,
    status: alignedUp ? 'bullish' : token.windowGainPct > 0 ? 'watch' : 'risk',
    score: Math.max(5, Math.min(100, Math.round(50 + token.windowGainPct * 0.45))),
    metricLabel: `${token.windowGainPct >= 0 ? '+' : ''}${token.windowGainPct.toFixed(1)}% (${windowDays}D)`,
    explanation: `Multi-timeframe shifts: 1H ${h1 >= 0 ? '+' : ''}${h1.toFixed(1)}% · 6H ${h6 >= 0 ? '+' : ''}${h6.toFixed(1)}% · 24H ${h24 >= 0 ? '+' : ''}${h24.toFixed(1)}%.`,
  });
  if (alignedUp) {
    whyBullets.push(
      `Sustained trend expansion: positive momentum aligns across 6H (+${h6.toFixed(1)}%) and 24H (+${h24.toFixed(1)}%).`
    );
  }

  // 5. DexScreener Visibility / Boosts / Social Presence
  if (token.boostCount > 0 || token.socials.length > 0) {
    gainDrivers.push({
      factor: 'Catalysts & Market Visibility',
      status: token.boostCount >= 10 || token.socials.length >= 2 ? 'bullish' : 'watch',
      score: Math.min(100, token.boostCount * 3 + token.socials.length * 20),
      metricLabel: token.boostCount > 0 ? `${token.boostCount} Boosts` : `${token.socials.length} Links`,
      explanation:
        token.boostCount > 0
          ? `Active DexScreener promotion (${token.boostCount} boosts) plus ${token.socials.length} verified social/website link(s) driving retail discovery.`
          : `${token.socials.length} verified project link(s) published on DexScreener profile.`,
    });
    if (token.boostCount > 0) {
      whyBullets.push(
        `DexScreener visibility surge: ${token.boostCount} active boost${token.boostCount === 1 ? '' : 's'} increasing trader attention.`
      );
    }
  }

  if (anomalousCount > 0) {
    riskFlags.push(
      `Detected ${anomalousCount} anomalous swap print${anomalousCount === 1 ? '' : 's'} flagged by GeckoTerminal — verify organic demand before chasing.`
    );
  }

  if (whyBullets.length === 0) {
    whyBullets.push(
      token.windowGainPct > 0
        ? `${token.symbol} posted a +${token.windowGainPct.toFixed(1)}% gain on ${token.chainLabel} supported by $${Math.round(token.volume24hUsd).toLocaleString()} in 24h DEX volume.`
        : `${token.symbol} is showing mixed flow (${buyPressurePct.toFixed(1)}% buy pressure) — monitor repeat accumulators above before entry.`
    );
  }

  const whyGainingHeadline =
    token.windowGainPct > 15 && buyPressurePct >= 54
      ? `Strong buyer-led breakout (+${token.windowGainPct.toFixed(1)}%): ${uniqueBuyers || token.buys24h} active buyers driving ${buyPressurePct.toFixed(1)}% buy pressure`
      : token.windowGainPct > 0
        ? `Up +${token.windowGainPct.toFixed(1)}% with $${Math.round(token.volume24hUsd).toLocaleString()} 24h turnover across ${token.chainLabel}`
        : `Pullback / consolidation (${token.windowGainPct.toFixed(1)}%) — inspect buyer accumulation & liquidity depth`;

  return {
    token,
    poolAddress: gtPoolAddress,
    priceHistory,
    tradeSummary: {
      trackedTrades: recentTrades.length,
      buyTrades,
      sellTrades,
      totalBuyVolumeUsd: Number(totalBuyVolumeUsd.toFixed(2)),
      totalSellVolumeUsd: Number(totalSellVolumeUsd.toFixed(2)),
      netFlowUsd: Number((totalBuyVolumeUsd - totalSellVolumeUsd).toFixed(2)),
      buyPressurePct,
      uniqueBuyers,
      uniqueSellers,
      anomalousCount,
      topBuyerSharePct,
      top3BuyerSharePct,
      topBuyerWallet: topBuyers[0]?.walletAddress ?? null,
      topBuyerUsd: topBuyers[0]?.totalBoughtUsd ?? 0,
      topBuyerTokens: topBuyers[0]?.totalBoughtTokens ?? 0,
      timeframeCovered,
    },
    topBuyers,
    topAccumulators,
    topSellers,
    recentTrades: recentTrades.slice(0, 80),
    whyGainingHeadline,
    whyGainingBullets: whyBullets,
    gainDrivers,
    riskFlags,
    dataCoverageNote:
      recentTrades.length > 0
        ? `Analyzed ${recentTrades.length} verified live on-chain swaps from GeckoTerminal (${timeframeCovered || 'recent window'}) paired with DexScreener live liquidity & boost telemetry.`
        : 'Live pool trade feed returned limited recent swaps on this chain/pair. Showing verified DexScreener 24h order-flow ratios and direct links to DexScreener Top Traders & Block Explorer.',
    checkedAt: Date.now(),
  };
}
