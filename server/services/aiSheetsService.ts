import { GoogleGenAI } from '@google/genai';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  aiUsageRecords,
  aiWorkSheetRows,
  aiWorkSheets,
  erpAiAgents,
} from '../../src/db/schema.ts';
import { validatePublicAuditUrl } from './aiWorkforceHqService.ts';
import { logErpAudit } from './enterpriseService.ts';

export type SheetType = 'leads' | 'outreach' | 'competitors' | 'vendors' | 'content' | 'custom';

export interface SheetColumnDef {
  key: string;
  label: string;
  type?: string;
}

export const SHEET_TEMPLATES: Record<
  Exclude<SheetType, 'custom'>,
  { label: string; description: string; columns: SheetColumnDef[] }
> = {
  leads: {
    label: 'Lead Sheet',
    description: 'Track prospective clients, partners, emails, websites, value, and follow-up stage.',
    columns: [
      { key: 'name', label: 'Contact Name', type: 'text' },
      { key: 'company', label: 'Company', type: 'text' },
      { key: 'role', label: 'Role / Title', type: 'text' },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'phone', label: 'Phone', type: 'text' },
      { key: 'website', label: 'Website', type: 'url' },
      { key: 'location', label: 'Location', type: 'text' },
      { key: 'est_value', label: 'Est. Value', type: 'text' },
      { key: 'next_action', label: 'Next Action', type: 'text' },
    ],
  },
  outreach: {
    label: 'Outreach Tracker',
    description: 'Manage DM/email outreach, offers sent, reply status, and follow-up dates.',
    columns: [
      { key: 'lead_company', label: 'Lead / Company', type: 'text' },
      { key: 'contact', label: 'Contact Person', type: 'text' },
      { key: 'channel', label: 'Channel', type: 'text' },
      { key: 'handle_email', label: 'Email / Handle', type: 'text' },
      { key: 'offer_sent', label: 'Offer / Pitch', type: 'text' },
      { key: 'reply_status', label: 'Reply Status', type: 'text' },
      { key: 'follow_up_date', label: 'Follow-Up Date', type: 'text' },
    ],
  },
  competitors: {
    label: 'Competitor Research',
    description: 'Compare rival products, pricing tiers, positioning, strengths, and gaps.',
    columns: [
      { key: 'competitor', label: 'Competitor', type: 'text' },
      { key: 'website', label: 'Website', type: 'url' },
      { key: 'core_product', label: 'Core Product', type: 'text' },
      { key: 'pricing', label: 'Pricing', type: 'text' },
      { key: 'strengths', label: 'Strengths', type: 'text' },
      { key: 'weaknesses', label: 'Weaknesses / Gaps', type: 'text' },
      { key: 'audience', label: 'Target Audience', type: 'text' },
    ],
  },
  vendors: {
    label: 'Vendor & Partner Sheet',
    description: 'Organize SaaS tools, suppliers, agencies, APIs, pricing models, and contacts.',
    columns: [
      { key: 'vendor_name', label: 'Vendor / Partner', type: 'text' },
      { key: 'category', label: 'Category', type: 'text' },
      { key: 'website', label: 'Website', type: 'url' },
      { key: 'contact_email', label: 'Contact Email', type: 'email' },
      { key: 'region', label: 'Region', type: 'text' },
      { key: 'pricing_model', label: 'Pricing Model', type: 'text' },
    ],
  },
  content: {
    label: 'Content & Topic Sheet',
    description: 'Plan blog posts, SEO pages, videos, social threads, target keywords, and dates.',
    columns: [
      { key: 'topic', label: 'Topic / Title', type: 'text' },
      { key: 'keyword', label: 'Target Keyword', type: 'text' },
      { key: 'format', label: 'Format', type: 'text' },
      { key: 'channel', label: 'Channel', type: 'text' },
      { key: 'funnel_stage', label: 'Funnel Stage', type: 'text' },
      { key: 'publish_date', label: 'Publish Date', type: 'text' },
    ],
  },
};

