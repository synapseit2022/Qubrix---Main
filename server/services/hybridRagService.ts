import { GoogleGenAI } from '@google/genai';
import { desc, eq, isNotNull } from 'drizzle-orm';
import { db, pool } from '../../src/db/index.ts';
import { bullBearCalls, hybridRagDocuments } from '../../src/db/schema.ts';
import { getUpcomingMacroAndCryptoCatalysts } from './catalystService.ts';

export type RagSourceType = 'sec_edgar' | 'token_unlock' | 'macro_catalyst' | 'post_mortem';

export interface HybridRagInputDoc {
  sourceKey: string;
  sourceType: RagSourceType;
  symbol: string;
  title: string;
  docDate?: string;
  formType?: string;
  sourceUrl?: string;
  content: string;
  metadata?: Record<string, unknown>;
}

export interface HybridRagHit {
  id: number;
  sourceKey: string;
  sourceType: string;
  symbol: string;
  title: string;
  docDate: string;
  formType: string;
  sourceUrl: string;
  excerpt: string;
  rrfScore: number;
  vectorScore: number;
  lexicalScore: number;
}

const EMBEDDING_DIM = 768;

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

/**
 * Deterministic 768-D L2-normalized feature-hashing fallback embedding
 * so vector similarity & RRF work cleanly even when GEMINI_API_KEY is absent or 0-Token Mode is active.
 */
export function buildDeterministicHashEmbedding(text: string, dims = EMBEDDING_DIM): number[] {
  const vec = new Float64Array(dims);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9.\-_/$]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  for (let idx = 0; idx < tokens.length; idx++) {
    const tok = tokens[idx];
    let h1 = 2166136261;
    let h2 = 16777619;
    for (let i = 0; i < tok.length; i++) {
      h1 ^= tok.charCodeAt(i);
      h1 = Math.imul(h1, 16777619);
      h2 = Math.imul(h2 ^ tok.charCodeAt(i), 2246822519);
    }
    const bucket1 = Math.abs(h1) % dims;
    const bucket2 = Math.abs(h2) % dims;
    const sign = (h1 & 1) === 0 ? 1 : -1;
    vec[bucket1] += sign * 1.0;
    vec[bucket2] += -sign * 0.65;
  }

  let normSq = 0;
  for (let i = 0; i < dims; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(Math.max(1e-12, normSq));
  return Array.from(vec, (v) => Number((v / norm).toFixed(6)));
}

export async function embedTextWithGeminiOrFallback(
  text: string,
  allowAi = true
): Promise<{ embedding: number[]; model: string }> {
  const ai = allowAi ? getGeminiClient() : null;
  if (ai) {
    try {
      const res = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: text.slice(0, 6000),
        config: { outputDimensionality: EMBEDDING_DIM },
      });
      const vals = res.embeddings?.[0]?.values;
      if (Array.isArray(vals) && vals.length === EMBEDDING_DIM) {
        let normSq = 0;
        for (const v of vals) normSq += v * v;
        const norm = Math.sqrt(Math.max(1e-12, normSq));
        return {
          embedding: vals.map((v) => Number((v / norm).toFixed(6))),
          model: 'gemini-embedding-2',
        };
      }
    } catch {
      // fall through cleanly to deterministic hash embedding
    }
  }
  return {
    embedding: buildDeterministicHashEmbedding(text, EMBEDDING_DIM),
    model: 'deterministic-hash-768',
  };
}

function formatPgVectorLiteral(vec: number[]): string {
  return `[${vec.map((n) => (Number.isFinite(n) ? n.toFixed(6) : '0')).join(',')}]`;
}

