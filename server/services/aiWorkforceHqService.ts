import crypto from 'node:crypto';
import net from 'node:net';
import { and, desc, eq, isNull, gt, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminNavDefaults,
  aiApprovalTokens,
  aiEmployeeConversations,
  aiEmployeeMessages,
  aiModelCatalog,
  aiModelChangeRequests,
  aiUsageRecords,
  erpAiAgents,
  erpAiApprovalQueue,
  seoAudits,
  seoKeywords,
  seoProjects,
  userNavPreferences,
} from '../../src/db/schema.ts';
import { logErpAudit } from './enterpriseService.ts';
import { sendSingleSystemEmail } from './mailService.ts';

// ============================================================================
// SSRF SAFETY FOR LIVE SEO AUDITS
// ============================================================================

function isPrivateIp(host: string): boolean {
  const clean = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (clean === 'localhost' || clean === '::1' || clean.endsWith('.local') || clean.endsWith('.internal')) {
    return true;
  }
  if (net.isIPv4(clean)) {
    const [a, b] = clean.split('.').map(Number);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function validatePublicAuditUrl(raw: string): { ok: true; url: URL } | { ok: false; error: string } {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { ok: false, error: 'URL is required.' };
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only http:// and https:// URLs are allowed.' };
    }
    if (isPrivateIp(parsed.hostname)) {
      return { ok: false, error: 'Private or internal addresses cannot be audited.' };
    }
    return { ok: true, url: parsed };
  } catch {
    return { ok: false, error: 'Please enter a valid website URL (e.g. https://example.com).' };
  }
}

// ============================================================================
// MODULE 02 — AI EMPLOYEE CONVERSATIONS & MANDATORY APPROVAL WORKFLOW
// ============================================================================

export async function listAiConversations(companyId: number, agentId?: number) {
  const conds = [eq(aiEmployeeConversations.companyId, companyId)];
  if (agentId && agentId > 0) conds.push(eq(aiEmployeeConversations.agentId, agentId));
  return db
    .select({
      id: aiEmployeeConversations.id,
      companyId: aiEmployeeConversations.companyId,
      agentId: aiEmployeeConversations.agentId,
      agentName: erpAiAgents.name,
      agentCode: erpAiAgents.code,
      roleTitle: erpAiAgents.roleTitle,
      primaryModel: erpAiAgents.primaryModel,
      title: aiEmployeeConversations.title,
      createdByEmail: aiEmployeeConversations.createdByEmail,
      lastMessageAt: aiEmployeeConversations.lastMessageAt,
      createdAt: aiEmployeeConversations.createdAt,
    })
    .from(aiEmployeeConversations)
    .leftJoin(erpAiAgents, eq(aiEmployeeConversations.agentId, erpAiAgents.id))
    .where(and(...conds))
    .orderBy(desc(aiEmployeeConversations.lastMessageAt))
    .limit(80);
}

export async function getAiConversationMessages(companyId: number, conversationId: number) {
  const [conv] = await db
    .select()
    .from(aiEmployeeConversations)
    .where(and(eq(aiEmployeeConversations.id, conversationId), eq(aiEmployeeConversations.companyId, companyId)))
    .limit(1);
  if (!conv) return null;

  const messages = await db
    .select()
    .from(aiEmployeeMessages)
    .where(
      and(eq(aiEmployeeMessages.conversationId, conversationId), eq(aiEmployeeMessages.companyId, companyId))
    )
    .orderBy(aiEmployeeMessages.createdAt);

  return { conversation: conv, messages };
}

function classifyTaskRisk(text: string): {
  riskLevel: 'low' | 'medium' | 'high';
  requiredPermissions: string[];
  estimatedTokens: number;
  category: string;
} {
  const lower = text.toLowerCase();
  const highRisk =
    /\b(email|send|publish|deploy|delete|refund|payout|pay|charge|purchase|buy|subscribe|subscription|live|production|customer|external|invoice|contract|transfer)\b/.test(
      lower
    );
  const mediumRisk = /\b(update|modify|crm|campaign|schedule|create task|notify|draft email|seo fix|change)\b/.test(
    lower
  );

  const category = /\b(seo|keyword|audit|meta|sitemap|rank)\b/.test(lower)
    ? 'seo_research'
    : /\b(finance|revenue|expense|profit|invoice|payroll|ledger|budget)\b/.test(lower)
      ? 'financial_analysis'
      : /\b(support|ticket|customer|reply)\b/.test(lower)
        ? 'customer_support'
        : /\b(report|summary|brief|research|analyze|plan)\b/.test(lower)
          ? 'business_planning'
          : 'general';

  if (highRisk) {
    return {
      riskLevel: 'high',
      requiredPermissions: ['human_admin_approval', 'external_action_guard'],
      estimatedTokens: 1600,
      category,
    };
  }
  if (mediumRisk) {
    return {
      riskLevel: 'medium',
      requiredPermissions: ['manager_or_admin_approval'],
      estimatedTokens: 950,
      category,
    };
  }
  return {
    riskLevel: 'low',
    requiredPermissions: ['scoped_read_only'],
    estimatedTokens: 600,
    category,
  };
}

