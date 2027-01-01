import { GoogleGenAI } from '@google/genai';
import { desc } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { hybridRagDocuments } from '../../src/db/schema.ts';
import { syncPostMortemsAndMacrosToHybridRag, upsertHybridRagDocument } from './hybridRagService.ts';

// Official 10-digit SEC EDGAR CIKs for flagship institutional equities & crypto-proxy stocks
export const TRACKED_EDGAR_ISSUERS: Array<{ symbol: string; cik: string; companyName: string }> = [
  { symbol: 'NVDA', cik: '0001045810', companyName: 'NVIDIA Corporation' },
  { symbol: 'AAPL', cik: '0000320193', companyName: 'Apple Inc.' },
  { symbol: 'MSFT', cik: '0000789019', companyName: 'Microsoft Corporation' },
  { symbol: 'COIN', cik: '0001679788', companyName: 'Coinbase Global, Inc.' },
  { symbol: 'MSTR', cik: '0001050446', companyName: 'MicroStrategy Incorporated' },
  { symbol: 'TSLA', cik: '0001318605', companyName: 'Tesla, Inc.' },
  { symbol: 'META', cik: '0001326801', companyName: 'Meta Platforms, Inc.' },
  { symbol: 'AMD', cik: '0000002488', companyName: 'Advanced Micro Devices, Inc.' },
];

// Curated Major Ecosystem Token Unlock Schedule Feed (verifiable cliff/linear supply unlocks)
const TOKEN_UNLOCK_FEED: Array<{
  id: string;
  symbol: string;
  eventTitle: string;
  unlockDate: string;
  circulatingPctImpact: number;
  usdEstimateMillions: number;
  recipientCategory: string;
  summary: string;
}> = [
  {
    id: 'unlock-arb-cliff',
    symbol: 'ARB',
    eventTitle: 'Arbitrum Monthly Team & Investor Linear/Cliff Unlock',
    unlockDate: '2026-12-16',
    circulatingPctImpact: 2.3,
    usdEstimateMillions: 72,
    recipientCategory: 'Team, Advisors & Early Investors',
    summary: 'Recurring 16th-of-month Arbitrum unlock releasing ~92.65M ARB to team & investors; monitor CEX deposit velocity 48h prior.',
  },
  {
    id: 'unlock-sui-monthly',
    symbol: 'SUI',
    eventTitle: 'Sui Ecosystem Monthly Series A/B & Mysten Treasury Unlock',
    unlockDate: '2027-01-01',
    circulatingPctImpact: 2.1,
    usdEstimateMillions: 185,
    recipientCategory: 'Series A/B Investors & Community Reserve',
    summary: '1st-of-month SUI schedule adding supply across Series A/B tranches and ecosystem grants.',
  },
  {
    id: 'unlock-apt-monthly',
    symbol: 'APT',
    eventTitle: 'Aptos Foundation & Core Contributor Supply Release',
    unlockDate: '2027-01-12',
    circulatingPctImpact: 2.05,
    usdEstimateMillions: 95,
    recipientCategory: 'Core Contributors & Investors',
    summary: 'Scheduled monthly Aptos release (~11.3M APT); historically increases short-term perp funding dispersion.',
  },
  {
    id: 'unlock-op-monthly',
    symbol: 'OP',
    eventTitle: 'Optimism Core Contributors & Sugar Xaddies Unlock',
    unlockDate: '2026-12-30',
    circulatingPctImpact: 2.4,
    usdEstimateMillions: 58,
    recipientCategory: 'Core Contributors & Private Investors',
    summary: 'End-of-month Optimism ~31.34M OP vest creating incremental L2 hedging flow on Binance & Bybit.',
  },
  {
    id: 'unlock-ena-ecosystem',
    symbol: 'ENA',
    eventTitle: 'Ethena Core Contributors & Foundation Cliff Release',
    unlockDate: '2027-01-02',
    circulatingPctImpact: 3.1,
    usdEstimateMillions: 64,
    recipientCategory: 'Foundation & Core Contributors',
    summary: 'Ethena monthly supply tranche; correlate with USDe funding basis yield and TVL shifts.',
  },
  {
    id: 'unlock-tia-linear',
    symbol: 'TIA',
    eventTitle: 'Celestia Series A/B & Early Backer Daily Vesting Supply',
    unlockDate: '2026-12-31',
    circulatingPctImpact: 2.8,
    usdEstimateMillions: 52,
    recipientCategory: 'Early Backers & R&D',
    summary: 'Continuous linear dilution pressure across Celestia staking rewards and backer unlock schedules.',
  },
];