export async function upsertHybridRagDocument(
  doc: HybridRagInputDoc,
  allowAi = false
): Promise<{ id: number; embeddingModel: string }> {
  const cleanSym = doc.symbol.toUpperCase().trim() || 'ALL';
  const fullText = `${cleanSym} ${doc.formType || ''} ${doc.title}\n${doc.content}`;
  const { embedding, model } = await embedTextWithGeminiOrFallback(fullText, allowAi);
  const vecLiteral = formatPgVectorLiteral(embedding);

  const existing = await db
    .select({ id: hybridRagDocuments.id })
    .from(hybridRagDocuments)
    .where(eq(hybridRagDocuments.sourceKey, doc.sourceKey))
    .limit(1);

  let rowId: number;
  if (existing.length > 0) {
    rowId = existing[0].id;
    await db
      .update(hybridRagDocuments)
      .set({
        sourceType: doc.sourceType,
        symbol: cleanSym,
        title: doc.title,
        docDate: doc.docDate ?? '',
        formType: doc.formType ?? '',
        sourceUrl: doc.sourceUrl ?? '',
        content: doc.content,
        embeddingJson: embedding,
        metadataJson: doc.metadata ?? {},
        updatedAt: new Date(),
      })
      .where(eq(hybridRagDocuments.id, rowId));
  } else {
    const [inserted] = await db
      .insert(hybridRagDocuments)
      .values({
        sourceKey: doc.sourceKey,
        sourceType: doc.sourceType,
        symbol: cleanSym,
        title: doc.title,
        docDate: doc.docDate ?? '',
        formType: doc.formType ?? '',
        sourceUrl: doc.sourceUrl ?? '',
        content: doc.content,
        embeddingJson: embedding,
        metadataJson: doc.metadata ?? {},
      })
      .returning({ id: hybridRagDocuments.id });
    rowId = inserted.id;
  }

  // Populate native pgvector column if present
  try {
    await pool.query('UPDATE hybrid_rag_documents SET embedding_vec = $1::vector WHERE id = $2', [
      vecLiteral,
      rowId,
    ]);
  } catch {
    // non-fatal if pgvector column absent in mock/unit environments
  }

  return { id: rowId, embeddingModel: model };
}

export async function syncPostMortemsAndMacrosToHybridRag(): Promise<number> {
  let synced = 0;
  const catSummary = getUpcomingMacroAndCryptoCatalysts(Date.now());
  for (const ev of catSummary.events.slice(0, 12)) {
    await upsertHybridRagDocument(
      {
        sourceKey: `macro:${ev.id}`,
        sourceType: ev.category === 'crypto_unlock' ? 'token_unlock' : 'macro_catalyst',
        symbol: ev.assetScope,
        title: ev.title,
        docDate: ev.timestampIso.slice(0, 10),
        formType: ev.category.toUpperCase(),
        content: `${ev.title} scheduled ${ev.timestampIso} (${ev.hoursUntil}h, impact=${ev.impact}). ${ev.summary}`,
        metadata: { impact: ev.impact, hoursUntil: ev.hoursUntil },
      },
      false
    );
    synced += 1;
  }

  try {
    const gradedCalls = await db
      .select()
      .from(bullBearCalls)
      .where(isNotNull(bullBearCalls.gradedAt))
      .orderBy(desc(bullBearCalls.gradedAt))
      .limit(30);

    for (const c of gradedCalls) {
      await upsertHybridRagDocument(
        {
          sourceKey: `call:${c.id}`,
          sourceType: 'post_mortem',
          symbol: c.symbol,
          title: `${c.symbol} ${c.direction.toUpperCase()} (${c.horizon}) · ${c.status}`,
          docDate: (c.gradedAt ?? c.createdAt).toISOString().slice(0, 10),
          formType: 'POST_MORTEM',
          content: `Historical prediction post-mortem: ${c.symbol} ${c.direction.toUpperCase()} ${c.horizon} | Status: ${c.status} | Entry: ${c.entryPrice} | TP1: ${c.goalPrice} | Stop: ${c.stopLossPrice} | Realized Return: ${c.returnPct ?? 0}% | Signal: ${c.signalLabel || 'Standard'}.`,
          metadata: { status: c.status, returnPct: c.returnPct, horizon: c.horizon },
        },
        false
      );
      synced += 1;
    }
  } catch {
    // non-fatal
  }

  return synced;
}

/**
 * Pure Reciprocal Rank Fusion (RRF) combiner:
 * RRF(d) = sum_i 1 / (k + rank_i(d))
 */
