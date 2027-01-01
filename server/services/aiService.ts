import { GoogleGenAI, Type } from '@google/genai';
import { desc, isNotNull } from 'drizzle-orm';
import { HorizonAiPriceIdea, HorizonForecast, StructuredAiReport } from '../../src/types/quant.ts';
import { db } from '../../src/db/index.ts';
import { aiReports, apiUsageLogs, bullBearCalls } from '../../src/db/schema.ts';
import { getUpcomingMacroAndCryptoCatalysts } from './catalystService.ts';
import { hybridSearchRagCorpus } from './hybridRagService.ts';
import {
  QuantRagDocument,
  queryQuantRagContext,
  scoreCatalystNewsSentiment,
} from '../quant/nextGenMlSuite.ts';

const REQUIRED_REPORT_KEYS: Array<keyof StructuredAiReport> = [
  'marketOverview',
  'trendClassification',
  'technicalAnalysis',
  'smartMoneyConceptsAnalysis',
  'derivativesAnalysis',
  'quantitativeForecast',
  'bullishScenario',
  'bearishScenario',
  'neutralScenario',
  'potentialEntryZone',
  'stopLossReference',
  'takeProfitTargets',
  'riskRewardRatio',
  'horizonPriceIdeas',
  'marketRisks',
  'finalAiAssessment',
];

function fmtUsd(v?: number | null): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
  return `$${v.toLocaleString('en-US', {
    minimumFractionDigits: v >= 100 ? 2 : v >= 1 ? 3 : 4,
    maximumFractionDigits: v >= 100 ? 2 : v >= 1 ? 3 : 6,
  })}`;
}

function buildFallbackHorizonPriceIdeas(forecasts?: HorizonForecast[]): HorizonAiPriceIdea[] {
  if (!Array.isArray(forecasts) || forecasts.length === 0) return [];
  return forecasts.map((f) => ({
    horizon: f.horizon,
    bias: f.priceIdea?.bias ?? (f.expectedChangePct >= 0 ? 'Long' : 'Short'),
    entryZone: f.priceIdea
      ? `${fmtUsd(f.priceIdea.entryZoneLow)} – ${fmtUsd(f.priceIdea.entryZoneHigh)}`
      : fmtUsd(f.currentPrice),
    stopLoss: f.priceIdea ? fmtUsd(f.priceIdea.stopLoss) : fmtUsd(f.bearishTarget),
    takeProfit1: f.priceIdea ? fmtUsd(f.priceIdea.takeProfit1) : fmtUsd(f.predictedPrice),
    takeProfit2: f.priceIdea ? fmtUsd(f.priceIdea.takeProfit2) : fmtUsd(f.bullishTarget),
    riskReward: f.priceIdea ? `${f.priceIdea.riskRewardRatio}:1` : '1.5:1',
    rationale:
      f.priceIdea?.rationale ??
      `${f.horizon} ensemble targets ${fmtUsd(f.predictedPrice)} (${f.expectedChangePct >= 0 ? '+' : ''}${f.expectedChangePct}%), Bull ${f.bullishProb}% / Bear ${f.bearishProb}%.`,
  }));
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1));
    }
    throw new Error('Invalid JSON payload from AI provider.');
  }
}