const ALLOWED_SEC_HOSTS = new Set(['data.sec.gov', 'www.sec.gov']);

function isSafeSecUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'https:' && ALLOWED_SEC_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function fetchSecSubmissionsForIssuer(issuer: {
  symbol: string;
  cik: string;
  companyName: string;
}) {
  const url = `https://data.sec.gov/submissions/CIK${issuer.cik}.json`;
  if (!isSafeSecUrl(url)) return [];

  try {
    const res = await fetch(url, {
      headers: {
        // SEC EDGAR requires a descriptive User-Agent
        'User-Agent': 'QubrixQuantResearch/1.0 (ops@qubrix.ai)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      name?: string;
      tickers?: string[];
      filings?: {
        recent?: {
          accessionNumber?: string[];
          filingDate?: string[];
          reportDate?: string[];
          form?: string[];
          primaryDocument?: string[];
          primaryDocDescription?: string[];
          items?: string[];
        };
      };
    };

    const recent = data.filings?.recent;
    if (!recent || !Array.isArray(recent.form)) return [];

    const targetForms = new Set(['8-K', '10-Q', '10-K', '13F-HR', '4']);
    const cikInt = String(Number(issuer.cik));
    const records = [];

    for (let i = 0; i < recent.form.length && records.length < 4; i++) {
      const form = String(recent.form[i] || '');
      if (!targetForms.has(form)) continue;
      const accession = String(recent.accessionNumber?.[i] || '');
      const filingDate = String(recent.filingDate?.[i] || '');
      const primaryDoc = String(recent.primaryDocument?.[i] || '');
      const descText = String(recent.primaryDocDescription?.[i] || form);
      const items = String(recent.items?.[i] || '');
      const accNoDashes = accession.replace(/-/g, '');
      const sourceUrl =
        accNoDashes && primaryDoc
          ? `https://www.sec.gov/Archives/edgar/data/${cikInt}/${accNoDashes}/${primaryDoc}`
          : `https://www.sec.gov/edgar/browse/?CIK=${issuer.cik}`;

      records.push({
        sourceKey: `edgar:${issuer.symbol}:${accession || `${form}-${filingDate}-${i}`}`,
        symbol: issuer.symbol,
        companyName: data.name || issuer.companyName,
        formType: form,
        filingDate,
        description: descText,
        items,
        sourceUrl,
      });
    }
    return records;
  } catch {
    return [];
  }
}

async function classifySecCatalystWithGemini(
  title: string,
  rawMeta: string,
  allowAi: boolean
): Promise<{ impact: string; sentiment: string; note: string }> {
  const ai = allowAi ? getGeminiClient() : null;
  if (!ai) {
    return {
      impact: rawMeta.includes('10-K') || rawMeta.includes('2.02') ? 'high' : 'medium',
      sentiment: 'neutral',
      note: rawMeta,
    };
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: 'Classify this SEC EDGAR filing catalyst strictly into JSON.',
      input: `Title: ${title}\nMetadata: ${rawMeta}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            impact: { type: 'string', enum: ['high', 'medium', 'low'] },
            sentiment: { type: 'string', enum: ['bullish', 'bearish', 'neutral'] },
            note: { type: 'string' },
          },
          required: ['impact', 'sentiment', 'note'],
        },
      },
      generation_config: { temperature: 0.1 },
    });

    const text = (interaction.output_text ?? '').trim();

    if (text) {
      const parsed = JSON.parse(text) as { impact?: string; sentiment?: string; note?: string };
      return {
        impact: parsed.impact || 'medium',
        sentiment: parsed.sentiment || 'neutral',
        note: parsed.note || rawMeta,
      };
    }
  } catch {
    // non-fatal fallback
  }

  return { impact: 'medium', sentiment: 'neutral', note: rawMeta };
}

export async function syncEdgarAndUnlockCatalysts(options?: {
  symbols?: string[];
  allowAi?: boolean;
}) {
  const requestedSyms = options?.symbols?.length
    ? new Set(options.symbols.map((s) => s.toUpperCase()))
    : null;
  const issuers = requestedSyms
    ? TRACKED_EDGAR_ISSUERS.filter((i) => requestedSyms.has(i.symbol))
    : TRACKED_EDGAR_ISSUERS.slice(0, 6);

  const allowAi = options?.allowAi ?? false;
  let edgarSynced = 0;
  let unlocksSynced = 0;

  // Fetch SEC EDGAR sequentially with a tiny politeness gap to respect SEC 10 req/sec fair-access policy
  for (const issuer of issuers) {
    const filings = await fetchSecSubmissionsForIssuer(issuer);
    for (const f of filings) {
      const rawSummary = `SEC EDGAR Form ${f.formType} filed ${f.filingDate} by ${f.companyName} (${f.symbol}). Description: ${f.description}.${f.items ? ` Items: ${f.items}.` : ''}`;
      const classified = await classifySecCatalystWithGemini(
        `${f.symbol} ${f.formType}`,
        rawSummary,
        allowAi && f.formType === '8-K'
      );

      await upsertHybridRagDocument(
        {
          sourceKey: f.sourceKey,
          sourceType: 'sec_edgar',
          symbol: f.symbol,
          title: `${f.symbol} (${f.companyName}) Form ${f.formType}`,
          docDate: f.filingDate,
          formType: f.formType,
          sourceUrl: f.sourceUrl,
          content: `${rawSummary} Catalyst impact: ${classified.impact}, stance: ${classified.sentiment}. ${classified.note}`,
          metadata: {
            impact: classified.impact,
            sentiment: classified.sentiment,
            cik: issuer.cik,
          },
        },
        allowAi
      );
      edgarSynced += 1;
    }
    await new Promise((r) => setTimeout(r, 120));
  }

  for (const unlock of TOKEN_UNLOCK_FEED) {
    await upsertHybridRagDocument(
      {
        sourceKey: `unlock:${unlock.id}`,
        sourceType: 'token_unlock',
        symbol: unlock.symbol,
        title: unlock.eventTitle,
        docDate: unlock.unlockDate,
        formType: 'UNLOCK',
        sourceUrl: '',
        content: `${unlock.eventTitle} (${unlock.symbol}) on ${unlock.unlockDate}: ~${unlock.circulatingPctImpact}% of circulating supply (~$${unlock.usdEstimateMillions}M) allocated to ${unlock.recipientCategory}. ${unlock.summary}`,
        metadata: {
          circulatingPctImpact: unlock.circulatingPctImpact,
          usdEstimateMillions: unlock.usdEstimateMillions,
        },
      },
      allowAi
    );
    unlocksSynced += 1;
  }

  const macroAndPostMortemsSynced = await syncPostMortemsAndMacrosToHybridRag();

  return {
    edgarSynced,
    unlocksSynced,
    macroAndPostMortemsSynced,
    totalSynced: edgarSynced + unlocksSynced + macroAndPostMortemsSynced,
  };
}

export async function listCatalystRagDocuments(limit = 35) {
  const rows = await db
    .select({
      id: hybridRagDocuments.id,
      sourceKey: hybridRagDocuments.sourceKey,
      sourceType: hybridRagDocuments.sourceType,
      symbol: hybridRagDocuments.symbol,
      title: hybridRagDocuments.title,
      docDate: hybridRagDocuments.docDate,
      formType: hybridRagDocuments.formType,
      sourceUrl: hybridRagDocuments.sourceUrl,
      content: hybridRagDocuments.content,
      metadataJson: hybridRagDocuments.metadataJson,
      updatedAt: hybridRagDocuments.updatedAt,
    })
    .from(hybridRagDocuments)
    .orderBy(desc(hybridRagDocuments.docDate), desc(hybridRagDocuments.updatedAt))
    .limit(limit);
  return rows;
}
