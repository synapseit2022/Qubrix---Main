import { CatalystEvent } from '../../src/types/quant.ts';

// Official Federal Reserve FOMC Statement Conclusion Dates (14:00 ET / 19:00 UTC winter, 18:00 UTC DST)
const OFFICIAL_FOMC_DATES_UTC = [
  '2026-01-28T19:00:00Z',
  '2026-03-18T18:00:00Z',
  '2026-04-29T18:00:00Z',
  '2026-06-17T18:00:00Z',
  '2026-07-29T18:00:00Z',
  '2026-09-16T18:00:00Z',
  '2026-10-28T18:00:00Z',
  '2026-12-16T19:00:00Z',
  '2027-01-27T19:00:00Z',
  '2027-03-17T18:00:00Z',
  '2027-04-28T18:00:00Z',
  '2027-06-09T18:00:00Z',
  '2027-07-28T18:00:00Z',
  '2027-09-22T18:00:00Z',
  '2027-11-03T18:00:00Z',
  '2027-12-15T19:00:00Z',
];

// Official BLS US CPI Release Dates (08:30 ET)
const OFFICIAL_CPI_DATES_UTC = [
  '2026-12-10T13:30:00Z',
  '2027-01-13T13:30:00Z',
  '2027-02-10T13:30:00Z',
  '2027-03-10T12:30:00Z',
  '2027-04-13T12:30:00Z',
  '2027-05-12T12:30:00Z',
  '2027-06-10T12:30:00Z',
  '2027-07-14T12:30:00Z',
  '2027-08-11T12:30:00Z',
  '2027-09-14T12:30:00Z',
  '2027-10-13T12:30:00Z',
  '2027-11-10T13:30:00Z',
  '2027-12-14T13:30:00Z',
];

export interface TickerEarningsCatalystInput {
  symbol: string;
  nextEarningsDate: string; // YYYY-MM-DD
  analystUpsidePct?: number | null;
}

function firstFridayOfMonthUtc(year: number, monthIndex: number): Date {
  const d = new Date(Date.UTC(year, monthIndex, 1, 13, 30, 0));
  const day = d.getUTCDay();
  const offset = (5 - day + 7) % 7;
  d.setUTCDate(1 + offset);
  return d;
}

function thirdFridayOfMonthUtc(year: number, monthIndex: number): Date {
  const first = firstFridayOfMonthUtc(year, monthIndex);
  first.setUTCDate(first.getUTCDate() + 14);
  first.setUTCHours(20, 0, 0, 0);
  return first;
}

function lastFridayOfMonthUtc(year: number, monthIndex: number): Date {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0, 8, 0, 0));
  const day = lastDay.getUTCDay();
  const offset = (day - 5 + 7) % 7;
  lastDay.setUTCDate(lastDay.getUTCDate() - offset);
  return lastDay;
}

