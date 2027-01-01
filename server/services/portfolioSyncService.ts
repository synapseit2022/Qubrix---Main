import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { exchangeConnections } from '../../src/db/schema.ts';
import { ExchangeConnectionDto, PortfolioHoldingDto } from '../../src/types/quant.ts';
import { getCachedSpotPriceMap, getMarketQuantSummary } from '../quant/scanner.ts';
import { getCachedStockSpotPriceMap, getStockMarketSummary } from '../quant/stockScanner.ts';
import { decryptSecretValue, encryptSecretValue } from './credentialsVault.ts';

function serializeConnection(
  row: typeof exchangeConnections.$inferSelect
): ExchangeConnectionDto {
  const snap = (row.cachedSnapshotJson ?? {}) as {
    totalEquityUsd?: number;
    unrealizedPnlUsd?: number;
    holdings?: PortfolioHoldingDto[];
  };
  return {
    id: row.id,
    provider: (['binance', 'bybit', 'alpaca'].includes(row.provider)
      ? row.provider
      : 'binance') as 'binance' | 'bybit' | 'alpaca',
    label: row.label || row.provider.toUpperCase(),
    isTestnet: Boolean(row.isTestnet),
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
    lastSyncStatus: row.lastSyncStatus || 'pending',
    lastSyncError: row.lastSyncError || '',
    totalEquityUsd: Number(snap.totalEquityUsd ?? 0),
    unrealizedPnlUsd: Number(snap.unrealizedPnlUsd ?? 0),
    holdings: Array.isArray(snap.holdings) ? snap.holdings : [],
    createdAt: row.createdAt.toISOString(),
  };
}

