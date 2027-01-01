import { Router, type Response } from 'express';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { invalidateUserByIdCache } from '../../src/db/users.ts';
import { invalidateAccessControlCaches } from '../services/accessControlService.ts';
import { bosTasks } from '../../src/db/schema.ts';
import {
  createCompany,
  erpAiAgents,
  erpAiApprovalQueue,
  erpAuditLogs,
  erpCompanies,
  erpCrmRecords,
  erpFinanceAccounts,
  erpInventoryItems,
  erpInvoicesBills,
  erpJournalEntries,
  erpProjects,
  erpProjectTasks,
  erpRecords,
  getBiSnapshot,
  getFinanceOverview,
  listCompanies,
  listErpRecords,
  logErpAudit,
  resolveCompanyId,
  runScopedAiAgentBrief,
  seedCompanyDefaults,
  syncAllApprovedPayrollToFinance,
  updateCompany,
} from '../services/enterpriseService.ts';
import {
  consumeApprovalReviewToken,
  createSeoProject,
  decideAiModelChange,
  getAiConversationMessages,
  getAiModelAnalyzerSummary,
  importAiUsageRecords,
  listAiConversations,
  listSeoOverview,
  requestAiModelChange,
  reviewAiApprovalExtended,
  runLiveSeoAudit,
  sendAiEmployeeMessage,
  sendOfflineApprovalEmail,
  upsertAiModelCatalogEntry,
  upsertSeoKeyword,
} from '../services/aiWorkforceHqService.ts';
import {
  applyAffiliateWalletToSubscriptionAtomic,
  buildCompanyMonthlySnapshot,
  creditAffiliateWalletAtomic,
  generateAndSaveMonthlyReport,
  getUnifiedInboxSnapshot,
  listAffiliateWalletsOverview,
  listCompanyMonthlyReports,
  processAffiliatePayoutRequestAtomic,
  requestAffiliatePayoutAtomic,
} from '../services/hqNextPhaseService.ts';
import { runAiAutoSeoDiscovery } from '../services/aiSeoAutoService.ts';
import {
  SHEET_TEMPLATES,
  addManualSheetRow,
  createSheet,
  deleteSheet,
  deleteSheetRow,
  importCsvRowsToSheet,
  listSheetRows,
  listSheetsWithCounts,
  runAiCollectIntoSheet,
  updateSheetRow,
} from '../services/aiSheetsService.ts';

export interface ErpAuthRequest {
  body: any;
  params: Record<string, string>;
  query: Record<string, any>;
  headers: Record<string, any>;
  dbUser?: {
    id: number;
    email: string;
    role: string;
    fullName?: string | null;
  };
}