export function getUpcomingMacroAndCryptoCatalysts(
  nowMs = Date.now(),
  earningsFeed: TickerEarningsCatalystInput[] = []
): {
  events: CatalystEvent[];
  highImpactWithin24h: CatalystEvent[];
  macroRiskGateActive: boolean;
  riskGateReason: string | null;
} {
  const now = new Date(nowMs);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();

  const rawEvents: Array<Omit<CatalystEvent, 'hoursUntil' | 'isWithin24h'>> = [];

  // 1. Official FOMC Policy Dates
  for (const iso of OFFICIAL_FOMC_DATES_UTC) {
    rawEvents.push({
      id: `fomc-${iso.slice(0, 10)}`,
      title: 'FOMC Federal Funds Rate Decision & Press Conference',
      category: 'central_bank',
      impact: 'high',
      assetScope: 'ALL',
      timestampIso: iso,
      summary: 'Official Federal Reserve policy rate decision & press briefing (14:00 ET); elevated cross-market whipsaw risk.',
    });
  }

  // 2. Official US CPI Release Dates
  for (const iso of OFFICIAL_CPI_DATES_UTC) {
    rawEvents.push({
      id: `cpi-${iso.slice(0, 10)}`,
      title: 'US CPI & Core Inflation Release',
      category: 'macro_us',
      impact: 'high',
      assetScope: 'ALL',
      timestampIso: iso,
      summary: 'Official BLS inflation print (08:30 ET) driving USD yields, SPX/QQQ futures, and BTC liquidity.',
    });
  }

  // 3. Monthly Recurring Calendars (NFP 1st Friday, CME Monthly Expiry, Equity OPEX, Cliff Unlocks)
  for (let mOffset = 0; mOffset <= 2; mOffset += 1) {
    const ref = new Date(Date.UTC(year, month + mOffset, 1));
    const y = ref.getUTCFullYear();
    const m = ref.getUTCMonth();

    const nfp = firstFridayOfMonthUtc(y, m);
    rawEvents.push({
      id: `nfp-${y}-${m + 1}`,
      title: 'US Non-Farm Payrolls (NFP) & Unemployment Print',
      category: 'macro_us',
      impact: 'high',
      assetScope: 'ALL',
      timestampIso: nfp.toISOString(),
      summary: 'US Labor Department payrolls report (08:30 ET); high-impact volatility window across equities & crypto.',
    });

    const cme = lastFridayOfMonthUtc(y, m);
    rawEvents.push({
      id: `cme-exp-${y}-${m + 1}`,
      title: 'CME & Deribit Monthly BTC/ETH Options Expiry',
      category: 'crypto_unlock',
      impact: 'medium',
      assetScope: 'CRYPTO',
      timestampIso: cme.toISOString(),
      summary: 'Monthly gamma pin & Max Pain settlement (08:00 UTC) across BTC and ETH derivatives.',
    });

    const opex = thirdFridayOfMonthUtc(y, m);
    const isQuad = [2, 5, 8, 11].includes(m);
    rawEvents.push({
      id: `eq-opex-${y}-${m + 1}`,
      title: isQuad ? 'US Quarterly Triple/Quad Witching Expiration' : 'US Monthly Equity Options Expiration (OPEX)',
      category: 'macro_us',
      impact: isQuad ? 'high' : 'medium',
      assetScope: 'STOCK',
      timestampIso: opex.toISOString(),
      summary: isQuad
        ? 'Simultaneous equity index futures, options & single-stock expirations triggering elevated RVOL.'
        : 'Monthly dealer gamma & delta-hedging unwind into equity market close.',
    });

    const unlock1 = new Date(Date.UTC(y, m, 1, 0, 0, 0));
    rawEvents.push({
      id: `unlock-tier1-${y}-${m + 1}`,
      title: 'Monthly Altcoin Ecosystem Token Unlock Window',
      category: 'crypto_unlock',
      impact: 'medium',
      assetScope: 'CRYPTO',
      timestampIso: unlock1.toISOString(),
      summary: 'Scheduled monthly cliff supply unlocks across major L1/L2 ecosystems.',
    });
  }

  // 4. Live Upcoming Equity Earnings Dates sourced from Stock Fundamentals
  for (const earn of earningsFeed) {
    if (!earn.nextEarningsDate || !/^\d{4}-\d{2}-\d{2}$/.test(earn.nextEarningsDate)) continue;
    const earnDate = new Date(`${earn.nextEarningsDate}T21:00:00Z`);
    if (Number.isNaN(earnDate.getTime())) continue;
    rawEvents.push({
      id: `earn-${earn.symbol}-${earn.nextEarningsDate}`,
      title: `${earn.symbol} Quarterly Earnings Report`,
      category: 'earnings',
      impact: 'high',
      assetScope: 'STOCK',
      timestampIso: earnDate.toISOString(),
      summary: `Confirmed upcoming quarterly EPS & revenue release for ${earn.symbol}${
        typeof earn.analystUpsidePct === 'number'
          ? ` (Analyst consensus upside ${earn.analystUpsidePct >= 0 ? '+' : ''}${earn.analystUpsidePct.toFixed(1)}%)`
          : ''
      }.`,
    });
  }

  const enriched = rawEvents
    .map((ev): CatalystEvent => {
      const ts = new Date(ev.timestampIso).getTime();
      const hoursUntil = Number(((ts - nowMs) / 3_600_000).toFixed(1));
      return {
        ...ev,
        hoursUntil,
        isWithin24h: hoursUntil >= -4 && hoursUntil <= 24,
      };
    })
    .filter((ev) => ev.hoursUntil >= -6 && ev.hoursUntil <= 24 * 35)
    .sort((a, b) => a.hoursUntil - b.hoursUntil)
    .slice(0, 16);

  const highImpactWithin24h = enriched.filter((e) => e.impact === 'high' && e.isWithin24h);
  const macroRiskGateActive = highImpactWithin24h.length > 0;
  const riskGateReason = macroRiskGateActive
    ? `Macro Volatility Gate Active: ${highImpactWithin24h[0].title} (${
        highImpactWithin24h[0].hoursUntil <= 0
          ? 'Live Window'
          : `in ${highImpactWithin24h[0].hoursUntil}h`
      }) — consider tighter sizing.`
    : null;

  return {
    events: enriched,
    highImpactWithin24h,
    macroRiskGateActive,
    riskGateReason,
  };
}
