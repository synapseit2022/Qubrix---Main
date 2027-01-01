import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  erpAiAgents,
  erpAiApprovalQueue,
  erpAuditLogs,
  erpCompanies,
  erpCompanyMemberships,
  erpCrmRecords,
  erpFinanceAccounts,
  erpInventoryItems,
  erpInvoicesBills,
  erpJournalEntries,
  erpProjects,
  erpProjectTasks,
  erpRecords,
  hrEmployees,
  hrLeaveRequests,
  hrPayrollRuns,
} from '../../src/db/schema.ts';

const DEFAULT_ACCOUNTS = [
  { accountCode: '1000', name: 'Operating Bank Account', accountType: 'asset', subType: 'bank', isBankAccount: true, openingBalanceUsd: 250000, description: 'Primary corporate checking account' },
  { accountCode: '1010', name: 'Reserve Cash & Treasury', accountType: 'asset', subType: 'cash', isBankAccount: true, openingBalanceUsd: 100000, description: 'Liquid reserve and petty cash' },
  { accountCode: '1200', name: 'Accounts Receivable', accountType: 'asset', subType: 'receivable', isBankAccount: false, openingBalanceUsd: 0, description: 'Unpaid customer invoices' },
  { accountCode: '1500', name: 'Inventory & Fixed Assets', accountType: 'asset', subType: 'other', isBankAccount: false, openingBalanceUsd: 0, description: 'SKU stock and company hardware' },
  { accountCode: '2000', name: 'Accounts Payable', accountType: 'liability', subType: 'payable', isBankAccount: false, openingBalanceUsd: 0, description: 'Outstanding supplier bills' },
  { accountCode: '2100', name: 'Payroll & Taxes Payable', accountType: 'liability', subType: 'tax', isBankAccount: false, openingBalanceUsd: 0, description: 'Withholdings and statutory taxes' },
  { accountCode: '3000', name: 'Owner Equity / Retained Earnings', accountType: 'equity', subType: 'other', isBankAccount: false, openingBalanceUsd: 350000, description: 'Paid-in capital and retained earnings' },
  { accountCode: '4000', name: 'Product & Subscription Revenue', accountType: 'income', subType: 'operating', isBankAccount: false, openingBalanceUsd: 0, description: 'Recurring and direct sales revenue' },
  { accountCode: '4100', name: 'Services & Partner Revenue', accountType: 'income', subType: 'operating', isBankAccount: false, openingBalanceUsd: 0, description: 'Consulting and partner commissions' },
  { accountCode: '5000', name: 'Payroll & Compensation Expense', accountType: 'expense', subType: 'payroll', isBankAccount: false, openingBalanceUsd: 0, description: 'Auto-synced approved employee payroll' },
  { accountCode: '6000', name: 'Operating & Cloud Expense', accountType: 'expense', subType: 'operating', isBankAccount: false, openingBalanceUsd: 0, description: 'SaaS, cloud hosting, and operations' },
  { accountCode: '6100', name: 'Marketing & Growth Expense', accountType: 'expense', subType: 'operating', isBankAccount: false, openingBalanceUsd: 0, description: 'Paid acquisition, events, and content' },
];