export function combineRanksWithRrf<T extends { id: number }>(
  vectorRanked: Array<T & { score: number }>,
  lexicalRanked: Array<T & { score: number }>,
  k = 60
): Array<T & { rrfScore: number; vectorScore: number; lexicalScore: number }> {
  const merged = new Map<
    number,
    { item: T; rrfScore: number; vectorScore: number; lexicalScore: number }
  >();

  vectorRanked.forEach((entry, rankIdx) => {
    const rrf = 1 / (k + rankIdx + 1);
    merged.set(entry.id, {
      item: entry,
      rrfScore: rrf,
      vectorScore: entry.score,
      lexicalScore: 0,
    });
  });

  lexicalRanked.forEach((entry, rankIdx) => {
    const rrf = 1 / (k + rankIdx + 1);
    const existing = merged.get(entry.id);
    if (existing) {
      existing.rrfScore += rrf;
      existing.lexicalScore = entry.score;
    } else {
      merged.set(entry.id, {
        item: entry,
        rrfScore: rrf,
        vectorScore: 0,
        lexicalScore: entry.score,
      });
    }
  });

  return Array.from(merged.values())
    .sort((a, b) => b.rrfScore - a.rrfScore)
    .map((m) => ({
      ...m.item,
      rrfScore: Number(m.rrfScore.toFixed(5)),
      vectorScore: Number(m.vectorScore.toFixed(4)),
      lexicalScore: Number(m.lexicalScore.toFixed(4)),
    }));
}