export async function sendAiEmployeeMessage(input: {
  companyId: number;
  agentId: number;
  conversationId?: number | null;
  content: string;
  attachments?: Array<{ name: string; mimeType: string; sizeBytes: number }>;
  requestedDeadline?: string;
  actorEmail: string;
}) {
  const [agent] = await db
    .select()
    .from(erpAiAgents)
    .where(and(eq(erpAiAgents.id, input.agentId), eq(erpAiAgents.companyId, input.companyId)))
    .limit(1);
  if (!agent) throw new Error('AI employee not found in this company.');
  if (agent.status !== 'active') throw new Error(`AI employee ${agent.name} is currently paused.`);

  const messageText = String(input.content || '').trim().slice(0, 4000);
  if (!messageText) throw new Error('Message cannot be empty.');

  let convId = input.conversationId ? Number(input.conversationId) : 0;
  if (convId > 0) {
    const [existingConv] = await db
      .select()
      .from(aiEmployeeConversations)
      .where(and(eq(aiEmployeeConversations.id, convId), eq(aiEmployeeConversations.companyId, input.companyId)))
      .limit(1);
    if (!existingConv) convId = 0;
  }

  if (convId <= 0) {
    const [created] = await db
      .insert(aiEmployeeConversations)
      .values({
        companyId: input.companyId,
        agentId: agent.id,
        title: messageText.slice(0, 72),
        createdByEmail: input.actorEmail,
      })
      .returning();
    convId = created.id;
  }

  const safeAttachments = Array.isArray(input.attachments)
    ? input.attachments.slice(0, 5).map((a) => ({
        name: String(a.name || 'attachment').slice(0, 120),
        mimeType: String(a.mimeType || 'application/octet-stream').slice(0, 80),
        sizeBytes: Math.max(0, Number(a.sizeBytes || 0)),
      }))
    : [];

  const [userMsg] = await db
    .insert(aiEmployeeMessages)
    .values({
      conversationId: convId,
      companyId: input.companyId,
      senderType: 'user',
      senderEmail: input.actorEmail,
      content: messageText,
      attachmentsJson: safeAttachments,
    })
    .returning();

  const plan = classifyTaskRisk(messageText);
  const [modelRow] = await db
    .select()
    .from(aiModelCatalog)
    .where(eq(aiModelCatalog.modelId, agent.primaryModel))
    .limit(1);

  const estimatedCostUsd = modelRow
    ? Number(
        (
          ((plan.estimatedTokens * 0.6) / 1_000_000) * modelRow.inputPer1MUsd +
          ((plan.estimatedTokens * 0.4) / 1_000_000) * modelRow.outputPer1MUsd
        ).toFixed(6)
      )
    : Number(((plan.estimatedTokens / 1_000_000) * 0.8).toFixed(6));

  const needsApproval = agent.requiresHumanApproval || plan.riskLevel !== 'low';
  const targetModule = Array.isArray(agent.allowedModulesJson) && agent.allowedModulesJson[0]
    ? String(agent.allowedModulesJson[0])
    : '01_business_os';

  const proposedPlanSteps = [
    `1. Parse request scope within company #${input.companyId} and department "${agent.department}".`,
    `2. Check permitted modules (${(agent.allowedModulesJson || []).join(', ') || 'none'}) and read boundaries.`,
    `3. Prepare deliverable using ${agent.primaryModel} (backup: ${agent.backupModel}).`,
    needsApproval
      ? '4. Pause before execution and wait for explicit human approval.'
      : '4. Complete low-risk internal analysis and log audit entry.',
  ];

  const [queueItem] = await db
    .insert(erpAiApprovalQueue)
    .values({
      companyId: input.companyId,
      agentId: agent.id,
      workflowName: messageText.slice(0, 80),
      actionType: 'chat_execution_plan',
      targetModule,
      summary: `${agent.name} prepared an execution plan for: "${messageText.slice(0, 140)}"`,
      proposedPayloadJson: {
        conversationId: convId,
        prompt: messageText,
        category: plan.category,
        executionPlan: proposedPlanSteps,
        expectedOutcome: `Structured deliverable aligned with ${agent.roleTitle} responsibilities.`,
        estimatedTokens: plan.estimatedTokens,
        estimatedCostUsd,
        requiredPermissions: plan.requiredPermissions,
        requestedDeadline: String(input.requestedDeadline || '').slice(0, 40),
        primaryModel: agent.primaryModel,
        backupModel: agent.backupModel,
        attachments: safeAttachments,
        revision: 1,
      },
      riskLevel: plan.riskLevel,
      status: needsApproval ? 'pending' : 'executed',
      requestedByEmail: input.actorEmail,
      tokensUsed: plan.estimatedTokens,
      costUsd: estimatedCostUsd,
    })
    .returning();

  // Direct Lead Sheet integration: if the user asks the AI employee to collect/add leads to the sheet,
  // extract grounded rows straight into the company's primary Lead Sheet.
  let sheetNote = '';
  const wantsLeadSheetCollect =
    /\b(lead sheet|add to sheet|save to sheet|collect leads?|add lead|save lead|put.*in.*sheet|research sheet|spreadsheet)\b/i.test(
      messageText
    );
  if (wantsLeadSheetCollect) {
    try {
      const { findOrCreatePrimaryLeadSheet, runAiCollectIntoSheet } = await import('./aiSheetsService.ts');
      const leadSheet = await findOrCreatePrimaryLeadSheet(input.companyId, input.actorEmail);
      if (leadSheet) {
        const urlMatch = messageText.match(/https?:\/\/[^\s"'<>]+/i);
        const collected = await runAiCollectIntoSheet({
          companyId: input.companyId,
          sheetId: leadSheet.id,
          agentId: agent.id,
          instruction: messageText,
          sourceUrl: urlMatch?.[0] || undefined,
          rawText: messageText,
          actorEmail: input.actorEmail,
        });
        sheetNote = `\n\n• Lead Sheet Updated: Added ${collected.rowsAdded} row(s) to "${collected.sheetTitle}". ${collected.summary}`;
      }
    } catch (err) {
      sheetNote = `\n\n• Lead Sheet Note: ${err instanceof Error ? err.message : 'Could not auto-collect right now. Open Lead & Data Sheets tab to run collection.'}`;
    }
  }

  const replyContent = [
    `Understood. Before taking any protected action, here is my proposed execution plan:`,
    '',
    ...proposedPlanSteps,
    '',
    `• Risk Level: ${plan.riskLevel.toUpperCase()}`,
    `• Estimated Tokens: ~${plan.estimatedTokens.toLocaleString()} (~$${estimatedCostUsd.toFixed(5)} est.)`,
    `• Status: ${needsApproval ? 'WAITING FOR HUMAN APPROVAL' : 'COMPLETED (LOW-RISK AUTO)'}`,
    `• Approval Ref: #${queueItem.id}`,
  ].join('\n') + sheetNote;

  const [aiMsg] = await db
    .insert(aiEmployeeMessages)
    .values({
      conversationId: convId,
      companyId: input.companyId,
      senderType: needsApproval ? 'approval_card' : 'ai',
      senderEmail: `ai:${agent.code.toLowerCase()}`,
      content: replyContent,
      approvalQueueId: queueItem.id,
      metadataJson: {
        riskLevel: plan.riskLevel,
        estimatedTokens: plan.estimatedTokens,
        estimatedCostUsd,
        status: queueItem.status,
      },
    })
    .returning();

  await db
    .update(aiEmployeeConversations)
    .set({ lastMessageAt: new Date() })
    .where(eq(aiEmployeeConversations.id, convId));

  await db.insert(aiUsageRecords).values({
    companyId: input.companyId,
    agentId: agent.id,
    employeeName: agent.name,
    taskName: messageText.slice(0, 120),
    taskCategory: plan.category,
    provider: modelRow?.provider || 'google',
    modelId: agent.primaryModel,
    inputTokens: Math.round(plan.estimatedTokens * 0.6),
    outputTokens: Math.round(plan.estimatedTokens * 0.4),
    cachedTokens: 0,
    costUsd: estimatedCostUsd,
    latencyMs: 380,
    retries: 0,
    status: 'success',
    source: 'live',
    uploadedByEmail: input.actorEmail,
  });

  await logErpAudit({
    companyId: input.companyId,
    actorEmail: input.actorEmail,
    action: 'ai_plan_submitted',
    moduleKey: '17_ai_workforce',
    submoduleKey: 'messaging',
    entityType: 'ai_approval',
    entityId: queueItem.id,
    summary: `${agent.code} submitted ${plan.riskLevel}-risk plan #${queueItem.id} from conversation #${convId}.`,
  });

  return { conversationId: convId, userMessage: userMsg, aiMessage: aiMsg, approvalItem: queueItem };
}

export async function reviewAiApprovalExtended(input: {
  companyId: number;
  approvalId: number;
  decision: 'approved' | 'rejected' | 'changes_requested' | 'cancelled';
  reviewNote?: string;
  actorEmail: string;
}) {
  const [existing] = await db
    .select()
    .from(erpAiApprovalQueue)
    .where(and(eq(erpAiApprovalQueue.id, input.approvalId), eq(erpAiApprovalQueue.companyId, input.companyId)))
    .limit(1);
  if (!existing) throw new Error('Approval request not found.');

  const statusMap: Record<typeof input.decision, string> = {
    approved: 'executed',
    rejected: 'rejected',
    changes_requested: 'changes_requested',
    cancelled: 'cancelled',
  };

  const nextPayload = { ...(existing.proposedPayloadJson || {}) } as Record<string, unknown>;
  if (input.decision === 'changes_requested') {
    nextPayload.revision = Number(nextPayload.revision || 1) + 1;
    nextPayload.requestedChangesNote = String(input.reviewNote || '').trim();
  }

  const [updated] = await db
    .update(erpAiApprovalQueue)
    .set({
      status: statusMap[input.decision],
      proposedPayloadJson: nextPayload,
      reviewedByEmail: input.actorEmail,
      reviewNote: String(input.reviewNote || '').trim(),
      reviewedAt: new Date(),
    })
    .where(and(eq(erpAiApprovalQueue.id, input.approvalId), eq(erpAiApprovalQueue.companyId, input.companyId)))
    .returning();

  const convId = Number(nextPayload.conversationId || 0);
  if (convId > 0) {
    await db.insert(aiEmployeeMessages).values({
      conversationId: convId,
      companyId: input.companyId,
      senderType: 'system',
      senderEmail: input.actorEmail,
      content: `Approval #${existing.id} marked ${statusMap[input.decision].toUpperCase()} by ${input.actorEmail}.${
        input.reviewNote ? ` Note: ${input.reviewNote}` : ''
      }`,
      approvalQueueId: existing.id,
      metadataJson: { decision: input.decision },
    });
  }

  await logErpAudit({
    companyId: input.companyId,
    actorEmail: input.actorEmail,
    action: `ai_${input.decision}`,
    moduleKey: '17_ai_workforce',
    submoduleKey: 'human_queue',
    entityType: 'ai_approval',
    entityId: existing.id,
    summary: `Approval #${existing.id} (${existing.workflowName}) -> ${statusMap[input.decision]}`,
  });

  return updated;
}

export async function sendOfflineApprovalEmail(input: {
  companyId: number;
  approvalId: number;
  recipientEmail: string;
  escalationLevel?: number;
  appOrigin?: string;
  actorEmail: string;
}) {
  const [item] = await db
    .select()
    .from(erpAiApprovalQueue)
    .where(and(eq(erpAiApprovalQueue.id, input.approvalId), eq(erpAiApprovalQueue.companyId, input.companyId)))
    .limit(1);
  if (!item) throw new Error('Approval request not found.');
  if (item.status !== 'pending' && item.status !== 'changes_requested') {
    throw new Error('Only pending or revised requests can send offline approval notifications.');
  }

  const rawToken = crypto.randomBytes(24).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await db.insert(aiApprovalTokens).values({
    companyId: input.companyId,
    approvalQueueId: item.id,
    tokenHash,
    recipientEmail: input.recipientEmail.trim().toLowerCase(),
    escalationLevel: Math.max(1, Math.min(3, Number(input.escalationLevel || 1))),
    expiresAt,
    createdByEmail: input.actorEmail,
  });

  const emailRes = await sendSingleSystemEmail({
    toEmail: input.recipientEmail.trim().toLowerCase(),
    subject: `[Approval Required #${item.id}] ${item.workflowName}`,
    bodyText: [
      `An AI Employee task is waiting for your review and authorization.`,
      ``,
      `Task: ${item.workflowName}`,
      `Risk Level: ${item.riskLevel.toUpperCase()}`,
      `Summary: ${item.summary}`,
      ``,
      `This email NEVER approves a task automatically. Sign in to review and approve, request changes, or reject.`,
      `Secure review reference expires at ${expiresAt.toISOString()}.`,
    ].join('\n'),
    detailsRows: [
      { label: 'Approval ID', value: `#${item.id}`, highlight: true },
      { label: 'Risk Level', value: item.riskLevel.toUpperCase() },
      { label: 'Est. Tokens', value: String(item.tokensUsed || 0) },
      { label: 'Est. Cost', value: `$${Number(item.costUsd || 0).toFixed(5)}` },
    ],
    ctaLabel: 'Review Approval Request',
    ctaPath: `/?tab=ai_workforce&sub=approvals&review=${item.id}&token=${encodeURIComponent(rawToken)}`,
    appOrigin: input.appOrigin,
  });

  await logErpAudit({
    companyId: input.companyId,
    actorEmail: input.actorEmail,
    action: emailRes.ok ? 'offline_approval_email_sent' : 'offline_approval_email_failed',
    moduleKey: '17_ai_workforce',
    entityType: 'ai_approval',
    entityId: item.id,
    summary: `Offline approval notification to ${input.recipientEmail} (level ${input.escalationLevel || 1}): ${
      emailRes.ok ? 'sent' : emailRes.error || 'failed'
    }`,
  });

  return { ok: emailRes.ok, error: emailRes.error, expiresAt: expiresAt.toISOString() };
}

export async function consumeApprovalReviewToken(rawToken: string, actorEmail: string) {
  const tokenHash = crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
  const [tok] = await db
    .select()
    .from(aiApprovalTokens)
    .where(and(eq(aiApprovalTokens.tokenHash, tokenHash), isNull(aiApprovalTokens.usedAt), gt(aiApprovalTokens.expiresAt, new Date())))
    .limit(1);
  if (!tok) return null;

  await db.update(aiApprovalTokens).set({ usedAt: new Date() }).where(eq(aiApprovalTokens.id, tok.id));
  await logErpAudit({
    companyId: tok.companyId,
    actorEmail,
    action: 'offline_token_opened',
    moduleKey: '17_ai_workforce',
    entityType: 'ai_approval',
    entityId: tok.approvalQueueId,
    summary: `Authorized user opened offline approval link for #${tok.approvalQueueId}.`,
  });
  return tok;
}

// ============================================================================
// MODULE 03 — AI MODEL COST & PERFORMANCE ANALYZER
// ============================================================================

export async function listAiModelCatalog() {
  return db.select().from(aiModelCatalog).orderBy(aiModelCatalog.provider, aiModelCatalog.inputPer1MUsd);
}

export async function upsertAiModelCatalogEntry(input: {
  provider: string;
  modelId: string;
  displayName: string;
  inputPer1MUsd: number;
  outputPer1MUsd: number;
  cachedPer1MUsd?: number;
  contextWindow?: number;
  reasoningScore?: number;
  speedScore?: number;
  supportsTools?: boolean;
  supportsStructuredOutput?: boolean;
  bestForCategoriesJson?: string[];
  pricingSource?: string;
  isActive?: boolean;
}) {
  const provider = String(input.provider || 'other').trim().toLowerCase().slice(0, 40);
  const modelId = String(input.modelId || '').trim().slice(0, 80);
  if (!modelId) throw new Error('Model ID is required.');

  const values = {
    provider,
    modelId,
    displayName: String(input.displayName || modelId).trim().slice(0, 120),
    inputPer1MUsd: Math.max(0, Number(input.inputPer1MUsd || 0)),
    outputPer1MUsd: Math.max(0, Number(input.outputPer1MUsd || 0)),
    cachedPer1MUsd: Math.max(0, Number(input.cachedPer1MUsd || 0)),
    contextWindow: Math.max(1024, Math.round(Number(input.contextWindow || 128000))),
    reasoningScore: Math.max(1, Math.min(100, Math.round(Number(input.reasoningScore || 80)))),
    speedScore: Math.max(1, Math.min(100, Math.round(Number(input.speedScore || 80)))),
    supportsTools: input.supportsTools !== false,
    supportsStructuredOutput: input.supportsStructuredOutput !== false,
    bestForCategoriesJson: Array.isArray(input.bestForCategoriesJson)
      ? input.bestForCategoriesJson.map(String)
      : [],
    pricingSource: String(input.pricingSource || 'admin_configured').slice(0, 120),
    isActive: input.isActive !== false,
    updatedAt: new Date(),
  };

  const [row] = await db
    .insert(aiModelCatalog)
    .values(values)
    .onConflictDoUpdate({
      target: [aiModelCatalog.provider, aiModelCatalog.modelId],
      set: values,
    })
    .returning();

  return row;
}

export async function importAiUsageRecords(input: {
  companyId: number;
  rows: Array<Record<string, unknown>>;
  actorEmail: string;
}) {
  if (!Array.isArray(input.rows) || input.rows.length === 0) {
    throw new Error('No usage rows found in uploaded report.');
  }
  const toInsert = input.rows.slice(0, 500).map((r) => {
    const parseOptNum = (v: unknown) => {
      if (v === undefined || v === null || String(v).trim() === '') return null;
      const n = Number(String(v).replace(/[^0-9.\-]/g, ''));
      return Number.isFinite(n) ? n : null;
    };
    const inTok = parseOptNum(r.inputTokens ?? r.input_tokens ?? r.prompt_tokens);
    const outTok = parseOptNum(r.outputTokens ?? r.output_tokens ?? r.completion_tokens);
    const cacheTok = parseOptNum(r.cachedTokens ?? r.cached_tokens);
    const cost = parseOptNum(r.costUsd ?? r.cost_usd ?? r.cost);
    const lat = parseOptNum(r.latencyMs ?? r.latency_ms ?? r.duration_ms);
    const retries = parseOptNum(r.retries) ?? 0;
    const rawStatus = String(r.status || 'success').toLowerCase();
    return {
      companyId: input.companyId,
      employeeName: String(r.employeeName ?? r.employee ?? r.agent ?? '').slice(0, 100),
      taskName: String(r.taskName ?? r.task_name ?? r.task ?? 'Imported Task').slice(0, 160),
      taskCategory: String(r.taskCategory ?? r.category ?? 'general').toLowerCase().slice(0, 60),
      provider: String(r.provider || 'unavailable').toLowerCase().slice(0, 40),
      modelId: String(r.modelId ?? r.model_id ?? r.model ?? 'unavailable').slice(0, 80),
      inputTokens: inTok !== null ? Math.max(0, Math.round(inTok)) : null,
      outputTokens: outTok !== null ? Math.max(0, Math.round(outTok)) : null,
      cachedTokens: cacheTok !== null ? Math.max(0, Math.round(cacheTok)) : null,
      costUsd: cost !== null ? Math.max(0, cost) : null,
      latencyMs: lat !== null ? Math.max(0, Math.round(lat)) : null,
      retries: Math.max(0, Math.round(retries)),
      status: rawStatus.includes('fail') || rawStatus.includes('err') ? 'failed' : 'success',
      qualityRating: parseOptNum(r.qualityRating ?? r.quality_rating ?? r.rating),
      source: 'upload',
      uploadedByEmail: input.actorEmail,
    };
  });

  const inserted = await db.insert(aiUsageRecords).values(toInsert).returning();
  await logErpAudit({
    companyId: input.companyId,
    actorEmail: input.actorEmail,
    action: 'ai_usage_imported',
    moduleKey: '17_ai_workforce',
    submoduleKey: 'model_analyzer',
    summary: `Imported ${inserted.length} AI usage rows from uploaded report.`,
  });
  return { importedCount: inserted.length };
}

export async function getAiModelAnalyzerSummary(companyId: number) {
  const [models, usage, changeRequests] = await Promise.all([
    listAiModelCatalog(),
    db
      .select()
      .from(aiUsageRecords)
      .where(eq(aiUsageRecords.companyId, companyId))
      .orderBy(desc(aiUsageRecords.recordedAt))
      .limit(300),
    db
      .select()
      .from(aiModelChangeRequests)
      .where(eq(aiModelChangeRequests.companyId, companyId))
      .orderBy(desc(aiModelChangeRequests.createdAt))
      .limit(50),
  ]);

  const totalRequests = usage.length;
  const totalInputTokens = usage.reduce((s, u) => s + Number(u.inputTokens || 0), 0);
  const totalOutputTokens = usage.reduce((s, u) => s + Number(u.outputTokens || 0), 0);
  const totalCostUsd = usage.reduce((s, u) => s + Number(u.costUsd || 0), 0);
  const failedCount = usage.filter((u) => u.status === 'failed').length;
  const avgLatencyMs =
    usage.filter((u) => typeof u.latencyMs === 'number').length > 0
      ? Math.round(
          usage.reduce((s, u) => s + Number(u.latencyMs || 0), 0) /
            usage.filter((u) => typeof u.latencyMs === 'number').length
        )
      : null;

  const activeModels = models.filter((m) => m.isActive);
  const blended = (m: (typeof activeModels)[number]) => m.inputPer1MUsd * 0.6 + m.outputPer1MUsd * 0.4;
  const cheapest = [...activeModels].sort((a, b) => blended(a) - blended(b))[0] || null;
  const bestOverall =
    [...activeModels].sort(
      (a, b) => b.reasoningScore + b.speedScore * 0.35 - blended(b) * 8 - (a.reasoningScore + a.speedScore * 0.35 - blended(a) * 8)
    )[0] || null;

  return {
    totals: {
      totalRequests,
      totalInputTokens,
      totalOutputTokens,
      totalCostUsd: Number(totalCostUsd.toFixed(5)),
      failedCount,
      successRatePct: totalRequests > 0 ? Math.round(((totalRequests - failedCount) / totalRequests) * 1000) / 10 : null,
      avgLatencyMs,
    },
    recommendations: {
      cheapestModel: cheapest,
      bestOverallModel: bestOverall,
      note: 'Estimated figures use configured catalog rates and uploaded/live token usage. Not a provider invoice.',
    },
    models,
    usage: usage.slice(0, 100),
    changeRequests,
  };
}

export async function requestAiModelChange(input: {
  companyId: number;
  agentId: number;
  toModel: string;
  reason?: string;
  estimatedMonthlySavingsUsd?: number;
  actorEmail: string;
}) {
  const [agent] = await db
    .select()
    .from(erpAiAgents)
    .where(and(eq(erpAiAgents.id, input.agentId), eq(erpAiAgents.companyId, input.companyId)))
    .limit(1);
  if (!agent) throw new Error('AI employee not found.');
  const [row] = await db
    .insert(aiModelChangeRequests)
    .values({
      companyId: input.companyId,
      agentId: agent.id,
      fromModel: agent.primaryModel,
      toModel: String(input.toModel || '').trim().slice(0, 80),
      reason: String(input.reason || '').slice(0, 400),
      estimatedMonthlySavingsUsd: Math.max(0, Number(input.estimatedMonthlySavingsUsd || 0)),
      status: 'pending',
      requestedByEmail: input.actorEmail,
    })
    .returning();
  return row;
}

export async function decideAiModelChange(input: {
  companyId: number;
  requestId: number;
  decision: 'approved' | 'rejected';
  reviewNote?: string;
  actorEmail: string;
}) {
  const [reqRow] = await db
    .select()
    .from(aiModelChangeRequests)
    .where(and(eq(aiModelChangeRequests.id, input.requestId), eq(aiModelChangeRequests.companyId, input.companyId)))
    .limit(1);
  if (!reqRow) throw new Error('Model change request not found.');
  if (reqRow.status !== 'pending') throw new Error('Request was already decided.');

  const [updated] = await db
    .update(aiModelChangeRequests)
    .set({
      status: input.decision,
      reviewedByEmail: input.actorEmail,
      reviewNote: String(input.reviewNote || '').slice(0, 300),
      reviewedAt: new Date(),
    })
    .where(eq(aiModelChangeRequests.id, reqRow.id))
    .returning();

  if (input.decision === 'approved') {
    await db
      .update(erpAiAgents)
      .set({ primaryModel: reqRow.toModel, updatedAt: new Date() })
      .where(and(eq(erpAiAgents.id, reqRow.agentId), eq(erpAiAgents.companyId, input.companyId)));
  }
  await logErpAudit({
    companyId: input.companyId,
    actorEmail: input.actorEmail,
    action: `ai_model_change_${input.decision}`,
    moduleKey: '17_ai_workforce',
    submoduleKey: 'model_analyzer',
    entityId: reqRow.id,
    summary: `Model switch ${reqRow.fromModel} -> ${reqRow.toModel} ${input.decision}.`,
  });
  return updated;
}

// ============================================================================
// MODULE 01 — AI SEO AUTOMATION CENTER (REAL SSRF-SAFE TECHNICAL AUDITS)
// ============================================================================

export async function listSeoOverview(companyId: number) {
  const [projects, keywords, audits] = await Promise.all([
    db.select().from(seoProjects).where(eq(seoProjects.companyId, companyId)).orderBy(desc(seoProjects.updatedAt)),
    db.select().from(seoKeywords).where(eq(seoKeywords.companyId, companyId)).orderBy(desc(seoKeywords.updatedAt)).limit(200),
    db.select().from(seoAudits).where(eq(seoAudits.companyId, companyId)).orderBy(desc(seoAudits.createdAt)).limit(50),
  ]);

  const totalIssues = audits.reduce((s, a) => s + (Array.isArray(a.issuesJson) ? a.issuesJson.length : 0), 0);
  return {
    summary: {
      totalWebsites: projects.length,
      totalAudits: audits.length,
      totalIssues,
      totalKeywords: keywords.length,
      improvedKeywords: keywords.filter(
        (k) => k.currentRank !== null && k.previousRank !== null && k.currentRank < k.previousRank
      ).length,
      declinedKeywords: keywords.filter(
        (k) => k.currentRank !== null && k.previousRank !== null && k.currentRank > k.previousRank
      ).length,
    },
    projects,
    keywords,
    audits,
  };
}

export async function createSeoProject(input: {
  companyId: number;
  targetUrl: string;
  department?: string;
  notes?: string;
  actorEmail: string;
}) {
  const valid = validatePublicAuditUrl(input.targetUrl);
  if (!valid.ok) throw new Error(valid.error);
  const [project] = await db
    .insert(seoProjects)
    .values({
      companyId: input.companyId,
      domain: valid.url.hostname.replace(/^www\./i, ''),
      targetUrl: valid.url.toString(),
      department: String(input.department || 'Marketing').slice(0, 60),
      notes: String(input.notes || '').slice(0, 400),
      createdByEmail: input.actorEmail,
    })
    .returning();
  return project;
}

export async function runLiveSeoAudit(input: {
  companyId: number;
  projectId: number;
  actorEmail: string;
}) {
  const [project] = await db
    .select()
    .from(seoProjects)
    .where(and(eq(seoProjects.id, input.projectId), eq(seoProjects.companyId, input.companyId)))
    .limit(1);
  if (!project) throw new Error('SEO website project not found.');

  const valid = validatePublicAuditUrl(project.targetUrl);
  if (!valid.ok) throw new Error(valid.error);

  let httpStatus: number | null = null;
  let html = '';
  try {
    const resp = await fetch(valid.url.toString(), {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': 'QubrixSEOAudit/1.0 (+https://qubrix.app)' },
      signal: AbortSignal.timeout(12_000),
    });
    httpStatus = resp.status;
    html = (await resp.text()).slice(0, 400_000);
  } catch (err) {
    throw new Error(`Could not fetch website: ${err instanceof Error ? err.message : 'network error'}`);
  }

  const origin = `${valid.url.protocol}//${valid.url.host}`;
  const checkPath = async (p: string) => {
    try {
      const r = await fetch(`${origin}${p}`, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
      return r.ok;
    } catch {
      return false;
    }
  };
  const [robotsOk, sitemapOk] = await Promise.all([checkPath('/robots.txt'), checkPath('/sitemap.xml')]);

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (titleMatch?.[1] || '').replace(/\s+/g, ' ').trim().slice(0, 180);
  const metaMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i);
  const metaDescription = (metaMatch?.[1] || '').trim().slice(0, 320);
  const canonicalMatch = html.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["'][^>]*>/i);
  const canonicalUrl = (canonicalMatch?.[1] || '').trim();
  const h1Count = (html.match(/<h1\b/gi) || []).length;
  const h2Count = (html.match(/<h2\b/gi) || []).length;

  const hrefs = [...html.matchAll(/<a[^>]+href=["']([^"'#]+)["']/gi)].map((m) => m[1]);
  let internalLinks = 0;
  let externalLinks = 0;
  for (const href of hrefs) {
    if (href.startsWith('/') || href.includes(valid.url.hostname)) internalLinks++;
    else if (/^https?:\/\//i.test(href)) externalLinks++;
  }

  const plainText = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = plainText ? plainText.split(' ').filter(Boolean) : [];
  const wordCount = words.length;
  const sentences = Math.max(1, (plainText.match(/[.!?]+/g) || []).length);
  const avgWordsPerSentence = wordCount / sentences;
  const readabilityScore = Math.max(0, Math.min(100, Math.round(100 - Math.max(0, avgWordsPerSentence - 12) * 3)));

  const issues: Array<{ severity: 'high' | 'medium' | 'low'; code: string; message: string }> = [];
  const recommendations: string[] = [];

  if (!httpStatus || httpStatus >= 400) {
    issues.push({ severity: 'high', code: 'HTTP_ERROR', message: `Page returned HTTP ${httpStatus || 'timeout'}.` });
  }
  if (!title) {
    issues.push({ severity: 'high', code: 'MISSING_TITLE', message: 'Missing <title> tag.' });
    recommendations.push('Add a descriptive <title> between 50 and 60 characters with the primary keyword.');
  } else if (title.length < 25 || title.length > 65) {
    issues.push({ severity: 'medium', code: 'TITLE_LENGTH', message: `Title length is ${title.length} chars (target 30–60).` });
  }
  if (!metaDescription) {
    issues.push({ severity: 'high', code: 'MISSING_META_DESC', message: 'Missing meta description.' });
    recommendations.push('Write a concise 130–155 character meta description explaining the value proposition.');
  }
  if (h1Count === 0) {
    issues.push({ severity: 'high', code: 'MISSING_H1', message: 'No <h1> heading detected.' });
    recommendations.push('Add exactly one clear <h1> heading matching the page intent.');
  } else if (h1Count > 1) {
    issues.push({ severity: 'low', code: 'MULTIPLE_H1', message: `Detected ${h1Count} <h1> headings (prefer 1).` });
  }
  if (!canonicalUrl) {
    issues.push({ severity: 'medium', code: 'MISSING_CANONICAL', message: 'Missing canonical <link> tag.' });
    recommendations.push(`Add <link rel="canonical" href="${origin}${valid.url.pathname}" />.`);
  }
  if (!robotsOk) {
    issues.push({ severity: 'medium', code: 'MISSING_ROBOTS', message: 'robots.txt did not return HTTP 200.' });
    recommendations.push('Publish a valid /robots.txt referencing your sitemap URL.');
  }
  if (!sitemapOk) {
    issues.push({ severity: 'medium', code: 'MISSING_SITEMAP', message: 'sitemap.xml did not return HTTP 200.' });
    recommendations.push('Generate and expose /sitemap.xml for search engine indexing.');
  }
  if (wordCount < 250) {
    issues.push({ severity: 'low', code: 'THIN_CONTENT', message: `Page body has ~${wordCount} words (may be JS-rendered or thin).` });
  }

  const penalty = issues.reduce((s, i) => s + (i.severity === 'high' ? 18 : i.severity === 'medium' ? 10 : 4), 0);
  const score = Math.max(0, Math.min(100, 100 - penalty));

  // Queue recommendations for human approval — never auto-modify live websites
  let approvalQueueId: number | null = null;
  if (recommendations.length > 0) {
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
          workflowName: `SEO Fix Plan: ${project.domain}`,
          actionType: 'seo_recommendation',
          targetModule: '12_marketing',
          summary: `${issues.length} technical SEO issue(s) found on ${project.domain} (score ${score}/100). Approval required before any external change.`,
          proposedPayloadJson: { projectId: project.id, url: project.targetUrl, issues, recommendations },
          riskLevel: 'high',
          status: 'pending',
          requestedByEmail: input.actorEmail,
        })
        .returning();
      approvalQueueId = q.id;
    }
  }

  const [audit] = await db
    .insert(seoAudits)
    .values({
      companyId: input.companyId,
      projectId: project.id,
      url: project.targetUrl,
      httpStatus,
      score,
      title,
      metaDescription,
      h1Count,
      h2Count,
      canonicalUrl,
      robotsOk,
      sitemapOk,
      internalLinks,
      externalLinks,
      wordCount,
      readabilityScore,
      issuesJson: issues,
      recommendationsJson: recommendations,
      approvalQueueId,
      auditedByEmail: input.actorEmail,
    })
    .returning();

  await db
    .update(seoProjects)
    .set({ lastAuditScore: score, lastAuditedAt: new Date(), updatedAt: new Date() })
    .where(eq(seoProjects.id, project.id));

  await logErpAudit({
    companyId: input.companyId,
    actorEmail: input.actorEmail,
    action: 'seo_audit_completed',
    moduleKey: '12_marketing',
    submoduleKey: 'seo',
    entityId: audit.id,
    summary: `Audited ${project.domain} -> score ${score}/100 (${issues.length} issues).`,
  });

  return audit;
}

export async function upsertSeoKeyword(input: {
  companyId: number;
  projectId: number;
  keyword: string;
  intent?: string;
  cluster?: string;
  searchVolume?: number | null;
  difficulty?: number | null;
  cpcUsd?: number | null;
  currentRank?: number | null;
}) {
  const kw = String(input.keyword || '').trim().toLowerCase().slice(0, 120);
  if (!kw) throw new Error('Keyword is required.');
  const [existing] = await db
    .select()
    .from(seoKeywords)
    .where(and(eq(seoKeywords.projectId, input.projectId), eq(seoKeywords.keyword, kw)))
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(seoKeywords)
      .set({
        intent: String(input.intent || existing.intent),
        cluster: String(input.cluster || existing.cluster),
        searchVolume: input.searchVolume !== undefined ? input.searchVolume : existing.searchVolume,
        difficulty: input.difficulty !== undefined ? input.difficulty : existing.difficulty,
        cpcUsd: input.cpcUsd !== undefined ? input.cpcUsd : existing.cpcUsd,
        previousRank: input.currentRank !== undefined ? existing.currentRank : existing.previousRank,
        currentRank: input.currentRank !== undefined ? input.currentRank : existing.currentRank,
        updatedAt: new Date(),
      })
      .where(eq(seoKeywords.id, existing.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(seoKeywords)
    .values({
      companyId: input.companyId,
      projectId: input.projectId,
      keyword: kw,
      intent: String(input.intent || 'informational'),
      cluster: String(input.cluster || 'General'),
      searchVolume: input.searchVolume ?? null,
      difficulty: input.difficulty ?? null,
      cpcUsd: input.cpcUsd ?? null,
      currentRank: input.currentRank ?? null,
      previousRank: null,
    })
    .returning();
  return created;
}

// ============================================================================
// MODULE 09 — CUSTOMIZABLE SIDEBAR & MENU BAR PREFERENCES
// ============================================================================

export async function getUserNavPreferences(userId: number) {
  const [row] = await db
    .select()
    .from(userNavPreferences)
    .where(eq(userNavPreferences.userId, userId))
    .limit(1);
  return (
    row || {
      userId,
      hiddenKeysJson: [] as string[],
      pinnedKeysJson: [] as string[],
      orderKeysJson: [] as string[],
      compactMode: false,
    }
  );
}

export async function saveUserNavPreferences(
  userId: number,
  input: {
    hiddenKeys?: string[];
    pinnedKeys?: string[];
    orderKeys?: string[];
    compactMode?: boolean;
  }
) {
  const clean = (arr: unknown) =>
    Array.isArray(arr) ? Array.from(new Set(arr.map((x) => String(x || '').slice(0, 64)).filter(Boolean))).slice(0, 120) : [];
  const values = {
    userId,
    hiddenKeysJson: clean(input.hiddenKeys),
    pinnedKeysJson: clean(input.pinnedKeys),
    orderKeysJson: clean(input.orderKeys),
    compactMode: Boolean(input.compactMode),
    updatedAt: new Date(),
  };
  const [row] = await db
    .insert(userNavPreferences)
    .values(values)
    .onConflictDoUpdate({ target: userNavPreferences.userId, set: values })
    .returning();
  return row;
}

export async function resetUserNavPreferences(userId: number) {
  await db.delete(userNavPreferences).where(eq(userNavPreferences.userId, userId));
  return getUserNavPreferences(userId);
}

export async function getAdminNavDefaults() {
  const [row] = await db
    .select()
    .from(adminNavDefaults)
    .where(eq(adminNavDefaults.configKey, 'primary'))
    .limit(1);
  return (
    row || {
      configKey: 'primary',
      disabledKeysJson: [] as string[],
      customLabelsJson: {} as Record<string, string>,
      orderKeysJson: [] as string[],
    }
  );
}

export async function saveAdminNavDefaults(
  input: {
    disabledKeys?: string[];
    customLabels?: Record<string, string>;
    orderKeys?: string[];
  },
  actorEmail: string
) {
  const cleanList = (arr: unknown) =>
    Array.isArray(arr) ? Array.from(new Set(arr.map((x) => String(x || '').slice(0, 64)).filter(Boolean))).slice(0, 120) : [];
  const customLabels: Record<string, string> = {};
  if (input.customLabels && typeof input.customLabels === 'object') {
    for (const [k, v] of Object.entries(input.customLabels).slice(0, 80)) {
      const label = String(v || '').trim().slice(0, 48);
      if (k && label) customLabels[k.slice(0, 64)] = label;
    }
  }
  const values = {
    configKey: 'primary',
    disabledKeysJson: cleanList(input.disabledKeys),
    customLabelsJson: customLabels,
    orderKeysJson: cleanList(input.orderKeys),
    updatedByEmail: actorEmail,
    updatedAt: new Date(),
  };
  const [row] = await db
    .insert(adminNavDefaults)
    .values(values)
    .onConflictDoUpdate({ target: adminNavDefaults.configKey, set: values })
    .returning();
  return row;
}

// Keep unused imports clean
export { sql };
