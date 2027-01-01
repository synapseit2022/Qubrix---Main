import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  Plus,
  RefreshCw,
  Search,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import type {
  BosKpiTrend,
  BosOkrStatus,
  BosOverviewDto,
  BosSopStatus,
  BosSubTab,
  BosTaskPriority,
  BosTaskStatus,
} from '../types/operations.ts';

export interface BosWorkspaceViewProps {
  activeSubTab: BosSubTab;
}

export const BosWorkspaceView: React.FC<BosWorkspaceViewProps> = ({ activeSubTab }) => {
  const { getToken } = useAuth();
  const { isAdmin } = useAccessControl();
  const [data, setData] = useState<BosOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');

  // Add Department Form
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptLeadName, setDeptLeadName] = useState('');
  const [deptBudget, setDeptBudget] = useState('10000');

  // Add OKR Form
  const [okrObj, setOkrObj] = useState('');
  const [okrKr, setOkrKr] = useState('');
  const [okrDept, setOkrDept] = useState('Operations');
  const [okrQuarter, setOkrQuarter] = useState('Q2 2026');
  const [okrTarget, setOkrTarget] = useState('100');
  const [okrCurrent, setOkrCurrent] = useState('0');
  const [okrUnit, setOkrUnit] = useState('%');

  // Add Task Form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskDept, setTaskDept] = useState('Operations');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskPriority, setTaskPriority] = useState<BosTaskPriority>('medium');
  const [taskDue, setTaskDue] = useState('');

  // Add SOP Form + Selected SOP
  const [selectedSopId, setSelectedSopId] = useState<number | null>(null);
  const [sopTitle, setSopTitle] = useState('');
  const [sopDept, setSopDept] = useState('Operations');
  const [sopCategory, setSopCategory] = useState('Runbook');
  const [sopVersion, setSopVersion] = useState('1.0');
  const [sopContent, setSopContent] = useState('');

  // Add KPI Form
  const [kpiName, setKpiName] = useState('');
  const [kpiDept, setKpiDept] = useState('Executive');
  const [kpiValue, setKpiValue] = useState('0');
  const [kpiTarget, setKpiTarget] = useState('100');
  const [kpiUnit, setKpiUnit] = useState('%');
  const [kpiPeriod, setKpiPeriod] = useState('Monthly');
  const [kpiTrend, setKpiTrend] = useState<BosKpiTrend>('up');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/bos/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load Business OS');
      const overview = json as BosOverviewDto;
      setData(overview);
      if (overview.sops.length > 0) {
        setSelectedSopId((prev) =>
          prev && overview.sops.some((s) => s.id === prev) ? prev : overview.sops[0].id
        );
      }
      if (overview.departments.length > 0) {
        const firstDept = overview.departments[0].name;
        setOkrDept((p) => (p === 'Operations' ? firstDept : p));
        setTaskDept((p) => (p === 'Operations' ? firstDept : p));
        setSopDept((p) => (p === 'Operations' ? firstDept : p));
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load Business Operating System.',
      });
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const apiCall = async (url: string, method: string, body?: unknown, successMsg?: string) => {
    setBusy(true);
    setNotice(null);
    try {
      const token = await getToken();
      const res = await siteFetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Operation failed');
      if (successMsg) setNotice({ type: 'ok', text: successMsg });
      await loadData();
      return json;
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Request failed.',
      });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const departmentNames = useMemo(
    () => (data?.departments || []).map((d) => d.name),
    [data?.departments]
  );

  const avgOkrProgress = useMemo(() => {
    const okrs = data?.okrs || [];
    if (okrs.length === 0) return 0;
    return Math.round(okrs.reduce((acc, o) => acc + o.progressPct, 0) / okrs.length);
  }, [data?.okrs]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.tasks || []).filter((t) => {
      if (deptFilter !== 'all' && t.department !== deptFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.assigneeEmail.toLowerCase().includes(q) ||
        t.department.toLowerCase().includes(q)
      );
    });
  }, [data?.tasks, deptFilter, searchQuery]);

  const filteredSops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.sops || []).filter((s) => {
      if (deptFilter !== 'all' && s.department !== deptFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.content.toLowerCase().includes(q)
      );
    });
  }, [data?.sops, deptFilter, searchQuery]);

  const activeSop =
    filteredSops.find((s) => s.id === selectedSopId) ||
    data?.sops.find((s) => s.id === selectedSopId) ||
    filteredSops[0] ||
    null;

  const sectionTitleMap: Record<BosSubTab, string> = {
    overview: 'Business Operating System · Executive Overview',
    okrs: 'Objectives & Key Results (OKRs)',
    tasks: 'Operations Workflow & Task Board',
    sops: 'SOPs & Operational Playbooks',
    kpis: 'Department KPI Scorecards',
  };

  return (
    <div className="space-y-6">
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <Building2 className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
              <span>Business Operating System</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {data?.departments.length ?? 0} Depts · {data?.okrs.length ?? 0} OKRs ·{' '}
                {data?.tasks.length ?? 0} Tasks
              </span>
            </div>
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50 mt-0.5">
              {sectionTitleMap[activeSubTab]}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(activeSubTab === 'tasks' || activeSubTab === 'sops') && (
              <>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter items..."
                    className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="all">All Departments</option>
                  {departmentNames.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </>
            )}
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.03] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07] whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          </div>
        </div>
      </section>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between ${
            notice.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="underline ml-3">
            Dismiss
          </button>
        </div>
      )}

      {/* SUB-VIEW 1: EXECUTIVE OVERVIEW */}
      {activeSubTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl qb-panel">
              <div className="text-xs text-slate-500 dark:text-slate-400">Active Departments</div>
              <div className="text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-slate-50 mt-1">
                {data?.departments.length ?? 0}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                ${(data?.departments.reduce((s, d) => s + d.budgetUsd, 0) ?? 0).toLocaleString()} monthly budget
              </div>
            </div>
            <div className="p-4 rounded-xl qb-panel">
              <div className="text-xs text-slate-500 dark:text-slate-400">OKR Execution Avg</div>
              <div className="text-2xl font-mono font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-1">
                {avgOkrProgress}%
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                {data?.okrs.length ?? 0} active key results
              </div>
            </div>
            <div className="p-4 rounded-xl qb-panel">
              <div className="text-xs text-slate-500 dark:text-slate-400">Operations Tasks</div>
              <div className="text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-slate-50 mt-1">
                {(data?.tasks || []).filter((t) => t.status !== 'done').length} open
              </div>
              <div className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {(data?.tasks || []).filter((t) => t.status === 'done').length} completed
              </div>
            </div>
            <div className="p-4 rounded-xl qb-panel">
              <div className="text-xs text-slate-500 dark:text-slate-400">Published SOPs</div>
              <div className="text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-slate-50 mt-1">
                {(data?.sops || []).filter((s) => s.status === 'published').length}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                {data?.kpis.length ?? 0} tracked KPIs
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-8 p-5 rounded-xl qb-panel space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Department Charter &amp; Budgets
              </h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500">
                      <th className="py-2.5 px-3">Code</th>
                      <th className="py-2.5 px-3">Department</th>
                      <th className="py-2.5 px-3">Lead</th>
                      <th className="py-2.5 px-3 text-right">Target Headcount</th>
                      <th className="py-2.5 px-3 text-right">Monthly Budget</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06] font-mono tabular-nums">
                    {(data?.departments || []).map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                        <td className="py-2.5 px-3 font-semibold text-sky-600 dark:text-sky-400">
                          {d.code}
                        </td>
                        <td className="py-2.5 px-3 font-sans">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{d.name}</div>
                          {d.description && (
                            <div className="text-[11px] text-slate-500 truncate max-w-xs">
                              {d.description}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-600 dark:text-slate-300">
                          {d.leadName || d.leadEmail || 'Unassigned'}
                        </td>
                        <td className="py-2.5 px-3 text-right">{d.headcountTarget}</td>
                        <td className="py-2.5 px-3 text-right">
                          ${d.budgetUsd.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {isAdmin && (
              <section className="lg:col-span-4 p-5 rounded-xl qb-panel space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Register Department
                </h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await apiCall(
                      '/api/bos/departments',
                      'POST',
                      {
                        code: deptCode,
                        name: deptName,
                        leadName: deptLeadName,
                        budgetUsd: Number(deptBudget || 0),
                      },
                      'Department added.'
                    );
                    if (res) {
                      setDeptCode('');
                      setDeptName('');
                      setDeptLeadName('');
                    }
                  }}
                  className="space-y-2.5 text-xs"
                >
                  <input
                    type="text"
                    required
                    value={deptCode}
                    onChange={(e) => setDeptCode(e.target.value)}
                    placeholder="Code (e.g. DATA)"
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  />
                  <input
                    type="text"
                    required
                    value={deptName}
                    onChange={(e) => setDeptName(e.target.value)}
                    placeholder="Department Name"
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  />
                  <input
                    type="text"
                    value={deptLeadName}
                    onChange={(e) => setDeptLeadName(e.target.value)}
                    placeholder="Department Lead Name"
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  />
                  <input
                    type="number"
                    min="0"
                    value={deptBudget}
                    onChange={(e) => setDeptBudget(e.target.value)}
                    placeholder="Monthly Budget (USD)"
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Department
                  </button>
                </form>
              </section>
            )}
          </div>
        </div>
      )}

      {/* SUB-VIEW 2: OKRs & GOALS */}
      {activeSubTab === 'okrs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className={`${isAdmin ? 'lg:col-span-8' : 'lg:col-span-12'} p-5 rounded-xl qb-panel space-y-4`}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Target className="w-4 h-4 text-sky-500" />
              Company OKRs ({data?.okrs.length ?? 0})
            </h3>
            <div className="space-y-3">
              {(data?.okrs || []).map((okr) => (
                <div
                  key={okr.id}
                  className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080C14] space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {okr.quarter} · {okr.department} · Owner: {okr.ownerEmail || 'Team'}
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {okr.objective}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        KR: {okr.keyResult}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 font-mono tabular-nums text-xs">
                      <span
                        className={`uppercase font-semibold ${
                          okr.status === 'completed'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : okr.status === 'at_risk' || okr.status === 'behind'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-sky-600 dark:text-sky-400'
                        }`}
                      >
                        {okr.status.replace('_', ' ')}
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => apiCall(`/api/bos/okrs/${okr.id}`, 'DELETE', undefined, 'OKR removed.')}
                          className="p-1 text-slate-400 hover:text-rose-500"
                          aria-label="Delete OKR"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                      <div
                        className="h-full bg-sky-500 transition-all"
                        style={{ width: `${okr.progressPct}%` }}
                      />
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {okr.currentValue}/{okr.targetValue} {okr.unit} ({okr.progressPct}%)
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          const step = Math.max(1, Math.round(okr.targetValue * 0.1));
                          const nextVal = Math.min(okr.targetValue, okr.currentValue + step);
                          apiCall(`/api/bos/okrs/${okr.id}`, 'PATCH', {
                            currentValue: nextVal,
                            status: nextVal >= okr.targetValue ? 'completed' : okr.status,
                          });
                        }}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-white/[0.1] text-[11px] font-mono hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                      >
                        +10%
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {isAdmin && (
            <section className="lg:col-span-4 p-5 rounded-xl qb-panel space-y-3 h-fit">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Create Objective &amp; Key Result
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiCall(
                    '/api/bos/okrs',
                    'POST',
                    {
                      objective: okrObj,
                      keyResult: okrKr,
                      department: okrDept,
                      quarter: okrQuarter,
                      targetValue: Number(okrTarget || 100),
                      currentValue: Number(okrCurrent || 0),
                      unit: okrUnit,
                      status: 'on_track' as BosOkrStatus,
                    },
                    'OKR published.'
                  );
                  if (res) {
                    setOkrObj('');
                    setOkrKr('');
                  }
                }}
                className="space-y-2.5 text-xs"
              >
                <input
                  type="text"
                  required
                  value={okrObj}
                  onChange={(e) => setOkrObj(e.target.value)}
                  placeholder="Objective (e.g. Accelerate Enterprise Onboarding)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                <input
                  type="text"
                  required
                  value={okrKr}
                  onChange={(e) => setOkrKr(e.target.value)}
                  placeholder="Measurable Key Result"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={okrDept}
                    onChange={(e) => setOkrDept(e.target.value)}
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  >
                    {departmentNames.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={okrQuarter}
                    onChange={(e) => setOkrQuarter(e.target.value)}
                    placeholder="Quarter"
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    value={okrCurrent}
                    onChange={(e) => setOkrCurrent(e.target.value)}
                    placeholder="Current"
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                  />
                  <input
                    type="number"
                    value={okrTarget}
                    onChange={(e) => setOkrTarget(e.target.value)}
                    placeholder="Target"
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                  />
                  <input
                    type="text"
                    value={okrUnit}
                    onChange={(e) => setOkrUnit(e.target.value)}
                    placeholder="Unit"
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create OKR
                </button>
              </form>
            </section>
          )}
        </div>
      )}

      {/* SUB-VIEW 3: OPERATIONS TASKS / KANBAN */}
      {activeSubTab === 'tasks' && (
        <div className="space-y-6">
          <section className="p-5 rounded-xl qb-panel">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-sky-500" />
              Create Operational Task
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiCall(
                  '/api/bos/tasks',
                  'POST',
                  {
                    title: taskTitle,
                    description: taskDesc,
                    department: taskDept,
                    assigneeEmail: taskAssignee,
                    priority: taskPriority,
                    dueDate: taskDue,
                    status: 'backlog' as BosTaskStatus,
                  },
                  'Task added to board.'
                );
                if (res) {
                  setTaskTitle('');
                  setTaskDesc('');
                  setTaskAssignee('');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs"
            >
              <input
                type="text"
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Task title..."
                className="lg:col-span-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
              />
              <select
                value={taskDept}
                onChange={(e) => setTaskDept(e.target.value)}
                className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
              >
                {departmentNames.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <input
                type="email"
                value={taskAssignee}
                onChange={(e) => setTaskAssignee(e.target.value)}
                placeholder="Assignee email"
                className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
              />
              <div className="flex gap-2">
                <select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as BosTaskPriority)}
                  className="flex-1 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
                <input
                  type="date"
                  value={taskDue}
                  onChange={(e) => setTaskDue(e.target.value)}
                  className="px-2 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Task
              </button>
            </form>
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {(
              [
                { key: 'backlog', label: 'Backlog' },
                { key: 'in_progress', label: 'In Progress' },
                { key: 'review', label: 'In Review' },
                { key: 'done', label: 'Completed' },
              ] as const
            ).map((col) => {
              const items = filteredTasks.filter((t) => t.status === col.key);
              return (
                <section
                  key={col.key}
                  className="p-4 rounded-xl qb-panel space-y-3 min-h-[260px]"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/[0.07] pb-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                      {col.label}
                    </h4>
                    <span className="font-mono tabular-nums text-xs text-slate-500">
                      {items.length}
                    </span>
                  </div>
                  {items.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500">No tasks</div>
                  ) : (
                    <div className="space-y-2.5">
                      {items.map((task) => (
                        <div
                          key={task.id}
                          className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {task.title}
                            </div>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => apiCall(`/api/bos/tasks/${task.id}`, 'DELETE')}
                                className="text-slate-400 hover:text-rose-500 shrink-0"
                                aria-label="Delete task"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-1.5">
                            <span
                              className={
                                task.priority === 'critical'
                                  ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                  : task.priority === 'high'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-500'
                              }
                            >
                              {task.priority.toUpperCase()}
                            </span>
                            <span>·</span>
                            <span>{task.department}</span>
                            {task.dueDate && (
                              <>
                                <span>·</span>
                                <span>{task.dueDate}</span>
                              </>
                            )}
                          </div>
                          {task.assigneeEmail && (
                            <div className="text-[11px] text-slate-500 truncate">
                              Assignee: {task.assigneeEmail}
                            </div>
                          )}
                          <select
                            value={task.status}
                            onChange={(e) =>
                              apiCall(`/api/bos/tasks/${task.id}`, 'PATCH', {
                                status: e.target.value as BosTaskStatus,
                              })
                            }
                            className="w-full px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#06090F] text-slate-800 dark:text-slate-200"
                          >
                            <option value="backlog">Move to Backlog</option>
                            <option value="in_progress">Move to In Progress</option>
                            <option value="review">Move to Review</option>
                            <option value="done">Mark Done</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-VIEW 4: SOP PLAYBOOKS */}
      {activeSubTab === 'sops' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-4 p-5 rounded-xl qb-panel space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-sky-500" />
              Playbook Index ({filteredSops.length})
            </h3>
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {filteredSops.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSopId(s.id)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    activeSop?.id === s.id
                      ? 'border-sky-500/40 bg-sky-500/10'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] hover:border-slate-300 dark:hover:border-white/[0.15]'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {s.title}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                    v{s.version} · {s.department} · {s.status.toUpperCase()}
                  </div>
                </button>
              ))}
            </div>

            {isAdmin && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiCall(
                    '/api/bos/sops',
                    'POST',
                    {
                      title: sopTitle,
                      department: sopDept,
                      category: sopCategory,
                      version: sopVersion,
                      content: sopContent,
                      status: 'published' as BosSopStatus,
                    },
                    'SOP playbook published.'
                  );
                  if (res) {
                    setSopTitle('');
                    setSopContent('');
                  }
                }}
                className="pt-4 border-t border-slate-200 dark:border-white/[0.07] space-y-2 text-xs"
              >
                <div className="font-semibold text-slate-800 dark:text-slate-200">New Playbook</div>
                <input
                  type="text"
                  required
                  value={sopTitle}
                  onChange={(e) => setSopTitle(e.target.value)}
                  placeholder="SOP Title"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={sopDept}
                    onChange={(e) => setSopDept(e.target.value)}
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  >
                    {departmentNames.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={sopVersion}
                    onChange={(e) => setSopVersion(e.target.value)}
                    placeholder="v1.0"
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                  />
                </div>
                <input
                  type="text"
                  value={sopCategory}
                  onChange={(e) => setSopCategory(e.target.value)}
                  placeholder="Category (e.g. Security, Support)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                <textarea
                  rows={4}
                  required
                  value={sopContent}
                  onChange={(e) => setSopContent(e.target.value)}
                  placeholder="Step-by-step standard operating procedure..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold"
                >
                  Publish Playbook
                </button>
              </form>
            )}
          </section>

          <section className="lg:col-span-8 p-6 rounded-xl qb-panel space-y-4">
            {activeSop ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-white/[0.08] pb-4">
                  <div>
                    <div className="text-xs font-mono text-slate-500">
                      {activeSop.department} · {activeSop.category} · Version {activeSop.version}
                    </div>
                    <h3 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50 mt-1">
                      {activeSop.title}
                    </h3>
                    <div className="text-[11px] font-mono text-slate-500 mt-1">
                      Owner: {activeSop.ownerEmail} · Updated{' '}
                      {new Date(activeSop.updatedAt).toLocaleDateString()}
                    </div>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => apiCall(`/api/bos/sops/${activeSop.id}`, 'DELETE', undefined, 'SOP deleted.')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )}
                </div>
                <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {activeSop.content}
                </pre>
              </>
            ) : (
              <div className="py-12 text-center text-xs text-slate-500">
                Select or publish an SOP playbook to inspect its procedure steps.
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-VIEW 5: DEPARTMENT KPI SCORECARDS */}
      {activeSubTab === 'kpis' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className={`${isAdmin ? 'lg:col-span-8' : 'lg:col-span-12'} p-5 rounded-xl qb-panel space-y-4`}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              KPI Scorecard Ledger ({data?.kpis.length ?? 0})
            </h3>
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500">
                    <th className="py-2.5 px-3">KPI Metric</th>
                    <th className="py-2.5 px-3">Department</th>
                    <th className="py-2.5 px-3 text-right">Actual</th>
                    <th className="py-2.5 px-3 text-right">Target</th>
                    <th className="py-2.5 px-3">Trend</th>
                    {isAdmin && <th className="py-2.5 px-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06] font-mono tabular-nums">
                  {(data?.kpis || []).map((kpi) => {
                    const hit = kpi.targetValue > 0 && kpi.metricValue >= kpi.targetValue;
                    return (
                      <tr key={kpi.id}>
                        <td className="py-2.5 px-3 font-sans">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {kpi.name}
                          </div>
                          {kpi.notes && (
                            <div className="text-[11px] text-slate-500">{kpi.notes}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-600 dark:text-slate-300">
                          {kpi.department} · {kpi.periodLabel}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-semibold ${
                            hit ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {kpi.metricValue} {kpi.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-500">
                          {kpi.targetValue} {kpi.unit}
                        </td>
                        <td className="py-2.5 px-3">
                          {kpi.trend === 'up' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                              <TrendingUp className="w-3.5 h-3.5" /> UP
                            </span>
                          ) : kpi.trend === 'down' ? (
                            <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                              <TrendingDown className="w-3.5 h-3.5" /> DOWN
                            </span>
                          ) : (
                            <span className="text-slate-500">FLAT</span>
                          )}
                        </td>
                        {isAdmin && (
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => apiCall(`/api/bos/kpis/${kpi.id}`, 'DELETE')}
                              className="p-1 text-slate-400 hover:text-rose-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {isAdmin && (
            <section className="lg:col-span-4 p-5 rounded-xl qb-panel space-y-3 h-fit">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Add Department KPI
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiCall(
                    '/api/bos/kpis',
                    'POST',
                    {
                      name: kpiName,
                      department: kpiDept,
                      metricValue: Number(kpiValue || 0),
                      targetValue: Number(kpiTarget || 0),
                      unit: kpiUnit,
                      periodLabel: kpiPeriod,
                      trend: kpiTrend,
                    },
                    'KPI saved.'
                  );
                  if (res) setKpiName('');
                }}
                className="space-y-2.5 text-xs"
              >
                <input
                  type="text"
                  required
                  value={kpiName}
                  onChange={(e) => setKpiName(e.target.value)}
                  placeholder="KPI Name (e.g. Monthly Net Revenue)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={kpiDept}
                    onChange={(e) => setKpiDept(e.target.value)}
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  >
                    <option value="Executive">Executive</option>
                    {departmentNames.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <select
                    value={kpiTrend}
                    onChange={(e) => setKpiTrend(e.target.value as BosKpiTrend)}
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  >
                    <option value="up">Trend Up</option>
                    <option value="flat">Flat</option>
                    <option value="down">Trend Down</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    step="0.01"
                    value={kpiValue}
                    onChange={(e) => setKpiValue(e.target.value)}
                    placeholder="Actual"
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={kpiTarget}
                    onChange={(e) => setKpiTarget(e.target.value)}
                    placeholder="Target"
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                  />
                  <input
                    type="text"
                    value={kpiUnit}
                    onChange={(e) => setKpiUnit(e.target.value)}
                    placeholder="Unit"
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  />
                </div>
                <input
                  type="text"
                  value={kpiPeriod}
                  onChange={(e) => setKpiPeriod(e.target.value)}
                  placeholder="Cadence (Weekly / Monthly)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Save KPI
                </button>
              </form>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