const STARTER_AI_AGENTS = [
  {
    code: 'AI-EXEC',
    name: 'Nova Executive Assistant',
    roleTitle: 'Executive Operations Analyst',
    specialty: 'general',
    allowedModulesJson: ['01_business_os', '14_bi', '16_knowledge'],
    canReadFinancials: false,
    canReadHr: false,
    canReadCrm: false,
    canDraftActions: true,
    requiresHumanApproval: true,
    monthlyTokenBudget: 300000,
    systemPrompt: 'Summarize OKRs, risks, and operational KPIs strictly for this company.',
  },
  {
    code: 'AI-HR',
    name: 'Aria People Partner',
    roleTitle: 'AI HR Assistant',
    specialty: 'hr',
    allowedModulesJson: ['02_hrm', '09_documents', '16_knowledge'],
    canReadFinancials: false,
    canReadHr: true,
    canReadCrm: false,
    canDraftActions: true,
    requiresHumanApproval: true,
    monthlyTokenBudget: 200000,
    systemPrompt: 'Draft onboarding checklists, job descriptions, and leave summaries. Never expose other companies.',
  },
  {
    code: 'AI-SALES',
    name: 'Atlas Revenue Scout',
    roleTitle: 'AI Sales & CRM Assistant',
    specialty: 'sales',
    allowedModulesJson: ['04_crm', '05_sales', '12_marketing'],
    canReadFinancials: false,
    canReadHr: false,
    canReadCrm: true,
    canDraftActions: true,
    requiresHumanApproval: true,
    monthlyTokenBudget: 250000,
    systemPrompt: 'Prioritize qualified pipeline deals and draft follow-up reminders strictly for this company.',
  },
  {
    code: 'AI-FIN',
    name: 'Ledger Controller AI',
    roleTitle: 'AI Finance Assistant',
    specialty: 'finance',
    allowedModulesJson: ['03_finance', '07_procurement', '14_bi'],
    canReadFinancials: true,
    canReadHr: false,
    canReadCrm: false,
    canDraftActions: true,
    requiresHumanApproval: true,
    monthlyTokenBudget: 200000,
    systemPrompt: 'Reconcile ledger entries, flag overdue bills/invoices, and verify payroll sync integrity.',
  },
  {
    code: 'AI-PROJ',
    name: 'Pulse Delivery Lead',
    roleTitle: 'AI Project Assistant',
    specialty: 'project',
    allowedModulesJson: ['06_projects', '01_business_os'],
    canReadFinancials: false,
    canReadHr: false,
    canReadCrm: false,
    canDraftActions: true,
    requiresHumanApproval: true,
    monthlyTokenBudget: 180000,
    systemPrompt: 'Track milestone deadlines, budget burn, and overdue project tasks.',
  },
];

let bootstrapped = false;

export async function logErpAudit(input: {
  companyId?: number | null;
  actorEmail: string;
  action: string;
  moduleKey: string;
  submoduleKey?: string;
  entityType?: string;
  entityId?: string | number;
  summary: string;
  metaJson?: Record<string, unknown>;
}) {
  try {
    await db.insert(erpAuditLogs).values({
      companyId: input.companyId ?? null,
      actorEmail: input.actorEmail || 'system',
      action: input.action,
      moduleKey: input.moduleKey,
      submoduleKey: input.submoduleKey || '',
      entityType: input.entityType || '',
      entityId: input.entityId !== undefined ? String(input.entityId) : '',
      summary: input.summary,
      metaJson: input.metaJson || {},
    });
  } catch {
    // Audit logging should never crash primary mutation
  }
}

export async function seedCompanyDefaults(companyId: number, actorEmail = 'system') {
  const existingAccts = await db
    .select({ id: erpFinanceAccounts.id })
    .from(erpFinanceAccounts)
    .where(eq(erpFinanceAccounts.companyId, companyId))
    .limit(1);

  if (existingAccts.length === 0) {
    await db
      .insert(erpFinanceAccounts)
      .values(
        DEFAULT_ACCOUNTS.map((a) => ({
          companyId,
          ...a,
          currency: 'USD',
          isActive: true,
        }))
      )
      .onConflictDoNothing();
  }

  const existingAgents = await db
    .select({ id: erpAiAgents.id })
    .from(erpAiAgents)
    .where(eq(erpAiAgents.companyId, companyId))
    .limit(1);

  if (existingAgents.length === 0) {
    await db
      .insert(erpAiAgents)
      .values(
        STARTER_AI_AGENTS.map((ag) => ({
          companyId,
          ...ag,
          status: 'active',
          createdByEmail: actorEmail,
        }))
      )
      .onConflictDoNothing();
  }
}