async function fetchBinanceHoldings(
  apiKey: string,
  apiSecret: string,
  isTestnet: boolean,
  spotPrices: Map<string, number>
): Promise<{ totalEquityUsd: number; unrealizedPnlUsd: number; holdings: PortfolioHoldingDto[] }> {
  const baseUrl = isTestnet ? 'https://testnet.binance.vision' : 'https://api.binance.com';
  const ts = Date.now();
  const query = `timestamp=${ts}&recvWindow=5000`;
  const signature = crypto.createHmac('sha256', apiSecret).update(query).digest('hex');

  const resp = await fetch(`${baseUrl}/api/v3/account?${query}&signature=${signature}`, {
    headers: { 'X-MBX-APIKEY': apiKey },
    signal: AbortSignal.timeout(9000),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Binance API ${resp.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`);
  }
  const json = (await resp.json()) as {
    balances?: Array<{ asset: string; free: string; locked: string }>;
  };

  const holdings: PortfolioHoldingDto[] = [];
  let totalEquityUsd = 0;

  for (const b of json.balances || []) {
    const qty = Number(b.free || 0) + Number(b.locked || 0);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const sym = b.asset.toUpperCase();
    const isStable = ['USDT', 'USDC', 'FDUSD', 'BUSD', 'USD'].includes(sym);
    const price = isStable ? 1 : spotPrices.get(sym) ?? null;
    const usdValue = price !== null ? qty * price : 0;
    if (usdValue < 1 && holdings.length >= 25) continue;
    totalEquityUsd += usdValue;
    holdings.push({
      symbol: sym,
      assetClass: 'crypto',
      quantity: Number(qty.toFixed(6)),
      usdValue: Number(usdValue.toFixed(2)),
      entryPrice: null,
      currentPrice: price,
      unrealizedPnlUsd: null,
    });
  }

  holdings.sort((a, b) => b.usdValue - a.usdValue);
  return {
    totalEquityUsd: Number(totalEquityUsd.toFixed(2)),
    unrealizedPnlUsd: 0,
    holdings: holdings.slice(0, 30),
  };
}

async function fetchBybitHoldings(
  apiKey: string,
  apiSecret: string,
  isTestnet: boolean,
  spotPrices: Map<string, number>
): Promise<{ totalEquityUsd: number; unrealizedPnlUsd: number; holdings: PortfolioHoldingDto[] }> {
  const baseUrl = isTestnet ? 'https://api-testnet.bybit.com' : 'https://api.bybit.com';
  const ts = String(Date.now());
  const recvWindow = '5000';
  const query = 'accountType=UNIFIED';
  const payload = `${ts}${apiKey}${recvWindow}${query}`;
  const sign = crypto.createHmac('sha256', apiSecret).update(payload).digest('hex');

  const resp = await fetch(`${baseUrl}/v5/account/wallet-balance?${query}`, {
    headers: {
      'X-BAPI-API-KEY': apiKey,
      'X-BAPI-SIGN': sign,
      'X-BAPI-TIMESTAMP': ts,
      'X-BAPI-RECV-WINDOW': recvWindow,
    },
    signal: AbortSignal.timeout(9000),
  });
  if (!resp.ok) {
    throw new Error(`Bybit API HTTP ${resp.status}`);
  }
  const json = (await resp.json()) as {
    retCode?: number;
    retMsg?: string;
    result?: {
      list?: Array<{
        totalEquity?: string;
        totalPerpUPL?: string;
        coin?: Array<{ coin: string; walletBalance: string; usdValue?: string; unrealisedPnl?: string }>;
      }>;
    };
  };

  if (json.retCode !== 0) {
    throw new Error(json.retMsg || `Bybit error ${json.retCode}`);
  }

  const acct = json.result?.list?.[0];
  const holdings: PortfolioHoldingDto[] = (acct?.coin || [])
    .map((c) => {
      const sym = c.coin.toUpperCase();
      const qty = Number(c.walletBalance || 0);
      const isStable = ['USDT', 'USDC', 'USD'].includes(sym);
      const curPrice = isStable ? 1 : spotPrices.get(sym) ?? null;
      const usdValue = Number(c.usdValue || (curPrice ? qty * curPrice : 0));
      return {
        symbol: sym,
        assetClass: 'crypto' as const,
        quantity: Number(qty.toFixed(6)),
        usdValue: Number(usdValue.toFixed(2)),
        entryPrice: null,
        currentPrice: curPrice,
        unrealizedPnlUsd: c.unrealisedPnl ? Number(Number(c.unrealisedPnl).toFixed(2)) : null,
      };
    })
    .filter((h) => h.quantity > 0)
    .sort((a, b) => b.usdValue - a.usdValue)
    .slice(0, 30);

  return {
    totalEquityUsd: Number(Number(acct?.totalEquity || 0).toFixed(2)),
    unrealizedPnlUsd: Number(Number(acct?.totalPerpUPL || 0).toFixed(2)),
    holdings,
  };
}

async function fetchAlpacaHoldings(
  apiKey: string,
  apiSecret: string,
  isTestnet: boolean,
  stockPrices: Map<string, number>
): Promise<{ totalEquityUsd: number; unrealizedPnlUsd: number; holdings: PortfolioHoldingDto[] }> {
  const baseUrl = isTestnet ? 'https://paper-api.alpaca.markets' : 'https://api.alpaca.markets';
  const headers = {
    'APCA-API-KEY-ID': apiKey,
    'APCA-API-SECRET-KEY': apiSecret,
  };
  const [acctResp, posResp] = await Promise.all([
    fetch(`${baseUrl}/v2/account`, { headers, signal: AbortSignal.timeout(9000) }),
    fetch(`${baseUrl}/v2/positions`, { headers, signal: AbortSignal.timeout(9000) }),
  ]);

  if (!acctResp.ok) {
    throw new Error(`Alpaca Account API HTTP ${acctResp.status}`);
  }

  const acctJson = (await acctResp.json()) as { equity?: string; cash?: string };
  const posList = posResp.ok
    ? ((await posResp.json()) as Array<{
        symbol: string;
        qty: string;
        market_value: string;
        avg_entry_price: string;
        current_price: string;
        unrealized_pl: string;
      }>)
    : [];

  const holdings: PortfolioHoldingDto[] = posList.map((p) => {
    const sym = p.symbol.toUpperCase();
    return {
      symbol: sym,
      assetClass: 'stock',
      quantity: Number(Number(p.qty || 0).toFixed(4)),
      usdValue: Number(Number(p.market_value || 0).toFixed(2)),
      entryPrice: Number(p.avg_entry_price || 0) || null,
      currentPrice: Number(p.current_price || stockPrices.get(sym) || 0) || null,
      unrealizedPnlUsd: Number(Number(p.unrealized_pl || 0).toFixed(2)),
    };
  });

  const cashVal = Number(acctJson.cash || 0);
  if (cashVal > 0) {
    holdings.push({
      symbol: 'USD CASH',
      assetClass: 'stock',
      quantity: Number(cashVal.toFixed(2)),
      usdValue: Number(cashVal.toFixed(2)),
      entryPrice: 1,
      currentPrice: 1,
      unrealizedPnlUsd: 0,
    });
  }

  const totalUnrealized = holdings.reduce((acc, h) => acc + (h.unrealizedPnlUsd || 0), 0);
  return {
    totalEquityUsd: Number(Number(acctJson.equity || cashVal || 0).toFixed(2)),
    unrealizedPnlUsd: Number(totalUnrealized.toFixed(2)),
    holdings: holdings.sort((a, b) => b.usdValue - a.usdValue),
  };
}

export async function listUserExchangeConnections(userId: number): Promise<ExchangeConnectionDto[]> {
  const rows = await db
    .select()
    .from(exchangeConnections)
    .where(eq(exchangeConnections.userId, userId))
    .orderBy(desc(exchangeConnections.createdAt));

  return rows.map(serializeConnection);
}

export async function createAndSyncExchangeConnection(params: {
  userId: number;
  provider: 'binance' | 'bybit' | 'alpaca';
  label?: string;
  apiKey: string;
  apiSecret: string;
  isTestnet?: boolean;
}): Promise<{ ok: boolean; connection?: ExchangeConnectionDto; error?: string }> {
  const apiKey = params.apiKey.trim();
  const apiSecret = params.apiSecret.trim();
  if (apiKey.length < 8 || apiSecret.length < 8) {
    return { ok: false, error: 'Enter valid read-only API Key and API Secret credentials.' };
  }

  const existing = await db
    .select({ id: exchangeConnections.id })
    .from(exchangeConnections)
    .where(eq(exchangeConnections.userId, params.userId));
  if (existing.length >= 6) {
    return { ok: false, error: 'Maximum of 6 portfolio connections allowed per account.' };
  }

  const [created] = await db
    .insert(exchangeConnections)
    .values({
      userId: params.userId,
      provider: params.provider,
      label: (params.label || `${params.provider.toUpperCase()} Read-Only`).trim().slice(0, 60),
      encryptedApiKey: encryptSecretValue(apiKey),
      encryptedApiSecret: encryptSecretValue(apiSecret),
      isTestnet: Boolean(params.isTestnet),
      lastSyncStatus: 'pending',
      lastSyncError: '',
    })
    .returning();

  const synced = await syncExchangeConnectionById(params.userId, created.id);
  return { ok: true, connection: synced.connection, error: synced.error };
}

export async function syncExchangeConnectionById(
  userId: number,
  connectionId: number
): Promise<{ ok: boolean; connection?: ExchangeConnectionDto; error?: string }> {
  const [row] = await db
    .select()
    .from(exchangeConnections)
    .where(and(eq(exchangeConnections.id, connectionId), eq(exchangeConnections.userId, userId)))
    .limit(1);

  if (!row) return { ok: false, error: 'Connection not found.' };

  const apiKey = decryptSecretValue(row.encryptedApiKey);
  const apiSecret = decryptSecretValue(row.encryptedApiSecret);
  if (!apiKey || !apiSecret) {
    return { ok: false, error: 'Encrypted credentials could not be unlocked.' };
  }

  try {
    const [cryptoRes, stockRes] = await Promise.all([
      getMarketQuantSummary(false).catch(() => null),
      row.provider === 'alpaca' ? getStockMarketSummary(false).catch(() => null) : Promise.resolve(null),
    ]);
    const cryptoMap = getCachedSpotPriceMap();
    const stockMap = getCachedStockSpotPriceMap();
    const cryptoConsensus = new Map(
      (cryptoRes?.summaries || []).map((s) => [s.asset.symbol, s.consensusPlan])
    );
    const stockConsensus = new Map(
      (stockRes?.summaries || []).map((s) => [s.symbol, s.consensusPlan])
    );

    const snapshot =
      row.provider === 'binance'
        ? await fetchBinanceHoldings(apiKey, apiSecret, row.isTestnet, cryptoMap)
        : row.provider === 'bybit'
        ? await fetchBybitHoldings(apiKey, apiSecret, row.isTestnet, cryptoMap)
        : await fetchAlpacaHoldings(apiKey, apiSecret, row.isTestnet, stockMap);

    const enrichedHoldings = snapshot.holdings.map((h) => {
      const plan =
        h.assetClass === 'stock' ? stockConsensus.get(h.symbol) : cryptoConsensus.get(h.symbol);
      return {
        ...h,
        consensusAction: plan?.action ?? null,
        consensusHeadline: plan?.headline ?? null,
      };
    });

    const cachedPayload = {
      totalEquityUsd: snapshot.totalEquityUsd,
      unrealizedPnlUsd: snapshot.unrealizedPnlUsd,
      holdings: enrichedHoldings,
    };

    const [updated] = await db
      .update(exchangeConnections)
      .set({
        lastSyncedAt: new Date(),
        lastSyncStatus: 'ok',
        lastSyncError: '',
        cachedSnapshotJson: cachedPayload,
      })
      .where(eq(exchangeConnections.id, connectionId))
      .returning();

    return { ok: true, connection: serializeConnection(updated) };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Sync failed';
    const [updated] = await db
      .update(exchangeConnections)
      .set({
        lastSyncedAt: new Date(),
        lastSyncStatus: 'error',
        lastSyncError: errMsg.slice(0, 300),
      })
      .where(eq(exchangeConnections.id, connectionId))
      .returning();

    return { ok: false, connection: serializeConnection(updated), error: errMsg };
  }
}

export async function deleteExchangeConnection(userId: number, connectionId: number): Promise<boolean> {
  const deleted = await db
    .delete(exchangeConnections)
    .where(and(eq(exchangeConnections.id, connectionId), eq(exchangeConnections.userId, userId)))
    .returning({ id: exchangeConnections.id });
  return deleted.length > 0;
}
