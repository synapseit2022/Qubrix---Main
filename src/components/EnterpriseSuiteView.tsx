import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { lazyWithRetry } from '../utils/lazyWithRetry.ts';
import {
  Building2,
  Download,
  Info,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ENTERPRISE_MODULES, getErpModuleByKey } from '../data/enterpriseSuiteCatalog.ts';
import type { ErpCompanyDTO, ErpModuleKey, ErpRecordDTO } from '../types/enterprise.ts';
import { erpRequest, exportErpRecordsCsv, fmtUsd } from './enterprise/erpApi.ts';
import {
  ErpAiWorkforceView,
  ErpBiView,
  ErpCrmView,
  ErpFinanceView,
  ErpInventoryView,
  ErpProjectsView,
  ErpSystemView,
} from './enterprise/ErpSpecializedViews.tsx';
const BosWorkspaceView = lazyWithRetry(() =>
  import('./BosWorkspaceView.tsx').then((m) => ({ default: m.BosWorkspaceView }))
);
const HrmWorkspaceView = lazyWithRetry(() =>
  import('./HrmWorkspaceView.tsx').then((m) => ({ default: m.HrmWorkspaceView }))
);
const LetterheadStudioView = lazyWithRetry(() =>
  import('./LetterheadStudioView.tsx').then((m) => ({ default: m.LetterheadStudioView }))
);
const EmployeeChatView = lazyWithRetry(() =>
  import('./EmployeeChatView.tsx').then((m) => ({ default: m.EmployeeChatView }))
);

const SubWorkspaceFallback: React.FC = () => (
  <div className="rounded-xl qb-panel p-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
    <RefreshCw className="w-4 h-4 animate-spin text-sky-500" />
    <span>Loading workspace...</span>
  </div>
);

export interface EnterpriseSuiteViewProps {
  moduleKey: ErpModuleKey;
  submoduleId: string;
  onSelectModule?: (moduleKey: ErpModuleKey, submoduleId: string) => void;
  onSelectSubmodule: (submoduleId: string) => void;
  isAdmin: boolean;
}