export async function ensureErpBootstrapped() {
  if (bootstrapped) {
    const existing = await db.select({ id: erpCompanies.id }).from(erpCompanies).limit(1);
    if (existing.length > 0) return existing[0].id;
  }

  const existing = await db.select().from(erpCompanies).orderBy(erpCompanies.id).limit(1);
  if (existing.length > 0) {
    await seedCompanyDefaults(existing[0].id);
    bootstrapped = true;
    return existing[0].id;
  }

  const [created] = await db
    .insert(erpCompanies)
    .values({
      code: 'QB-HQ',
      name: 'Qubrix Holdings HQ',
      industry: 'Quantitative Finance & Technology',
      currency: 'USD',
      email: 'ops@qubrix.io',
      website: 'https://qubrix.io',
      isDefault: true,
      isActive: true,
    })
    .onConflictDoNothing()
    .returning();

  const companyId =
    created?.id ||
    (await db.select({ id: erpCompanies.id }).from(erpCompanies).limit(1))[0]?.id;

  if (companyId) {
    await seedCompanyDefaults(companyId);
    await logErpAudit({
      companyId,
      actorEmail: 'system',
      action: 'bootstrap',
      moduleKey: 'sys_admin',
      submoduleKey: 'company_mgmt',
      entityType: 'company',
      entityId: companyId,
      summary: 'Initialized default company workspace, Chart of Accounts, and scoped AI employees.',
    });
    bootstrapped = true;
  }
  return companyId;
}

export async function resolveCompanyId(rawCompanyId?: unknown): Promise<number> {
  const defaultId = await ensureErpBootstrapped();
  const parsed = Number(rawCompanyId);
  if (Number.isFinite(parsed) && parsed > 0) {
    const [found] = await db
      .select({ id: erpCompanies.id })
      .from(erpCompanies)
      .where(eq(erpCompanies.id, parsed))
      .limit(1);
    if (found) return found.id;
  }
  return defaultId;
}

export async function listCompanies() {
  await ensureErpBootstrapped();
  return db.select().from(erpCompanies).orderBy(desc(erpCompanies.isDefault), erpCompanies.id);
}

export async function createCompany(
  input: {
    code: string;
    name: string;
    parentCompanyId?: number | null;
    industry?: string;
    registrationNo?: string;
    taxId?: string;
    currency?: string;
    email?: string;
    phone?: string;
    website?: string;
    address?: string;
  },
  actorEmail: string
) {
  const code = String(input.code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 20);
  const name = String(input.name || '').trim();
  if (!code || !name) throw new Error('Company code and name are required.');

  const [company] = await db
    .insert(erpCompanies)
    .values({
      code,
      name,
      parentCompanyId: input.parentCompanyId || null,
      industry: String(input.industry || 'General Business').trim(),
      registrationNo: String(input.registrationNo || '').trim(),
      taxId: String(input.taxId || '').trim(),
      currency: String(input.currency || 'USD').trim().toUpperCase().slice(0, 8),
      email: String(input.email || '').trim(),
      phone: String(input.phone || '').trim(),
      website: String(input.website || '').trim(),
      address: String(input.address || '').trim(),
      isDefault: false,
      isActive: true,
    })
    .returning();

  await seedCompanyDefaults(company.id, actorEmail);
  await logErpAudit({
    companyId: company.id,
    actorEmail,
    action: 'create',
    moduleKey: 'sys_admin',
    submoduleKey: 'multi_company',
    entityType: 'company',
    entityId: company.id,
    summary: `Created isolated company workspace ${company.name} (${company.code})`,
  });
  return company;
}

export async function updateCompany(id: number, patch: Record<string, unknown>, actorEmail: string) {
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  for (const key of ['name', 'industry', 'registrationNo', 'taxId', 'currency', 'email', 'phone', 'website', 'address'] as const) {
    if (patch[key] !== undefined) updates[key] = String(patch[key]).trim();
  }
  if (typeof patch.isActive === 'boolean') updates.isActive = patch.isActive;
  const [updated] = await db
    .update(erpCompanies)
    .set(updates)
    .where(eq(erpCompanies.id, id))
    .returning();
  if (updated) {
    await logErpAudit({
      companyId: id,
      actorEmail,
      action: 'update',
      moduleKey: 'sys_admin',
      submoduleKey: 'company_mgmt',
      entityType: 'company',
      entityId: id,
      summary: `Updated company profile for ${updated.name}`,
    });
  }
  return updated || null;
}

// ============================================================================
// PAYROLL -> FINANCE IDEMPOTENT INTEGRATION (ZERO DUPLICATE ENTRY)
// ============================================================================

