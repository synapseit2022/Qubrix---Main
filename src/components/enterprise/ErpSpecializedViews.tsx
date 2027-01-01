import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ErpAiAgentDTO,
  ErpAiApprovalDTO,
  ErpAuditLogDTO,
  ErpBiSnapshotDTO,
  ErpCompanyDTO,
  ErpCrmRecordDTO,
  ErpFinanceAccountDTO,
  ErpFinanceSummaryDTO,
  ErpInventoryItemDTO,
  ErpInvoiceBillDTO,
  ErpJournalEntryDTO,
  ErpProjectDTO,
  ErpProjectTaskDTO,
} from '../../types/enterprise.ts';
import { ENTERPRISE_MODULES } from '../../data/enterpriseSuiteCatalog.ts';
import {
  erpRequest,
  exportBiSnapshotCsv,
  exportBiSnapshotExcel,
  exportBiSnapshotPdf,
  fmtUsd,
} from './erpApi.ts';

interface SharedProps {
  getToken: () => Promise<string | null>;
  companyId: number;
  isAdmin: boolean;
  filterKey?: string;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

const CARD = 'rounded-xl qb-panel p-4 sm:p-5';
const INPUT =
  'w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition disabled:opacity-50';
const BTN_SEC =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition';

function KpiBox({ label, value, sub, tone = 'default' }: { label: string; value: string; sub?: string; tone?: 'default' | 'green' | 'amber' | 'red' | 'cyan' }) {
  const color =
    tone === 'green'
      ? 'text-emerald-600 dark:text-emerald-400'
      : tone === 'amber'
      ? 'text-amber-600 dark:text-amber-400'
      : tone === 'red'
      ? 'text-rose-600 dark:text-rose-400'
      : tone === 'cyan'
      ? 'text-cyan-600 dark:text-cyan-400'
      : 'text-slate-900 dark:text-slate-50';
  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/70 dark:bg-[#0B1120]/70 p-3.5">
      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide">{label}</div>
      <div className={`text-lg font-bold mt-1 ${color}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{sub}</div>}
    </div>
  );
}

// ============================================================================
// FINANCE & ACCOUNTING VIEWS
// ============================================================================
export function ErpFinanceView({ getToken, companyId, isAdmin, mode, filterKey, onNotify }: SharedProps & { mode: 'overview' | 'ledger' | 'accounts' | 'invoices' | 'reports' }) {
  const [overview, setOverview] = useState<ErpFinanceSummaryDTO | null>(null);
  const [entries, setEntries] = useState<ErpJournalEntryDTO[]>([]);
  const [accounts, setAccounts] = useState<ErpFinanceAccountDTO[]>([]);
  const [docs, setDocs] = useState<ErpInvoiceBillDTO[]>([]);
  const [loading, setLoading] = useState(false);

  const [newDesc, setNewDesc] = useState('');
  const [newAmt, setNewAmt] = useState('');
  const [newType, setNewType] = useState(filterKey === 'income' ? 'income' : 'expense');
  const [newCat, setNewCat] = useState('Operating');
  const [invName, setInvName] = useState('');
  const [invSub, setInvSub] = useState('');
  const [invTax, setInvTax] = useState('0');
  const [acctCode, setAcctCode] = useState('');
  const [acctName, setAcctName] = useState('');
  const [acctType, setAcctType] = useState('expense');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'overview' || mode === 'reports') {
        const res = await erpRequest<{ overview: ErpFinanceSummaryDTO }>(getToken, companyId, '/finance/overview');
        setOverview(res.overview);
      }
      if (mode === 'ledger' || mode === 'overview') {
        const res = await erpRequest<{ entries: ErpJournalEntryDTO[] }>(
          getToken,
          companyId,
          `/finance/ledger?filter=${encodeURIComponent(filterKey || 'all')}`
        );
        setEntries(res.entries);
      }
      if (mode === 'accounts') {
        const res = await erpRequest<{ accounts: ErpFinanceAccountDTO[] }>(
          getToken,
          companyId,
          `/finance/accounts?filter=${encodeURIComponent(filterKey || 'all')}`
        );
        setAccounts(res.accounts);
      }
      if (mode === 'invoices') {
        const docType = filterKey === 'bill' ? 'bill' : filterKey === 'invoice' ? 'invoice' : 'all';
        const res = await erpRequest<{ items: ErpInvoiceBillDTO[] }>(
          getToken,
          companyId,
          `/finance/invoices?docType=${docType}`
        );
        setDocs(res.items);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load finance data', 'err');
    } finally {
      setLoading(false);
    }
  }, [getToken, companyId, mode, filterKey, onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSyncPayroll = async () => {
    try {
      const res = await erpRequest<{ result: { totalEligible: number; created: number; alreadySynced: number } }>(
        getToken,
        companyId,
        '/finance/sync-payroll',
        { method: 'POST' }
      );
      onNotify(
        `Payroll sync complete: ${res.result.created} newly posted, ${res.result.alreadySynced} already synced (0 duplicates).`
      );
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Payroll sync failed', 'err');
    }
  };

  const addLedger = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpRequest(getToken, companyId, '/finance/ledger', {
        method: 'POST',
        body: JSON.stringify({
          entryType: newType,
          category: newCat,
          description: newDesc,
          amountUsd: Number(newAmt),
          status: isAdmin ? 'posted' : 'pending_approval',
        }),
      });
      setNewDesc('');
      setNewAmt('');
      onNotify('Journal entry recorded.');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add entry', 'err');
    }
  };

  const updateLedgerStatus = async (id: number, status: string) => {
    try {
      await erpRequest(getToken, companyId, `/finance/ledger/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onNotify(`Entry marked ${status}.`);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update entry', 'err');
    }
  };

  const addInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const docType = filterKey === 'bill' ? 'bill' : 'invoice';
      await erpRequest(getToken, companyId, '/finance/invoices', {
        method: 'POST',
        body: JSON.stringify({
          docType,
          counterpartyName: invName,
          subtotalUsd: Number(invSub),
          taxUsd: Number(invTax || 0),
        }),
      });
      setInvName('');
      setInvSub('');
      onNotify(`${docType === 'invoice' ? 'Invoice' : 'Supplier bill'} created.`);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create document', 'err');
    }
  };

  const markDocPaid = async (id: number) => {
    try {
      await erpRequest(getToken, companyId, `/finance/invoices/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'paid' }),
      });
      onNotify('Marked paid & auto-posted once to General Ledger.');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update document', 'err');
    }
  };

  const addAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpRequest(getToken, companyId, '/finance/accounts', {
        method: 'POST',
        body: JSON.stringify({
          accountCode: acctCode,
          name: acctName,
          accountType: acctType,
          isBankAccount: filterKey === 'bank',
        }),
      });
      setAcctCode('');
      setAcctName('');
      onNotify('Account added to Chart of Accounts.');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create account', 'err');
    }
  };

  if (mode === 'overview' && overview) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Payroll → Finance Integration Active · {overview.payrollSyncedCount} payroll run(s) synced (zero duplicates)</span>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <button onClick={handleSyncPayroll} className={BTN}>
                <RefreshCw className="w-3.5 h-3.5" /> Sync Approved Payroll
              </button>
            )}
            <button onClick={load} className={BTN_SEC}><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiBox label="Total Revenue" value={fmtUsd(overview.totalIncomeUsd)} tone="green" />
          <KpiBox label="Total Expenses" value={fmtUsd(overview.totalExpensesUsd)} sub={`Payroll: ${fmtUsd(overview.totalPayrollUsd)}`} tone="red" />
          <KpiBox label="Net Profit" value={fmtUsd(overview.netProfitUsd)} tone={overview.netProfitUsd >= 0 ? 'cyan' : 'red'} />
          <KpiBox label="Cash & Bank Balance" value={fmtUsd(overview.cashBalanceUsd)} sub={`AR ${fmtUsd(overview.accountsReceivableUsd)} · AP ${fmtUsd(overview.accountsPayableUsd)}`} />
        </div>
        {overview.monthlySeries.length > 0 && (
          <div className={CARD}>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-3">Monthly Income vs Expenses &amp; Payroll</h4>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview.monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: any) => fmtUsd(Number(v))} />
                  <Bar dataKey="incomeUsd" name="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenseUsd" name="Expenses" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="payrollUsd" name="Payroll" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'reports' && overview) {
    return (
      <div className="grid md:grid-cols-2 gap-4">
        <div className={CARD}>
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-50 mb-3">Income Statement (Profit &amp; Loss)</h4>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-white/[0.06]"><span>Total Revenue</span><span className="font-semibold text-emerald-600">{fmtUsd(overview.incomeStatement.revenue)}</span></div>
            <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-white/[0.06]"><span>Payroll &amp; Compensation (Auto-Synced)</span><span className="font-semibold">{fmtUsd(overview.incomeStatement.payrollExpenses)}</span></div>
            <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-white/[0.06]"><span>Operating Expenses</span><span className="font-semibold">{fmtUsd(overview.incomeStatement.operatingExpenses)}</span></div>
            <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-white/[0.06]"><span>Total Expenses</span><span className="font-semibold text-rose-600">{fmtUsd(overview.incomeStatement.totalExpenses)}</span></div>
            <div className="flex justify-between pt-2 text-sm font-bold"><span>Net Income</span><span className={overview.incomeStatement.netIncome >= 0 ? 'text-emerald-600' : 'text-rose-600'}>{fmtUsd(overview.incomeStatement.netIncome)}</span></div>
          </div>
        </div>
        <div className={CARD}>
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-50 mb-3">Balance Sheet Snapshot</h4>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-white/[0.06]"><span>Cash &amp; Bank Accounts</span><span className="font-semibold">{fmtUsd(overview.balanceSheet.cashAndBank)}</span></div>
            <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-white/[0.06]"><span>Accounts Receivable (AR)</span><span className="font-semibold">{fmtUsd(overview.balanceSheet.accountsReceivable)}</span></div>
            <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-white/[0.06]"><span>Inventory &amp; Fixed Assets</span><span className="font-semibold">{fmtUsd(overview.balanceSheet.inventoryAndAssets)}</span></div>
            <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-white/[0.06] font-semibold"><span>Total Assets</span><span>{fmtUsd(overview.balanceSheet.totalAssets)}</span></div>
            <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-white/[0.06]"><span>Accounts Payable (Liabilities)</span><span className="font-semibold text-amber-600">{fmtUsd(overview.balanceSheet.totalLiabilities)}</span></div>
            <div className="flex justify-between pt-2 text-sm font-bold"><span>Total Equity</span><span className="text-cyan-600">{fmtUsd(overview.balanceSheet.equity)}</span></div>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'accounts') {
    return (
      <div className="space-y-4">
        {isAdmin && (
          <form onSubmit={addAccount} className={`${CARD} grid sm:grid-cols-4 gap-2`}>
            <input className={INPUT} placeholder="Code (e.g. 6200)" value={acctCode} onChange={(e) => setAcctCode(e.target.value)} required />
            <input className={INPUT} placeholder="Account Name" value={acctName} onChange={(e) => setAcctName(e.target.value)} required />
            <select className={INPUT} value={acctType} onChange={(e) => setAcctType(e.target.value)}>
              <option value="asset">Asset</option>
              <option value="liability">Liability</option>
              <option value="equity">Equity</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </select>
            <button type="submit" className={`${BTN} justify-center`}><Plus className="w-3.5 h-3.5" /> Add Account</button>
          </form>
        )}
        <div className={`${CARD} overflow-x-auto`}>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                <th className="py-2 pr-3">Code</th><th className="py-2 pr-3">Account</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Sub-Type</th><th className="py-2 text-right">Opening Balance</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id} className="border-b border-slate-100 dark:border-white/[0.05]">
                  <td className="py-2 pr-3 font-mono font-semibold text-cyan-600 dark:text-cyan-400">{a.accountCode}</td>
                  <td className="py-2 pr-3 font-medium">{a.name}</td>
                  <td className="py-2 pr-3 uppercase text-[10px]">{a.accountType}</td>
                  <td className="py-2 pr-3 text-slate-500">{a.subType}</td>
                  <td className="py-2 text-right font-semibold">{fmtUsd(a.openingBalanceUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (mode === 'invoices') {
    const isBill = filterKey === 'bill';
    return (
      <div className="space-y-4">
        <form onSubmit={addInvoice} className={`${CARD} grid sm:grid-cols-4 gap-2`}>
          <input className={INPUT} placeholder={isBill ? 'Supplier / Vendor Name' : 'Customer Name'} value={invName} onChange={(e) => setInvName(e.target.value)} required />
          <input className={INPUT} type="number" step="0.01" placeholder="Subtotal (USD)" value={invSub} onChange={(e) => setInvSub(e.target.value)} required />
          <input className={INPUT} type="number" step="0.01" placeholder="Tax (USD)" value={invTax} onChange={(e) => setInvTax(e.target.value)} />
          <button type="submit" className={`${BTN} justify-center`}><Plus className="w-3.5 h-3.5" /> Create {isBill ? 'Bill' : 'Invoice'}</button>
        </form>
        <div className={`${CARD} overflow-x-auto`}>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                <th className="py-2 pr-3">Number</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Counterparty</th><th className="py-2 pr-3">Due Date</th><th className="py-2 pr-3 text-right">Total</th><th className="py-2 pr-3">Status</th><th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {docs.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-slate-500">No {isBill ? 'bills' : 'invoices'} recorded yet.</td></tr>}
              {docs.map((d) => (
                <tr key={d.id} className="border-b border-slate-100 dark:border-white/[0.05]">
                  <td className="py-2 pr-3 font-mono font-semibold">{d.docNumber}</td>
                  <td className="py-2 pr-3 uppercase text-[10px]">{d.docType}</td>
                  <td className="py-2 pr-3">{d.counterpartyName}</td>
                  <td className="py-2 pr-3 text-slate-500">{d.dueDate}</td>
                  <td className="py-2 pr-3 text-right font-semibold">{fmtUsd(d.totalUsd)}</td>
                  <td className="py-2 pr-3"><span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-200 dark:bg-white/[0.08] uppercase">{d.status}</span></td>
                  <td className="py-2 text-right">
                    {isAdmin && d.status !== 'paid' && (
                      <button onClick={() => markDocPaid(d.id)} className="text-emerald-600 dark:text-emerald-400 hover:underline font-semibold">Mark Paid</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Ledger mode
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between gap-2">
        <span className="text-xs text-slate-500">{loading ? 'Refreshing ledger...' : `${entries.length} journal entries`}</span>
        {isAdmin && (
          <button onClick={handleSyncPayroll} className={BTN_SEC}>
            <RefreshCw className="w-3.5 h-3.5" /> Sync HRM Payroll (No Duplicates)
          </button>
        )}
      </div>
      <form onSubmit={addLedger} className={`${CARD} grid sm:grid-cols-5 gap-2`}>
        <select className={INPUT} value={newType} onChange={(e) => setNewType(e.target.value)}>
          <option value="income">Income</option>
          <option value="expense">Expense</option>
          <option value="bill">Supplier Bill</option>
          <option value="recurring">Recurring</option>
        </select>
        <input className={INPUT} placeholder="Category" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
        <input className={INPUT} placeholder="Description" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} required />
        <input className={INPUT} type="number" step="0.01" placeholder="Amount (USD)" value={newAmt} onChange={(e) => setNewAmt(e.target.value)} required />
        <button type="submit" className={`${BTN} justify-center`}><Plus className="w-3.5 h-3.5" /> Post Entry</button>
      </form>
      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
              <th className="py-2 pr-3">Ref</th><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Description</th><th className="py-2 pr-3 text-right">Amount</th><th className="py-2 pr-3">Source</th><th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {entries.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-slate-500">No ledger entries yet. Approve payroll or add an entry above.</td></tr>}
            {entries.map((e) => (
              <tr key={e.id} className="border-b border-slate-100 dark:border-white/[0.05]">
                <td className="py-2 pr-3 font-mono text-[11px]">{e.entryRef}</td>
                <td className="py-2 pr-3 text-slate-500">{e.entryDate}</td>
                <td className="py-2 pr-3 uppercase text-[10px] font-semibold">{e.entryType}</td>
                <td className="py-2 pr-3">{e.description}</td>
                <td className={`py-2 pr-3 text-right font-semibold ${e.entryType === 'income' ? 'text-emerald-600' : 'text-slate-900 dark:text-slate-100'}`}>{fmtUsd(e.amountUsd)}</td>
                <td className="py-2 pr-3 text-[10px] text-cyan-600 dark:text-cyan-400">{e.idempotencyKey ? 'Auto-Synced' : e.sourceModule}</td>
                <td className="py-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-200 dark:bg-white/[0.08] uppercase">{e.status}</span>
                    {isAdmin && e.status === 'pending_approval' && (
                      <button onClick={() => updateLedgerStatus(e.id, 'posted')} className="text-[10px] font-semibold text-emerald-600 hover:underline">Approve</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// CRM & SALES PIPELINE VIEWS
// ============================================================================
export function ErpCrmView({ getToken, companyId, mode, filterKey, onNotify }: SharedProps & { mode: 'dashboard' | 'pipeline' | 'directory' | 'import' }) {
  const [items, setItems] = useState<ErpCrmRecordDTO[]>([]);
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [value, setValue] = useState('');
  const [csvText, setCsvText] = useState('Jane Doe,Acme Corp,jane@acme.io,15000\nAlex Rivera,Orbit Labs,alex@orbit.ai,28000');

  const load = useCallback(async () => {
    try {
      const rt = mode === 'directory' && filterKey ? filterKey : 'all';
      const res = await erpRequest<{ items: ErpCrmRecordDTO[] }>(getToken, companyId, `/crm?recordType=${rt}`);
      setItems(res.items);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load CRM', 'err');
    }
  }, [getToken, companyId, mode, filterKey, onNotify]);

  useEffect(() => { load(); }, [load]);

  const addRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpRequest(getToken, companyId, '/crm', {
        method: 'POST',
        body: JSON.stringify({
          recordType: filterKey && ['lead', 'customer', 'contact', 'deal'].includes(filterKey) ? filterKey : 'lead',
          name,
          companyName,
          email,
          dealValueUsd: Number(value || 0),
        }),
      });
      setName(''); setCompanyName(''); setEmail(''); setValue('');
      onNotify('CRM record added.');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create CRM record', 'err');
    }
  };

  const moveStage = async (id: number, stage: string) => {
    try {
      await erpRequest(getToken, companyId, `/crm/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage }),
      });
      onNotify(`Moved to ${stage}.`);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Stage update failed', 'err');
    }
  };

  const handleImport = async () => {
    try {
      const rows = csvText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [n, c, em, v] = line.split(',').map((s) => s.trim());
          return { name: n, companyName: c || '', email: em || '', dealValueUsd: Number(v || 0) || 0 };
        })
        .filter((r) => r.name);
      const res = await erpRequest<{ importedCount: number }>(getToken, companyId, '/crm/import', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      onNotify(`Imported ${res.importedCount} leads into CRM.`);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Import failed', 'err');
    }
  };

  const stages = ['lead', 'qualified', 'proposal', 'won', 'lost'] as const;

  if (mode === 'import') {
    return (
      <div className={`${CARD} space-y-3`}>
        <h4 className="text-sm font-bold flex items-center gap-2"><Upload className="w-4 h-4 text-cyan-500" /> Bulk CSV / Excel Lead Import</h4>
        <p className="text-xs text-slate-500">Paste one lead per line formatted as: <code>Name, Company, Email, DealValueUSD</code></p>
        <textarea rows={7} className={`${INPUT} font-mono`} value={csvText} onChange={(e) => setCsvText(e.target.value)} />
        <button onClick={handleImport} className={BTN}><Upload className="w-3.5 h-3.5" /> Import Leads</button>
      </div>
    );
  }

  if (mode === 'pipeline') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
        {stages.map((stage) => {
          const col = items.filter((i) => i.stage === stage);
          const colVal = col.reduce((s, r) => s + Number(r.dealValueUsd || 0), 0);
          return (
            <div key={stage} className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B1120]/70 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide">{stage} ({col.length})</span>
                <span className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-400">{fmtUsd(colVal)}</span>
              </div>
              {col.map((c) => {
                const idx = stages.indexOf(stage);
                const next = idx < 3 ? stages[idx + 1] : null;
                return (
                  <div key={c.id} className="rounded-lg bg-white dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] p-2.5 text-xs space-y-1">
                    <div className="font-semibold">{c.name}</div>
                    {c.companyName && <div className="text-[11px] text-slate-500">{c.companyName}</div>}
                    <div className="flex items-center justify-between pt-1">
                      <span className="font-bold text-emerald-600">{fmtUsd(c.dealValueUsd)}</span>
                      {next && (
                        <button onClick={() => moveStage(c.id, next)} className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-cyan-600 hover:underline">
                          {next} <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    );
  }

  const pipelineVal = items.filter((r) => r.stage !== 'lost').reduce((s, r) => s + Number(r.dealValueUsd || 0), 0);
  const wonCount = items.filter((r) => r.stage === 'won').length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiBox label="Total Records" value={String(items.length)} />
        <KpiBox label="Active Pipeline" value={fmtUsd(pipelineVal)} tone="cyan" />
        <KpiBox label="Won Deals" value={String(wonCount)} tone="green" />
        <KpiBox label="Conversion Rate" value={`${items.length ? Math.round((wonCount / items.length) * 100) : 0}%`} />
      </div>
      <form onSubmit={addRecord} className={`${CARD} grid sm:grid-cols-5 gap-2`}>
        <input className={INPUT} placeholder="Full Name" value={name} onChange={(e) => setName(e.target.value)} required />
        <input className={INPUT} placeholder="Company" value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
        <input className={INPUT} placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className={INPUT} type="number" placeholder="Deal Value (USD)" value={value} onChange={(e) => setValue(e.target.value)} />
        <button type="submit" className={`${BTN} justify-center`}><Plus className="w-3.5 h-3.5" /> Add</button>
      </form>
      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
              <th className="py-2 pr-3">Name</th><th className="py-2 pr-3">Company</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Stage</th><th className="py-2 text-right">Value</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-slate-500">No CRM records yet.</td></tr>}
            {items.map((r) => (
              <tr key={r.id} className="border-b border-slate-100 dark:border-white/[0.05]">
                <td className="py-2 pr-3 font-medium">{r.name}<div className="text-[11px] text-slate-500">{r.email}</div></td>
                <td className="py-2 pr-3">{r.companyName || '—'}</td>
                <td className="py-2 pr-3 uppercase text-[10px]">{r.recordType}</td>
                <td className="py-2 pr-3">
                  <select className="text-[11px] rounded bg-slate-100 dark:bg-white/[0.08] px-2 py-0.5" value={r.stage} onChange={(e) => moveStage(r.id, e.target.value)}>
                    {stages.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </td>
                <td className="py-2 text-right font-semibold">{fmtUsd(r.dealValueUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// PROJECTS & GANTT VIEW (DISTINCT FROM OPERATIONS KANBAN)
// ============================================================================
export function ErpProjectsView({ getToken, companyId, mode, onNotify }: SharedProps & { mode: 'board' | 'gantt' }) {
  const [projects, setProjects] = useState<ErpProjectDTO[]>([]);
  const [tasks, setTasks] = useState<ErpProjectTaskDTO[]>([]);
  const [pName, setPName] = useState('');
  const [pBudget, setPBudget] = useState('');
  const [pEnd, setPEnd] = useState('');
  const [tProj, setTProj] = useState('');
  const [tTitle, setTTitle] = useState('');
  const [tMilestone, setTMilestone] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await erpRequest<{ projects: ErpProjectDTO[]; tasks: ErpProjectTaskDTO[] }>(getToken, companyId, '/projects');
      setProjects(res.projects);
      setTasks(res.tasks);
      if (res.projects.length > 0 && !tProj) setTProj(String(res.projects[0].id));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load projects', 'err');
    }
  }, [getToken, companyId, onNotify, tProj]);

  useEffect(() => { load(); }, [load]);

  const addProject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpRequest(getToken, companyId, '/projects', {
        method: 'POST',
        body: JSON.stringify({ name: pName, budgetUsd: Number(pBudget || 0), endDate: pEnd }),
      });
      setPName(''); setPBudget(''); setPEnd('');
      onNotify('Project created.');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create project', 'err');
    }
  };

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tProj) return;
    try {
      await erpRequest(getToken, companyId, `/projects/${tProj}/tasks`, {
        method: 'POST',
        body: JSON.stringify({ title: tTitle, isMilestone: tMilestone }),
      });
      setTTitle(''); setTMilestone(false);
      onNotify('Project task added.');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add task', 'err');
    }
  };

  const setTaskStatus = async (id: number, status: string) => {
    try {
      await erpRequest(getToken, companyId, `/project-tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update task', 'err');
    }
  };

  if (mode === 'gantt') {
    return (
      <div className={`${CARD} space-y-3`}>
        <h4 className="text-sm font-bold">Project Gantt Timeline</h4>
        {projects.length === 0 && <p className="text-xs text-slate-500">Create a project to view its timeline bar.</p>}
        <div className="space-y-2.5">
          {projects.map((p) => (
            <div key={p.id} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-semibold">{p.code} · {p.name}</span>
                <span className="text-slate-500">{p.startDate || 'Start'} → {p.endDate || 'TBD'} ({p.progressPct}%)</span>
              </div>
              <div className="h-3 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                <div className="h-full bg-gradient-to-r from-cyan-500 to-emerald-500 rounded-full" style={{ width: `${Math.max(8, p.progressPct)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid md:grid-cols-2 gap-3">
        <form onSubmit={addProject} className={`${CARD} space-y-2`}>
          <div className="text-xs font-bold uppercase text-slate-500">New Project</div>
          <div className="grid sm:grid-cols-3 gap-2">
            <input className={INPUT} placeholder="Project Name" value={pName} onChange={(e) => setPName(e.target.value)} required />
            <input className={INPUT} type="number" placeholder="Budget (USD)" value={pBudget} onChange={(e) => setPBudget(e.target.value)} />
            <input className={INPUT} type="date" value={pEnd} onChange={(e) => setPEnd(e.target.value)} />
          </div>
          <button type="submit" className={BTN}><Plus className="w-3.5 h-3.5" /> Create Project</button>
        </form>
        <form onSubmit={addTask} className={`${CARD} space-y-2`}>
          <div className="text-xs font-bold uppercase text-slate-500">Add Project Task / Milestone</div>
          <div className="grid sm:grid-cols-3 gap-2">
            <select className={INPUT} value={tProj} onChange={(e) => setTProj(e.target.value)}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}
            </select>
            <input className={INPUT} placeholder="Task Title" value={tTitle} onChange={(e) => setTTitle(e.target.value)} required />
            <label className="flex items-center gap-2 text-xs px-2">
              <input type="checkbox" checked={tMilestone} onChange={(e) => setTMilestone(e.target.checked)} /> Milestone
            </label>
          </div>
          <button type="submit" className={BTN} disabled={!tProj}><Plus className="w-3.5 h-3.5" /> Add Task</button>
        </form>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        {(['todo', 'in_progress', 'review', 'done'] as const).map((col) => {
          const list = tasks.filter((t) => t.status === col);
          return (
            <div key={col} className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B1120]/70 p-3 space-y-2">
              <div className="text-xs font-bold uppercase">{col.replace('_', ' ')} ({list.length})</div>
              {list.map((t) => (
                <div key={t.id} className="rounded-lg bg-white dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] p-2.5 text-xs space-y-1">
                  <div className="font-semibold flex items-center justify-between gap-1">
                    <span>{t.title}</span>
                    {t.isMilestone && <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600">MS</span>}
                  </div>
                  <select className="text-[10px] rounded bg-slate-100 dark:bg-white/[0.08] px-1.5 py-0.5 mt-1" value={t.status} onChange={(e) => setTaskStatus(t.id, e.target.value)}>
                    <option value="todo">To Do</option>
                    <option value="in_progress">In Progress</option>
                    <option value="review">Review</option>
                    <option value="done">Done</option>
                  </select>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// INVENTORY & ASSETS VIEW
// ============================================================================
export function ErpInventoryView({ getToken, companyId, filterKey, onNotify }: SharedProps) {
  const [items, setItems] = useState<ErpInventoryItemDTO[]>([]);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'product' | 'asset'>(filterKey === 'asset' ? 'asset' : 'product');
  const [qty, setQty] = useState('10');
  const [cost, setCost] = useState('');
  const [assignedTo, setAssignedTo] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await erpRequest<{ items: ErpInventoryItemDTO[] }>(
        getToken,
        companyId,
        `/inventory?filter=${encodeURIComponent(filterKey || 'all')}`
      );
      setItems(res.items);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load inventory', 'err');
    }
  }, [getToken, companyId, filterKey, onNotify]);

  useEffect(() => { load(); }, [load]);

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpRequest(getToken, companyId, '/inventory', {
        method: 'POST',
        body: JSON.stringify({
          itemKind: kind,
          sku,
          name,
          quantity: Number(qty || 1),
          unitCostUsd: Number(cost || 0),
          assignedToEmail: assignedTo,
        }),
      });
      setSku(''); setName(''); setCost(''); setAssignedTo('');
      onNotify(`${kind === 'asset' ? 'Asset' : 'SKU'} added.`);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save item', 'err');
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={addItem} className={`${CARD} grid sm:grid-cols-6 gap-2`}>
        <select className={INPUT} value={kind} onChange={(e) => setKind(e.target.value as 'product' | 'asset')}>
          <option value="product">Product / SKU</option>
          <option value="asset">Company Asset</option>
        </select>
        <input className={INPUT} placeholder="SKU / Asset Tag" value={sku} onChange={(e) => setSku(e.target.value)} required />
        <input className={INPUT} placeholder="Item Name" value={name} onChange={(e) => setName(e.target.value)} required />
        <input className={INPUT} type="number" placeholder="Qty" value={qty} onChange={(e) => setQty(e.target.value)} />
        <input className={INPUT} type="number" step="0.01" placeholder="Unit Cost ($)" value={cost} onChange={(e) => setCost(e.target.value)} />
        <button type="submit" className={`${BTN} justify-center`}><Plus className="w-3.5 h-3.5" /> Add</button>
      </form>
      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
              <th className="py-2 pr-3">SKU</th><th className="py-2 pr-3">Name</th><th className="py-2 pr-3">Kind</th><th className="py-2 pr-3">Qty</th><th className="py-2 pr-3 text-right">Total Value</th><th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-slate-500">No items match this view.</td></tr>}
            {items.map((it) => (
              <tr key={it.id} className="border-b border-slate-100 dark:border-white/[0.05]">
                <td className="py-2 pr-3 font-mono font-semibold">{it.sku}</td>
                <td className="py-2 pr-3 font-medium">{it.name}{it.assignedToEmail && <div className="text-[11px] text-slate-500">Assigned: {it.assignedToEmail}</div>}</td>
                <td className="py-2 pr-3 uppercase text-[10px]">{it.itemKind}</td>
                <td className="py-2 pr-3">{it.quantity}</td>
                <td className="py-2 pr-3 text-right font-semibold">{fmtUsd(it.totalValueUsd)}</td>
                <td className="py-2">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] uppercase ${it.status === 'low_stock' ? 'bg-rose-500/20 text-rose-600' : 'bg-slate-200 dark:bg-white/[0.08]'}`}>
                    {it.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// BI & REPORTS EXPORT CENTER
// ============================================================================
export function ErpBiView({ getToken, companyId, onNotify }: SharedProps) {
  const [snap, setSnap] = useState<ErpBiSnapshotDTO | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await erpRequest<{ snapshot: ErpBiSnapshotDTO }>(getToken, companyId, '/bi/snapshot');
      setSnap(res.snapshot);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load BI snapshot', 'err');
    }
  }, [getToken, companyId, onNotify]);

  useEffect(() => { load(); }, [load]);

  if (!snap) return <div className={`${CARD} text-xs text-slate-500`}>Loading executive analytics...</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-500">Live cross-module snapshot for <strong>{snap.company?.name}</strong></div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => exportBiSnapshotPdf(snap)} className={BTN}><FileText className="w-3.5 h-3.5" /> Export PDF</button>
          <button onClick={() => exportBiSnapshotExcel(snap)} className={BTN_SEC}><FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel</button>
          <button onClick={() => exportBiSnapshotCsv(snap)} className={BTN_SEC}><Download className="w-3.5 h-3.5" /> Export CSV</button>
        </div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiBox label="Revenue" value={fmtUsd(snap.finance.totalIncomeUsd)} tone="green" />
        <KpiBox label="Net Profit" value={fmtUsd(snap.finance.netProfitUsd)} sub={`Payroll: ${fmtUsd(snap.finance.totalPayrollUsd)}`} tone={snap.finance.netProfitUsd >= 0 ? 'cyan' : 'red'} />
        <KpiBox label="Active Employees" value={String(snap.hr.activeEmployees)} sub={`${snap.hr.pendingLeaves} pending leaves`} />
        <KpiBox label="CRM Pipeline" value={fmtUsd(snap.crm.pipelineValueUsd)} sub={`Win rate: ${snap.crm.conversionRatePct}%`} tone="cyan" />
        <KpiBox label="Active Projects" value={String(snap.projects.activeProjects)} sub={`${snap.projects.totalLoggedHours} hrs logged`} />
        <KpiBox label="Inventory & Assets" value={fmtUsd(snap.inventory.totalInventoryValueUsd + snap.inventory.totalAssetValueUsd)} sub={`${snap.inventory.lowStockCount} low stock alerts`} tone={snap.inventory.lowStockCount > 0 ? 'amber' : 'default'} />
        <KpiBox label="AI Workforce" value={`${snap.ai.activeAgents}/${snap.ai.totalAgents}`} sub={`${snap.ai.pendingApprovals} pending approvals`} />
        <KpiBox label="AR / AP" value={`${fmtUsd(snap.finance.accountsReceivableUsd)} / ${fmtUsd(snap.finance.accountsPayableUsd)}`} />
      </div>
    </div>
  );
}

// ============================================================================
// AI WORKFORCE & HUMAN APPROVAL QUEUE (STRICT ISOLATION)
// ============================================================================
export function ErpAiWorkforceView({ getToken, companyId, isAdmin, mode, onNotify }: SharedProps & { mode: 'agents' | 'approvals' }) {
  const [agents, setAgents] = useState<ErpAiAgentDTO[]>([]);
  const [approvals, setApprovals] = useState<ErpAiApprovalDTO[]>([]);
  const [prompt, setPrompt] = useState('Review current KPIs and flag top priorities.');
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [selectedModule, setSelectedModule] = useState('01_business_os');

  const load = useCallback(async () => {
    try {
      const [agRes, apRes] = await Promise.all([
        erpRequest<{ agents: ErpAiAgentDTO[] }>(getToken, companyId, '/ai/agents'),
        erpRequest<{ items: ErpAiApprovalDTO[] }>(getToken, companyId, '/ai/approvals'),
      ]);
      setAgents(agRes.agents);
      setApprovals(apRes.items);
      if (agRes.agents.length > 0 && !selectedAgentId) {
        setSelectedAgentId(String(agRes.agents[0].id));
        if (agRes.agents[0].allowedModulesJson[0]) setSelectedModule(agRes.agents[0].allowedModulesJson[0]);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load AI workforce', 'err');
    }
  }, [getToken, companyId, onNotify, selectedAgentId]);

  useEffect(() => { load(); }, [load]);

  const runAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await erpRequest<{ item: ErpAiApprovalDTO }>(getToken, companyId, '/ai/run', {
        method: 'POST',
        body: JSON.stringify({ agentId: Number(selectedAgentId), requestedModule: selectedModule, prompt }),
      });
      onNotify(`Action queued (${res.item.status}) strictly scoped to this company.`);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'AI request blocked', 'err');
    }
  };

  const togglePerm = async (ag: ErpAiAgentDTO, field: 'canReadFinancials' | 'canReadHr' | 'canReadCrm' | 'requiresHumanApproval') => {
    try {
      await erpRequest(getToken, companyId, `/ai/agents/${ag.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: !ag[field] }),
      });
      onNotify(`Updated permission for ${ag.code}.`);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Permission update failed', 'err');
    }
  };

  const review = async (id: number, decision: 'approved' | 'rejected') => {
    try {
      await erpRequest(getToken, companyId, `/ai/approvals/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      onNotify(`AI action ${decision}.`);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Review failed', 'err');
    }
  };

  if (mode === 'approvals') {
    return (
      <div className={`${CARD} space-y-3`}>
        <h4 className="text-sm font-bold flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-cyan-500" /> Human Approval Queue &amp; Automation History</h4>
        {approvals.length === 0 && <p className="text-xs text-slate-500">No AI actions queued for this company yet.</p>}
        <div className="space-y-2.5">
          {approvals.map((a) => (
            <div key={a.id} className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold flex items-center gap-2">
                  <Bot className="w-3.5 h-3.5 text-cyan-500" /> {a.agentCode} · {a.workflowName}
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/[0.08]">{a.targetModule}</span>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full uppercase font-semibold ${a.status === 'pending' ? 'bg-amber-500/20 text-amber-600' : a.status === 'rejected' ? 'bg-rose-500/20 text-rose-600' : 'bg-emerald-500/20 text-emerald-600'}`}>{a.status}</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">{a.summary}</p>
              {isAdmin && a.status === 'pending' && (
                <div className="flex gap-2 pt-1">
                  <button onClick={() => review(a.id, 'approved')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold"><CheckCircle2 className="w-3 h-3" /> Approve &amp; Execute</button>
                  <button onClick={() => review(a.id, 'rejected')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold"><XCircle className="w-3 h-3" /> Reject</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-cyan-700 dark:text-cyan-300 bg-cyan-500/10 border border-cyan-500/20 rounded-lg px-3 py-2">
        <Lock className="w-3.5 h-3.5 shrink-0" />
        <span>Company Isolation Enforced: Every AI employee belongs strictly to Company #{companyId} and can ONLY read its explicitly enabled modules.</span>
      </div>

      <form onSubmit={runAgent} className={`${CARD} grid sm:grid-cols-4 gap-2`}>
        <select className={INPUT} value={selectedAgentId} onChange={(e) => setSelectedAgentId(e.target.value)}>
          {agents.map((ag) => <option key={ag.id} value={ag.id}>{ag.code} — {ag.name}</option>)}
        </select>
        <select className={INPUT} value={selectedModule} onChange={(e) => setSelectedModule(e.target.value)}>
          {ENTERPRISE_MODULES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
        <input className={INPUT} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ask AI employee..." />
        <button type="submit" className={`${BTN} justify-center`}><Bot className="w-3.5 h-3.5" /> Run Scoped Brief</button>
      </form>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
        {agents.map((ag) => (
          <div key={ag.id} className={`${CARD} space-y-2.5 text-xs`}>
            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-900 dark:text-slate-50">{ag.name}</div>
                <div className="text-[11px] text-slate-500">{ag.code} · {ag.roleTitle}</div>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 uppercase font-semibold">{ag.status}</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {ag.allowedModulesJson.map((m) => (
                <span key={m} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.08] font-mono">{m}</span>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-200 dark:border-white/[0.06]">
              {(['canReadFinancials', 'canReadHr', 'canReadCrm', 'requiresHumanApproval'] as const).map((flag) => (
                <label key={flag} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                  <input type="checkbox" disabled={!isAdmin} checked={ag[flag]} onChange={() => togglePerm(ag, flag)} />
                  <span>{flag === 'canReadFinancials' ? 'Finance Read' : flag === 'canReadHr' ? 'HR Read' : flag === 'canReadCrm' ? 'CRM Read' : 'Human Approval'}</span>
                </label>
              ))}
            </div>
            <div className="text-[11px] text-slate-500 flex justify-between pt-1">
              <span>Tokens: {ag.tokensUsed.toLocaleString()} / {ag.monthlyTokenBudget.toLocaleString()}</span>
              <span>Cost: {fmtUsd(ag.costUsd)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// SYSTEM ADMIN: COMPANIES, AUDIT LOGS, SYSTEM HEALTH
// ============================================================================
export function ErpSystemView({ getToken, companyId, isAdmin, mode, onCompaniesChanged, onNotify }: SharedProps & { mode: 'companies' | 'audit' | 'health'; onCompaniesChanged?: () => void }) {
  const [companies, setCompanies] = useState<ErpCompanyDTO[]>([]);
  const [logs, setLogs] = useState<ErpAuditLogDTO[]>([]);
  const [health, setHealth] = useState<Array<{ tbl: string; cnt: number }>>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('Technology');

  const load = useCallback(async () => {
    try {
      if (mode === 'companies') {
        const res = await erpRequest<{ companies: ErpCompanyDTO[] }>(getToken, companyId, '/companies');
        setCompanies(res.companies);
      } else if (mode === 'audit') {
        const res = await erpRequest<{ logs: ErpAuditLogDTO[] }>(getToken, companyId, '/audit-logs');
        setLogs(res.logs);
      } else if (mode === 'health' && isAdmin) {
        const res = await erpRequest<{ tables: Array<{ tbl: string; cnt: number }> }>(getToken, companyId, '/system-health');
        setHealth(res.tables);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load system data', 'err');
    }
  }, [getToken, companyId, isAdmin, mode, onNotify]);

  useEffect(() => { load(); }, [load]);

  const addCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpRequest(getToken, companyId, '/companies', {
        method: 'POST',
        body: JSON.stringify({ code, name, industry }),
      });
      setCode(''); setName('');
      onNotify('Created isolated company workspace with default Chart of Accounts and AI employees.');
      load();
      onCompaniesChanged?.();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create company', 'err');
    }
  };

  if (mode === 'companies') {
    return (
      <div className="space-y-4">
        {isAdmin && (
          <form onSubmit={addCompany} className={`${CARD} grid sm:grid-cols-4 gap-2`}>
            <input className={INPUT} placeholder="Code (e.g. SUB-EU)" value={code} onChange={(e) => setCode(e.target.value)} required />
            <input className={INPUT} placeholder="Company / Subsidiary Name" value={name} onChange={(e) => setName(e.target.value)} required />
            <input className={INPUT} placeholder="Industry" value={industry} onChange={(e) => setIndustry(e.target.value)} />
            <button type="submit" className={`${BTN} justify-center`}><Plus className="w-3.5 h-3.5" /> Add Company</button>
          </form>
        )}
        <div className="grid md:grid-cols-2 gap-3">
          {companies.map((c) => (
            <div key={c.id} className={`${CARD} flex items-center justify-between text-xs`}>
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-cyan-500/15 flex items-center justify-center text-cyan-600 dark:text-cyan-400">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-slate-900 dark:text-slate-50">{c.name}</div>
                  <div className="text-[11px] text-slate-500">{c.code} · {c.industry} · {c.currency}</div>
                </div>
              </div>
              {c.isDefault && <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 font-semibold">Default</span>}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'health') {
    return (
      <div className={`${CARD} space-y-3`}>
        <div className="flex items-center gap-2 text-sm font-bold text-emerald-600 dark:text-emerald-400">
          <Layers className="w-4 h-4" /> PostgreSQL Enterprise Schema Healthy
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          {health.map((h) => (
            <div key={h.tbl} className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-2.5">
              <div className="font-mono text-[10px] text-slate-500 truncate">{h.tbl}</div>
              <div className="text-base font-bold mt-0.5">{h.cnt} rows</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={`${CARD} overflow-x-auto`}>
      <h4 className="text-sm font-bold mb-3 flex items-center gap-2"><ShieldAlert className="w-4 h-4 text-cyan-500" /> Audit &amp; Activity Logs</h4>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
            <th className="py-2 pr-3">Time</th><th className="py-2 pr-3">Actor</th><th className="py-2 pr-3">Action</th><th className="py-2 pr-3">Module</th><th className="py-2">Summary</th>
          </tr>
        </thead>
        <tbody>
          {logs.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-slate-500">No audit entries yet.</td></tr>}
          {logs.map((l) => (
            <tr key={l.id} className="border-b border-slate-100 dark:border-white/[0.05]">
              <td className="py-2 pr-3 text-[11px] text-slate-500 whitespace-nowrap">{new Date(l.createdAt).toLocaleString()}</td>
              <td className="py-2 pr-3 font-medium">{l.actorEmail}</td>
              <td className="py-2 pr-3 uppercase text-[10px] font-semibold text-cyan-600">{l.action}</td>
              <td className="py-2 pr-3 font-mono text-[10px]">{l.moduleKey}</td>
              <td className="py-2">{l.summary}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
