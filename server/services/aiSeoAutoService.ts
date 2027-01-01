import { GoogleGenAI } from '@google/genai';
import { and, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  aiUsageRecords,
  erpAiAgents,
  erpAiApprovalQueue,
  seoProjects,
} from '../../src/db/schema.ts';
import { upsertSeoKeyword, validatePublicAuditUrl } from './aiWorkforceHqService.ts';
import { logErpAudit } from './enterpriseService.ts';

export interface AiAutoSeoResult {
  projectId: number;
  domain: string;
  url: string;
  model: string;
  detectedTopics: string[];
  keywordsSaved: number;
  keywords: Array<{
    keyword: string;
    intent: string;
    cluster: string;
    priority: string;
    whyItRanks: string;
  }>;
  optimizedTitle: string;
  optimizedMetaDescription: string;
  recommendedH1: string;
  contentIdeas: string[];
  technicalFixes: string[];
  schemaMarkupSuggestion: string;
  approvalQueueId: number | null;
}

const SEO_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    detectedTopics: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 6 core topics and niches discovered from the website content.',
    },
    keywords: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          keyword: { type: 'string' },
          intent: { type: 'string', description: 'informational | commercial | transactional | navigational' },
          cluster: { type: 'string' },
          priority: { type: 'string', description: 'high | medium | low' },
          whyItRanks: { type: 'string' },
        },
        required: ['keyword', 'intent', 'cluster', 'priority', 'whyItRanks'],
      },
      description: '8 to 12 high-value target search keywords matched to this website topics.',
    },
    optimizedTitle: { type: 'string', description: 'SEO title tag between 50 and 60 characters.' },
    optimizedMetaDescription: { type: 'string', description: 'Compelling meta description between 130 and 155 characters.' },
    recommendedH1: { type: 'string', description: 'Single clear H1 heading for top search intent.' },
    contentIdeas: {
      type: 'array',
      items: { type: 'string' },
      description: '5 high-impact articles or landing pages to grow organic traffic.',
    },
    technicalFixes: {
      type: 'array',
      items: { type: 'string' },
      description: 'Prioritized on-page, indexing, and Core Web Vitals speed improvements.',
    },
    schemaMarkupSuggestion: {
      type: 'string',
      description: 'Recommended Schema.org JSON-LD type(s) to earn rich search snippets.',
    },
  },
  required: [
    'detectedTopics',
    'keywords',
    'optimizedTitle',
    'optimizedMetaDescription',
    'recommendedH1',
    'contentIdeas',
    'technicalFixes',
    'schemaMarkupSuggestion',
  ],
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets to enable AI Auto-SEO discovery.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function runAiAutoSeoDiscovery(input: {
  companyId: number;
  projectId: number;
  actorEmail: string;
}): Promise<AiAutoSeoResult> {
  const ai = getGeminiClient();

  const [project] = await db
    .select()
    .from(seoProjects)
    .where(and(eq(seoProjects.id, input.projectId), eq(seoProjects.companyId, input.companyId)))
    .limit(1);
  if (!project) throw new Error('SEO website project not found.');

  const valid = validatePublicAuditUrl(project.targetUrl);
  if (!valid.ok) throw new Error(valid.error);

  let html = '';
  let httpStatus: number | null = null;
  try {
    const resp = await fetch(valid.url.toString(), {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': 'QubrixSEOAudit/1.0 (+https://qubrix.app)' },
      signal: AbortSignal.timeout(12_000),
    });
    httpStatus = resp.status;
    html = (await resp.text()).slice(0, 250_000);
  } catch (err) {
    throw new Error(`Could not fetch website for AI SEO analysis: ${err instanceof Error ? err.message : 'network error'}`);
  }

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const currentTitle = (titleMatch?.[1] || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const metaMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i);
  const currentMeta = (metaMatch?.[1] || '').trim().slice(0, 320);
  const headings = [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)]
    .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 15);
  const plainText = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 6000);

  const origin = `${valid.url.protocol}//${valid.url.host}`;
  const checkPath = async (p: string) => {
    try {
      const r = await fetch(`${origin}${p}`, { method: 'HEAD', signal: AbortSignal.timeout(4000) });
      return r.ok;
    } catch {
      return false;
    }
  };
  const [robotsOk, sitemapOk] = await Promise.all([checkPath('/robots.txt'), checkPath('/sitemap.xml')]);

  const model = 'gemini-helium';
  const prompt = [
    `Analyze this website and build an automatic, top-ranking SEO optimization & keyword discovery plan based strictly on its real topics.`,
    `Domain: ${project.domain}`,
    `URL: ${project.targetUrl}`,
    `HTTP Status: ${httpStatus ?? 'unknown'}`,
    `robots.txt present: ${robotsOk}`,
    `sitemap.xml present: ${sitemapOk}`,
    `Current <title>: ${currentTitle || '(missing)'}`,
    `Current meta description: ${currentMeta || '(missing)'}`,
    `Detected headings: ${headings.length ? headings.join(' | ') : '(none)'}`,
    `Website visible text excerpt:\n${plainText || '(Minimal static HTML detected — infer cautiously from domain/title/meta.)'}`,
    ``,
    `Return valid JSON matching the schema with practical, topic-matched keywords, metadata upgrades, content ideas, schema markup, and performance fixes.`,
  ].join('\n');

  const startedAt = Date.now();
  let outputText = '';
  try {
    const interaction = await ai.interactions.create({
      model,
      system_instruction:
        'You are a senior technical SEO strategist. Output strictly accurate, topic-relevant SEO recommendations grounded in the provided website content.',
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: SEO_RESPONSE_SCHEMA,
      },
    });
    outputText = (interaction.output_text || '').trim();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/403|PERMISSION_DENIED|API_KEY_INVALID|400/i.test(msg)) {
      throw new Error('Gemini API key could not authenticate. Please verify GEMINI_API_KEY in Settings > Secrets.');
    }
    if (/429|RESOURCE_EXHAUSTED/i.test(msg)) {
      throw new Error('Gemini API quota reached. Please check your plan or try again shortly.');
    }
    throw new Error(`AI Auto-SEO request failed: ${msg}`);
  }

  let parsed: Omit<AiAutoSeoResult, 'projectId' | 'domain' | 'url' | 'model' | 'keywordsSaved' | 'approvalQueueId'>;
  try {
    parsed = JSON.parse(outputText);
  } catch {
    throw new Error('AI returned an unexpected format. Please run AI Auto-SEO again.');
  }

  const discoveredKeywords = Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 12) : [];
  let keywordsSaved = 0;
  for (const kw of discoveredKeywords) {
    const cleanKw = String(kw.keyword || '').trim();
    if (!cleanKw) continue;
    const rawIntent = String(kw.intent || 'informational').toLowerCase();
    const intent = ['informational', 'commercial', 'transactional', 'navigational'].includes(rawIntent)
      ? rawIntent
      : 'informational';
    await upsertSeoKeyword({
      companyId: input.companyId,
      projectId: project.id,
      keyword: cleanKw,
      intent,
      cluster: String(kw.cluster || parsed.detectedTopics?.[0] || 'AI Discovered').slice(0, 60),
    });
    keywordsSaved++;
  }

  // Queue the complete AI SEO plan for human approval — never auto-modify external sites
  let approvalQueueId: number | null = null;
  const [agent] = await db
    .select()
    .from(erpAiAgents)
    .where(eq(erpAiAgents.companyId, input.companyId))
    .limit(1);

  if (agent) {
    const [q] = await db
      .insert(erpAiApprovalQueue)
      .values({
        companyId: input.companyId,
        agentId: agent.id,
        workflowName: `AI Auto-SEO Plan: ${project.domain}`,
        actionType: 'seo_auto_plan',
        targetModule: '12_marketing',
        summary: `AI discovered ${parsed.detectedTopics?.length || 0} core topic(s) and auto-added ${keywordsSaved} target keywords for ${project.domain}. Review metadata & ranking actions before applying.`,
        proposedPayloadJson: {
          projectId: project.id,
          url: project.targetUrl,
          model,
          ...parsed,
        },
        riskLevel: 'medium',
        status: 'pending',
        requestedByEmail: input.actorEmail,
      })
      .returning();
    approvalQueueId = q.id;
  }

  await db.insert(aiUsageRecords).values({
    companyId: input.companyId,
    agentId: agent?.id ?? null,
    employeeName: agent?.name || 'AI SEO Strategist',
    taskName: `Auto-SEO Topic & Keyword Discovery: ${project.domain}`,
    taskCategory: 'seo_research',
    provider: 'google',
    modelId: model,
    inputTokens: Math.round(prompt.length / 4),
    outputTokens: Math.round(outputText.length / 4),
    cachedTokens: 0,
    costUsd: Number((((prompt.length / 4) * 0.0000001) + ((outputText.length / 4) * 0.0000004)).toFixed(6)),
    latencyMs: Date.now() - startedAt,
    retries: 0,
    status: 'success',
    source: 'live',
    uploadedByEmail: input.actorEmail,
  });

  await logErpAudit({
    companyId: input.companyId,
    actorEmail: input.actorEmail,
    action: 'seo_ai_auto_discovered',
    moduleKey: '12_marketing',
    submoduleKey: 'seo',
    entityId: project.id,
    summary: `AI Auto-SEO discovered ${keywordsSaved} keywords & ranking plan for ${project.domain}.`,
  });

  return {
    projectId: project.id,
    domain: project.domain,
    url: project.targetUrl,
    model,
    detectedTopics: Array.isArray(parsed.detectedTopics) ? parsed.detectedTopics : [],
    keywordsSaved,
    keywords: discoveredKeywords,
    optimizedTitle: String(parsed.optimizedTitle || ''),
    optimizedMetaDescription: String(parsed.optimizedMetaDescription || ''),
    recommendedH1: String(parsed.recommendedH1 || ''),
    contentIdeas: Array.isArray(parsed.contentIdeas) ? parsed.contentIdeas : [],
    technicalFixes: Array.isArray(parsed.technicalFixes) ? parsed.technicalFixes : [],
    schemaMarkupSuggestion: String(parsed.schemaMarkupSuggestion || ''),
    approvalQueueId,
  };
}