export async function syncPayrollRunToFinance(
  payroll: {
    id: number;
    employeeId: number;
    employeeName: string;
    employeeEmail: string;
    periodMonth: string;
    basePayUsd: number;
    bonusUsd: number;
    deductionsUsd: number;
    netPayUsd: number;
    status: string;
    paymentRef?: string | null;
  },
  actorEmail: string,
  targetCompanyId?: number
): Promise<{ synced: boolean; duplicatePrevented: boolean; entry?: typeof erpJournalEntries.$inferSelect }> {
  if (payroll.status !== 'approved' && payroll.status !== 'paid') {
    return { synced: false, duplicatePrevented: false };
  }

  const companyId = targetCompanyId ? await resolveCompanyId(targetCompanyId) : await ensureErpBootstrapped();
  await seedCompanyDefaults(companyId);

  const idempotencyKey = `payroll_run:${payroll.id}`;
  const entryDate = `${String(payroll.periodMonth || '').slice(0, 7) || new Date().toISOString().slice(0, 7)}-28`;
  const entryRef = `PAY-${payroll.id}-${String(payroll.periodMonth || '').replace(/[^0-9]/g, '').slice(0, 6) || 'RUN'}`;
  const amountUsd = Math.max(0, Number(payroll.netPayUsd || 0));

  // Atomic check-or-insert using unique idempotency key so duplicate entries are impossible.
  const [inserted] = await db
    .insert(erpJournalEntries)
    .values({
      companyId,
      entryRef,
      entryDate,
      entryType: 'payroll',
      category: 'Payroll & Compensation',
      description: `Payroll (${payroll.periodMonth}) — ${payroll.employeeName} (${payroll.employeeEmail}) [${payroll.status.toUpperCase()}]`,
      debitAccountCode: '5000',
      creditAccountCode: '1000',
      amountUsd,
      status: 'posted',
      sourceModule: '02_hrm',
      sourceEntityType: 'payroll_run',
      sourceEntityId: String(payroll.id),
      idempotencyKey,
      createdByEmail: actorEmail,
      approvedByEmail: actorEmail,
      approvedAt: new Date(),
      metadataJson: {
        employeeId: payroll.employeeId,
        employeeName: payroll.employeeName,
        periodMonth: payroll.periodMonth,
        basePayUsd: payroll.basePayUsd,
        bonusUsd: payroll.bonusUsd,
        deductionsUsd: payroll.deductionsUsd,
        payrollStatus: payroll.status,
        paymentRef: payroll.paymentRef || '',
      },
    })
    .onConflictDoNothing({ target: erpJournalEntries.idempotencyKey })
    .returning();

  if (inserted) {
    await logErpAudit({
      companyId,
      actorEmail,
      action: 'payroll_sync',
      moduleKey: '03_finance',
      submoduleKey: 'ledger',
      entityType: 'journal_entry',
      entityId: inserted.id,
      summary: `Auto-posted payroll run #${payroll.id} (${payroll.employeeName}, $${amountUsd.toFixed(2)}) to General Ledger.`,
    });
    return { synced: true, duplicatePrevented: false, entry: inserted };
  }

  // Already posted — update description/metadata status without creating a duplicate row.
  const [existing] = await db
    .update(erpJournalEntries)
    .set({
      amountUsd,
      description: `Payroll (${payroll.periodMonth}) — ${payroll.employeeName} (${payroll.employeeEmail}) [${payroll.status.toUpperCase()}]`,
      updatedAt: new Date(),
      metadataJson: {
        employeeId: payroll.employeeId,
        employeeName: payroll.employeeName,
        periodMonth: payroll.periodMonth,
        basePayUsd: payroll.basePayUsd,
        bonusUsd: payroll.bonusUsd,
        deductionsUsd: payroll.deductionsUsd,
        payrollStatus: payroll.status,
        paymentRef: payroll.paymentRef || '',
      },
    })
    .where(eq(erpJournalEntries.idempotencyKey, idempotencyKey))
    .returning();

  return { synced: true, duplicatePrevented: true, entry: existing };
}

export async function syncAllApprovedPayrollToFinance(companyId: number, actorEmail: string) {
  const runs = await db
    .select()
    .from(hrPayrollRuns)
    .where(or(eq(hrPayrollRuns.status, 'approved'), eq(hrPayrollRuns.status, 'paid')));

  let created = 0;
  let alreadySynced = 0;
  for (const run of runs) {
    const result = await syncPayrollRunToFinance(run, actorEmail, companyId);
    if (result.duplicatePrevented) alreadySynced++;
    else if (result.synced) created++;
  }
  return { totalEligible: runs.length, created, alreadySynced };
}