function slugKey(label: string, idx: number): string {
  const s = String(label || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return s || `col_${idx + 1}`;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets so AI employees can collect and organize sheet data.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function ensureDefaultCompanySheets(companyId: number, actorEmail: string) {
  const existing = await db
    .select({ id: aiWorkSheets.id })
    .from(aiWorkSheets)
    .where(eq(aiWorkSheets.companyId, companyId))
    .limit(1);
  if (existing.length > 0) return;

  const [agent] = await db
    .select({ id: erpAiAgents.id })
    .from(erpAiAgents)
    .where(eq(erpAiAgents.companyId, companyId))
    .limit(1);

  await db.insert(aiWorkSheets).values([
    {
      companyId,
      assignedAgentId: agent?.id ?? null,
      title: 'Lead Sheet (Primary)',
      sheetType: 'leads',
      description: SHEET_TEMPLATES.leads.description,
      columnsJson: SHEET_TEMPLATES.leads.columns,
      createdByEmail: actorEmail,
    },
    {
      companyId,
      assignedAgentId: agent?.id ?? null,
      title: 'Competitor & Market Research',
      sheetType: 'competitors',
      description: SHEET_TEMPLATES.competitors.description,
      columnsJson: SHEET_TEMPLATES.competitors.columns,
      createdByEmail: actorEmail,
    },
  ]);
}

export async function listSheetsWithCounts(companyId: number, actorEmail: string) {
  await ensureDefaultCompanySheets(companyId, actorEmail);

  const sheets = await db
    .select({
      id: aiWorkSheets.id,
      companyId: aiWorkSheets.companyId,
      assignedAgentId: aiWorkSheets.assignedAgentId,
      title: aiWorkSheets.title,
      sheetType: aiWorkSheets.sheetType,
      description: aiWorkSheets.description,
      columnsJson: aiWorkSheets.columnsJson,
      createdByEmail: aiWorkSheets.createdByEmail,
      createdAt: aiWorkSheets.createdAt,
      updatedAt: aiWorkSheets.updatedAt,
    })
    .from(aiWorkSheets)
    .where(eq(aiWorkSheets.companyId, companyId))
    .orderBy(desc(aiWorkSheets.updatedAt));

  const counts = await db
    .select({
      sheetId: aiWorkSheetRows.sheetId,
      total: sql<number>`count(*)::int`,
      aiCollected: sql<number>`count(*) filter (where ${aiWorkSheetRows.source} = 'ai_collected')::int`,
      qualified: sql<number>`count(*) filter (where ${aiWorkSheetRows.status} in ('qualified','verified'))::int`,
    })
    .from(aiWorkSheetRows)
    .where(eq(aiWorkSheetRows.companyId, companyId))
    .groupBy(aiWorkSheetRows.sheetId);

  const countMap = new Map(counts.map((c) => [c.sheetId, c]));

  return sheets.map((s) => {
    const c = countMap.get(s.id);
    return {
      ...s,
      rowCount: c?.total ?? 0,
      aiCollectedCount: c?.aiCollected ?? 0,
      qualifiedCount: c?.qualified ?? 0,
    };
  });
}

export async function createSheet(input: {
  companyId: number;
  title: string;
  sheetType: SheetType;
  description?: string;
  assignedAgentId?: number | null;
  customColumns?: string[];
  actorEmail: string;
}) {
  const title = String(input.title || '').trim().slice(0, 120);
  if (!title) throw new Error('Sheet title is required.');

  const validType: SheetType =
    input.sheetType && input.sheetType in SHEET_TEMPLATES
      ? input.sheetType
      : input.sheetType === 'custom'
      ? 'custom'
      : 'leads';

  let columns: SheetColumnDef[];
  if (validType === 'custom') {
    const rawCols = Array.isArray(input.customColumns)
      ? input.customColumns.map((c) => String(c || '').trim()).filter(Boolean).slice(0, 16)
      : [];
    if (rawCols.length === 0) {
      throw new Error('Add at least one column name for a custom sheet.');
    }
    const seen = new Set<string>();
    columns = rawCols.map((label, idx) => {
      let key = slugKey(label, idx);
      if (seen.has(key)) key = `${key}_${idx + 1}`;
      seen.add(key);
      return { key, label: label.slice(0, 48), type: 'text' };
    });
  } else {
    columns = SHEET_TEMPLATES[validType].columns;
  }

  const [created] = await db
    .insert(aiWorkSheets)
    .values({
      companyId: input.companyId,
      assignedAgentId: input.assignedAgentId ? Number(input.assignedAgentId) : null,
      title,
      sheetType: validType,
      description: String(
        input.description || (validType !== 'custom' ? SHEET_TEMPLATES[validType].description : '')
      ).slice(0, 300),
      columnsJson: columns,
      createdByEmail: input.actorEmail,
    })
    .returning();

  await logErpAudit({
    companyId: input.companyId,
    actorEmail: input.actorEmail,
    action: 'ai_sheet_created',
    moduleKey: '17_ai_workforce',
    submoduleKey: 'sheets',
    entityId: created.id,
    summary: `Created ${validType} sheet "${created.title}" with ${columns.length} columns.`,
  });

  return created;
}

export async function deleteSheet(companyId: number, sheetId: number, actorEmail: string) {
  const [deleted] = await db
    .delete(aiWorkSheets)
    .where(and(eq(aiWorkSheets.id, sheetId), eq(aiWorkSheets.companyId, companyId)))
    .returning();
  if (!deleted) throw new Error('Sheet not found.');

  await logErpAudit({
    companyId,
    actorEmail,
    action: 'ai_sheet_deleted',
    moduleKey: '17_ai_workforce',
    submoduleKey: 'sheets',
    entityId: deleted.id,
    summary: `Deleted sheet "${deleted.title}".`,
  });
  return deleted;
}

export async function listSheetRows(companyId: number, sheetId: number) {
  const [sheet] = await db
    .select()
    .from(aiWorkSheets)
    .where(and(eq(aiWorkSheets.id, sheetId), eq(aiWorkSheets.companyId, companyId)))
    .limit(1);
  if (!sheet) throw new Error('Sheet not found.');

  const rows = await db
    .select()
    .from(aiWorkSheetRows)
    .where(and(eq(aiWorkSheetRows.sheetId, sheetId), eq(aiWorkSheetRows.companyId, companyId)))
    .orderBy(desc(aiWorkSheetRows.createdAt))
    .limit(500);

  return { sheet, rows };
}

function cleanRowData(
  columns: SheetColumnDef[],
  raw: Record<string, unknown>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const col of columns) {
    const val = raw[col.key];
    out[col.key] = val !== undefined && val !== null ? String(val).trim().slice(0, 500) : '';
  }
  return out;
}

export async function addManualSheetRow(input: {
  companyId: number;
  sheetId: number;
  data: Record<string, unknown>;
  status?: string;
  notes?: string;
  sourceUrl?: string;
  actorEmail: string;
}) {
  const [sheet] = await db
    .select()
    .from(aiWorkSheets)
    .where(and(eq(aiWorkSheets.id, input.sheetId), eq(aiWorkSheets.companyId, input.companyId)))
    .limit(1);
  if (!sheet) throw new Error('Sheet not found.');

  const validStatuses = ['new', 'qualified', 'contacted', 'verified', 'archived'];
  const status = validStatuses.includes(String(input.status || '')) ? String(input.status) : 'new';

  const [row] = await db
    .insert(aiWorkSheetRows)
    .values({
      companyId: input.companyId,
      sheetId: sheet.id,
      dataJson: cleanRowData(sheet.columnsJson, input.data || {}),
      status,
      source: 'manual',
      sourceUrl: String(input.sourceUrl || '').trim().slice(0, 400),
      confidence: 'verified_source',
      notes: String(input.notes || '').trim().slice(0, 500),
      createdByEmail: input.actorEmail,
    })
    .returning();

  await db
    .update(aiWorkSheets)
    .set({ updatedAt: new Date() })
    .where(eq(aiWorkSheets.id, sheet.id));

  return row;
}

export async function updateSheetRow(input: {
  companyId: number;
  rowId: number;
  data?: Record<string, unknown>;
  status?: string;
  notes?: string;
  confidence?: string;
}) {
  const [existing] = await db
    .select()
    .from(aiWorkSheetRows)
    .where(and(eq(aiWorkSheetRows.id, input.rowId), eq(aiWorkSheetRows.companyId, input.companyId)))
    .limit(1);
  if (!existing) throw new Error('Sheet row not found.');

  const [sheet] = await db
    .select()
    .from(aiWorkSheets)
    .where(eq(aiWorkSheets.id, existing.sheetId))
    .limit(1);
  if (!sheet) throw new Error('Sheet not found.');

  const validStatuses = ['new', 'qualified', 'contacted', 'verified', 'archived'];
  const validConf = ['verified_source', 'extracted', 'needs_verification'];

  const [updated] = await db
    .update(aiWorkSheetRows)
    .set({
      dataJson: input.data
        ? cleanRowData(sheet.columnsJson, { ...existing.dataJson, ...input.data })
        : existing.dataJson,
      status:
        input.status && validStatuses.includes(input.status) ? input.status : existing.status,
      notes: input.notes !== undefined ? String(input.notes).slice(0, 500) : existing.notes,
      confidence:
        input.confidence && validConf.includes(input.confidence)
          ? input.confidence
          : existing.confidence,
      updatedAt: new Date(),
    })
    .where(and(eq(aiWorkSheetRows.id, input.rowId), eq(aiWorkSheetRows.companyId, input.companyId)))
    .returning();

  await db
    .update(aiWorkSheets)
    .set({ updatedAt: new Date() })
    .where(eq(aiWorkSheets.id, sheet.id));

  return updated;
}

export async function deleteSheetRow(companyId: number, rowId: number) {
  const [deleted] = await db
    .delete(aiWorkSheetRows)
    .where(and(eq(aiWorkSheetRows.id, rowId), eq(aiWorkSheetRows.companyId, companyId)))
    .returning();
  if (!deleted) throw new Error('Sheet row not found.');
  return deleted;
}

export async function importCsvRowsToSheet(input: {
  companyId: number;
  sheetId: number;
  rows: Array<Record<string, unknown>>;
  actorEmail: string;
}) {
  const [sheet] = await db
    .select()
    .from(aiWorkSheets)
    .where(and(eq(aiWorkSheets.id, input.sheetId), eq(aiWorkSheets.companyId, input.companyId)))
    .limit(1);
  if (!sheet) throw new Error('Sheet not found.');

  if (!Array.isArray(input.rows) || input.rows.length === 0) {
    throw new Error('No CSV rows found to import.');
  }

  const toInsert = input.rows.slice(0, 300).map((r) => {
    const mapped: Record<string, string> = {};
    for (const col of sheet.columnsJson) {
      const val =
        r[col.key] ??
        r[col.label] ??
        r[col.label.toLowerCase()] ??
        r[col.key.toLowerCase()] ??
        '';
      mapped[col.key] = String(val ?? '').trim().slice(0, 500);
    }
    return {
      companyId: input.companyId,
      sheetId: sheet.id,
      dataJson: mapped,
      status: 'new',
      source: 'csv_import',
      sourceUrl: String(r.sourceUrl ?? r.source_url ?? '').slice(0, 400),
      confidence: 'extracted',
      notes: String(r.notes ?? r.Notes ?? '').slice(0, 500),
      createdByEmail: input.actorEmail,
    };
  });

  const inserted = await db.insert(aiWorkSheetRows).values(toInsert).returning();
  await db
    .update(aiWorkSheets)
    .set({ updatedAt: new Date() })
    .where(eq(aiWorkSheets.id, sheet.id));

  await logErpAudit({
    companyId: input.companyId,
    actorEmail: input.actorEmail,
    action: 'ai_sheet_csv_imported',
    moduleKey: '17_ai_workforce',
    submoduleKey: 'sheets',
    entityId: sheet.id,
    summary: `Imported ${inserted.length} row(s) into "${sheet.title}".`,
  });

  return { importedCount: inserted.length };
}

export interface AiCollectSheetResult {
  sheetId: number;
  sheetTitle: string;
  agentName: string;
  model: string;
  summary: string;
  rowsAdded: number;
  rows: Array<typeof aiWorkSheetRows.$inferSelect>;
}

export async function runAiCollectIntoSheet(input: {
  companyId: number;
  sheetId: number;
  agentId?: number | null;
  instruction: string;
  sourceUrl?: string;
  rawText?: string;
  actorEmail: string;
}): Promise<AiCollectSheetResult> {
  const ai = getGeminiClient();

  const [sheet] = await db
    .select()
    .from(aiWorkSheets)
    .where(and(eq(aiWorkSheets.id, input.sheetId), eq(aiWorkSheets.companyId, input.companyId)))
    .limit(1);
  if (!sheet) throw new Error('Sheet not found.');

  const instruction = String(input.instruction || '').trim().slice(0, 2000);
  const rawText = String(input.rawText || '').trim().slice(0, 15000);
  const sourceUrlInput = String(input.sourceUrl || '').trim();

  if (!instruction && !rawText && !sourceUrlInput) {
    throw new Error('Provide an instruction, pasted text/notes, or a public website URL to collect data.');
  }

  let fetchedExcerpt = '';
  let resolvedSourceUrl = '';
  let extractedEmails: string[] = [];
  let extractedPhones: string[] = [];

  if (sourceUrlInput) {
    const valid = validatePublicAuditUrl(sourceUrlInput);
    if (!valid.ok) throw new Error(valid.error);
    resolvedSourceUrl = valid.url.toString();

    try {
      const resp = await fetch(resolvedSourceUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: { 'User-Agent': 'QubrixResearchCollector/1.0 (+https://qubrix.app)' },
        signal: AbortSignal.timeout(12_000),
      });
      if (!resp.ok) {
        throw new Error(`Website returned HTTP ${resp.status}`);
      }
      const html = (await resp.text()).slice(0, 250_000);
      extractedEmails = Array.from(
        new Set(
          [...html.matchAll(/mailto:([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/gi)]
            .map((m) => m[1].toLowerCase())
            .concat(html.match(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g) || [])
        )
      )
        .filter((e) => !/example\.com|sentry\.io|\.png|\.jpg|\.svg/i.test(e))
        .slice(0, 20);
      extractedPhones = Array.from(
        new Set([...html.matchAll(/tel:([+0-9()\-\s]{7,20})/gi)].map((m) => m[1].trim()))
      ).slice(0, 10);

      fetchedExcerpt = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 10_000);
    } catch (err) {
      throw new Error(
        `Could not fetch source URL: ${err instanceof Error ? err.message : 'network error'}`
      );
    }
  }

  let agentName = 'AI Research Employee';
  let agentId: number | null = null;
  if (input.agentId) {
    const [ag] = await db
      .select()
      .from(erpAiAgents)
      .where(and(eq(erpAiAgents.id, Number(input.agentId)), eq(erpAiAgents.companyId, input.companyId)))
      .limit(1);
    if (ag) {
      agentName = ag.name;
      agentId = ag.id;
    }
  } else if (sheet.assignedAgentId) {
    const [ag] = await db
      .select()
      .from(erpAiAgents)
      .where(eq(erpAiAgents.id, sheet.assignedAgentId))
      .limit(1);
    if (ag) {
      agentName = ag.name;
      agentId = ag.id;
    }
  }

  const colGuide = sheet.columnsJson.map((c) => `- ${c.key} (${c.label})`).join('\n');
  const responseSchema = {
    type: 'object',
    properties: {
      summary: {
        type: 'string',
        description: 'Short plain-language summary of what was collected and any missing info.',
      },
      rows: {
        type: 'array',
        description: 'Structured rows to insert into the sheet. Up to 25 rows.',
        items: {
          type: 'object',
          properties: {
            fields: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  key: { type: 'string' },
                  value: { type: 'string' },
                },
                required: ['key', 'value'],
              },
            },
            confidence: {
              type: 'string',
              description: 'verified_source | extracted | needs_verification',
            },
            notes: { type: 'string' },
          },
          required: ['fields', 'confidence', 'notes'],
        },
      },
    },
    required: ['summary', 'rows'],
  };

  const prompt = [
    `You are "${agentName}", an AI employee maintaining the "${sheet.title}" (${sheet.sheetType}) spreadsheet.`,
    `Target columns (use these exact keys inside fields):`,
    colGuide,
    ``,
    `User instruction: ${instruction || 'Extract all relevant structured records into rows.'}`,
    resolvedSourceUrl ? `Fetched source URL: ${resolvedSourceUrl}` : '',
    extractedEmails.length > 0 ? `Emails spotted on page: ${extractedEmails.join(', ')}` : '',
    extractedPhones.length > 0 ? `Phones spotted on page: ${extractedPhones.join(', ')}` : '',
    rawText ? `User-provided raw notes/text:\n${rawText}` : '',
    fetchedExcerpt ? `Fetched webpage content excerpt:\n${fetchedExcerpt}` : '',
    ``,
    `STRICT ACCURACY RULES:`,
    `1. NEVER invent or fabricate fake emails, phone numbers, real people, or fake companies.`,
    `2. Extract every real entity/record present in the provided text or webpage content.`,
    `3. If a field is missing from the source, leave its value as "" (empty string).`,
    `4. If the user only gave a topic/criteria without concrete records or URL, create at most 3 structured research template rows with empty contact fields and set confidence="needs_verification", explaining clearly in notes what needs to be researched.`,
  ]
    .filter(Boolean)
    .join('\n');

  const model = 'gemini-helium';
  const startedAt = Date.now();
  let outputText = '';
  try {
    const interaction = await ai.interactions.create({
      model,
      system_instruction:
        'You extract accurate structured spreadsheet rows strictly grounded in user-provided text or fetched public webpage content. Never fabricate personal contact details.',
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: responseSchema,
      },
    });
    outputText = (interaction.output_text || '').trim();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/403|PERMISSION_DENIED|API_KEY_INVALID|400/i.test(msg)) {
      throw new Error(
        'Gemini API key could not authenticate. Please verify GEMINI_API_KEY in Settings > Secrets.'
      );
    }
    if (/429|RESOURCE_EXHAUSTED/i.test(msg)) {
      throw new Error('Gemini API quota reached. Please check your plan or try again shortly.');
    }
    throw new Error(`AI collection failed: ${msg}`);
  }

  let parsed: {
    summary?: string;
    rows?: Array<{
      fields?: Array<{ key: string; value: string }>;
      confidence?: string;
      notes?: string;
    }>;
  };
  try {
    parsed = JSON.parse(outputText);
  } catch {
    throw new Error('AI returned an unexpected format. Please try again.');
  }

  const validKeys = new Set(sheet.columnsJson.map((c) => c.key));
  const rawRows = Array.isArray(parsed.rows) ? parsed.rows.slice(0, 25) : [];

  const toInsert = rawRows
    .map((r) => {
      const dataObj: Record<string, string> = {};
      for (const col of sheet.columnsJson) dataObj[col.key] = '';
      if (Array.isArray(r.fields)) {
        for (const f of r.fields) {
          const k = String(f.key || '').trim();
          if (validKeys.has(k)) {
            dataObj[k] = String(f.value ?? '').trim().slice(0, 500);
          }
        }
      }
      const hasAnyValue = Object.values(dataObj).some((v) => v.length > 0);
      if (!hasAnyValue) return null;

      const rawConf = String(r.confidence || 'extracted');
      const confidence =
        rawConf === 'verified_source' && resolvedSourceUrl
          ? 'verified_source'
          : rawConf === 'needs_verification'
          ? 'needs_verification'
          : 'extracted';

      return {
        companyId: input.companyId,
        sheetId: sheet.id,
        dataJson: dataObj,
        status: confidence === 'needs_verification' ? 'new' : 'new',
        source: 'ai_collected',
        sourceUrl: resolvedSourceUrl,
        collectedByAgentName: agentName,
        confidence,
        notes: String(r.notes || '').trim().slice(0, 500),
        createdByEmail: input.actorEmail,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  let inserted: Array<typeof aiWorkSheetRows.$inferSelect> = [];
  if (toInsert.length > 0) {
    inserted = await db.insert(aiWorkSheetRows).values(toInsert).returning();
    await db
      .update(aiWorkSheets)
      .set({ updatedAt: new Date() })
      .where(eq(aiWorkSheets.id, sheet.id));
  }

  await db.insert(aiUsageRecords).values({
    companyId: input.companyId,
    agentId,
    employeeName: agentName,
    taskName: `Collect Sheet Rows: ${sheet.title}`.slice(0, 120),
    taskCategory: 'data_collection',
    provider: 'google',
    modelId: model,
    inputTokens: Math.round(prompt.length / 4),
    outputTokens: Math.round(outputText.length / 4),
    cachedTokens: 0,
    costUsd: Number(
      (((prompt.length / 4) * 0.0000001) + ((outputText.length / 4) * 0.0000004)).toFixed(6)
    ),
    latencyMs: Date.now() - startedAt,
    retries: 0,
    status: 'success',
    source: 'live',
    uploadedByEmail: input.actorEmail,
  });

  await logErpAudit({
    companyId: input.companyId,
    actorEmail: input.actorEmail,
    action: 'ai_sheet_collected',
    moduleKey: '17_ai_workforce',
    submoduleKey: 'sheets',
    entityId: sheet.id,
    summary: `${agentName} collected and added ${inserted.length} row(s) to "${sheet.title}".`,
  });

  return {
    sheetId: sheet.id,
    sheetTitle: sheet.title,
    agentName,
    model,
    summary: String(parsed.summary || `Added ${inserted.length} row(s) to ${sheet.title}.`),
    rowsAdded: inserted.length,
    rows: inserted,
  };
}

export async function findOrCreatePrimaryLeadSheet(companyId: number, actorEmail: string) {
  await ensureDefaultCompanySheets(companyId, actorEmail);
  const [leadSheet] = await db
    .select()
    .from(aiWorkSheets)
    .where(and(eq(aiWorkSheets.companyId, companyId), eq(aiWorkSheets.sheetType, 'leads')))
    .orderBy(aiWorkSheets.id)
    .limit(1);
  if (leadSheet) return leadSheet;

  const [anySheet] = await db
    .select()
    .from(aiWorkSheets)
    .where(eq(aiWorkSheets.companyId, companyId))
    .orderBy(aiWorkSheets.id)
    .limit(1);
  return anySheet || null;
}