export function createEnterpriseRouter(deps: {
  requireAuth: any;
  requireAdmin: any;
  requireStaffAccess: any;
}) {
  const router = Router();
  const { requireAuth, requireAdmin, requireStaffAccess } = deps;

  // All ERP endpoints require authentication + staff/admin workspace access.
  router.use(requireAuth, requireStaffAccess);

  const actor = (req: ErpAuthRequest) => req.dbUser?.email || 'staff';
  const companyOf = async (req: ErpAuthRequest) =>
    resolveCompanyId(req.query.companyId || req.body?.companyId || req.headers['x-company-id']);

  const safeErr = (res: Response, err: unknown, fallback = 'Operation failed.') => {
    const msg = err instanceof Error ? err.message : fallback;
    const status = msg.includes('denied') || msg.includes('Permission') ? 403 : 400;
    return res.status(status).json({ error: msg });
  };

  // ---------------- COMPANIES (MULTI-COMPANY WORKSPACES) ----------------
  router.get('/companies', async (_req: ErpAuthRequest, res: Response) => {
    try {
      const companies = await listCompanies();
      res.json({ companies });
    } catch (err) {
      safeErr(res, err, 'Failed to list companies.');
    }
  });

  router.post('/companies', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const company = await createCompany(req.body || {}, actor(req));
      res.status(201).json({ company });
    } catch (err) {
      safeErr(res, err, 'Failed to create company.');
    }
  });

  router.patch('/companies/:id', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid company ID.' });
      const company = await updateCompany(id, req.body || {}, actor(req));
      if (!company) return res.status(404).json({ error: 'Company not found.' });
      res.json({ company });
    } catch (err) {
      safeErr(res, err, 'Failed to update company.');
    }
  });

  // ---------------- BI SNAPSHOT ----------------
  router.get('/bi/snapshot', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const snapshot = await getBiSnapshot(companyId);
      res.json({ snapshot });
    } catch (err) {
      safeErr(res, err, 'Failed to build BI snapshot.');
    }
  });

  // ---------------- FINANCE & ACCOUNTING ----------------
  router.get('/finance/overview', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const overview = await getFinanceOverview(companyId);
      res.json({ overview });
    } catch (err) {
      safeErr(res, err, 'Failed to load finance overview.');
    }
  });

  router.post('/finance/sync-payroll', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const result = await syncAllApprovedPayrollToFinance(companyId, actor(req));
      res.json({ result });
    } catch (err) {
      safeErr(res, err, 'Failed to sync payroll to finance.');
    }
  });

  router.get('/finance/accounts', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      await seedCompanyDefaults(companyId);
      const bankOnly = String(req.query.filter || '') === 'bank';
      const rows = await db
        .select()
        .from(erpFinanceAccounts)
        .where(
          bankOnly
            ? and(eq(erpFinanceAccounts.companyId, companyId), eq(erpFinanceAccounts.isBankAccount, true))
            : eq(erpFinanceAccounts.companyId, companyId)
        )
        .orderBy(erpFinanceAccounts.accountCode);
      res.json({ accounts: rows });
    } catch (err) {
      safeErr(res, err, 'Failed to load accounts.');
    }
  });

  router.post('/finance/accounts', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const { accountCode, name, accountType, subType, openingBalanceUsd, description, isBankAccount } = req.body || {};
      if (!String(accountCode || '').trim() || !String(name || '').trim()) {
        return res.status(400).json({ error: 'Account code and name are required.' });
      }
      const allowedTypes = new Set(['asset', 'liability', 'equity', 'income', 'expense']);
      const acctType = allowedTypes.has(String(accountType)) ? String(accountType) : 'expense';
      const [account] = await db
        .insert(erpFinanceAccounts)
        .values({
          companyId,
          accountCode: String(accountCode).trim().toUpperCase().slice(0, 20),
          name: String(name).trim().slice(0, 120),
          accountType: acctType,
          subType: String(subType || 'operating').trim(),
          openingBalanceUsd: Number(openingBalanceUsd || 0) || 0,
          description: String(description || '').trim(),
          isBankAccount: Boolean(isBankAccount),
        })
        .returning();
      await logErpAudit({
        companyId,
        actorEmail: actor(req),
        action: 'create',
        moduleKey: '03_finance',
        submoduleKey: 'coa',
        entityType: 'account',
        entityId: account.id,
        summary: `Added account ${account.accountCode} ${account.name}`,
      });
      res.status(201).json({ account });
    } catch (err) {
      safeErr(res, err, 'Failed to create account.');
    }
  });

  router.get('/finance/ledger', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const filter = String(req.query.filter || 'all');
      const conds = [eq(erpJournalEntries.companyId, companyId)];
      if (filter === 'income') conds.push(or(eq(erpJournalEntries.entryType, 'income'), eq(erpJournalEntries.entryType, 'invoice'))!);
      else if (filter === 'expense') conds.push(or(eq(erpJournalEntries.entryType, 'expense'), eq(erpJournalEntries.entryType, 'payroll'), eq(erpJournalEntries.entryType, 'bill'))!);
      else if (filter === 'payroll') conds.push(eq(erpJournalEntries.entryType, 'payroll'));
      else if (filter === 'pending_approval') conds.push(eq(erpJournalEntries.status, 'pending_approval'));

      const entries = await db
        .select()
        .from(erpJournalEntries)
        .where(and(...conds))
        .orderBy(desc(erpJournalEntries.entryDate), desc(erpJournalEntries.id))
        .limit(300);
      res.json({ entries });
    } catch (err) {
      safeErr(res, err, 'Failed to load general ledger.');
    }
  });

  router.post('/finance/ledger', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const { entryDate, entryType, category, description, debitAccountCode, creditAccountCode, amountUsd, status } = req.body || {};
      const amt = Number(amountUsd);
      if (!String(description || '').trim() || !Number.isFinite(amt) || amt <= 0) {
        return res.status(400).json({ error: 'Description and a positive amount are required.' });
      }
      const allowedTypes = new Set(['income', 'expense', 'payroll', 'invoice', 'bill', 'transfer', 'adjustment', 'recurring']);
      const safeType = allowedTypes.has(String(entryType)) ? String(entryType) : 'expense';
      const isAdmin = req.dbUser?.role === 'admin';
      const safeStatus = isAdmin && status === 'posted' ? 'posted' : 'pending_approval';
      const entryRef = `JE-${Date.now().toString(36).toUpperCase()}`;

      const [entry] = await db
        .insert(erpJournalEntries)
        .values({
          companyId,
          entryRef,
          entryDate: String(entryDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
          entryType: safeType,
          category: String(category || 'General').trim().slice(0, 80),
          description: String(description).trim().slice(0, 400),
          debitAccountCode: String(debitAccountCode || (safeType === 'income' ? '1000' : '6000')).trim(),
          creditAccountCode: String(creditAccountCode || (safeType === 'income' ? '4000' : '1000')).trim(),
          amountUsd: amt,
          status: safeStatus,
          sourceModule: '03_finance',
          createdByEmail: actor(req),
          approvedByEmail: safeStatus === 'posted' ? actor(req) : '',
          approvedAt: safeStatus === 'posted' ? new Date() : null,
        })
        .returning();

      await logErpAudit({
        companyId,
        actorEmail: actor(req),
        action: 'create',
        moduleKey: '03_finance',
        submoduleKey: 'ledger',
        entityType: 'journal_entry',
        entityId: entry.id,
        summary: `Logged ${entry.entryType} ${entry.entryRef} ($${amt.toFixed(2)}, ${safeStatus})`,
      });
      res.status(201).json({ entry });
    } catch (err) {
      safeErr(res, err, 'Failed to create journal entry.');
    }
  });

  router.patch('/finance/ledger/:id', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const id = Number(req.params.id);
      const { status } = req.body || {};
      const allowed = new Set(['draft', 'pending_approval', 'posted', 'void']);
      if (!allowed.has(String(status))) return res.status(400).json({ error: 'Invalid ledger status.' });

      const [entry] = await db
        .update(erpJournalEntries)
        .set({
          status: String(status),
          approvedByEmail: status === 'posted' ? actor(req) : '',
          approvedAt: status === 'posted' ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(and(eq(erpJournalEntries.id, id), eq(erpJournalEntries.companyId, companyId)))
        .returning();
      if (!entry) return res.status(404).json({ error: 'Ledger entry not found.' });
      await logErpAudit({
        companyId,
        actorEmail: actor(req),
        action: 'status_change',
        moduleKey: '03_finance',
        submoduleKey: 'approvals',
        entityType: 'journal_entry',
        entityId: id,
        summary: `Changed ${entry.entryRef} status to ${status}`,
      });
      res.json({ entry });
    } catch (err) {
      safeErr(res, err, 'Failed to update ledger entry.');
    }
  });

  router.get('/finance/invoices', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const docType = String(req.query.docType || 'all');
      const conds = [eq(erpInvoicesBills.companyId, companyId)];
      if (docType === 'invoice' || docType === 'bill') conds.push(eq(erpInvoicesBills.docType, docType));
      const rows = await db
        .select()
        .from(erpInvoicesBills)
        .where(and(...conds))
        .orderBy(desc(erpInvoicesBills.issueDate), desc(erpInvoicesBills.id));
      res.json({ items: rows });
    } catch (err) {
      safeErr(res, err, 'Failed to load invoices and bills.');
    }
  });

  router.post('/finance/invoices', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const { docType, docNumber, counterpartyName, counterpartyEmail, issueDate, dueDate, subtotalUsd, taxUsd, isRecurring, recurrenceRule, notes } = req.body || {};
      if (!String(counterpartyName || '').trim()) {
        return res.status(400).json({ error: 'Counterparty name is required.' });
      }
      const safeDocType = docType === 'bill' ? 'bill' : 'invoice';
      const sub = Math.max(0, Number(subtotalUsd || 0));
      const tax = Math.max(0, Number(taxUsd || 0));
      const total = sub + tax;
      const num =
        String(docNumber || '').trim() ||
        `${safeDocType === 'invoice' ? 'INV' : 'BILL'}-${Date.now().toString(36).toUpperCase()}`;
      const [item] = await db
        .insert(erpInvoicesBills)
        .values({
          companyId,
          docType: safeDocType,
          docNumber: num,
          counterpartyName: String(counterpartyName).trim(),
          counterpartyEmail: String(counterpartyEmail || '').trim(),
          issueDate: String(issueDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
          dueDate: String(dueDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)).slice(0, 10),
          subtotalUsd: sub,
          taxUsd: tax,
          totalUsd: total,
          paidUsd: 0,
          status: 'sent',
          isRecurring: Boolean(isRecurring),
          recurrenceRule: String(recurrenceRule || '').trim(),
          notes: String(notes || '').trim(),
          createdByEmail: actor(req),
        })
        .returning();
      await logErpAudit({
        companyId,
        actorEmail: actor(req),
        action: 'create',
        moduleKey: '03_finance',
        submoduleKey: safeDocType === 'invoice' ? 'invoices' : 'bills',
        entityType: safeDocType,
        entityId: item.id,
        summary: `Created ${safeDocType} ${item.docNumber} for ${item.counterpartyName} ($${total.toFixed(2)})`,
      });
      res.status(201).json({ item });
    } catch (err) {
      safeErr(res, err, 'Failed to create invoice/bill.');
    }
  });

  router.patch('/finance/invoices/:id', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const id = Number(req.params.id);
      const [existing] = await db
        .select()
        .from(erpInvoicesBills)
        .where(and(eq(erpInvoicesBills.id, id), eq(erpInvoicesBills.companyId, companyId)))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Document not found.' });

      const nextStatus = String(req.body?.status || existing.status);
      const nextPaid = nextStatus === 'paid' ? existing.totalUsd : Math.max(0, Number(req.body?.paidUsd ?? existing.paidUsd));
      const [item] = await db
        .update(erpInvoicesBills)
        .set({ status: nextStatus, paidUsd: nextPaid, updatedAt: new Date() })
        .where(and(eq(erpInvoicesBills.id, id), eq(erpInvoicesBills.companyId, companyId)))
        .returning();

      // Auto-post settled invoice/bill idempotently into General Ledger.
      if (nextStatus === 'paid') {
        const key = `invoice_bill_paid:${item.id}`;
        await db
          .insert(erpJournalEntries)
          .values({
            companyId,
            entryRef: `SETTLE-${item.docNumber}`,
            entryDate: new Date().toISOString().slice(0, 10),
            entryType: item.docType === 'invoice' ? 'income' : 'expense',
            category: item.docType === 'invoice' ? 'Customer Invoices' : 'Supplier Bills',
            description: `Settled ${item.docType.toUpperCase()} ${item.docNumber} — ${item.counterpartyName}`,
            debitAccountCode: item.docType === 'invoice' ? '1000' : '6000',
            creditAccountCode: item.docType === 'invoice' ? '4000' : '1000',
            amountUsd: item.totalUsd,
            status: 'posted',
            sourceModule: '03_finance',
            sourceEntityType: item.docType,
            sourceEntityId: String(item.id),
            idempotencyKey: key,
            createdByEmail: actor(req),
            approvedByEmail: actor(req),
            approvedAt: new Date(),
          })
          .onConflictDoNothing({ target: erpJournalEntries.idempotencyKey });
      }
      res.json({ item });
    } catch (err) {
      safeErr(res, err, 'Failed to update invoice/bill.');
    }
  });

  // ---------------- CRM & CUSTOMER MANAGEMENT ----------------
  router.get('/crm', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const recordType = String(req.query.recordType || 'all');
      const conds = [eq(erpCrmRecords.companyId, companyId)];
      if (['lead', 'customer', 'contact', 'deal'].includes(recordType)) {
        conds.push(eq(erpCrmRecords.recordType, recordType));
      }
      const items = await db
        .select()
        .from(erpCrmRecords)
        .where(and(...conds))
        .orderBy(desc(erpCrmRecords.updatedAt), desc(erpCrmRecords.id));
      res.json({ items });
    } catch (err) {
      safeErr(res, err, 'Failed to load CRM records.');
    }
  });

  router.post('/crm', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const b = req.body || {};
      if (!String(b.name || '').trim()) return res.status(400).json({ error: 'Name is required.' });
      const validTypes = new Set(['lead', 'customer', 'contact', 'deal']);
      const validStages = new Set(['lead', 'qualified', 'proposal', 'won', 'lost']);
      const [item] = await db
        .insert(erpCrmRecords)
        .values({
          companyId,
          recordType: validTypes.has(String(b.recordType)) ? String(b.recordType) : 'lead',
          name: String(b.name).trim(),
          companyName: String(b.companyName || '').trim(),
          email: String(b.email || '').trim(),
          phone: String(b.phone || '').trim(),
          segment: String(b.segment || 'General').trim(),
          stage: validStages.has(String(b.stage)) ? String(b.stage) : 'lead',
          dealValueUsd: Math.max(0, Number(b.dealValueUsd || 0)),
          probabilityPct: Math.min(100, Math.max(0, Math.round(Number(b.probabilityPct ?? 25)))),
          expectedCloseDate: String(b.expectedCloseDate || '').trim(),
          ownerEmail: String(b.ownerEmail || actor(req)).trim(),
          source: String(b.source || 'manual').trim(),
          nextFollowUpAt: String(b.nextFollowUpAt || '').trim(),
          notes: String(b.notes || '').trim(),
          activityLogJson: [{ at: new Date().toISOString(), type: 'created', summary: 'Record created', actor: actor(req) }],
        })
        .returning();
      await logErpAudit({
        companyId,
        actorEmail: actor(req),
        action: 'create',
        moduleKey: '04_crm',
        entityType: item.recordType,
        entityId: item.id,
        summary: `Added CRM ${item.recordType}: ${item.name}`,
      });
      res.status(201).json({ item });
    } catch (err) {
      safeErr(res, err, 'Failed to create CRM record.');
    }
  });

  router.post('/crm/import', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const rows = Array.isArray(req.body?.rows) ? req.body.rows.slice(0, 200) : [];
      if (rows.length === 0) return res.status(400).json({ error: 'Provide at least one lead row to import.' });
      const created: any[] = [];
      for (const r of rows) {
        const name = String(r.name || '').trim();
        if (!name) continue;
        const [item] = await db
          .insert(erpCrmRecords)
          .values({
            companyId,
            recordType: 'lead',
            name: name.slice(0, 120),
            companyName: String(r.companyName || '').trim().slice(0, 120),
            email: String(r.email || '').trim().slice(0, 160),
            phone: String(r.phone || '').trim().slice(0, 40),
            segment: String(r.segment || 'Imported').trim().slice(0, 60),
            stage: 'lead',
            dealValueUsd: Math.max(0, Number(r.dealValueUsd || 0) || 0),
            probabilityPct: 20,
            ownerEmail: actor(req),
            source: 'csv_import',
            notes: String(r.notes || '').trim().slice(0, 500),
            activityLogJson: [{ at: new Date().toISOString(), type: 'imported', summary: 'Bulk CSV import', actor: actor(req) }],
          })
          .returning();
        created.push(item);
      }
      await logErpAudit({
        companyId,
        actorEmail: actor(req),
        action: 'bulk_import',
        moduleKey: '04_crm',
        submoduleKey: 'import',
        entityType: 'lead',
        summary: `Imported ${created.length} CRM leads via CSV/batch import.`,
      });
      res.status(201).json({ importedCount: created.length, items: created });
    } catch (err) {
      safeErr(res, err, 'Failed to import leads.');
    }
  });

  router.patch('/crm/:id', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const id = Number(req.params.id);
      const [existing] = await db
        .select()
        .from(erpCrmRecords)
        .where(and(eq(erpCrmRecords.id, id), eq(erpCrmRecords.companyId, companyId)))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'CRM record not found.' });
      const b = req.body || {};
      const validStages = new Set(['lead', 'qualified', 'proposal', 'won', 'lost']);
      const nextStage = validStages.has(String(b.stage)) ? String(b.stage) : existing.stage;
      const activity = Array.isArray(existing.activityLogJson) ? [...existing.activityLogJson] : [];
      if (nextStage !== existing.stage) {
        activity.unshift({
          at: new Date().toISOString(),
          type: 'stage_change',
          summary: `Moved stage ${existing.stage} → ${nextStage}`,
          actor: actor(req),
        });
      }
      const [item] = await db
        .update(erpCrmRecords)
        .set({
          stage: nextStage,
          dealValueUsd: b.dealValueUsd !== undefined ? Math.max(0, Number(b.dealValueUsd)) : existing.dealValueUsd,
          probabilityPct: nextStage === 'won' ? 100 : nextStage === 'lost' ? 0 : b.probabilityPct !== undefined ? Number(b.probabilityPct) : existing.probabilityPct,
          recordType: nextStage === 'won' ? 'customer' : existing.recordType,
          nextFollowUpAt: b.nextFollowUpAt !== undefined ? String(b.nextFollowUpAt) : existing.nextFollowUpAt,
          notes: b.notes !== undefined ? String(b.notes) : existing.notes,
          activityLogJson: activity.slice(0, 30),
          updatedAt: new Date(),
        })
        .where(and(eq(erpCrmRecords.id, id), eq(erpCrmRecords.companyId, companyId)))
        .returning();
      res.json({ item });
    } catch (err) {
      safeErr(res, err, 'Failed to update CRM record.');
    }
  });

  router.delete('/crm/:id', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const id = Number(req.params.id);
      await db.delete(erpCrmRecords).where(and(eq(erpCrmRecords.id, id), eq(erpCrmRecords.companyId, companyId)));
      res.json({ deleted: true });
    } catch (err) {
      safeErr(res, err, 'Failed to delete CRM record.');
    }
  });

  // ---------------- PROJECTS & TASKS (SEPARATE FROM OPERATIONS KANBAN) ----------------
  router.get('/projects', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const [projects, tasks] = await Promise.all([
        db.select().from(erpProjects).where(eq(erpProjects.companyId, companyId)).orderBy(desc(erpProjects.id)),
        db.select().from(erpProjectTasks).where(eq(erpProjectTasks.companyId, companyId)).orderBy(desc(erpProjectTasks.id)),
      ]);
      res.json({ projects, tasks });
    } catch (err) {
      safeErr(res, err, 'Failed to load projects.');
    }
  });

  router.post('/projects', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const b = req.body || {};
      if (!String(b.name || '').trim()) return res.status(400).json({ error: 'Project name is required.' });
      const code = String(b.code || `PRJ-${Date.now().toString(36).toUpperCase().slice(-4)}`).trim().toUpperCase();
      const [project] = await db
        .insert(erpProjects)
        .values({
          companyId,
          code,
          name: String(b.name).trim(),
          description: String(b.description || '').trim(),
          department: String(b.department || 'Operations').trim(),
          managerEmail: String(b.managerEmail || actor(req)).trim(),
          status: String(b.status || 'active'),
          priority: String(b.priority || 'medium'),
          startDate: String(b.startDate || new Date().toISOString().slice(0, 10)),
          endDate: String(b.endDate || ''),
          budgetUsd: Math.max(0, Number(b.budgetUsd || 0)),
          actualSpentUsd: Math.max(0, Number(b.actualSpentUsd || 0)),
          progressPct: Math.min(100, Math.max(0, Math.round(Number(b.progressPct || 0)))),
        })
        .returning();
      res.status(201).json({ project });
    } catch (err) {
      safeErr(res, err, 'Failed to create project.');
    }
  });

  router.post('/projects/:id/tasks', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const projectId = Number(req.params.id);
      const b = req.body || {};
      if (!String(b.title || '').trim()) return res.status(400).json({ error: 'Task title is required.' });
      const [proj] = await db
        .select({ id: erpProjects.id })
        .from(erpProjects)
        .where(and(eq(erpProjects.id, projectId), eq(erpProjects.companyId, companyId)))
        .limit(1);
      if (!proj) return res.status(404).json({ error: 'Project not found in this company.' });
      const [task] = await db
        .insert(erpProjectTasks)
        .values({
          companyId,
          projectId,
          title: String(b.title).trim(),
          description: String(b.description || '').trim(),
          assigneeEmail: String(b.assigneeEmail || '').trim(),
          status: String(b.status || 'todo'),
          priority: String(b.priority || 'medium'),
          isMilestone: Boolean(b.isMilestone),
          startDate: String(b.startDate || new Date().toISOString().slice(0, 10)),
          dueDate: String(b.dueDate || ''),
          estimatedHours: Math.max(0, Number(b.estimatedHours || 0)),
          loggedHours: Math.max(0, Number(b.loggedHours || 0)),
        })
        .returning();
      res.status(201).json({ task });
    } catch (err) {
      safeErr(res, err, 'Failed to create project task.');
    }
  });

  router.patch('/project-tasks/:id', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const id = Number(req.params.id);
      const b = req.body || {};
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (b.status && ['todo', 'in_progress', 'review', 'done'].includes(String(b.status))) {
        updates.status = String(b.status);
      }
      if (b.loggedHours !== undefined) updates.loggedHours = Math.max(0, Number(b.loggedHours));
      const [task] = await db
        .update(erpProjectTasks)
        .set(updates)
        .where(and(eq(erpProjectTasks.id, id), eq(erpProjectTasks.companyId, companyId)))
        .returning();
      if (!task) return res.status(404).json({ error: 'Task not found.' });
      res.json({ task });
    } catch (err) {
      safeErr(res, err, 'Failed to update task.');
    }
  });

  // ---------------- INVENTORY & ASSETS ----------------
  router.get('/inventory', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const filter = String(req.query.filter || 'all');
      const rows = await db
        .select()
        .from(erpInventoryItems)
        .where(eq(erpInventoryItems.companyId, companyId))
        .orderBy(desc(erpInventoryItems.updatedAt), desc(erpInventoryItems.id));
      const items =
        filter === 'product'
          ? rows.filter((r) => r.itemKind === 'product')
          : filter === 'asset' || filter === 'depreciation'
          ? rows.filter((r) => r.itemKind === 'asset')
          : filter === 'low_stock'
          ? rows.filter((r) => r.itemKind === 'product' && r.quantity <= r.reorderLevel)
          : rows;
      res.json({ items });
    } catch (err) {
      safeErr(res, err, 'Failed to load inventory.');
    }
  });

  router.post('/inventory', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const b = req.body || {};
      if (!String(b.sku || '').trim() || !String(b.name || '').trim()) {
        return res.status(400).json({ error: 'SKU and name are required.' });
      }
      const itemKind = b.itemKind === 'asset' ? 'asset' : 'product';
      const qty = Math.max(0, Math.round(Number(b.quantity ?? 1)));
      const unitCost = Math.max(0, Number(b.unitCostUsd || 0));
      const reorderLevel = Math.max(0, Math.round(Number(b.reorderLevel ?? 5)));
      const status =
        itemKind === 'product' && qty <= reorderLevel
          ? 'low_stock'
          : b.assignedToEmail
          ? 'assigned'
          : String(b.status || 'active');

      const [item] = await db
        .insert(erpInventoryItems)
        .values({
          companyId,
          itemKind,
          sku: String(b.sku).trim().toUpperCase(),
          name: String(b.name).trim(),
          category: String(b.category || 'General').trim(),
          warehouse: String(b.warehouse || 'Main Warehouse').trim(),
          quantity: qty,
          reorderLevel,
          unitCostUsd: unitCost,
          totalValueUsd: qty * unitCost,
          assignedToEmail: String(b.assignedToEmail || '').trim(),
          conditionStatus: String(b.conditionStatus || 'good'),
          purchaseDate: String(b.purchaseDate || new Date().toISOString().slice(0, 10)),
          salvageValueUsd: Math.max(0, Number(b.salvageValueUsd || 0)),
          usefulLifeYears: Math.max(1, Math.round(Number(b.usefulLifeYears || 5))),
          status,
          notes: String(b.notes || '').trim(),
        })
        .returning();
      res.status(201).json({ item });
    } catch (err) {
      safeErr(res, err, 'Failed to create inventory/asset item.');
    }
  });

  // ---------------- AI WORKFORCE & HUMAN APPROVAL QUEUE ----------------
  router.get('/ai/agents', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      await seedCompanyDefaults(companyId);
      const agents = await db
        .select()
        .from(erpAiAgents)
        .where(eq(erpAiAgents.companyId, companyId))
        .orderBy(erpAiAgents.code);
      res.json({ agents });
    } catch (err) {
      safeErr(res, err, 'Failed to load AI agents.');
    }
  });

  router.post('/ai/agents', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const b = req.body || {};
      if (!String(b.code || '').trim() || !String(b.name || '').trim()) {
        return res.status(400).json({ error: 'Agent code and name are required.' });
      }
      const [agent] = await db
        .insert(erpAiAgents)
        .values({
          companyId,
          code: String(b.code).trim().toUpperCase().slice(0, 24),
          name: String(b.name).trim().slice(0, 100),
          roleTitle: String(b.roleTitle || 'AI Specialist').trim(),
          specialty: String(b.specialty || 'general').trim(),
          allowedModulesJson: Array.isArray(b.allowedModulesJson)
            ? b.allowedModulesJson.map((m: unknown) => String(m))
            : ['01_business_os'],
          canReadFinancials: Boolean(b.canReadFinancials),
          canReadHr: Boolean(b.canReadHr),
          canReadCrm: Boolean(b.canReadCrm),
          canDraftActions: true,
          requiresHumanApproval: b.requiresHumanApproval !== false,
          monthlyTokenBudget: Math.max(10000, Number(b.monthlyTokenBudget || 200000)),
          systemPrompt: String(b.systemPrompt || '').trim(),
          status: 'active',
          createdByEmail: actor(req),
        })
        .returning();
      res.status(201).json({ agent });
    } catch (err) {
      safeErr(res, err, 'Failed to create AI employee.');
    }
  });

  router.patch('/ai/agents/:id', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const id = Number(req.params.id);
      const b = req.body || {};
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (Array.isArray(b.allowedModulesJson)) updates.allowedModulesJson = b.allowedModulesJson.map(String);
      for (const k of ['canReadFinancials', 'canReadHr', 'canReadCrm', 'requiresHumanApproval'] as const) {
        if (typeof b[k] === 'boolean') updates[k] = b[k];
      }
      if (b.status === 'active' || b.status === 'paused') updates.status = b.status;
      if (b.monthlyTokenBudget !== undefined) {
        updates.monthlyTokenBudget = Math.max(10000, Math.round(Number(b.monthlyTokenBudget) || 200000));
      }
      const [agent] = await db
        .update(erpAiAgents)
        .set(updates)
        .where(and(eq(erpAiAgents.id, id), eq(erpAiAgents.companyId, companyId)))
        .returning();
      if (!agent) return res.status(404).json({ error: 'AI agent not found in this company.' });
      await logErpAudit({
        companyId,
        actorEmail: actor(req),
        action: 'update_permissions',
        moduleKey: '17_ai_workforce',
        entityType: 'ai_agent',
        entityId: id,
        summary: `Updated scoped permissions for AI employee ${agent.code}.`,
      });
      res.json({ agent });
    } catch (err) {
      safeErr(res, err, 'Failed to update AI agent.');
    }
  });

  router.post('/ai/run', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const { agentId, requestedModule, prompt } = req.body || {};
      const queueItem = await runScopedAiAgentBrief({
        companyId,
        agentId: Number(agentId),
        requestedModule: String(requestedModule || ''),
        prompt: String(prompt || 'Generate scoped briefing'),
        actorEmail: actor(req),
      });
      res.status(201).json({ item: queueItem });
    } catch (err) {
      safeErr(res, err, 'AI action blocked or failed.');
    }
  });

  router.get('/ai/approvals', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const status = String(req.query.status || 'all');
      const conds = [eq(erpAiApprovalQueue.companyId, companyId)];
      if (status !== 'all') conds.push(eq(erpAiApprovalQueue.status, status));
      const rows = await db
        .select({
          id: erpAiApprovalQueue.id,
          companyId: erpAiApprovalQueue.companyId,
          agentId: erpAiApprovalQueue.agentId,
          agentName: erpAiAgents.name,
          agentCode: erpAiAgents.code,
          workflowName: erpAiApprovalQueue.workflowName,
          actionType: erpAiApprovalQueue.actionType,
          targetModule: erpAiApprovalQueue.targetModule,
          summary: erpAiApprovalQueue.summary,
          proposedPayloadJson: erpAiApprovalQueue.proposedPayloadJson,
          riskLevel: erpAiApprovalQueue.riskLevel,
          status: erpAiApprovalQueue.status,
          requestedByEmail: erpAiApprovalQueue.requestedByEmail,
          reviewedByEmail: erpAiApprovalQueue.reviewedByEmail,
          reviewNote: erpAiApprovalQueue.reviewNote,
          reviewedAt: erpAiApprovalQueue.reviewedAt,
          tokensUsed: erpAiApprovalQueue.tokensUsed,
          costUsd: erpAiApprovalQueue.costUsd,
          createdAt: erpAiApprovalQueue.createdAt,
        })
        .from(erpAiApprovalQueue)
        .leftJoin(erpAiAgents, eq(erpAiApprovalQueue.agentId, erpAiAgents.id))
        .where(and(...conds))
        .orderBy(desc(erpAiApprovalQueue.createdAt));
      res.json({ items: rows });
    } catch (err) {
      safeErr(res, err, 'Failed to load AI approval queue.');
    }
  });

  router.patch('/ai/approvals/:id', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const id = Number(req.params.id);
      const { decision, reviewNote } = req.body || {};
      if (decision !== 'approved' && decision !== 'rejected') {
        return res.status(400).json({ error: 'Decision must be approved or rejected.' });
      }
      const [existing] = await db
        .select()
        .from(erpAiApprovalQueue)
        .where(and(eq(erpAiApprovalQueue.id, id), eq(erpAiApprovalQueue.companyId, companyId)))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Approval item not found.' });

      let executedTaskId: number | null = null;
      if (decision === 'approved' && existing.actionType === 'create_task' && existing.status === 'pending') {
        const p = (existing.proposedPayloadJson || {}) as Record<string, any>;
        const destination = String(p.destination || 'kanban');
        if (destination === 'kanban') {
          const [task] = await db
            .insert(bosTasks)
            .values({
              title: String(p.title || existing.workflowName).slice(0, 200),
              description: String(p.description || existing.summary).slice(0, 2000),
              department: String(p.department || 'Operations'),
              assigneeEmail: String(p.assigneeEmail || ''),
              priority: ['low', 'medium', 'high', 'critical'].includes(String(p.priority)) ? String(p.priority) : 'medium',
              status: 'backlog',
              dueDate: String(p.dueDate || ''),
              createdByEmail: `ai:${existing.requestedByEmail || actor(req)}`,
            })
            .returning();
          executedTaskId = task.id;
        } else {
          const [rec] = await db
            .insert(erpRecords)
            .values({
              companyId,
              moduleKey: String(p.targetModule || '06_projects'),
              submoduleKey: 'tasks',
              code: `AIT-${Date.now().toString(36).toUpperCase().slice(-4)}`,
              title: String(p.title || existing.workflowName).slice(0, 200),
              summary: String(p.description || existing.summary).slice(0, 2000),
              status: 'todo',
              priority: String(p.priority || 'medium'),
              department: String(p.department || 'Operations'),
              ownerEmail: String(p.assigneeEmail || actor(req)),
              dueDate: String(p.dueDate || ''),
              createdByEmail: actor(req),
            })
            .returning();
          executedTaskId = rec.id;
        }
      }

      const [item] = await db
        .update(erpAiApprovalQueue)
        .set({
          status: decision === 'approved' ? 'executed' : 'rejected',
          reviewedByEmail: actor(req),
          reviewNote: String(reviewNote || '').trim(),
          reviewedAt: new Date(),
        })
        .where(and(eq(erpAiApprovalQueue.id, id), eq(erpAiApprovalQueue.companyId, companyId)))
        .returning();

      await logErpAudit({
        companyId,
        actorEmail: actor(req),
        action: `ai_${decision}`,
        moduleKey: '17_ai_workforce',
        submoduleKey: 'human_queue',
        entityType: 'ai_approval',
        entityId: id,
        summary: `Human ${decision} AI action #${id} (${item.workflowName})${executedTaskId ? ` — created task #${executedTaskId}` : ''}`,
      });
      res.json({ item, executedTaskId });
    } catch (err) {
      safeErr(res, err, 'Failed to review AI approval item.');
    }
  });

  // ---------------- AI TASK CREATOR ----------------
  router.post('/ai/tasks', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const b = req.body || {};
      const title = String(b.title || '').trim();
      if (!title) return res.status(400).json({ error: 'Task title is required.' });

      const [agent] = await db
        .select()
        .from(erpAiAgents)
        .where(eq(erpAiAgents.id, Number(b.agentId)))
        .limit(1);
      if (!agent) return res.status(404).json({ error: 'Select a valid AI employee.' });
      if (agent.companyId !== companyId) {
        return res.status(403).json({ error: 'Access denied: AI employee belongs to a different company.' });
      }
      if (agent.status !== 'active') {
        return res.status(400).json({ error: `AI employee ${agent.name} is paused.` });
      }

      const destination = b.destination === 'module' ? 'module' : 'kanban';
      const targetModule = String(b.targetModule || '01_business_os');
      const allowed = Array.isArray(agent.allowedModulesJson) ? agent.allowedModulesJson : [];
      if (!allowed.includes(targetModule) && targetModule !== '17_ai_workforce') {
        return res.status(403).json({ error: `Permission denied: ${agent.name} cannot create tasks in ${targetModule}.` });
      }

      const priority = ['low', 'medium', 'high', 'critical'].includes(String(b.priority)) ? String(b.priority) : 'medium';
      const department = String(b.department || 'Operations').trim();
      const assigneeEmail = String(b.assigneeEmail || actor(req)).trim();
      const dueDate = String(b.dueDate || '').trim();
      const description = String(b.description || '').trim();

      if (agent.requiresHumanApproval) {
        const [queued] = await db
          .insert(erpAiApprovalQueue)
          .values({
            companyId,
            agentId: agent.id,
            workflowName: `Create Task: ${title.slice(0, 80)}`,
            actionType: 'create_task',
            targetModule,
            summary: `${agent.name} proposed creating "${title}" (${priority} priority, dept: ${department}${dueDate ? `, due: ${dueDate}` : ''}) in ${destination === 'kanban' ? 'Operations Kanban' : targetModule}.`,
            proposedPayloadJson: { title, description, department, assigneeEmail, priority, dueDate, destination, targetModule },
            riskLevel: priority === 'critical' ? 'high' : 'low',
            status: 'pending',
            requestedByEmail: actor(req),
            tokensUsed: 180,
            costUsd: 0.0018,
          })
          .returning();
        await db.update(erpAiAgents).set({ tokensUsed: sql`${erpAiAgents.tokensUsed} + 180`, costUsd: sql`${erpAiAgents.costUsd} + 0.0018`, updatedAt: new Date() }).where(eq(erpAiAgents.id, agent.id));
        return res.status(201).json({ mode: 'queued', approval: queued });
      }

      if (destination === 'kanban') {
        const [task] = await db
          .insert(bosTasks)
          .values({
            title: title.slice(0, 200),
            description: description.slice(0, 2000),
            department,
            assigneeEmail,
            priority,
            status: 'backlog',
            dueDate,
            createdByEmail: `ai:${actor(req)}`,
          })
          .returning();
        await logErpAudit({ companyId, actorEmail: actor(req), action: 'ai_create_task', moduleKey: '17_ai_workforce', entityType: 'bos_task', entityId: task.id, summary: `${agent.code} created Kanban task "${title}"` });
        return res.status(201).json({ mode: 'created', task });
      }

      const [rec] = await db
        .insert(erpRecords)
        .values({
          companyId,
          moduleKey: targetModule,
          submoduleKey: 'tasks',
          code: `AIT-${Date.now().toString(36).toUpperCase().slice(-4)}`,
          title: title.slice(0, 200),
          summary: description.slice(0, 2000),
          status: 'todo',
          priority,
          department,
          ownerEmail: assigneeEmail,
          dueDate,
          createdByEmail: actor(req),
        })
        .returning();
      return res.status(201).json({ mode: 'created', task: rec });
    } catch (err) {
      safeErr(res, err, 'Failed to create AI task.');
    }
  });

  // ---------------- AI REPORTS GENERATOR & HISTORY ----------------
  router.get('/ai/reports', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const items = await listErpRecords({
        companyId,
        moduleKey: '17_ai_workforce',
        submoduleKey: 'reports',
        limit: 100,
      });
      res.json({ items });
    } catch (err) {
      safeErr(res, err, 'Failed to load AI reports.');
    }
  });

  router.post('/ai/reports', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const b = req.body || {};
      const reportType = String(b.reportType || 'executive');
      const [agent] = await db
        .select()
        .from(erpAiAgents)
        .where(eq(erpAiAgents.id, Number(b.agentId)))
        .limit(1);
      if (!agent) return res.status(404).json({ error: 'Select a valid AI employee.' });
      if (agent.companyId !== companyId) {
        return res.status(403).json({ error: 'Access denied: AI employee belongs to a different company.' });
      }
      if (reportType === 'finance' && !agent.canReadFinancials) {
        return res.status(403).json({ error: `Permission denied: ${agent.name} does not have Finance Read permission.` });
      }
      if (reportType === 'crm' && !agent.canReadCrm) {
        return res.status(403).json({ error: `Permission denied: ${agent.name} does not have CRM Read permission.` });
      }
      if (reportType === 'hr' && !agent.canReadHr) {
        return res.status(403).json({ error: `Permission denied: ${agent.name} does not have HR Read permission.` });
      }

      const snap = await getBiSnapshot(companyId);
      const sections: Array<{ metric: string; value: string; note: string }> = [];

      if (reportType === 'executive' || reportType === 'finance') {
        if (agent.canReadFinancials || reportType === 'executive') {
          sections.push(
            { metric: 'Total Revenue', value: `$${snap.finance.totalIncomeUsd.toFixed(0)}`, note: 'Posted income' },
            { metric: 'Total Expenses', value: `$${snap.finance.totalExpensesUsd.toFixed(0)}`, note: `Includes Payroll $${snap.finance.totalPayrollUsd.toFixed(0)}` },
            { metric: 'Net Profit', value: `$${snap.finance.netProfitUsd.toFixed(0)}`, note: snap.finance.netProfitUsd >= 0 ? 'Profitable' : 'Loss' },
            { metric: 'Cash & Bank', value: `$${snap.finance.cashBalanceUsd.toFixed(0)}`, note: `AR $${snap.finance.accountsReceivableUsd.toFixed(0)} / AP $${snap.finance.accountsPayableUsd.toFixed(0)}` },
            { metric: 'Payroll Synced Runs', value: String(snap.finance.payrollSyncedCount), note: 'Zero duplicates' }
          );
        }
      }
      if (reportType === 'executive' || reportType === 'crm') {
        sections.push(
          { metric: 'CRM Leads / Customers', value: `${snap.crm.totalLeads} / ${snap.crm.customers}`, note: `${snap.crm.wonDeals} won deals` },
          { metric: 'Active Pipeline', value: `$${snap.crm.pipelineValueUsd.toFixed(0)}`, note: `Conversion ${snap.crm.conversionRatePct}%` }
        );
      }
      if (reportType === 'executive' || reportType === 'hr') {
        sections.push(
          { metric: 'Active Employees', value: `${snap.hr.activeEmployees} / ${snap.hr.headcount}`, note: `${snap.hr.pendingLeaves} pending leaves` },
          { metric: 'Approved Payroll Total', value: `$${snap.hr.monthlyPayrollUsd.toFixed(0)}`, note: 'Synced to GL' }
        );
      }
      if (reportType === 'executive' || reportType === 'projects') {
        sections.push(
          { metric: 'Active Projects', value: `${snap.projects.activeProjects} / ${snap.projects.totalProjects}`, note: `${snap.projects.overdueProjects} overdue` },
          { metric: 'Project Budget / Spent', value: `$${snap.projects.totalBudgetUsd.toFixed(0)} / $${snap.projects.totalSpentUsd.toFixed(0)}`, note: `${snap.projects.totalLoggedHours} hrs logged` }
        );
      }
      if (reportType === 'inventory') {
        sections.push(
          { metric: 'Total SKUs / Assets', value: `${snap.inventory.totalSkus} / ${snap.inventory.totalAssets}`, note: `${snap.inventory.lowStockCount} low stock alerts` },
          { metric: 'Total Inventory & Asset Value', value: `$${(snap.inventory.totalInventoryValueUsd + snap.inventory.totalAssetValueUsd).toFixed(0)}`, note: 'Active book value' }
        );
      }

      const title = String(b.title || `${reportType.toUpperCase()} Report — ${new Date().toISOString().slice(0, 10)}`).trim();
      const summary = sections.map((s) => `${s.metric}: ${s.value}`).join(' · ');

      const [saved] = await db
        .insert(erpRecords)
        .values({
          companyId,
          moduleKey: '17_ai_workforce',
          submoduleKey: 'reports',
          code: `AIR-${Date.now().toString(36).toUpperCase().slice(-4)}`,
          title,
          summary,
          status: 'generated',
          priority: 'medium',
          category: reportType.toUpperCase(),
          ownerEmail: actor(req),
          counterparty: `${agent.code} (${agent.name})`,
          dataJson: { reportType, agentCode: agent.code, agentName: agent.name, companyName: snap.company?.name || 'HQ', sections, generatedAt: new Date().toISOString() },
          createdByEmail: actor(req),
        })
        .returning();

      await db.update(erpAiAgents).set({ tokensUsed: sql`${erpAiAgents.tokensUsed} + 520`, costUsd: sql`${erpAiAgents.costUsd} + 0.0052`, updatedAt: new Date() }).where(eq(erpAiAgents.id, agent.id));
      await logErpAudit({ companyId, actorEmail: actor(req), action: 'ai_report_generated', moduleKey: '17_ai_workforce', submoduleKey: 'reports', entityType: 'erp_record', entityId: saved.id, summary: `${agent.code} generated ${reportType} report: ${title}` });
      res.status(201).json({ report: saved });
    } catch (err) {
      safeErr(res, err, 'Failed to generate AI report.');
    }
  });

  // ---------------- AUDIT LOGS & SYSTEM HEALTH ----------------
  router.get('/audit-logs', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const allCompanies = req.dbUser?.role === 'admin' && String(req.query.scope || '') === 'all';
      const logs = await db
        .select()
        .from(erpAuditLogs)
        .where(allCompanies ? undefined : eq(erpAuditLogs.companyId, companyId))
        .orderBy(desc(erpAuditLogs.createdAt))
        .limit(200);
      res.json({ logs });
    } catch (err) {
      safeErr(res, err, 'Failed to load audit logs.');
    }
  });

  router.get('/system-health', requireAdmin, async (_req: ErpAuthRequest, res: Response) => {
    try {
      const tableCounts = await db.execute(sql`
        SELECT 'erp_companies' AS tbl, count(*)::int AS cnt FROM erp_companies
        UNION ALL SELECT 'erp_finance_accounts', count(*)::int FROM erp_finance_accounts
        UNION ALL SELECT 'erp_journal_entries', count(*)::int FROM erp_journal_entries
        UNION ALL SELECT 'erp_invoices_bills', count(*)::int FROM erp_invoices_bills
        UNION ALL SELECT 'erp_crm_records', count(*)::int FROM erp_crm_records
        UNION ALL SELECT 'erp_projects', count(*)::int FROM erp_projects
        UNION ALL SELECT 'erp_project_tasks', count(*)::int FROM erp_project_tasks
        UNION ALL SELECT 'erp_inventory_items', count(*)::int FROM erp_inventory_items
        UNION ALL SELECT 'erp_ai_agents', count(*)::int FROM erp_ai_agents
        UNION ALL SELECT 'erp_ai_approval_queue', count(*)::int FROM erp_ai_approval_queue
        UNION ALL SELECT 'erp_records', count(*)::int FROM erp_records
        UNION ALL SELECT 'erp_audit_logs', count(*)::int FROM erp_audit_logs
      `);
      res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        tables: (tableCounts as any).rows || [],
      });
    } catch (err) {
      safeErr(res, err, 'Failed to read system health.');
    }
  });

  // ---------------- GENERIC MODULE RECORDS CRUD (ALL SUBMODULES) ----------------
  router.get('/records', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const moduleKey = String(req.query.moduleKey || '').trim();
      if (moduleKey === 'sys_admin' && req.dbUser?.role !== 'admin') {
        return res.status(403).json({ error: 'System Administration requires admin privileges.' });
      }
      const items = await listErpRecords({
        companyId,
        moduleKey: moduleKey || undefined,
        submoduleKey: String(req.query.submoduleKey || '').trim() || undefined,
        status: String(req.query.status || '').trim() || undefined,
        search: String(req.query.search || '').trim() || undefined,
      });
      res.json({ items });
    } catch (err) {
      safeErr(res, err, 'Failed to load module records.');
    }
  });

  router.post('/records', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const b = req.body || {};
      const moduleKey = String(b.moduleKey || '').trim();
      const submoduleKey = String(b.submoduleKey || '').trim();
      const title = String(b.title || '').trim();
      if (!moduleKey || !submoduleKey || !title) {
        return res.status(400).json({ error: 'Module, submodule, and title are required.' });
      }
      if (moduleKey === 'sys_admin' && req.dbUser?.role !== 'admin') {
        return res.status(403).json({ error: 'System Administration changes require admin privileges.' });
      }
      const [item] = await db
        .insert(erpRecords)
        .values({
          companyId,
          moduleKey,
          submoduleKey,
          code: String(b.code || `${moduleKey.slice(0, 2).toUpperCase()}-${Date.now().toString(36).toUpperCase().slice(-4)}`),
          title: title.slice(0, 200),
          summary: String(b.summary || '').trim().slice(0, 2000),
          status: String(b.status || 'active').trim(),
          priority: String(b.priority || 'medium').trim(),
          category: String(b.category || 'General').trim(),
          department: String(b.department || '').trim(),
          ownerEmail: String(b.ownerEmail || actor(req)).trim(),
          counterparty: String(b.counterparty || '').trim(),
          amountUsd: Number(b.amountUsd || 0) || 0,
          startDate: String(b.startDate || '').trim(),
          dueDate: String(b.dueDate || '').trim(),
          tagsJson: Array.isArray(b.tagsJson) ? b.tagsJson.map(String) : [],
          dataJson: b.dataJson && typeof b.dataJson === 'object' ? b.dataJson : {},
          createdByEmail: actor(req),
        })
        .returning();

      await logErpAudit({
        companyId,
        actorEmail: actor(req),
        action: 'create',
        moduleKey,
        submoduleKey,
        entityType: 'erp_record',
        entityId: item.id,
        summary: `Created "${item.title}" in ${moduleKey}/${submoduleKey}`,
      });
      res.status(201).json({ item });
    } catch (err) {
      safeErr(res, err, 'Failed to create record.');
    }
  });

  router.patch('/records/:id', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const id = Number(req.params.id);
      const [existing] = await db
        .select()
        .from(erpRecords)
        .where(and(eq(erpRecords.id, id), eq(erpRecords.companyId, companyId)))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Record not found.' });
      if (existing.moduleKey === 'sys_admin' && req.dbUser?.role !== 'admin') {
        return res.status(403).json({ error: 'System Administration requires admin privileges.' });
      }
      const b = req.body || {};
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      for (const k of ['title', 'summary', 'status', 'priority', 'category', 'department', 'ownerEmail', 'counterparty', 'startDate', 'dueDate'] as const) {
        if (b[k] !== undefined) updates[k] = String(b[k]).trim();
      }
      if (b.amountUsd !== undefined) updates.amountUsd = Number(b.amountUsd) || 0;
      const [item] = await db
        .update(erpRecords)
        .set(updates)
        .where(and(eq(erpRecords.id, id), eq(erpRecords.companyId, companyId)))
        .returning();
      res.json({ item });
    } catch (err) {
      safeErr(res, err, 'Failed to update record.');
    }
  });

  router.delete('/records/:id', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const id = Number(req.params.id);
      const [existing] = await db
        .select()
        .from(erpRecords)
        .where(and(eq(erpRecords.id, id), eq(erpRecords.companyId, companyId)))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Record not found.' });
      if (existing.moduleKey === 'sys_admin' && req.dbUser?.role !== 'admin') {
        return res.status(403).json({ error: 'System Administration requires admin privileges.' });
      }
      await db.delete(erpRecords).where(and(eq(erpRecords.id, id), eq(erpRecords.companyId, companyId)));
      await logErpAudit({
        companyId,
        actorEmail: actor(req),
        action: 'delete',
        moduleKey: existing.moduleKey,
        submoduleKey: existing.submoduleKey,
        entityType: 'erp_record',
        entityId: id,
        summary: `Deleted "${existing.title}"`,
      });
      res.json({ deleted: true });
    } catch (err) {
      safeErr(res, err, 'Failed to delete record.');
    }
  });

  // ---------------- MODULE 02: AI EMPLOYEE MESSAGING & OFFLINE APPROVALS ----------------
  router.get('/ai/conversations', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const agentId = req.query.agentId ? Number(req.query.agentId) : undefined;
      const conversations = await listAiConversations(companyId, agentId);
      res.json({ conversations });
    } catch (err) {
      safeErr(res, err, 'Failed to load AI conversations.');
    }
  });

  router.get('/ai/conversations/:id', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const id = Number(req.params.id);
      if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid conversation ID.' });
      const data = await getAiConversationMessages(companyId, id);
      if (!data) return res.status(404).json({ error: 'Conversation not found.' });
      res.json(data);
    } catch (err) {
      safeErr(res, err, 'Failed to load conversation messages.');
    }
  });

  router.post('/ai/conversations/send', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const b = req.body || {};
      const out = await sendAiEmployeeMessage({
        companyId,
        agentId: Number(b.agentId),
        conversationId: b.conversationId ? Number(b.conversationId) : null,
        content: String(b.content || ''),
        attachments: Array.isArray(b.attachments) ? b.attachments : [],
        requestedDeadline: typeof b.requestedDeadline === 'string' ? b.requestedDeadline : undefined,
        actorEmail: actor(req),
      });
      res.status(201).json(out);
    } catch (err) {
      safeErr(res, err, 'Failed to send message to AI employee.');
    }
  });

  router.post('/ai/approvals/:id/review', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const id = Number(req.params.id);
      const decision = String(req.body?.decision || '');
      if (!['approved', 'rejected', 'changes_requested', 'cancelled'].includes(decision)) {
        return res.status(400).json({ error: 'Decision must be approved, rejected, changes_requested, or cancelled.' });
      }
      const item = await reviewAiApprovalExtended({
        companyId,
        approvalId: id,
        decision: decision as 'approved' | 'rejected' | 'changes_requested' | 'cancelled',
        reviewNote: typeof req.body?.reviewNote === 'string' ? req.body.reviewNote : '',
        actorEmail: actor(req),
      });
      res.json({ item });
    } catch (err) {
      safeErr(res, err, 'Failed to update approval status.');
    }
  });

  router.post('/ai/approvals/:id/notify-offline', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const id = Number(req.params.id);
      const recipientEmail = String(req.body?.recipientEmail || actor(req)).trim();
      if (!recipientEmail.includes('@')) {
        return res.status(400).json({ error: 'Valid recipient email address is required.' });
      }
      const out = await sendOfflineApprovalEmail({
        companyId,
        approvalId: id,
        recipientEmail,
        escalationLevel: Number(req.body?.escalationLevel || 1),
        appOrigin: typeof req.headers?.origin === 'string' ? req.headers.origin : undefined,
        actorEmail: actor(req),
      });
      res.status(out.ok ? 200 : 400).json(out);
    } catch (err) {
      safeErr(res, err, 'Failed to send offline approval notification.');
    }
  });

  router.post('/ai/approvals/consume-token', async (req: ErpAuthRequest, res: Response) => {
    try {
      const token = String(req.body?.token || '').trim();
      if (!token) return res.status(400).json({ error: 'Approval token is required.' });
      const out = await consumeApprovalReviewToken(token, actor(req));
      if (!out) return res.status(404).json({ error: 'Approval link is invalid, expired, or already used.' });
      res.json({ approvalQueueId: out.approvalQueueId, companyId: out.companyId });
    } catch (err) {
      safeErr(res, err, 'Failed to verify approval link.');
    }
  });

  // ---------------- MODULE 03: AI MODEL COST & PERFORMANCE ANALYZER ----------------
  router.get('/ai/models/summary', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const summary = await getAiModelAnalyzerSummary(companyId);
      res.json(summary);
    } catch (err) {
      safeErr(res, err, 'Failed to load AI model analyzer summary.');
    }
  });

  router.post('/ai/models/catalog', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const model = await upsertAiModelCatalogEntry(req.body || {});
      res.status(201).json({ model });
    } catch (err) {
      safeErr(res, err, 'Failed to save model pricing entry.');
    }
  });

  router.post('/ai/models/import-usage', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const out = await importAiUsageRecords({
        companyId,
        rows: Array.isArray(req.body?.rows) ? req.body.rows : [],
        actorEmail: actor(req),
      });
      res.status(201).json(out);
    } catch (err) {
      safeErr(res, err, 'Failed to import AI usage report.');
    }
  });

  router.post('/ai/models/change-requests', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const request = await requestAiModelChange({
        companyId,
        agentId: Number(req.body?.agentId),
        toModel: String(req.body?.toModel || ''),
        reason: typeof req.body?.reason === 'string' ? req.body.reason : '',
        estimatedMonthlySavingsUsd: Number(req.body?.estimatedMonthlySavingsUsd || 0),
        actorEmail: actor(req),
      });
      res.status(201).json({ request });
    } catch (err) {
      safeErr(res, err, 'Failed to create model change request.');
    }
  });

  router.patch('/ai/models/change-requests/:id', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const decision = req.body?.decision === 'approved' ? 'approved' : req.body?.decision === 'rejected' ? 'rejected' : null;
      if (!decision) return res.status(400).json({ error: 'Decision must be approved or rejected.' });
      const request = await decideAiModelChange({
        companyId,
        requestId: Number(req.params.id),
        decision,
        reviewNote: typeof req.body?.reviewNote === 'string' ? req.body.reviewNote : '',
        actorEmail: actor(req),
      });
      res.json({ request });
    } catch (err) {
      safeErr(res, err, 'Failed to review model change request.');
    }
  });

  // ---------------- MODULE 01: AI SEO AUTOMATION CENTER ----------------
  router.get('/seo/overview', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const overview = await listSeoOverview(companyId);
      res.json(overview);
    } catch (err) {
      safeErr(res, err, 'Failed to load SEO overview.');
    }
  });

  router.post('/seo/projects', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const project = await createSeoProject({
        companyId,
        targetUrl: String(req.body?.targetUrl || ''),
        department: typeof req.body?.department === 'string' ? req.body.department : undefined,
        notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
        actorEmail: actor(req),
      });
      res.status(201).json({ project });
    } catch (err) {
      safeErr(res, err, 'Failed to add SEO website project.');
    }
  });

  router.post('/seo/projects/:id/audit', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const audit = await runLiveSeoAudit({
        companyId,
        projectId: Number(req.params.id),
        actorEmail: actor(req),
      });
      res.status(201).json({ audit });
    } catch (err) {
      safeErr(res, err, 'SEO audit failed.');
    }
  });

  router.post('/seo/keywords', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const b = req.body || {};
      const keyword = await upsertSeoKeyword({
        companyId,
        projectId: Number(b.projectId),
        keyword: String(b.keyword || ''),
        intent: typeof b.intent === 'string' ? b.intent : undefined,
        cluster: typeof b.cluster === 'string' ? b.cluster : undefined,
        searchVolume: b.searchVolume !== undefined && b.searchVolume !== '' ? Number(b.searchVolume) : null,
        difficulty: b.difficulty !== undefined && b.difficulty !== '' ? Number(b.difficulty) : null,
        cpcUsd: b.cpcUsd !== undefined && b.cpcUsd !== '' ? Number(b.cpcUsd) : null,
        currentRank: b.currentRank !== undefined && b.currentRank !== '' ? Number(b.currentRank) : null,
      });
      res.status(201).json({ keyword });
    } catch (err) {
      safeErr(res, err, 'Failed to save SEO keyword.');
    }
  });

  router.post('/seo/projects/:id/auto-optimize', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const result = await runAiAutoSeoDiscovery({
        companyId,
        projectId: Number(req.params.id),
        actorEmail: actor(req),
      });
      res.status(201).json(result);
    } catch (err) {
      safeErr(res, err, 'AI Auto-SEO discovery failed.');
    }
  });

  // ---------------- ATOMIC AFFILIATE FINANCIAL WALLET LEDGER ----------------
  router.get('/affiliates/wallets', requireAdmin, async (_req: ErpAuthRequest, res: Response) => {
    try {
      const data = await listAffiliateWalletsOverview();
      res.json(data);
    } catch (err) {
      safeErr(res, err, 'Failed to load affiliate wallet ledger.');
    }
  });

  router.post('/affiliates/wallets/credit', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const b = req.body || {};
      const agencyId = Number(b.agencyId);
      if (!Number.isInteger(agencyId) || agencyId <= 0) {
        return res.status(400).json({ error: 'Valid agencyId is required.' });
      }
      const out = await creditAffiliateWalletAtomic({
        agencyId,
        amountUsd: Number(b.amountUsd),
        entryType: b.entryType,
        referenceType: typeof b.referenceType === 'string' ? b.referenceType : undefined,
        referenceId: typeof b.referenceId === 'string' ? b.referenceId : undefined,
        idempotencyKey: typeof b.idempotencyKey === 'string' ? b.idempotencyKey : undefined,
        note: typeof b.note === 'string' ? b.note : undefined,
        actorEmail: actor(req),
      });
      res.status(out.duplicate ? 200 : 201).json(out);
    } catch (err) {
      safeErr(res, err, 'Failed to credit affiliate wallet.');
    }
  });

  router.post('/affiliates/payout-requests', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const b = req.body || {};
      const agencyId = Number(b.agencyId);
      const method = b.payoutMethod === 'bank' || b.payoutMethod === 'wise' ? b.payoutMethod : 'usdc';
      const out = await requestAffiliatePayoutAtomic({
        agencyId,
        amountUsd: Number(b.amountUsd),
        payoutMethod: method,
        payoutAddress: String(b.payoutAddress || ''),
        note: typeof b.note === 'string' ? b.note : undefined,
        actorEmail: actor(req),
      });
      res.status(201).json(out);
    } catch (err) {
      safeErr(res, err, 'Failed to create payout request.');
    }
  });

  router.post('/affiliates/payout-requests/:id/process', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const decision = String(req.body?.decision || '');
      if (!['approved', 'paid', 'rejected'].includes(decision)) {
        return res.status(400).json({ error: 'Decision must be approved, paid, or rejected.' });
      }
      const out = await processAffiliatePayoutRequestAtomic({
        requestId: id,
        decision: decision as 'approved' | 'paid' | 'rejected',
        txReference: typeof req.body?.txReference === 'string' ? req.body.txReference : undefined,
        adminNote: typeof req.body?.adminNote === 'string' ? req.body.adminNote : undefined,
        actorEmail: actor(req),
      });
      res.json(out);
    } catch (err) {
      safeErr(res, err, 'Failed to process payout request.');
    }
  });

  router.post('/affiliates/wallets/apply-subscription', requireAdmin, async (req: ErpAuthRequest, res: Response) => {
    try {
      const b = req.body || {};
      const agencyId = Number(b.agencyId);
      if (!Number.isInteger(agencyId) || agencyId <= 0) {
        return res.status(400).json({ error: 'Valid agencyId is required.' });
      }
      const pkgSlug = b.packageSlug === 'vip' ? 'vip' : 'pro';
      const out = await applyAffiliateWalletToSubscriptionAtomic({
        agencyId,
        memberEmail: String(b.memberEmail || ''),
        packageSlug: pkgSlug,
        durationDays: Number(b.durationDays || 30),
        amountUsd: Number(b.amountUsd),
        idempotencyKey: typeof b.idempotencyKey === 'string' ? b.idempotencyKey : undefined,
        note: typeof b.note === 'string' ? b.note : undefined,
        actorEmail: actor(req),
      });
      if ('member' in out && out.member?.id) {
        invalidateUserByIdCache(out.member.id);
        invalidateAccessControlCaches(out.member.id);
      }
      res.status(out.duplicate ? 200 : 201).json(out);
    } catch (err) {
      safeErr(res, err, 'Failed to apply affiliate wallet balance to subscription.');
    }
  });

  // ---------------- UNIFIED COMPANY MONTHLY REPORTING CENTER ----------------
  router.get('/monthly-reports', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const periodMonth = typeof req.query.periodMonth === 'string' ? req.query.periodMonth : undefined;
      const [reports, preview] = await Promise.all([
        listCompanyMonthlyReports(companyId),
        buildCompanyMonthlySnapshot(companyId, periodMonth),
      ]);
      res.json({ reports, preview });
    } catch (err) {
      safeErr(res, err, 'Failed to load company monthly reports.');
    }
  });

  router.post('/monthly-reports', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const periodMonth = typeof req.body?.periodMonth === 'string' ? req.body.periodMonth : undefined;
      const report = await generateAndSaveMonthlyReport(companyId, periodMonth, actor(req));
      res.status(201).json({ report });
    } catch (err) {
      safeErr(res, err, 'Failed to generate monthly report.');
    }
  });

  // ---------------- CROSS-MODULE UNIFIED TASK & APPROVAL INBOX ----------------
  router.get('/inbox', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const isAdminUser = req.dbUser?.role === 'admin';
      const snapshot = await getUnifiedInboxSnapshot(companyId, isAdminUser);
      res.json(snapshot);
    } catch (err) {
      safeErr(res, err, 'Failed to load unified inbox.');
    }
  });

  // ---------------- AI WORKFORCE LEAD & DATA SHEETS ----------------
  router.get('/sheets/templates', (_req: ErpAuthRequest, res: Response) => {
    res.json({ templates: SHEET_TEMPLATES });
  });

  router.get('/sheets', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const sheets = await listSheetsWithCounts(companyId, actor(req));
      res.json({ sheets, templates: SHEET_TEMPLATES });
    } catch (err) {
      safeErr(res, err, 'Failed to load AI sheets.');
    }
  });

  router.post('/sheets', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const b = req.body || {};
      const sheet = await createSheet({
        companyId,
        title: String(b.title || ''),
        sheetType: b.sheetType,
        description: typeof b.description === 'string' ? b.description : undefined,
        assignedAgentId: b.assignedAgentId ? Number(b.assignedAgentId) : null,
        customColumns: Array.isArray(b.customColumns) ? b.customColumns : undefined,
        actorEmail: actor(req),
      });
      res.status(201).json({ sheet });
    } catch (err) {
      safeErr(res, err, 'Failed to create sheet.');
    }
  });

  router.delete('/sheets/:id', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const deleted = await deleteSheet(companyId, Number(req.params.id), actor(req));
      res.json({ deleted });
    } catch (err) {
      safeErr(res, err, 'Failed to delete sheet.');
    }
  });

  router.get('/sheets/:id/rows', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const out = await listSheetRows(companyId, Number(req.params.id));
      res.json(out);
    } catch (err) {
      safeErr(res, err, 'Failed to load sheet rows.');
    }
  });

  router.post('/sheets/:id/rows', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const b = req.body || {};
      const row = await addManualSheetRow({
        companyId,
        sheetId: Number(req.params.id),
        data: b.data && typeof b.data === 'object' ? b.data : {},
        status: typeof b.status === 'string' ? b.status : undefined,
        notes: typeof b.notes === 'string' ? b.notes : undefined,
        sourceUrl: typeof b.sourceUrl === 'string' ? b.sourceUrl : undefined,
        actorEmail: actor(req),
      });
      res.status(201).json({ row });
    } catch (err) {
      safeErr(res, err, 'Failed to add row.');
    }
  });

  router.patch('/sheets/rows/:rowId', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const b = req.body || {};
      const row = await updateSheetRow({
        companyId,
        rowId: Number(req.params.rowId),
        data: b.data && typeof b.data === 'object' ? b.data : undefined,
        status: typeof b.status === 'string' ? b.status : undefined,
        notes: typeof b.notes === 'string' ? b.notes : undefined,
        confidence: typeof b.confidence === 'string' ? b.confidence : undefined,
      });
      res.json({ row });
    } catch (err) {
      safeErr(res, err, 'Failed to update row.');
    }
  });

  router.delete('/sheets/rows/:rowId', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const deleted = await deleteSheetRow(companyId, Number(req.params.rowId));
      res.json({ deleted });
    } catch (err) {
      safeErr(res, err, 'Failed to delete row.');
    }
  });

  router.post('/sheets/:id/import-csv', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const out = await importCsvRowsToSheet({
        companyId,
        sheetId: Number(req.params.id),
        rows: Array.isArray(req.body?.rows) ? req.body.rows : [],
        actorEmail: actor(req),
      });
      res.status(201).json(out);
    } catch (err) {
      safeErr(res, err, 'Failed to import CSV rows.');
    }
  });

  router.post('/sheets/:id/ai-collect', async (req: ErpAuthRequest, res: Response) => {
    try {
      const companyId = await companyOf(req);
      const b = req.body || {};
      const result = await runAiCollectIntoSheet({
        companyId,
        sheetId: Number(req.params.id),
        agentId: b.agentId ? Number(b.agentId) : null,
        instruction: String(b.instruction || ''),
        sourceUrl: typeof b.sourceUrl === 'string' ? b.sourceUrl : undefined,
        rawText: typeof b.rawText === 'string' ? b.rawText : undefined,
        actorEmail: actor(req),
      });
      res.status(201).json(result);
    } catch (err) {
      safeErr(res, err, 'AI sheet collection failed.');
    }
  });

  return router;
}