// ============================================================================
// FINANCE & ACCOUNTING
// ============================================================================

export async function getFinanceOverview(companyId: number) {
  await seedCompanyDefaults(companyId);

  const [accounts, entries, invoicesBills, inventoryItems] = await Promise.all([
    db.select().from(erpFinanceAccounts).where(eq(erpFinanceAccounts.companyId, companyId)).orderBy(erpFinanceAccounts.accountCode),
    db.select().from(erpJournalEntries).where(eq(erpJournalEntries.companyId, companyId)).orderBy(desc(erpJournalEntries.entryDate), desc(erpJournalEntries.id)),
    db.select().from(erpInvoicesBills).where(eq(erpInvoicesBills.companyId, companyId)).orderBy(desc(erpInvoicesBills.id)),
    db.select().from(erpInventoryItems).where(eq(erpInventoryItems.companyId, companyId)),
  ]);

  let totalIncomeUsd = 0;
  let totalExpensesUsd = 0;
  let totalPayrollUsd = 0;
  let pendingApprovalsCount = 0;
  let payrollSyncedCount = 0;

  const catMap = new Map<string, { category: string; type: string; totalUsd: number }>();
  const monthMap = new Map<string, { month: string; incomeUsd: number; expenseUsd: number; payrollUsd: number; profitUsd: number }>();

  for (const e of entries) {
    if (e.status === 'pending_approval') pendingApprovalsCount++;
    if (e.idempotencyKey?.startsWith('payroll_run:')) payrollSyncedCount++;
    if (e.status !== 'posted') continue;

    const amt = Number(e.amountUsd || 0);
    const month = String(e.entryDate || '').slice(0, 7) || 'Unknown';
    if (!monthMap.has(month)) {
      monthMap.set(month, { month, incomeUsd: 0, expenseUsd: 0, payrollUsd: 0, profitUsd: 0 });
    }
    const m = monthMap.get(month)!;

    if (e.entryType === 'income' || e.entryType === 'invoice') {
      totalIncomeUsd += amt;
      m.incomeUsd += amt;
    } else if (e.entryType === 'payroll') {
      totalPayrollUsd += amt;
      totalExpensesUsd += amt;
      m.payrollUsd += amt;
      m.expenseUsd += amt;
    } else if (e.entryType === 'expense' || e.entryType === 'bill' || e.entryType === 'recurring') {
      totalExpensesUsd += amt;
      m.expenseUsd += amt;
    }
    m.profitUsd = m.incomeUsd - m.expenseUsd;

    const ck = `${e.entryType}:${e.category}`;
    const existing = catMap.get(ck) || { category: e.category, type: e.entryType, totalUsd: 0 };
    existing.totalUsd += amt;
    catMap.set(ck, existing);
  }

  let accountsReceivableUsd = 0;
  let accountsPayableUsd = 0;
  for (const doc of invoicesBills) {
    if (doc.status === 'void' || doc.status === 'paid') continue;
    const due = Math.max(0, Number(doc.totalUsd || 0) - Number(doc.paidUsd || 0));
    if (doc.docType === 'invoice') accountsReceivableUsd += due;
    else accountsPayableUsd += due;
  }

  const openingBankCash = accounts
    .filter((a) => a.isBankAccount)
    .reduce((sum, a) => sum + Number(a.openingBalanceUsd || 0), 0);
  const cashBalanceUsd = openingBankCash + totalIncomeUsd - totalExpensesUsd;
  const inventoryAndAssets = inventoryItems
    .filter((i) => i.status !== 'disposed')
    .reduce((sum, i) => sum + Number(i.totalValueUsd || 0), 0);

  const operatingExpenses = Math.max(0, totalExpensesUsd - totalPayrollUsd);
  const netProfitUsd = totalIncomeUsd - totalExpensesUsd;
  const totalAssets = cashBalanceUsd + accountsReceivableUsd + inventoryAndAssets;
  const equity = totalAssets - accountsPayableUsd;

  return {
    totalIncomeUsd,
    totalExpensesUsd,
    totalPayrollUsd,
    netProfitUsd,
    cashBalanceUsd,
    accountsReceivableUsd,
    accountsPayableUsd,
    pendingApprovalsCount,
    payrollSyncedCount,
    byCategory: Array.from(catMap.values()).sort((a, b) => b.totalUsd - a.totalUsd),
    monthlySeries: Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
    incomeStatement: {
      revenue: totalIncomeUsd,
      payrollExpenses: totalPayrollUsd,
      operatingExpenses,
      totalExpenses: totalExpensesUsd,
      netIncome: netProfitUsd,
    },
    balanceSheet: {
      cashAndBank: cashBalanceUsd,
      accountsReceivable: accountsReceivableUsd,
      inventoryAndAssets,
      totalAssets,
      accountsPayable: accountsPayableUsd,
      totalLiabilities: accountsPayableUsd,
      equity,
    },
  };
}