export async function hybridSearchRagCorpus(params: {
  query: string;
  symbol?: string;
  sourceTypes?: RagSourceType[];
  topK?: number;
  allowAiEmbedding?: boolean;
}): Promise<HybridRagHit[]> {
  const topK = Math.max(1, Math.min(20, params.topK ?? 8));
  const cleanQuery = params.query.trim();
  if (!cleanQuery) return [];

  const { embedding } = await embedTextWithGeminiOrFallback(
    `${params.symbol || ''} ${cleanQuery}`.trim(),
    params.allowAiEmbedding ?? true
  );
  const vecLiteral = formatPgVectorLiteral(embedding);

  const typeFilter = params.sourceTypes && params.sourceTypes.length > 0 ? params.sourceTypes : null;
  const symbolFilter = params.symbol && params.symbol !== 'ALL' ? params.symbol.toUpperCase().trim() : null;

  type SqlHit = {
    id: number;
    source_key: string;
    source_type: string;
    symbol: string;
    title: string;
    doc_date: string;
    form_type: string;
    source_url: string;
    content: string;
    score: number;
  };

  let vectorRows: SqlHit[] = [];
  let lexicalRows: SqlHit[] = [];

  try {
    const whereParts: string[] = [];
    const filterParams: unknown[] = [];
    let pIdx = 2;

    if (typeFilter) {
      whereParts.push(`source_type = ANY($${pIdx}::text[])`);
      filterParams.push(typeFilter);
      pIdx += 1;
    }
    if (symbolFilter) {
      whereParts.push(`(symbol = $${pIdx} OR symbol = 'ALL' OR symbol = 'CRYPTO' OR symbol = 'STOCK')`);
      filterParams.push(symbolFilter);
      pIdx += 1;
    }
    const extraWhere = whereParts.length > 0 ? `AND ${whereParts.join(' AND ')}` : '';

    const vecRes = await pool.query<SqlHit>(
      `SELECT id, source_key, source_type, symbol, title, doc_date, form_type, source_url, content,
              (1 - (embedding_vec <=> $1::vector))::float8 AS score
       FROM hybrid_rag_documents
       WHERE embedding_vec IS NOT NULL ${extraWhere}
       ORDER BY embedding_vec <=> $1::vector ASC
       LIMIT 18`,
      [vecLiteral, ...filterParams]
    );
    vectorRows = vecRes.rows;

    const lexRes = await pool.query<SqlHit>(
      `SELECT id, source_key, source_type, symbol, title, doc_date, form_type, source_url, content,
              ts_rank_cd(search_tsv, websearch_to_tsquery('english', $1))::float8 AS score
       FROM hybrid_rag_documents
       WHERE search_tsv @@ websearch_to_tsquery('english', $1) ${extraWhere}
       ORDER BY score DESC
       LIMIT 18`,
      [cleanQuery, ...filterParams]
    );
    lexicalRows = lexRes.rows;
  } catch {
    // Graceful JS cosine + keyword fallback
    const docs = await db
      .select()
      .from(hybridRagDocuments)
      .orderBy(desc(hybridRagDocuments.updatedAt))
      .limit(80);
    const filtered = docs.filter((d) => {
      if (typeFilter && !typeFilter.includes(d.sourceType as RagSourceType)) return false;
      if (symbolFilter && d.symbol !== symbolFilter && d.symbol !== 'ALL') return false;
      return true;
    });

    vectorRows = filtered
      .map((d) => {
        const vec = Array.isArray(d.embeddingJson) && d.embeddingJson.length === EMBEDDING_DIM
          ? d.embeddingJson
          : buildDeterministicHashEmbedding(`${d.symbol} ${d.title} ${d.content}`);
        let dot = 0;
        for (let i = 0; i < EMBEDDING_DIM; i++) dot += vec[i] * embedding[i];
        return {
          id: d.id,
          source_key: d.sourceKey,
          source_type: d.sourceType,
          symbol: d.symbol,
          title: d.title,
          doc_date: d.docDate,
          form_type: d.formType,
          source_url: d.sourceUrl,
          content: d.content,
          score: dot,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 15);

    const terms = cleanQuery.toLowerCase().split(/\s+/).filter((t) => t.length >= 2);
    lexicalRows = filtered
      .map((d) => {
        const hay = `${d.symbol} ${d.formType} ${d.title} ${d.content}`.toLowerCase();
        const hits = terms.reduce((s, term) => s + (hay.includes(term) ? 1 : 0), 0);
        return {
          id: d.id,
          source_key: d.sourceKey,
          source_type: d.sourceType,
          symbol: d.symbol,
          title: d.title,
          doc_date: d.docDate,
          form_type: d.formType,
          source_url: d.sourceUrl,
          content: d.content,
          score: hits / Math.max(1, terms.length),
        };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 15);
  }

  const fused = combineRanksWithRrf(vectorRows, lexicalRows, 60).slice(0, topK);
  return fused.map((r) => ({
    id: r.id,
    sourceKey: r.source_key,
    sourceType: r.source_type,
    symbol: r.symbol,
    title: r.title,
    docDate: r.doc_date,
    formType: r.form_type,
    sourceUrl: r.source_url,
    excerpt: r.content.slice(0, 420),
    rrfScore: r.rrfScore,
    vectorScore: r.vectorScore,
    lexicalScore: r.lexicalScore,
  }));
}

export async function queryHybridRagDesk(params: {
  question: string;
  symbol?: string;
  sourceTypes?: RagSourceType[];
  allowAi?: boolean;
}) {
  const hits = await hybridSearchRagCorpus({
    query: params.question,
    symbol: params.symbol,
    sourceTypes: params.sourceTypes,
    topK: 8,
    allowAiEmbedding: params.allowAi !== false,
  });

  let answer = '';
  let modelUsed = 'deterministic-rrf-rag';

  const ai = params.allowAi !== false ? getGeminiClient() : null;
  if (ai && hits.length > 0) {
    try {
      const contextBlock = hits
        .map(
          (h, idx) =>
            `[${idx + 1}] (${h.sourceType.toUpperCase()} ${h.formType} · ${h.symbol} · ${h.docDate}) ${h.title}\n${h.excerpt}\nURL: ${h.sourceUrl || 'internal-postgres'}`
        )
        .join('\n\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are Qubrix Hybrid RAG Analyst. Answer strictly using the retrieved PostgreSQL pgvector + tsvector RRF documents below. Cite documents using [1], [2], etc. Never fabricate SEC filing numbers or unlock dates.',
        input: `Question: ${params.question}\n\nRetrieved Sources:\n${contextBlock}`,
        store: false,
        generation_config: { temperature: 0.2 },
      });

      const outText = (interaction.output_text ?? '').trim();

      if (outText) {
        answer = outText;
        modelUsed = 'gemini-4-hydrogen (Hybrid pgvector+tsvector RRF)';
      }
    } catch {
      // fall through cleanly to deterministic RRF synthesis
    }
  }

  if (!answer) {
    if (hits.length === 0) {
      answer =
        'No matching filings, token unlocks, macro catalysts, or graded post-mortems are indexed yet for that query. Click "Sync SEC EDGAR & Catalysts" to populate the Hybrid pgvector RAG corpus.';
    } else {
      const bullets = hits
        .slice(0, 5)
        .map(
          (h, idx) =>
            `[${idx + 1}] **${h.symbol}** (${h.formType || h.sourceType}, ${h.docDate || 'recent'}) — ${h.title}: ${h.excerpt}`
        )
        .join('\n\n');
      answer = `Hybrid pgvector + tsvector RRF Retrieval Synthesis (${hits.length} verified records matched):\n\n${bullets}`;
    }
  }

  return {
    answer,
    modelUsed,
    hits,
  };
}