export const EnterpriseSuiteView: React.FC<EnterpriseSuiteViewProps> = ({
  moduleKey,
  submoduleId,
  onSelectModule,
  onSelectSubmodule,
  isAdmin,
}) => {
  const { getToken } = useAuth();
  const mod = useMemo(() => getErpModuleByKey(moduleKey), [moduleKey]);
  const activeSub = useMemo(
    () => mod.submodules.find((s) => s.id === submoduleId) || mod.submodules[0],
    [mod, submoduleId]
  );

  const [companies, setCompanies] = useState<ErpCompanyDTO[]>([]);
  const [companyId, setCompanyId] = useState<number>(1);
  const [records, setRecords] = useState<ErpRecordDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'err' } | null>(null);

  // Create generic record form
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('medium');
  const [category, setCategory] = useState('General');
  const [counterparty, setCounterparty] = useState('');
  const [amountUsd, setAmountUsd] = useState('');
  const [dueDate, setDueDate] = useState('');

  const notify = useCallback((msg: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ msg, tone });
    setTimeout(() => setToast((prev) => (prev?.msg === msg ? null : prev)), 4000);
  }, []);

  const loadCompanies = useCallback(async () => {
    try {
      const res = await erpRequest<{ companies: ErpCompanyDTO[] }>(getToken, null, '/companies');
      setCompanies(res.companies);
      if (res.companies.length > 0) {
        setCompanyId((prev) =>
          res.companies.some((c) => c.id === prev) ? prev : res.companies[0].id
        );
      }
    } catch {
      // handled silently on first mount
    }
  }, [getToken]);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const loadRecords = useCallback(async () => {
    if (activeSub.viewKind !== 'records') return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        moduleKey: mod.key,
        submoduleKey: activeSub.id,
        status: statusFilter,
        search,
      });
      const res = await erpRequest<{ items: ErpRecordDTO[] }>(
        getToken,
        companyId,
        `/records?${qs.toString()}`
      );
      setRecords(res.items);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load records', 'err');
    } finally {
      setLoading(false);
    }
  }, [activeSub, mod.key, companyId, statusFilter, search, getToken, notify]);

  useEffect(() => {
    setStatusFilter('all');
    setSearch('');
    setShowAdd(false);
    setStatus(activeSub.statuses?.[0] || 'active');
    setCategory(activeSub.categoryOptions?.[0] || 'General');
  }, [mod.key, activeSub]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const handleCreateRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpRequest(getToken, companyId, '/records', {
        method: 'POST',
        body: JSON.stringify({
          moduleKey: mod.key,
          submoduleKey: activeSub.id,
          title,
          summary,
          status: status || activeSub.statuses?.[0] || 'active',
          priority,
          category,
          counterparty,
          amountUsd: Number(amountUsd || 0),
          dueDate,
        }),
      });
      setTitle('');
      setSummary('');
      setCounterparty('');
      setAmountUsd('');
      setDueDate('');
      setShowAdd(false);
      notify(`Saved to ${activeSub.label}.`);
      loadRecords();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save record', 'err');
    }
  };

  const handleStatusChange = async (id: number, nextStatus: string) => {
    try {
      await erpRequest(getToken, companyId, `/records/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      loadRecords();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update status', 'err');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await erpRequest(getToken, companyId, `/records/${id}`, { method: 'DELETE' });
      notify('Record deleted.');
      loadRecords();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete record', 'err');
    }
  };

  const statusChoices = activeSub.statuses || ['active', 'in_progress', 'completed', 'archived'];

  return (
    <div className="space-y-4">
      {/* Header + Company Isolation Switcher */}
      <section className="rounded-xl qb-panel p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-700 dark:text-cyan-300">
                {mod.code}
              </span>
              <h2 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50">
                {mod.label}
              </h2>
              {mod.badge && (
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                  {mod.badge}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-3xl">
              {mod.description}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <select
              value={companyId}
              onChange={(e) => setCompanyId(Number(e.target.value))}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-slate-100"
              aria-label="Active Company Workspace"
            >
              {companies.length === 0 && <option value={1}>Qubrix Holdings HQ</option>}
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {mod.note && (
          <div className="flex items-start gap-2 text-[11px] text-cyan-800 dark:text-cyan-200 bg-cyan-500/10 border border-cyan-500/20 rounded-lg px-3 py-2">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>{mod.note}</span>
          </div>
        )}

        {moduleKey !== 'sys_admin' && onSelectModule && (
          <div className="flex flex-wrap gap-1 pt-2 border-t border-slate-200 dark:border-white/[0.07]">
            {ENTERPRISE_MODULES.filter((m) => m.key !== '17_ai_workforce').map((m) => {
              const isActiveMod = m.key === moduleKey;
              return (
                <button
                  key={m.key}
                  onClick={() => onSelectModule(m.key, m.submodules[0]?.id || 'overview')}
                  className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition ${
                    isActiveMod
                      ? 'bg-slate-900 text-white dark:bg-cyan-500 dark:text-slate-950'
                      : 'bg-slate-100/80 dark:bg-white/[0.04] text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/[0.09]'
                  }`}
                >
                  {m.code} {m.shortLabel}
                </button>
              );
            })}
          </div>
        )}

        {/* Submodule Navigation Bar */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200 dark:border-white/[0.07]">
          {mod.submodules.map((sub) => {
            const active = sub.id === activeSub.id;
            return (
              <button
                key={sub.id}
                onClick={() => onSelectSubmodule(sub.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${
                  active
                    ? 'bg-cyan-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-white/[0.05] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/[0.1]'
                }`}
              >
                <span>{sub.label}</span>
                {sub.badge && (
                  <span
                    className={`text-[9px] px-1 py-0.2 rounded ${
                      active ? 'bg-white/25 text-white' : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                    }`}
                  >
                    {sub.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {toast && (
        <div
          className={`rounded-lg px-3 py-2 text-xs font-semibold border ${
            toast.tone === 'err'
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Render Active Submodule View */}
      {activeSub.viewKind === 'legacy_bos' && (
        <Suspense fallback={<SubWorkspaceFallback />}>
          <BosWorkspaceView activeSubTab={(activeSub.legacySubTab as any) || 'overview'} />
        </Suspense>
      )}
      {activeSub.viewKind === 'legacy_hrm' && (
        <Suspense fallback={<SubWorkspaceFallback />}>
          <HrmWorkspaceView activeSubTab={(activeSub.legacySubTab as any) || 'directory'} />
        </Suspense>
      )}
      {activeSub.viewKind === 'legacy_letters' && (
        <Suspense fallback={<SubWorkspaceFallback />}>
          <LetterheadStudioView
            activeSubTab={(activeSub.legacySubTab as any) || 'composer'}
            isAdmin={isAdmin}
          />
        </Suspense>
      )}
      {activeSub.viewKind === 'legacy_chat' && (
        <Suspense fallback={<SubWorkspaceFallback />}>
          <EmployeeChatView selectedChannelSlug={activeSub.legacySubTab || 'general'} />
        </Suspense>
      )}

      {activeSub.viewKind === 'finance_overview' && (
        <ErpFinanceView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="overview" onNotify={notify} />
      )}
      {activeSub.viewKind === 'finance_ledger' && (
        <ErpFinanceView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="ledger" filterKey={activeSub.filterKey} onNotify={notify} />
      )}
      {activeSub.viewKind === 'finance_accounts' && (
        <ErpFinanceView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="accounts" filterKey={activeSub.filterKey} onNotify={notify} />
      )}
      {activeSub.viewKind === 'finance_invoices' && (
        <ErpFinanceView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="invoices" filterKey={activeSub.filterKey} onNotify={notify} />
      )}
      {activeSub.viewKind === 'finance_reports' && (
        <ErpFinanceView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="reports" onNotify={notify} />
      )}

      {activeSub.viewKind === 'crm_dashboard' && (
        <ErpCrmView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="dashboard" onNotify={notify} />
      )}
      {activeSub.viewKind === 'crm_pipeline' && (
        <ErpCrmView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="pipeline" onNotify={notify} />
      )}
      {activeSub.viewKind === 'crm_directory' && (
        <ErpCrmView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="directory" filterKey={activeSub.filterKey} onNotify={notify} />
      )}
      {activeSub.viewKind === 'crm_import' && (
        <ErpCrmView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="import" onNotify={notify} />
      )}

      {activeSub.viewKind === 'projects_board' && (
        <ErpProjectsView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="board" onNotify={notify} />
      )}
      {activeSub.viewKind === 'projects_gantt' && (
        <ErpProjectsView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="gantt" onNotify={notify} />
      )}

      {activeSub.viewKind === 'inventory_table' && (
        <ErpInventoryView getToken={getToken} companyId={companyId} isAdmin={isAdmin} filterKey={activeSub.filterKey} onNotify={notify} />
      )}

      {activeSub.viewKind === 'bi_analytics' && (
        <ErpBiView getToken={getToken} companyId={companyId} isAdmin={isAdmin} onNotify={notify} />
      )}

      {activeSub.viewKind === 'ai_agents' && (
        <ErpAiWorkforceView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="agents" onNotify={notify} />
      )}
      {activeSub.viewKind === 'ai_approvals' && (
        <ErpAiWorkforceView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="approvals" onNotify={notify} />
      )}

      {activeSub.viewKind === 'sys_companies' && (
        <ErpSystemView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="companies" onCompaniesChanged={loadCompanies} onNotify={notify} />
      )}
      {activeSub.viewKind === 'sys_audit' && (
        <ErpSystemView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="audit" onNotify={notify} />
      )}
      {activeSub.viewKind === 'sys_health' && (
        <ErpSystemView getToken={getToken} companyId={companyId} isAdmin={isAdmin} mode="health" onNotify={notify} />
      )}

      {/* Generic Persisted Records View for all other submodules */}
      {activeSub.viewKind === 'records' && (
        <section className="rounded-xl qb-panel p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">{activeSub.label}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{activeSub.description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                  placeholder="Search..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All Status</option>
                {statusChoices.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <button
                onClick={() => exportErpRecordsCsv(`${mod.shortLabel}_${activeSub.label}`, records)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.14] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
              <button
                onClick={loadRecords}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.14]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setShowAdd((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white"
              >
                <Plus className="w-3.5 h-3.5" /> Add Record
              </button>
            </div>
          </div>

          {showAdd && (
            <form
              onSubmit={handleCreateRecord}
              className="rounded-lg border border-cyan-500/30 bg-cyan-500/5 p-3.5 grid sm:grid-cols-3 gap-2.5"
            >
              <input
                className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] sm:col-span-2"
                placeholder={`Title for ${activeSub.label}`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <select
                className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                {statusChoices.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <input
                className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                placeholder={activeSub.counterpartyLabel || 'Counterparty / Reference'}
                value={counterparty}
                onChange={(e) => setCounterparty(e.target.value)}
              />
              <input
                type="number"
                step="0.01"
                className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                placeholder={activeSub.amountLabel || 'Amount (USD)'}
                value={amountUsd}
                onChange={(e) => setAmountUsd(e.target.value)}
              />
              <input
                type="date"
                className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
              <select
                className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {(activeSub.categoryOptions || ['General', 'Operations', 'Finance', 'HR', 'IT', 'Legal']).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                <option value="low">Low Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="high">High Priority</option>
                <option value="critical">Critical</option>
              </select>
              <textarea
                rows={2}
                className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] sm:col-span-3"
                placeholder="Notes, summary, or details..."
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
              <div className="sm:col-span-3 flex justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-white/[0.14]">Cancel</button>
                <button type="submit" className="px-3 py-1.5 text-xs rounded-lg font-semibold bg-cyan-600 text-white">Save to Database</button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 pr-3">Title &amp; Summary</th>
                  <th className="py-2 pr-3">{activeSub.counterpartyLabel || 'Counterparty'}</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3 text-right">{activeSub.amountLabel || 'Amount'}</th>
                  <th className="py-2 pr-3">{activeSub.dateLabel || 'Date'}</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr><td colSpan={8} className="py-6 text-center text-slate-500">Loading...</td></tr>
                )}
                {!loading && records.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      No records yet in {activeSub.label}. Click <strong>Add Record</strong> to create the first entry.
                    </td>
                  </tr>
                )}
                {!loading &&
                  records.map((r) => (
                    <tr key={r.id} className="border-b border-slate-100 dark:border-white/[0.05]">
                      <td className="py-2 pr-3 font-mono text-[11px] text-cyan-600 dark:text-cyan-400">{r.code}</td>
                      <td className="py-2 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{r.title}</div>
                        {r.summary && <div className="text-[11px] text-slate-500 line-clamp-1">{r.summary}</div>}
                      </td>
                      <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{r.counterparty || '—'}</td>
                      <td className="py-2 pr-3">{r.category}</td>
                      <td className="py-2 pr-3 text-right font-semibold">{r.amountUsd > 0 ? fmtUsd(r.amountUsd) : '—'}</td>
                      <td className="py-2 pr-3 text-slate-500">{r.dueDate || '—'}</td>
                      <td className="py-2 pr-3">
                        <select
                          className="text-[11px] rounded bg-slate-100 dark:bg-white/[0.08] px-2 py-0.5"
                          value={r.status}
                          onChange={(e) => handleStatusChange(r.id, e.target.value)}
                        >
                          {statusChoices.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 text-right">
                        <button
                          onClick={() => handleDelete(r.id)}
                          className="text-slate-400 hover:text-rose-500 p-1"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