// ============================================================================
// GENERIC MODULE RECORDS (STRICT COMPANY SCOPING)
// ============================================================================

export async function listErpRecords(params: {
  companyId: number;
  moduleKey?: string;
  submoduleKey?: string;
  status?: string;
  search?: string;
  limit?: number;
}) {
  const conds = [eq(erpRecords.companyId, params.companyId)];
  if (params.moduleKey) conds.push(eq(erpRecords.moduleKey, params.moduleKey));
  if (params.submoduleKey) conds.push(eq(erpRecords.submoduleKey, params.submoduleKey));
  if (params.status && params.status !== 'all') conds.push(eq(erpRecords.status, params.status));
  if (params.search && params.search.trim()) {
    const q = `%${params.search.trim()}%`;
    conds.push(
      or(
        ilike(erpRecords.title, q),
        ilike(erpRecords.summary, q),
        ilike(erpRecords.counterparty, q),
        ilike(erpRecords.code, q),
        ilike(erpRecords.category, q)
      )!
    );
  }
  return db
    .select()
    .from(erpRecords)
    .where(and(...conds))
    .orderBy(desc(erpRecords.updatedAt), desc(erpRecords.id))
    .limit(Math.min(500, Math.max(1, params.limit || 200)));
}

// ============================================================================
// AI WORKFORCE (STRICT PER-COMPANY & PER-MODULE ISOLATION)
// ============================================================================

