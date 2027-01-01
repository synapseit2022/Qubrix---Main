import { and, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  affiliateWalletLedger,
  affiliateWallets,
  agencyPayoutRequests,
  aiModelChangeRequests,
  companyMonthlyReports,
  erpAiAgents,
  erpAiApprovalQueue,
  erpCompanies,
  erpCrmRecords,
  erpInventoryItems,
  erpInvoicesBills,
  erpJournalEntries,
  erpProjectTasks,
  erpProjects,
  governanceApprovalRequests,
  marketingAgencies,
  preloginCheckoutOrders,
  seoAudits,
  seoKeywords,
  seoProjects,
  subscriptionPayments,
  supportTickets,
  upgradeRequests,
  users,
  aiUsageRecords,
} from '../../src/db/schema.ts';
import { logErpAudit } from './enterpriseService.ts';

function roundMoney(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

// ============================================================================
// 1. ATOMIC AFFILIATE FINANCIAL WALLET LEDGER & PAYOUT APPROVAL WORKFLOW
// ============================================================================

export async function listAffiliateWalletsOverview() {
  const [agencies, wallets, ledger, payoutRequests] = await Promise.all([
    db
      .select({
        id: marketingAgencies.id,
        name: marketingAgencies.name,
        contactEmail: marketingAgencies.contactEmail,
        status: marketingAgencies.status,
      })
      .from(marketingAgencies)
      .orderBy(marketingAgencies.id),
    db.select().from(affiliateWallets),
    db.select().from(affiliateWalletLedger).orderBy(desc(affiliateWalletLedger.createdAt)).limit(120),
    db.select().from(agencyPayoutRequests).orderBy(desc(agencyPayoutRequests.createdAt)).limit(100),
  ]);

  const walletByAgency = new Map(wallets.map((w) => [w.agencyId, w]));
  const agencyNameMap = new Map(agencies.map((a) => [a.id, a.name]));

  const rows = agencies.map((ag) => {
    const w = walletByAgency.get(ag.id);
    return {
      agencyId: ag.id,
      agencyName: ag.name,
      contactEmail: ag.contactEmail,
      status: ag.status,
      currency: w?.currency || 'USD',
      availableUsd: roundMoney(w?.availableUsd || 0),
      pendingHoldUsd: roundMoney(w?.pendingHoldUsd || 0),
      lifetimeEarnedUsd: roundMoney(w?.lifetimeEarnedUsd || 0),
      lifetimePaidUsd: roundMoney(w?.lifetimePaidUsd || 0),
      updatedAt: w?.updatedAt ? w.updatedAt.toISOString() : null,
    };
  });

  const totals = {
    totalAvailableUsd: roundMoney(rows.reduce((s, r) => s + r.availableUsd, 0)),
    totalPendingHoldUsd: roundMoney(rows.reduce((s, r) => s + r.pendingHoldUsd, 0)),
    totalLifetimeEarnedUsd: roundMoney(rows.reduce((s, r) => s + r.lifetimeEarnedUsd, 0)),
    totalLifetimePaidUsd: roundMoney(rows.reduce((s, r) => s + r.lifetimePaidUsd, 0)),
    pendingRequestsCount: payoutRequests.filter((p) => p.status === 'requested' || p.status === 'approved').length,
  };

  return {
    totals,
    wallets: rows,
    ledger: ledger.map((l) => ({
      ...l,
      agencyName: agencyNameMap.get(l.agencyId) || `Agency #${l.agencyId}`,
      createdAt: l.createdAt.toISOString(),
    })),
    payoutRequests: payoutRequests.map((p) => ({
      ...p,
      agencyName: agencyNameMap.get(p.agencyId) || `Agency #${p.agencyId}`,
      processedAt: p.processedAt ? p.processedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}

export async function creditAffiliateWalletAtomic(input: {
  agencyId: number;
  amountUsd: number;
  entryType?: 'commission_credit' | 'adjustment_credit' | 'refund_clawback';
  referenceType?: string;
  referenceId?: string;
  idempotencyKey?: string;
  note?: string;
  actorEmail: string;
}) {
  const amount = roundMoney(Number(input.amountUsd || 0));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be greater than zero.');
  }
  const entryType =
    input.entryType === 'adjustment_credit' || input.entryType === 'refund_clawback'
      ? input.entryType
      : 'commission_credit';
  const idempotencyKey = String(
    input.idempotencyKey || `${entryType}:${input.agencyId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`
  ).slice(0, 140);

  return db.transaction(async (tx) => {
    const [agency] = await tx
      .select({ id: marketingAgencies.id, name: marketingAgencies.name })
      .from(marketingAgencies)
      .where(eq(marketingAgencies.id, input.agencyId))
      .limit(1);
    if (!agency) throw new Error('Affiliate agency not found.');

    // Idempotency guard: return existing ledger entry if already processed
    const [dup] = await tx
      .select()
      .from(affiliateWalletLedger)
      .where(eq(affiliateWalletLedger.idempotencyKey, idempotencyKey))
      .limit(1);
    if (dup) return { duplicate: true, ledgerEntry: dup };

    // Ensure wallet row exists, then lock it FOR UPDATE
    await tx
      .insert(affiliateWallets)
      .values({ agencyId: input.agencyId, currency: 'USD' })
      .onConflictDoNothing({ target: affiliateWallets.agencyId });

    const lockedRes = await tx.execute(
      sql`SELECT id, available_usd, pending_hold_usd, lifetime_earned_usd, lifetime_paid_usd FROM affiliate_wallets WHERE agency_id = ${input.agencyId} FOR UPDATE`
    );
    const locked = (lockedRes.rows?.[0] || {}) as Record<string, unknown>;
    const curAvail = roundMoney(Number(locked.available_usd || 0));
    const curHold = roundMoney(Number(locked.pending_hold_usd || 0));
    const curEarned = roundMoney(Number(locked.lifetime_earned_usd || 0));

    let nextAvail = curAvail;
    let nextEarned = curEarned;
    let signedAmount = amount;

    if (entryType === 'refund_clawback') {
      if (curAvail < amount) {
        throw new Error(`Insufficient available balance ($${curAvail.toFixed(2)}) for clawback of $${amount.toFixed(2)}.`);
      }
      nextAvail = roundMoney(curAvail - amount);
      signedAmount = -amount;
    } else {
      nextAvail = roundMoney(curAvail + amount);
      nextEarned = roundMoney(curEarned + amount);
    }

    const [wallet] = await tx
      .update(affiliateWallets)
      .set({
        availableUsd: nextAvail,
        lifetimeEarnedUsd: nextEarned,
        updatedAt: new Date(),
      })
      .where(eq(affiliateWallets.agencyId, input.agencyId))
      .returning();

    const [ledgerEntry] = await tx
      .insert(affiliateWalletLedger)
      .values({
        agencyId: input.agencyId,
        entryType,
        amountUsd: signedAmount,
        balanceAfterUsd: nextAvail,
        holdAfterUsd: curHold,
        referenceType: String(input.referenceType || 'admin_adjustment').slice(0, 48),
        referenceId: String(input.referenceId || '').slice(0, 80),
        idempotencyKey,
        note: String(input.note || '').slice(0, 300),
        actorEmail: input.actorEmail,
      })
      .returning();

    return { duplicate: false, wallet, ledgerEntry };
  });
}

export async function requestAffiliatePayoutAtomic(input: {
  agencyId: number;
  amountUsd: number;
  payoutMethod: 'usdc' | 'bank' | 'wise';
  payoutAddress: string;
  note?: string;
  actorEmail: string;
}) {
  const amount = roundMoney(Number(input.amountUsd || 0));
  if (!Number.isFinite(amount) || amount < 1) {
    throw new Error('Payout request amount must be at least $1.00.');
  }
  const address = String(input.payoutAddress || '').trim().slice(0, 200);
  if (address.length < 4) {
    throw new Error('Valid payout address or account reference is required.');
  }

  return db.transaction(async (tx) => {
    await tx
      .insert(affiliateWallets)
      .values({ agencyId: input.agencyId, currency: 'USD' })
      .onConflictDoNothing({ target: affiliateWallets.agencyId });

    const lockedRes = await tx.execute(
      sql`SELECT id, available_usd, pending_hold_usd FROM affiliate_wallets WHERE agency_id = ${input.agencyId} FOR UPDATE`
    );
    const locked = (lockedRes.rows?.[0] || {}) as Record<string, unknown>;
    const curAvail = roundMoney(Number(locked.available_usd || 0));
    const curHold = roundMoney(Number(locked.pending_hold_usd || 0));

    if (curAvail < amount) {
      throw new Error(`Insufficient available wallet balance ($${curAvail.toFixed(2)} available, $${amount.toFixed(2)} requested).`);
    }

    const nextAvail = roundMoney(curAvail - amount);
    const nextHold = roundMoney(curHold + amount);

    const [requestRow] = await tx
      .insert(agencyPayoutRequests)
      .values({
        agencyId: input.agencyId,
        amountUsd: amount,
        payoutMethod: input.payoutMethod,
        payoutAddress: address,
        note: String(input.note || '').slice(0, 300),
        status: 'requested',
      })
      .returning();

    const [wallet] = await tx
      .update(affiliateWallets)
      .set({
        availableUsd: nextAvail,
        pendingHoldUsd: nextHold,
        updatedAt: new Date(),
      })
      .where(eq(affiliateWallets.agencyId, input.agencyId))
      .returning();

    await tx.insert(affiliateWalletLedger).values({
      agencyId: input.agencyId,
      entryType: 'payout_hold',
      amountUsd: -amount,
      balanceAfterUsd: nextAvail,
      holdAfterUsd: nextHold,
      referenceType: 'payout_request',
      referenceId: String(requestRow.id),
      idempotencyKey: `payout_hold:${requestRow.id}`,
      note: `Hold placed for payout request #${requestRow.id} (${input.payoutMethod.toUpperCase()})`,
      actorEmail: input.actorEmail,
    });

    return { wallet, request: requestRow };
  });
}

export async function processAffiliatePayoutRequestAtomic(input: {
  requestId: number;
  decision: 'approved' | 'paid' | 'rejected';
  txReference?: string;
  adminNote?: string;
  actorEmail: string;
}) {
  return db.transaction(async (tx) => {
    const reqRes = await tx.execute(
      sql`SELECT id, agency_id, amount_usd, status FROM agency_payout_requests WHERE id = ${input.requestId} FOR UPDATE`
    );
    const reqRow = reqRes.rows?.[0] as
      | { id: number; agency_id: number; amount_usd: number; status: string }
      | undefined;
    if (!reqRow) throw new Error('Payout request not found.');

    if (reqRow.status === 'paid' || reqRow.status === 'rejected') {
      throw new Error(`Payout request #${reqRow.id} is already finalized (${reqRow.status}).`);
    }

    const amount = roundMoney(Number(reqRow.amount_usd || 0));
    const agencyId = Number(reqRow.agency_id);

    await tx
      .insert(affiliateWallets)
      .values({ agencyId, currency: 'USD' })
      .onConflictDoNothing({ target: affiliateWallets.agencyId });

    const wRes = await tx.execute(
      sql`SELECT id, available_usd, pending_hold_usd, lifetime_paid_usd FROM affiliate_wallets WHERE agency_id = ${agencyId} FOR UPDATE`
    );
    const wRow = (wRes.rows?.[0] || {}) as Record<string, unknown>;
    const curAvail = roundMoney(Number(wRow.available_usd || 0));
    const curHold = roundMoney(Number(wRow.pending_hold_usd || 0));
    const curPaid = roundMoney(Number(wRow.lifetime_paid_usd || 0));

    let nextAvail = curAvail;
    let nextHold = curHold;
    let nextPaid = curPaid;

    if (input.decision === 'paid') {
      const deductFromHold = Math.min(curHold, amount);
      const remainder = roundMoney(amount - deductFromHold);
      if (remainder > curAvail) {
        throw new Error('Wallet hold and available balance are insufficient to settle this payout.');
      }
      nextHold = roundMoney(curHold - deductFromHold);
      nextAvail = roundMoney(curAvail - remainder);
      nextPaid = roundMoney(curPaid + amount);

      await tx
        .update(affiliateWallets)
        .set({
          availableUsd: nextAvail,
          pendingHoldUsd: nextHold,
          lifetimePaidUsd: nextPaid,
          updatedAt: new Date(),
        })
        .where(eq(affiliateWallets.agencyId, agencyId));

      await tx
        .insert(affiliateWalletLedger)
        .values({
          agencyId,
          entryType: 'payout_paid',
          amountUsd: -amount,
          balanceAfterUsd: nextAvail,
          holdAfterUsd: nextHold,
          referenceType: 'payout_request',
          referenceId: String(reqRow.id),
          idempotencyKey: `payout_paid:${reqRow.id}`,
          note: `Payout #${reqRow.id} settled. Ref: ${String(input.txReference || 'none').slice(0, 100)}`,
          actorEmail: input.actorEmail,
        })
        .onConflictDoNothing({ target: affiliateWalletLedger.idempotencyKey });
    } else if (input.decision === 'rejected') {
      const releaseAmt = Math.min(curHold, amount);
      nextHold = roundMoney(curHold - releaseAmt);
      nextAvail = roundMoney(curAvail + releaseAmt);

      await tx
        .update(affiliateWallets)
        .set({
          availableUsd: nextAvail,
          pendingHoldUsd: nextHold,
          updatedAt: new Date(),
        })
        .where(eq(affiliateWallets.agencyId, agencyId));

      await tx
        .insert(affiliateWalletLedger)
        .values({
          agencyId,
          entryType: 'payout_release',
          amountUsd: releaseAmt,
          balanceAfterUsd: nextAvail,
          holdAfterUsd: nextHold,
          referenceType: 'payout_request',
          referenceId: String(reqRow.id),
          idempotencyKey: `payout_release:${reqRow.id}`,
          note: `Payout #${reqRow.id} rejected — hold released. ${String(input.adminNote || '').slice(0, 160)}`,
          actorEmail: input.actorEmail,
        })
        .onConflictDoNothing({ target: affiliateWalletLedger.idempotencyKey });
    }

    const [updatedReq] = await tx
      .update(agencyPayoutRequests)
      .set({
        status: input.decision,
        txReference:
          input.txReference !== undefined ? String(input.txReference).trim().slice(0, 120) : undefined,
        adminNote:
          input.adminNote !== undefined ? String(input.adminNote).trim().slice(0, 300) : undefined,
        processedByEmail: input.actorEmail,
        processedAt: new Date(),
      })
      .where(eq(agencyPayoutRequests.id, reqRow.id))
      .returning();

    return { request: updatedReq, walletAfter: { availableUsd: nextAvail, pendingHoldUsd: nextHold, lifetimePaidUsd: nextPaid } };
  });
}

export async function applyAffiliateWalletToSubscriptionAtomic(input: {
  agencyId: number;
  memberEmail: string;
  packageSlug: 'pro' | 'vip';
  durationDays: number;
  amountUsd: number;
  idempotencyKey?: string;
  note?: string;
  actorEmail: string;
}) {
  const amount = roundMoney(Number(input.amountUsd || 0));
  const durationDays = Math.max(1, Math.min(730, Math.round(Number(input.durationDays || 30))));
  const pkgSlug = input.packageSlug === 'vip' ? 'vip' : 'pro';
  const emailNorm = String(input.memberEmail || '').trim().toLowerCase();
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Subscription credit amount must be greater than zero.');
  }
  if (!emailNorm || !emailNorm.includes('@')) {
    throw new Error('Valid member email address is required.');
  }
  const idempotencyKey = String(
    input.idempotencyKey || `sub_credit:${input.agencyId}:${emailNorm}:${pkgSlug}:${durationDays}:${amount}:${Math.floor(Date.now() / 5000)}`
  ).slice(0, 140);

  return db.transaction(async (tx) => {
    const [dup] = await tx
      .select()
      .from(affiliateWalletLedger)
      .where(eq(affiliateWalletLedger.idempotencyKey, idempotencyKey))
      .limit(1);
    if (dup) return { duplicate: true, ledgerEntry: dup };

    const [member] = await tx
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${emailNorm}`)
      .limit(1);
    if (!member) {
      throw new Error(`No member account found for ${emailNorm}.`);
    }

    await tx
      .insert(affiliateWallets)
      .values({ agencyId: input.agencyId, currency: 'USD' })
      .onConflictDoNothing({ target: affiliateWallets.agencyId });

    const lockedRes = await tx.execute(
      sql`SELECT id, available_usd, pending_hold_usd, lifetime_paid_usd FROM affiliate_wallets WHERE agency_id = ${input.agencyId} FOR UPDATE`
    );
    const locked = (lockedRes.rows?.[0] || {}) as Record<string, unknown>;
    const curAvail = roundMoney(Number(locked.available_usd || 0));
    const curHold = roundMoney(Number(locked.pending_hold_usd || 0));
    const curPaid = roundMoney(Number(locked.lifetime_paid_usd || 0));

    if (curAvail < amount) {
      const remaining = roundMoney(amount - curAvail);
      throw new Error(
        `Insufficient approved wallet balance ($${curAvail.toFixed(2)} available; $${remaining.toFixed(2)} remaining payable).`
      );
    }

    const nextAvail = roundMoney(curAvail - amount);
    const nextPaid = roundMoney(curPaid + amount);
    const now = new Date();
    const baseDate =
      member.subscriptionExpiresAt && member.subscriptionExpiresAt.getTime() > now.getTime()
        ? member.subscriptionExpiresAt
        : now;
    const nextExpiry = new Date(baseDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

    await tx
      .update(affiliateWallets)
      .set({
        availableUsd: nextAvail,
        lifetimePaidUsd: nextPaid,
        updatedAt: now,
      })
      .where(eq(affiliateWallets.agencyId, input.agencyId));

    const [ledgerEntry] = await tx
      .insert(affiliateWalletLedger)
      .values({
        agencyId: input.agencyId,
        entryType: 'subscription_credit',
        amountUsd: -amount,
        balanceAfterUsd: nextAvail,
        holdAfterUsd: curHold,
        referenceType: 'subscription',
        referenceId: `${member.id}:${pkgSlug}:${durationDays}d`,
        idempotencyKey,
        note: `Applied $${amount.toFixed(2)} to ${emailNorm} (${pkgSlug.toUpperCase()} +${durationDays}d). ${String(input.note || '').slice(0, 140)}`,
        actorEmail: input.actorEmail,
      })
      .returning();

    const [updatedMember] = await tx
      .update(users)
      .set({
        packageSlug: member.packageSlug === 'vip' ? 'vip' : pkgSlug,
        subscriptionExpiresAt: nextExpiry,
      })
      .where(eq(users.id, member.id))
      .returning({
        id: users.id,
        email: users.email,
        packageSlug: users.packageSlug,
        subscriptionExpiresAt: users.subscriptionExpiresAt,
      });

    return {
      duplicate: false,
      ledgerEntry,
      member: {
        ...updatedMember,
        subscriptionExpiresAt: updatedMember.subscriptionExpiresAt
          ? updatedMember.subscriptionExpiresAt.toISOString()
          : null,
      },
      walletAfter: { availableUsd: nextAvail, pendingHoldUsd: curHold, lifetimePaidUsd: nextPaid },
    };
  });
}

// ============================================================================
// 2. UNIFIED COMPANY MONTHLY REPORTING CENTER
// ============================================================================

function parsePeriodMonthRange(periodMonth?: string): { period: string; start: Date; end: Date } {
  const clean = String(periodMonth || '').trim();
  const match = clean.match(/^(\d{4})-(\d{2})$/);
  const now = new Date();
  const year = match ? Number(match[1]) : now.getUTCFullYear();
  const month = match ? Math.max(1, Math.min(12, Number(match[2]))) : now.getUTCMonth() + 1;
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0));
  return {
    period: `${year}-${String(month).padStart(2, '0')}`,
    start,
    end,
  };
}

export async function buildCompanyMonthlySnapshot(companyId: number, periodMonth?: string) {
  const { period, start, end } = parsePeriodMonthRange(periodMonth);
  const startDateStr = start.toISOString().slice(0, 10);
  const endDateStr = end.toISOString().slice(0, 10);

  const [
    [company],
    journals,
    invoices,
    crm,
    projects,
    tasks,
    inventory,
    aiAgents,
    aiApprovals,
    aiUsage,
    seoProj,
    seoAud,
    seoKw,
    subPays,
    affLedger,
  ] = await Promise.all([
    db.select().from(erpCompanies).where(eq(erpCompanies.id, companyId)).limit(1),
    db
      .select()
      .from(erpJournalEntries)
      .where(
        and(
          eq(erpJournalEntries.companyId, companyId),
          gte(erpJournalEntries.entryDate, startDateStr),
          lt(erpJournalEntries.entryDate, endDateStr)
        )
      ),
    db.select().from(erpInvoicesBills).where(eq(erpInvoicesBills.companyId, companyId)),
    db.select().from(erpCrmRecords).where(eq(erpCrmRecords.companyId, companyId)),
    db.select().from(erpProjects).where(eq(erpProjects.companyId, companyId)),
    db.select().from(erpProjectTasks).where(eq(erpProjectTasks.companyId, companyId)),
    db.select().from(erpInventoryItems).where(eq(erpInventoryItems.companyId, companyId)),
    db.select().from(erpAiAgents).where(eq(erpAiAgents.companyId, companyId)),
    db
      .select()
      .from(erpAiApprovalQueue)
      .where(
        and(
          eq(erpAiApprovalQueue.companyId, companyId),
          gte(erpAiApprovalQueue.createdAt, start),
          lt(erpAiApprovalQueue.createdAt, end)
        )
      ),
    db
      .select()
      .from(aiUsageRecords)
      .where(
        and(
          eq(aiUsageRecords.companyId, companyId),
          gte(aiUsageRecords.recordedAt, start),
          lt(aiUsageRecords.recordedAt, end)
        )
      ),
    db.select().from(seoProjects).where(eq(seoProjects.companyId, companyId)),
    db
      .select()
      .from(seoAudits)
      .where(and(eq(seoAudits.companyId, companyId), gte(seoAudits.createdAt, start), lt(seoAudits.createdAt, end))),
    db.select().from(seoKeywords).where(eq(seoKeywords.companyId, companyId)),
    db
      .select()
      .from(subscriptionPayments)
      .where(
        and(
          eq(subscriptionPayments.status, 'completed'),
          gte(subscriptionPayments.createdAt, start),
          lt(subscriptionPayments.createdAt, end)
        )
      ),
    db
      .select()
      .from(affiliateWalletLedger)
      .where(and(gte(affiliateWalletLedger.createdAt, start), lt(affiliateWalletLedger.createdAt, end))),
  ]);

  const incomeUsd = roundMoney(
    journals.filter((j) => j.entryType === 'income').reduce((s, j) => s + Number(j.amountUsd || 0), 0)
  );
  const expenseUsd = roundMoney(
    journals
      .filter((j) => j.entryType === 'expense' || j.entryType === 'payroll')
      .reduce((s, j) => s + Number(j.amountUsd || 0), 0)
  );
  const payrollUsd = roundMoney(
    journals.filter((j) => j.entryType === 'payroll').reduce((s, j) => s + Number(j.amountUsd || 0), 0)
  );
  const subscriptionRevenueUsd = roundMoney(subPays.reduce((s, p) => s + Number(p.amountUsd || 0), 0));
  const affiliatePayoutsUsd = roundMoney(
    affLedger
      .filter((l) => l.entryType === 'payout_paid')
      .reduce((s, l) => s + Math.abs(Number(l.amountUsd || 0)), 0)
  );
  const aiTokensTotal = aiUsage.reduce(
    (s, u) => s + Number(u.inputTokens || 0) + Number(u.outputTokens || 0),
    0
  );
  const aiCostUsd = roundMoney(aiUsage.reduce((s, u) => s + Number(u.costUsd || 0), 0));
  const avgSeoScore =
    seoAud.length > 0 ? Math.round(seoAud.reduce((s, a) => s + Number(a.score || 0), 0) / seoAud.length) : null;

  return {
    periodMonth: period,
    generatedAt: new Date().toISOString(),
    company: {
      id: companyId,
      name: company?.name || `Company #${companyId}`,
      code: company?.code || 'HQ',
      currency: company?.currency || 'USD',
    },
    finance: {
      incomeUsd,
      expenseUsd,
      payrollUsd,
      netProfitUsd: roundMoney(incomeUsd - expenseUsd),
      openInvoicesCount: invoices.filter((i) => i.docType === 'invoice' && i.status !== 'paid').length,
      openBillsCount: invoices.filter((i) => i.docType === 'bill' && i.status !== 'paid').length,
      subscriptionRevenueUsd,
      subscriptionPaymentsCount: subPays.length,
      affiliatePayoutsPaidUsd: affiliatePayoutsUsd,
    },
    crm: {
      totalRecords: crm.length,
      customers: crm.filter((c) => c.recordType === 'customer').length,
      openLeads: crm.filter((c) => c.recordType === 'lead' && c.stage !== 'won' && c.stage !== 'lost').length,
      pipelineValueUsd: roundMoney(crm.reduce((s, c) => s + Number(c.dealValueUsd || 0), 0)),
    },
    projects: {
      totalProjects: projects.length,
      activeProjects: projects.filter((p) => p.status === 'active').length,
      openTasks: tasks.filter((t) => t.status !== 'done' && t.status !== 'completed').length,
      completedTasks: tasks.filter((t) => t.status === 'done' || t.status === 'completed').length,
    },
    inventory: {
      totalItems: inventory.length,
      totalValueUsd: roundMoney(
        inventory.reduce((s, i) => s + Number(i.totalValueUsd || Number(i.quantity || 0) * Number(i.unitCostUsd || 0)), 0)
      ),
    },
    aiWorkforce: {
      totalAgents: aiAgents.length,
      activeAgents: aiAgents.filter((a) => a.status === 'active').length,
      monthlyRequests: aiUsage.length,
      monthlyTokens: aiTokensTotal,
      estimatedCostUsd: aiCostUsd,
      pendingApprovals: aiApprovals.filter((a) => a.status === 'pending' || a.status === 'changes_requested').length,
      executedApprovals: aiApprovals.filter((a) => a.status === 'executed').length,
    },
    seo: {
      websitesTracked: seoProj.length,
      auditsRun: seoAud.length,
      avgAuditScore: avgSeoScore,
      keywordsTracked: seoKw.length,
    },
  };
}

export async function generateAndSaveMonthlyReport(companyId: number, periodMonth: string | undefined, actorEmail: string) {
  const snapshot = await buildCompanyMonthlySnapshot(companyId, periodMonth);
  const title = `${snapshot.company.name} — Monthly Executive Report (${snapshot.periodMonth})`;
  const [row] = await db
    .insert(companyMonthlyReports)
    .values({
      companyId,
      periodMonth: snapshot.periodMonth,
      title,
      summaryJson: snapshot as unknown as Record<string, unknown>,
      generatedByEmail: actorEmail,
    })
    .returning();

  await logErpAudit({
    companyId,
    actorEmail,
    action: 'monthly_report_generated',
    moduleKey: '16_bi_reports',
    entityId: row.id,
    summary: `Generated unified monthly report for ${snapshot.periodMonth}.`,
  });

  return row;
}

export async function listCompanyMonthlyReports(companyId: number) {
  return db
    .select()
    .from(companyMonthlyReports)
    .where(eq(companyMonthlyReports.companyId, companyId))
    .orderBy(desc(companyMonthlyReports.createdAt))
    .limit(60);
}

// ============================================================================
// 3. CROSS-MODULE UNIFIED TASK & APPROVAL INBOX + ADMIN PENDING TASKS SUMMARY
// ============================================================================

export async function getAdminPendingTasksSummary() {
  const [
    manualOrders,
    pendingUpgrades,
    aiApprovals,
    modelChanges,
    govApprovals,
    payoutReqs,
    openTickets,
  ] = await Promise.all([
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(preloginCheckoutOrders)
      .where(eq(preloginCheckoutOrders.status, 'pending')),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(upgradeRequests)
      .where(eq(upgradeRequests.status, 'pending')),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(erpAiApprovalQueue)
      .where(inArray(erpAiApprovalQueue.status, ['pending', 'changes_requested'])),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(aiModelChangeRequests)
      .where(eq(aiModelChangeRequests.status, 'pending')),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(governanceApprovalRequests)
      .where(eq(governanceApprovalRequests.status, 'pending')),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(agencyPayoutRequests)
      .where(inArray(agencyPayoutRequests.status, ['requested', 'approved'])),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(supportTickets)
      .where(inArray(supportTickets.status, ['open', 'in_progress'])),
  ]);

  const counts = {
    pendingPayments: Number(manualOrders[0]?.cnt || 0),
    pendingUpgrades: Number(pendingUpgrades[0]?.cnt || 0),
    pendingAiApprovals: Number(aiApprovals[0]?.cnt || 0),
    pendingModelChanges: Number(modelChanges[0]?.cnt || 0),
    pendingGovernance: Number(govApprovals[0]?.cnt || 0),
    pendingPayouts: Number(payoutReqs[0]?.cnt || 0),
    openSupportTickets: Number(openTickets[0]?.cnt || 0),
  };

  return {
    ...counts,
    totalActionable:
      counts.pendingPayments +
      counts.pendingUpgrades +
      counts.pendingAiApprovals +
      counts.pendingModelChanges +
      counts.pendingGovernance +
      counts.pendingPayouts,
    updatedAt: new Date().toISOString(),
  };
}

export interface UnifiedInboxItem {
  id: string;
  source:
    | 'ai_approval'
    | 'model_change'
    | 'governance'
    | 'affiliate_payout'
    | 'project_task'
    | 'support_ticket'
    | 'manual_payment'
    | 'upgrade_request';
  entityId: number;
  title: string;
  subtitle: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: string;
  department: string;
  createdAt: string;
}

export async function getUnifiedInboxSnapshot(companyId: number, includeGlobalAdmin: boolean) {
  const [aiApps, modelReqs, projTasks, govReqs, payouts, tickets, orders, upgrades] = await Promise.all([
    db
      .select()
      .from(erpAiApprovalQueue)
      .where(
        and(
          eq(erpAiApprovalQueue.companyId, companyId),
          inArray(erpAiApprovalQueue.status, ['pending', 'changes_requested'])
        )
      )
      .orderBy(desc(erpAiApprovalQueue.createdAt))
      .limit(40),
    db
      .select()
      .from(aiModelChangeRequests)
      .where(and(eq(aiModelChangeRequests.companyId, companyId), eq(aiModelChangeRequests.status, 'pending')))
      .orderBy(desc(aiModelChangeRequests.createdAt))
      .limit(20),
    db
      .select()
      .from(erpProjectTasks)
      .where(eq(erpProjectTasks.companyId, companyId))
      .orderBy(desc(erpProjectTasks.createdAt))
      .limit(30),
    includeGlobalAdmin
      ? db
          .select()
          .from(governanceApprovalRequests)
          .where(eq(governanceApprovalRequests.status, 'pending'))
          .orderBy(desc(governanceApprovalRequests.createdAt))
          .limit(25)
      : Promise.resolve([]),
    includeGlobalAdmin
      ? db
          .select()
          .from(agencyPayoutRequests)
          .where(inArray(agencyPayoutRequests.status, ['requested', 'approved']))
          .orderBy(desc(agencyPayoutRequests.createdAt))
          .limit(25)
      : Promise.resolve([]),
    includeGlobalAdmin
      ? db
          .select()
          .from(supportTickets)
          .where(inArray(supportTickets.status, ['open', 'in_progress']))
          .orderBy(desc(supportTickets.createdAt))
          .limit(25)
      : Promise.resolve([]),
    includeGlobalAdmin
      ? db
          .select()
          .from(preloginCheckoutOrders)
          .where(eq(preloginCheckoutOrders.status, 'pending'))
          .orderBy(desc(preloginCheckoutOrders.createdAt))
          .limit(25)
      : Promise.resolve([]),
    includeGlobalAdmin
      ? db
          .select()
          .from(upgradeRequests)
          .where(eq(upgradeRequests.status, 'pending'))
          .orderBy(desc(upgradeRequests.createdAt))
          .limit(25)
      : Promise.resolve([]),
  ]);

  const items: UnifiedInboxItem[] = [
    ...aiApps.map((a) => ({
      id: `ai_approval:${a.id}`,
      source: 'ai_approval' as const,
      entityId: a.id,
      title: a.workflowName,
      subtitle: a.summary,
      priority: (a.riskLevel === 'high' ? 'high' : a.riskLevel === 'low' ? 'low' : 'medium') as UnifiedInboxItem['priority'],
      status: a.status,
      department: 'AI Workforce',
      createdAt: a.createdAt.toISOString(),
    })),
    ...modelReqs.map((m) => ({
      id: `model_change:${m.id}`,
      source: 'model_change' as const,
      entityId: m.id,
      title: `Model Switch: ${m.fromModel} → ${m.toModel}`,
      subtitle: m.reason || `Agent #${m.agentId} · Est. savings $${Number(m.estimatedMonthlySavingsUsd || 0).toFixed(2)}/mo`,
      priority: 'medium' as const,
      status: m.status,
      department: 'AI Engineering',
      createdAt: m.createdAt.toISOString(),
    })),
    ...projTasks
      .filter((t) => t.status !== 'done' && t.status !== 'completed')
      .map((t) => ({
        id: `project_task:${t.id}`,
        source: 'project_task' as const,
        entityId: t.id,
        title: t.title,
        subtitle: t.dueDate ? `Due ${t.dueDate} · Assignee: ${t.assigneeEmail || 'Unassigned'}` : `Assignee: ${t.assigneeEmail || 'Unassigned'}`,
        priority: (t.priority === 'critical' ? 'urgent' : t.priority === 'high' ? 'high' : t.priority === 'low' ? 'low' : 'medium') as UnifiedInboxItem['priority'],
        status: t.status,
        department: 'Projects',
        createdAt: t.createdAt.toISOString(),
      })),
    ...govReqs.map((g) => ({
      id: `governance:${g.id}`,
      source: 'governance' as const,
      entityId: g.id,
      title: `Governance: ${g.title || g.targetKey || g.actionType}`,
      subtitle: g.reason || `Action: ${g.actionType}`,
      priority: 'high' as const,
      status: g.status,
      department: 'Governance',
      createdAt: g.createdAt.toISOString(),
    })),
    ...payouts.map((p) => ({
      id: `affiliate_payout:${p.id}`,
      source: 'affiliate_payout' as const,
      entityId: p.id,
      title: `Affiliate Payout #${p.id} — $${Number(p.amountUsd || 0).toFixed(2)}`,
      subtitle: `${p.payoutMethod.toUpperCase()} · ${p.payoutAddress}`,
      priority: 'high' as const,
      status: p.status,
      department: 'Finance / Affiliates',
      createdAt: p.createdAt.toISOString(),
    })),
    ...tickets.map((tk) => ({
      id: `support_ticket:${tk.id}`,
      source: 'support_ticket' as const,
      entityId: tk.id,
      title: `${tk.ticketNumber}: ${tk.subject}`,
      subtitle: `${tk.departmentName} · ${tk.userEmail}`,
      priority: (tk.priority === 'urgent' ? 'urgent' : tk.priority === 'high' ? 'high' : tk.priority === 'low' ? 'low' : 'medium') as UnifiedInboxItem['priority'],
      status: tk.status,
      department: 'Support',
      createdAt: tk.createdAt.toISOString(),
    })),
    ...orders.map((o) => ({
      id: `manual_payment:${o.id}`,
      source: 'manual_payment' as const,
      entityId: o.id,
      title: `Payment Verification: ${o.orderRef} ($${Number(o.amountUsd || 0).toFixed(2)})`,
      subtitle: `${o.packageSlug.toUpperCase()} (${o.billingCycle}) · ${o.paymentChannel} · ${o.buyerEmail}`,
      priority: 'high' as const,
      status: o.status,
      department: 'Billing',
      createdAt: o.createdAt.toISOString(),
    })),
    ...upgrades.map((u) => ({
      id: `upgrade_request:${u.id}`,
      source: 'upgrade_request' as const,
      entityId: u.id,
      title: `Upgrade Request #${u.id} → ${u.requestedPackageSlug.toUpperCase()}`,
      subtitle: u.note || `User #${u.userId}`,
      priority: 'medium' as const,
      status: u.status,
      department: 'Billing',
      createdAt: u.createdAt.toISOString(),
    })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const bySource = items.reduce<Record<string, number>>((acc, item) => {
    acc[item.source] = (acc[item.source] || 0) + 1;
    return acc;
  }, {});

  return {
    total: items.length,
    bySource,
    items,
  };
}