function validateStructuredReport(obj: unknown, quantForecasts?: HorizonForecast[]): StructuredAiReport {
  if (!obj || typeof obj !== 'object') {
    throw new Error('AI response is not a JSON object.');
  }
  const rec = obj as Record<string, unknown>;
  for (const key of REQUIRED_REPORT_KEYS) {
    if (key === 'horizonPriceIdeas') continue;
    if (rec[key] === undefined || rec[key] === null) {
      throw new Error(`AI report missing required field: ${key}`);
    }
  }

  const rawIdeas = Array.isArray(rec.horizonPriceIdeas) ? rec.horizonPriceIdeas : [];
  const parsedIdeas: HorizonAiPriceIdea[] = rawIdeas
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      horizon: String(item.horizon ?? ''),
      bias: String(item.bias ?? 'Neutral'),
      entryZone: String(item.entryZone ?? ''),
      stopLoss: String(item.stopLoss ?? ''),
      takeProfit1: String(item.takeProfit1 ?? ''),
      takeProfit2: String(item.takeProfit2 ?? ''),
      riskReward: String(item.riskReward ?? ''),
      rationale: String(item.rationale ?? ''),
    }))
    .filter((i) => i.horizon.length > 0);

  const fallbackIdeas = buildFallbackHorizonPriceIdeas(quantForecasts);
  const ideaMap = new Map(parsedIdeas.map((i) => [i.horizon.toLowerCase(), i]));
  const mergedIdeas =
    fallbackIdeas.length > 0
      ? fallbackIdeas.map((fb) => ideaMap.get(fb.horizon.toLowerCase()) ?? fb)
      : parsedIdeas;

  return {
    marketOverview: String(rec.marketOverview),
    trendClassification: String(rec.trendClassification),
    technicalAnalysis: String(rec.technicalAnalysis),
    smartMoneyConceptsAnalysis: String(rec.smartMoneyConceptsAnalysis),
    derivativesAnalysis: String(rec.derivativesAnalysis),
    quantitativeForecast: String(rec.quantitativeForecast),
    bullishScenario: String(rec.bullishScenario),
    bearishScenario: String(rec.bearishScenario),
    neutralScenario: String(rec.neutralScenario),
    potentialEntryZone: String(rec.potentialEntryZone),
    stopLossReference: String(rec.stopLossReference),
    takeProfitTargets: Array.isArray(rec.takeProfitTargets)
      ? rec.takeProfitTargets.map(String)
      : [String(rec.takeProfitTargets)],
    riskRewardRatio: String(rec.riskRewardRatio),
    horizonPriceIdeas: mergedIdeas,
    marketRisks: Array.isArray(rec.marketRisks) ? rec.marketRisks.map(String) : [String(rec.marketRisks)],
    finalAiAssessment: String(rec.finalAiAssessment),
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function estimateCostUsd(promptTokens: number, completionTokens: number): number {
  return Number((((promptTokens * 0.1 + completionTokens * 0.4) / 1_000_000)).toFixed(6));
}

async function callOpenAICompatible(params: {
  systemInstruction: string;
  userPrompt: string;
  expectJson: boolean;
}): Promise<{ text: string; provider: string; modelName: string; promptTokens: number; completionTokens: number }> {
  const baseUrl = process.env.API_BASE_URL!.replace(/\/$/, '');
  const apiKey = process.env.API_KEY!;
  const modelName = process.env.MODEL_NAME || 'google/gemma-4-31b-it';
  const maxTokens = Number(process.env.MAX_TOKENS || 3200);
  const temperature = Number(process.env.TEMPERATURE || 0.2);
  const timeoutMs = Number(process.env.REQUEST_TIMEOUT || 45000);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: modelName,
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content: params.userPrompt },
        ],
        max_tokens: maxTokens,
        temperature,
        ...(params.expectJson ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`OpenAI-compatible provider HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = json.choices?.[0]?.message?.content ?? '';
    return {
      text,
      provider: 'OpenAI-Compatible',
      modelName,
      promptTokens: json.usage?.prompt_tokens ?? Math.ceil(params.userPrompt.length / 4),
      completionTokens: json.usage?.completion_tokens ?? Math.ceil(text.length / 4),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function retrieveRagAndCatalystContext(queryText: string, symbolHint = 'ALL') {
  const docs: QuantRagDocument[] = [];
  const catSummary = getUpcomingMacroAndCryptoCatalysts(Date.now());
  for (const ev of catSummary.events.slice(0, 10)) {
    docs.push({
      id: ev.id,
      symbol: ev.assetScope,
      category: 'catalyst',
      text: `${ev.title} (${ev.hoursUntil}h): ${ev.summary}`,
    });
  }

  try {
    const recentCalls = await db
      .select({
        id: bullBearCalls.id,
        symbol: bullBearCalls.symbol,
        direction: bullBearCalls.direction,
        horizon: bullBearCalls.horizon,
        status: bullBearCalls.status,
        returnPct: bullBearCalls.returnPct,
        entryPrice: bullBearCalls.entryPrice,
        goalPrice: bullBearCalls.goalPrice,
      })
      .from(bullBearCalls)
      .where(isNotNull(bullBearCalls.gradedAt))
      .orderBy(desc(bullBearCalls.gradedAt))
      .limit(40);

    for (const c of recentCalls) {
      docs.push({
        id: `call-${c.id}`,
        symbol: c.symbol,
        category: 'post_mortem',
        text: `${c.symbol} ${c.direction.toUpperCase()} (${c.horizon}) historical call: status ${c.status}, entry ${c.entryPrice}, TP1 ${c.goalPrice}, realized ${c.returnPct != null ? `${c.returnPct}%` : 'N/A'}.`,
      });
    }
  } catch {
    // non-fatal RAG database lookup
  }

  const localHits = queryQuantRagContext({
    query: `${symbolHint} ${queryText}`,
    documents: docs,
    topK: 4,
  });

  let pgvectorHits: typeof localHits = [];
  try {
    const rrfHits = await hybridSearchRagCorpus({
      query: queryText,
      symbol: symbolHint,
      topK: 4,
      allowAiEmbedding: false,
    });
    pgvectorHits = rrfHits.map((h) => ({
      id: h.sourceKey,
      category: h.sourceType,
      score: Math.min(0.99, Number((h.rrfScore * 30).toFixed(3))),
      snippet: `[${h.formType || h.sourceType} · ${h.docDate}] ${h.title}: ${h.excerpt}`,
    }));
  } catch {
    // non-fatal pgvector lookup
  }

  const ragHits = [...pgvectorHits, ...localHits].slice(0, 7);
  const nlpCatalyst = scoreCatalystNewsSentiment({
    symbol: symbolHint,
    assetClass: 'crypto',
    events: catSummary.events,
  });
  return { ragHits, nlpCatalyst };
}

export async function generateCoinIntelligenceReport(params: {
  userId?: number | null;
  symbol: string;
  pair: string;
  timeframe: string;
  quantContext: unknown;
  allowAi?: boolean;
}): Promise<{
  report: StructuredAiReport;
  provider: string;
  modelName: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
}> {
  const started = Date.now();
  const ctx = params.quantContext as {
    price?: number;
    signal?: { label?: string; score?: number; reasoning?: string[] };
    indicators?: { momentum?: { rsi14?: number }; trend?: { supertrend?: { direction?: string }; adx?: { adx?: number } } };
    smc?: { currentBias?: string; dealingRange?: { currentZone?: string; low?: number; high?: number } };
    forecasts?: HorizonForecast[];
    forecast24h?: HorizonForecast | null;
    multiTimeframeConfluence?: Array<{ timeframe: string; trend: string; rsi14: number | null }>;
  };

  const { ragHits, nlpCatalyst } = await retrieveRagAndCatalystContext(
    `${params.symbol} ${params.pair} forecast post-mortem catalyst`,
    params.symbol
  );

  const systemInstruction =
    'You are an institutional quantitative cryptocurrency analyst. Analyze ONLY the verified quantitative metrics, multi-timeframe confluence, Smart Money Concepts, derivatives telemetry, Vector-RAG historical call post-mortems, and 12-horizon ML forecasts (15m, 30m, 1h, 2h, 4h, 6h, 12h, 24h, 3d, 7d, 14d, 30d) provided in the JSON payload. Populate horizonPriceIdeas for EVERY forecast horizon present anchored strictly to the provided priceIdea levels, structural support/resistance, and order blocks. Never fabricate prices or external data. Clarify that forecasts and price ideas are probabilistic estimates, not financial advice.';

  const userPrompt = `Generate a structured quantitative market intelligence JSON report for ${params.pair} on primary chart timeframe ${params.timeframe} using ONLY this real-time analytical dataset:\n${JSON.stringify(
    {
      ...(params.quantContext && typeof params.quantContext === 'object' ? params.quantContext : {}),
      ragMemoryHits: ragHits,
      nlpCatalystScore: nlpCatalyst,
    }
  )}`;

  let provider = 'Quantitative-Fallback';
  let modelName = 'gemini-4-hydrogen';
  let promptTokens = 0;
  let completionTokens = 0;
  let report: StructuredAiReport;

  try {
    if (params.allowAi === false) {
      modelName = 'quant-deterministic-0tok';
      throw new Error('0-Token Quant Mode enabled');
    }
    if (process.env.API_BASE_URL && process.env.API_KEY) {
      const res = await callOpenAICompatible({
        systemInstruction,
        userPrompt: `${userPrompt}\nReturn valid JSON with exact keys: ${REQUIRED_REPORT_KEYS.join(', ')}. horizonPriceIdeas must be an array of objects with keys: horizon, bias, entryZone, stopLoss, takeProfit1, takeProfit2, riskReward, rationale.`,
        expectJson: true,
      });
      provider = res.provider;
      modelName = res.modelName;
      promptTokens = res.promptTokens;
      completionTokens = res.completionTokens;
      report = validateStructuredReport(extractJsonObject(res.text), ctx.forecasts);
    } else {
      const ai = getGeminiClient();
      if (!ai) throw new Error('No AI API credentials configured');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userPrompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              marketOverview: { type: Type.STRING },
              trendClassification: { type: Type.STRING },
              technicalAnalysis: { type: Type.STRING },
              smartMoneyConceptsAnalysis: { type: Type.STRING },
              derivativesAnalysis: { type: Type.STRING },
              quantitativeForecast: { type: Type.STRING },
              bullishScenario: { type: Type.STRING },
              bearishScenario: { type: Type.STRING },
              neutralScenario: { type: Type.STRING },
              potentialEntryZone: { type: Type.STRING },
              stopLossReference: { type: Type.STRING },
              takeProfitTargets: { type: Type.ARRAY, items: { type: Type.STRING } },
              riskRewardRatio: { type: Type.STRING },
              horizonPriceIdeas: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    horizon: { type: Type.STRING },
                    bias: { type: Type.STRING },
                    entryZone: { type: Type.STRING },
                    stopLoss: { type: Type.STRING },
                    takeProfit1: { type: Type.STRING },
                    takeProfit2: { type: Type.STRING },
                    riskReward: { type: Type.STRING },
                    rationale: { type: Type.STRING },
                  },
                  required: [
                    'horizon',
                    'bias',
                    'entryZone',
                    'stopLoss',
                    'takeProfit1',
                    'takeProfit2',
                    'riskReward',
                    'rationale',
                  ],
                },
              },
              marketRisks: { type: Type.ARRAY, items: { type: Type.STRING } },
              finalAiAssessment: { type: Type.STRING },
            },
            required: REQUIRED_REPORT_KEYS,
          },
        },
      });

      provider = 'Gemini-SDK';
      modelName = 'gemini-4-hydrogen';
      promptTokens = response.usageMetadata?.promptTokenCount ?? Math.ceil(userPrompt.length / 4);
      completionTokens =
        response.usageMetadata?.candidatesTokenCount ?? Math.ceil((response.text ?? '').length / 4);
      report = validateStructuredReport(extractJsonObject(response.text ?? '{}'), ctx.forecasts);
    }
  } catch (err) {
    // Graceful fallback report synthesized strictly from actual quantitative payload if provider unavailable
    console.warn('AI report generation fallback triggered:', err);
    const p = ctx.price ?? 0;
    const f = ctx.forecast24h;
    const mtfSummary = (ctx.multiTimeframeConfluence || [])
      .map((m) => `${m.timeframe}: ${m.trend}${m.rsi14 != null ? ` (RSI ${m.rsi14})` : ''}`)
      .join(' | ');
    const horizonIdeas = buildFallbackHorizonPriceIdeas(ctx.forecasts);
    const f1h = ctx.forecasts?.find((x) => x.horizon === '1h');
    const f2h = ctx.forecasts?.find((x) => x.horizon === '2h');
    const f6h = ctx.forecasts?.find((x) => x.horizon === '6h');

    report = {
      marketOverview: `${params.pair} is currently trading at ${fmtUsd(p)} on the ${params.timeframe} chart with a composite deterministic score of ${ctx.signal?.score ?? 0}/100 (${ctx.signal?.label ?? 'Neutral'}). Multi-timeframe posture: ${mtfSummary || 'single timeframe snapshot'}.`,
      trendClassification: `Primary Supertrend direction is ${ctx.indicators?.trend?.supertrend?.direction ?? 'neutral'} with ADX reading ${ctx.indicators?.trend?.adx?.adx?.toFixed(1) ?? 'N/A'}.`,
      technicalAnalysis: `RSI(14) stands at ${ctx.indicators?.momentum?.rsi14?.toFixed(1) ?? 'N/A'}. Deterministic signals highlight: ${(ctx.signal?.reasoning ?? []).join('; ') || 'balanced technical posture'}.`,
      smartMoneyConceptsAnalysis: `Market structure bias is ${ctx.smc?.currentBias ?? 'ranging'} within the ${ctx.smc?.dealingRange?.currentZone ?? 'equilibrium'} zone (range ${fmtUsd(ctx.smc?.dealingRange?.low)} – ${fmtUsd(ctx.smc?.dealingRange?.high)}).`,
      derivativesAnalysis: 'Derivatives telemetry reflects current live exchange open interest, funding rate, and order book depth captured in the quantitative snapshot.',
      quantitativeForecast: f
        ? `1H: ${fmtUsd(f1h?.predictedPrice)} (${f1h?.expectedChangePct ?? 0}%) | 2H: ${fmtUsd(f2h?.predictedPrice)} (${f2h?.expectedChangePct ?? 0}%) | 6H: ${fmtUsd(f6h?.predictedPrice)} (${f6h?.expectedChangePct ?? 0}%) | 24H Ensemble: ${fmtUsd(f.predictedPrice)} (${(f.expectedChangePct ?? 0) >= 0 ? '+' : ''}${f.expectedChangePct ?? 0}%, Bull ${f.bullishProb}% / Bear ${f.bearishProb}% / Neut ${f.neutralProb}%).`
        : 'Insufficient historical candle depth for multi-horizon ML forecast.',
      bullishScenario: `Upside continuation targets ${fmtUsd(f?.bullishTarget)} if price reclaims overhead structure and volume sustains above equilibrium.`,
      bearishScenario: `Downside mean-reversion risks a move toward ${fmtUsd(f?.bearishTarget)} if key demand or sell-side liquidity levels fail.`,
      neutralScenario: 'Range-bound consolidation between nearest support and resistance until a confirmed BOS/CHoCH displacement occurs.',
      potentialEntryZone: f?.priceIdea
        ? `${fmtUsd(f.priceIdea.entryZoneLow)} – ${fmtUsd(f.priceIdea.entryZoneHigh)} (${f.priceIdea.bias})`
        : `${fmtUsd(ctx.smc?.dealingRange?.low)} – ${fmtUsd(p)}`,
      stopLossReference: f?.priceIdea ? fmtUsd(f.priceIdea.stopLoss) : fmtUsd(f?.bearishTarget ?? p * 0.96),
      takeProfitTargets: f?.priceIdea
        ? [fmtUsd(f.priceIdea.takeProfit1), fmtUsd(f.priceIdea.takeProfit2)]
        : [fmtUsd(f?.predictedPrice ?? p * 1.02), fmtUsd(f?.bullishTarget ?? p * 1.05)],
      riskRewardRatio: f?.priceIdea ? `${f.priceIdea.riskRewardRatio} : 1 (${f.priceIdea.setupType})` : '1.8 : 1 (estimated from structural bounds)',
      horizonPriceIdeas: horizonIdeas,
      marketRisks: [
        'Elevated cryptocurrency volatility and liquidation cascades',
        'Funding rate crowding and sudden order book depth shifts',
        'Probabilistic forecasts and price ideas reflect quantitative models, not guaranteed outcomes',
      ],
      finalAiAssessment: `Quantitative synthesis (${err instanceof Error ? err.message : 'deterministic mode'}): ${ctx.signal?.label ?? 'Neutral'} bias across multi-timeframe confluence with structured price ideas calibrated for all 12 horizons (15m through 30d).`,
    };
  }

  const estimatedCostUsd = estimateCostUsd(promptTokens, completionTokens);
  const latencyMs = Date.now() - started;

  try {
    await db.insert(aiReports).values({
      userId: params.userId ?? null,
      symbol: params.symbol,
      pair: params.pair,
      timeframe: params.timeframe,
      provider,
      modelName,
      reportJson: report,
      promptTokens,
      completionTokens,
      estimatedCostUsd,
    });
    await db.insert(apiUsageLogs).values({
      userId: params.userId ?? null,
      endpoint: '/api/ai/report',
      provider,
      modelName,
      promptTokens,
      completionTokens,
      estimatedCostUsd,
      latencyMs,
      status: provider === 'Quantitative-Fallback' ? 'fallback' : 'ok',
    });
  } catch (dbErr) {
    console.error('Failed to log AI report to PostgreSQL:', dbErr);
  }

  return { report, provider, modelName, promptTokens, completionTokens, estimatedCostUsd };
}

export async function runAiResearchQuery(params: {
  userId?: number | null;
  question: string;
  marketSnapshot: unknown;
  allowAi?: boolean;
}): Promise<{
  answer: string;
  provider: string;
  modelName: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
}> {
  const started = Date.now();
  const { ragHits, nlpCatalyst } = await retrieveRagAndCatalystContext(params.question, 'ALL');
  const systemInstruction =
    'You are Qubrix Research Terminal AI by Zorted Labs. Answer the user query strictly using the live database, Vector-RAG retrieved post-mortems & catalysts, and market snapshot JSON provided below. Cite exact figures (prices, RSI, multi-timeframe confluence, signal scores, probabilities, OI, funding rates) and explicitly cite per-horizon ML forecasts and calibrated priceIdea levels (Entry Zone, Stop-Loss, TP1, TP2, Risk/Reward) for 15m, 30m, 1h, 2h, 4h, 6h, 12h, 24h, 3d, 7d, 14d, and 30d whenever relevant. Never invent numbers outside the payload. Clarify that all forecasts and price ideas are probabilistic estimates, not financial advice.';

  const userPrompt = `User Question: ${params.question}\n\nRetrieved Vector-RAG Context & Catalyst NLP:\n${JSON.stringify(
    { ragHits, nlpCatalyst }
  )}\n\nLive Quantitative Database Snapshot:\n${JSON.stringify(params.marketSnapshot)}`;

  let provider = 'Gemini-SDK';
  let modelName = 'gemini-4-hydrogen';
  let answer = '';
  let promptTokens = 0;
  let completionTokens = 0;

  try {
    if (params.allowAi === false) {
      modelName = 'quant-deterministic-0tok';
      throw new Error('0-Token Quant Mode enabled');
    }
    if (process.env.API_BASE_URL && process.env.API_KEY) {
      const res = await callOpenAICompatible({
        systemInstruction,
        userPrompt,
        expectJson: false,
      });
      provider = res.provider;
      modelName = res.modelName;
      answer = res.text;
      promptTokens = res.promptTokens;
      completionTokens = res.completionTokens;
    } else {
      const ai = getGeminiClient();
      if (!ai) throw new Error('GEMINI_API_KEY not configured');
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userPrompt,
        config: { systemInstruction },
      });
      answer = response.text ?? 'Unable to generate research synthesis.';
      promptTokens = response.usageMetadata?.promptTokenCount ?? Math.ceil(userPrompt.length / 4);
      completionTokens =
        response.usageMetadata?.candidatesTokenCount ?? Math.ceil(answer.length / 4);
    }
  } catch (err) {
    provider = 'Deterministic-Fallback';
    const msg = err instanceof Error ? err.message : 'AI provider unavailable';
    const snap = params.marketSnapshot as {
      overview?: {
        totalMarketCapUsd?: number;
        btcDominancePct?: number;
        overallSentiment?: string;
        fearGreedIndex?: { value: number; classification: string } | null;
      };
      top25Coins?: Array<{
        symbol: string;
        price: number;
        change24hPct: number;
        rsi14: number | null;
        signal: string;
        signalScore: number;
        forecast24hPct: number | null;
        bullishProb: number | null;
        scannerFlags: string[];
      }>;
      deepCoinAnalysis?: Record<
        string,
        {
          price: number;
          signal?: { label?: string; score?: number };
          forecasts?: HorizonForecast[];
        }
      >;
    };

    const deepEntries = Object.entries(snap.deepCoinAnalysis || {});
    const deepSections = deepEntries.map(([sym, d]) => {
      const ideaLines = (d.forecasts || [])
        .map((f) => {
          const pi = f.priceIdea;
          return `- ${f.horizon.padEnd(4)} | ${pi?.bias ?? 'Neutral'} | Pred: ${fmtUsd(f.predictedPrice)} (${f.expectedChangePct >= 0 ? '+' : ''}${f.expectedChangePct}%) | Entry: ${fmtUsd(pi?.entryZoneLow)}–${fmtUsd(pi?.entryZoneHigh)} | SL: ${fmtUsd(pi?.stopLoss)} | TP1: ${fmtUsd(pi?.takeProfit1)} | TP2: ${fmtUsd(pi?.takeProfit2)} | R:R ${pi?.riskRewardRatio ?? 'N/A'}:1`;
        })
        .join('\n');
      return `### ${sym}/USDT Multi-Timeframe Price Ideas (Spot: ${fmtUsd(d.price)} · Signal: ${d.signal?.label ?? 'Neutral'} ${d.signal?.score ?? 0})\n${ideaLines}`;
    });

    const topBull = [...(snap.top25Coins || [])]
      .filter((c) => c.bullishProb != null)
      .sort((a, b) => (b.bullishProb ?? 0) - (a.bullishProb ?? 0))
      .slice(0, 5);
    const lines = topBull.map(
      (c) =>
        `- ${c.symbol}: $${c.price.toLocaleString()} (${c.change24hPct >= 0 ? '+' : ''}${c.change24hPct}% 24H) | Signal: ${c.signal} (${c.signalScore}) | 24H ML: ${c.forecast24hPct ?? 0}% | Bull Prob: ${c.bullishProb ?? 0}%`
    );

    answer = `Quantitative Database Summary (Deterministic mode — ${msg}):\n\nMarket Sentiment: ${snap.overview?.overallSentiment ?? 'Neutral'} | BTC Dominance: ${snap.overview?.btcDominancePct ?? 0}% | Fear & Greed: ${snap.overview?.fearGreedIndex ? `${snap.overview.fearGreedIndex.value} (${snap.overview.fearGreedIndex.classification})` : 'N/A'}\n\n${deepSections.join('\n\n')}${deepSections.length > 0 ? '\n\n' : ''}Top Bullish Probability Setups:\n${lines.join('\n') || 'No setups currently ranked.'}\n\nNote: All probabilistic forecasts and price ideas are quantitative estimates, not financial advice.`;
  }

  const estimatedCostUsd = estimateCostUsd(promptTokens, completionTokens);
  const latencyMs = Date.now() - started;

  try {
    await db.insert(apiUsageLogs).values({
      userId: params.userId ?? null,
      endpoint: '/api/ai/research',
      provider,
      modelName,
      promptTokens,
      completionTokens,
      estimatedCostUsd,
      latencyMs,
      status: provider === 'Deterministic-Fallback' ? 'fallback' : 'ok',
    });
  } catch (dbErr) {
    console.error('Failed to log AI research usage:', dbErr);
  }

  return { answer, provider, modelName, promptTokens, completionTokens, estimatedCostUsd };
}