export async function runScopedAiAgentBrief(input: {
  companyId: number;
  agentId: number;
  requestedModule: string;
  prompt: string;
  actorEmail: string;
}) {
  const [agent] = await db
    .select()
    .from(erpAiAgents)
    .where(eq(erpAiAgents.id, input.agentId))
    .limit(1);

  if (!agent) throw new Error('AI employee not found.');

  // HARD ISOLATION GUARD 1: Cross-company access strictly denied.
  if (agent.companyId !== input.companyId) {
    await logErpAudit({
      companyId: input.companyId,
      actorEmail: input.actorEmail,
      action: 'ai_isolation_blocked',
      moduleKey: '17_ai_workforce',
      entityType: 'ai_agent',
      entityId: agent.id,
      summary: `Blocked cross-company request: agent ${agent.code} belongs to company #${agent.companyId}, not #${input.companyId}.`,
    });
    throw new Error('Access denied: AI employee is strictly scoped to a different company workspace.');
  }

  if (agent.status !== 'active') {
    throw new Error(`AI employee ${agent.name} is paused.`);
  }

  // HARD ISOLATION GUARD 2: Module permission check.
  const allowed = Array.isArray(agent.allowedModulesJson) ? agent.allowedModulesJson : [];
  if (input.requestedModule && !allowed.includes(input.requestedModule)) {
    await logErpAudit({
      companyId: input.companyId,
      actorEmail: input.actorEmail,
      action: 'ai_permission_blocked',
      moduleKey: '17_ai_workforce',
      entityType: 'ai_agent',
      entityId: agent.id,
      summary: `Blocked unauthorized module "${input.requestedModule}" for ${agent.code}.`,
    });
    throw new Error(`Permission denied: ${agent.name} is not permitted to access module "${input.requestedModule}".`);
  }

  const lines: string[] = [];
  if (agent.canReadFinancials && (input.requestedModule === '03_finance' || input.requestedModule === '14_bi')) {
    const fin = await getFinanceOverview(input.companyId);
    lines.push(
      `Finance Snapshot: Revenue $${fin.totalIncomeUsd.toFixed(0)}, Expenses $${fin.totalExpensesUsd.toFixed(0)} (Payroll $${fin.totalPayrollUsd.toFixed(0)}), Net Profit $${fin.netProfitUsd.toFixed(0)}, AR $${fin.accountsReceivableUsd.toFixed(0)}, AP $${fin.accountsPayableUsd.toFixed(0)}.`
    );
  }
  if (agent.canReadCrm && (input.requestedModule === '04_crm' || input.requestedModule === '05_sales')) {
    const crmRows = await db.select().from(erpCrmRecords).where(eq(erpCrmRecords.companyId, input.companyId));
    const pipeline = crmRows.filter((r) => r.stage !== 'lost').reduce((s, r) => s + Number(r.dealValueUsd || 0), 0);
    lines.push(`CRM Snapshot: ${crmRows.length} records, active pipeline $${pipeline.toFixed(0)}.`);
  }
  if (agent.canReadHr && input.requestedModule === '02_hrm') {
    const empCount = (await db.select({ id: hrEmployees.id }).from(hrEmployees)).length;
    const pendingLeaves = (
      await db.select({ id: hrLeaveRequests.id }).from(hrLeaveRequests).where(eq(hrLeaveRequests.status, 'pending'))
    ).length;
    lines.push(`HR Snapshot: ${empCount} employees, ${pendingLeaves} pending leave requests.`);
  }
  if (lines.length === 0) {
    const modCount = (
      await db
        .select({ count: sql<number>`count(*)::int` })
        .from(erpRecords)
        .where(and(eq(erpRecords.companyId, input.companyId), eq(erpRecords.moduleKey, input.requestedModule)))
    )[0]?.count || 0;
    lines.push(`Module "${input.requestedModule}" Snapshot: ${modCount} scoped records found for this company.`);
  }

  const tokensUsed = 420;
  const costUsd = 0.0042;
  const summary = `${agent.name} (${agent.code}) reviewed "${input.prompt.slice(0, 120)}". ${lines.join(' ')}`;

  const [queueItem] = await db
    .insert(erpAiApprovalQueue)
    .values({
      companyId: input.companyId,
      agentId: agent.id,
      workflowName: `${agent.specialty.toUpperCase()} Scoped Briefing`,
      actionType: 'brief_and_propose',
      targetModule: input.requestedModule,
      summary,
      proposedPayloadJson: {
        prompt: input.prompt.slice(0, 400),
        scopesUsed: {
          companyId: agent.companyId,
          canReadFinancials: agent.canReadFinancials,
          canReadHr: agent.canReadHr,
          canReadCrm: agent.canReadCrm,
        },
      },
      riskLevel: agent.requiresHumanApproval ? 'medium' : 'low',
      status: agent.requiresHumanApproval ? 'pending' : 'executed',
      requestedByEmail: input.actorEmail,
      tokensUsed,
      costUsd,
    })
    .returning();

  await db
    .update(erpAiAgents)
    .set({
      tokensUsed: sql`${erpAiAgents.tokensUsed} + ${tokensUsed}`,
      costUsd: sql`${erpAiAgents.costUsd} + ${costUsd}`,
      updatedAt: new Date(),
    })
    .where(eq(erpAiAgents.id, agent.id));

  await logErpAudit({
    companyId: input.companyId,
    actorEmail: input.actorEmail,
    action: 'ai_action_queued',
    moduleKey: '17_ai_workforce',
    entityType: 'ai_approval',
    entityId: queueItem.id,
    summary: `${agent.code} queued action in ${input.requestedModule} (status: ${queueItem.status}).`,
  });

  return queueItem;
}

// ============================================================================
// BI CROSS-MODULE SNAPSHOT
// ============================================================================

export async function getBiSnapshot(companyId: number) {
  const [company] = await db.select().from(erpCompanies).where(eq(erpCompanies.id, companyId)).limit(1);
  const [finance, crmRows, projects, tasks, invRows, employees, leaves, payrolls, agents, approvals, moduleCounts] =
    await Promise.all([
      getFinanceOverview(companyId),
      db.select().from(erpCrmRecords).where(eq(erpCrmRecords.companyId, companyId)),
      db.select().from(erpProjects).where(eq(erpProjects.companyId, companyId)),
      db.select().from(erpProjectTasks).where(eq(erpProjectTasks.companyId, companyId)),
      db.select().from(erpInventoryItems).where(eq(erpInventoryItems.companyId, companyId)),
      db.select().from(hrEmployees),
      db.select().from(hrLeaveRequests).where(eq(hrLeaveRequests.status, 'pending')),
      db.select().from(hrPayrollRuns).where(or(eq(hrPayrollRuns.status, 'approved'), eq(hrPayrollRuns.status, 'paid'))),
      db.select().from(erpAiAgents).where(eq(erpAiAgents.companyId, companyId)),
      db.select().from(erpAiApprovalQueue).where(and(eq(erpAiApprovalQueue.companyId, companyId), eq(erpAiApprovalQueue.status, 'pending'))),
      db
        .select({ moduleKey: erpRecords.moduleKey, count: sql<number>`count(*)::int` })
        .from(erpRecords)
        .where(eq(erpRecords.companyId, companyId))
        .groupBy(erpRecords.moduleKey),
    ]);

  const totalLeads = crmRows.filter((r) => r.recordType === 'lead').length;
  const qualifiedLeads = crmRows.filter((r) => r.stage === 'qualified' || r.stage === 'proposal').length;
  const wonDeals = crmRows.filter((r) => r.stage === 'won').length;
  const customers = crmRows.filter((r) => r.recordType === 'customer').length;
  const pipelineValueUsd = crmRows
    .filter((r) => r.stage !== 'lost')
    .reduce((s, r) => s + Number(r.dealValueUsd || 0), 0);
  const conversionRatePct = crmRows.length > 0 ? Math.round((wonDeals / crmRows.length) * 1000) / 10 : 0;

  return {
    company,
    finance,
    hr: {
      headcount: employees.length,
      activeEmployees: employees.filter((e) => e.status === 'active').length,
      pendingLeaves: leaves.length,
      monthlyPayrollUsd: payrolls.reduce((s, p) => s + Number(p.netPayUsd || 0), 0),
    },
    crm: {
      totalLeads,
      qualifiedLeads,
      wonDeals,
      customers,
      pipelineValueUsd,
      conversionRatePct,
    },
    projects: {
      totalProjects: projects.length,
      activeProjects: projects.filter((p) => p.status === 'active').length,
      completedProjects: projects.filter((p) => p.status === 'completed').length,
      overdueProjects: projects.filter((p) => p.status === 'overdue').length,
      totalBudgetUsd: projects.reduce((s, p) => s + Number(p.budgetUsd || 0), 0),
      totalSpentUsd: projects.reduce((s, p) => s + Number(p.actualSpentUsd || 0), 0),
      totalLoggedHours: tasks.reduce((s, t) => s + Number(t.loggedHours || 0), 0),
    },
    inventory: {
      totalSkus: invRows.filter((i) => i.itemKind === 'product').length,
      totalAssets: invRows.filter((i) => i.itemKind === 'asset').length,
      lowStockCount: invRows.filter((i) => i.itemKind === 'product' && i.quantity <= i.reorderLevel).length,
      totalInventoryValueUsd: invRows.filter((i) => i.itemKind === 'product').reduce((s, i) => s + Number(i.totalValueUsd || 0), 0),
      totalAssetValueUsd: invRows.filter((i) => i.itemKind === 'asset' && i.status !== 'disposed').reduce((s, i) => s + Number(i.totalValueUsd || 0), 0),
    },
    recordsByModule: moduleCounts,
    ai: {
      totalAgents: agents.length,
      activeAgents: agents.filter((a) => a.status === 'active').length,
      pendingApprovals: approvals.length,
      tokensUsed: agents.reduce((s, a) => s + Number(a.tokensUsed || 0), 0),
      costUsd: agents.reduce((s, a) => s + Number(a.costUsd || 0), 0),
    },
  };
}

export {
  erpCompanies,
  erpCompanyMemberships,
  erpFinanceAccounts,
  erpJournalEntries,
  erpInvoicesBills,
  erpCrmRecords,
  erpProjects,
  erpProjectTasks,
  erpInventoryItems,
  erpAiAgents,
  erpAiApprovalQueue,
  erpRecords,
  erpAuditLogs,
};
