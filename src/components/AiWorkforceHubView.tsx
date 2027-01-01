import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Building2,
  CheckCircle2,
  ClipboardPlus,
  Cpu,
  Download,
  FileBarChart2,
  Globe,
  History,
  Inbox,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ENTERPRISE_MODULES } from '../data/enterpriseSuiteCatalog.ts';
import type {
  ErpAiAgentDTO,
  ErpAiApprovalDTO,
  ErpAuditLogDTO,
  ErpCompanyDTO,
  ErpRecordDTO,
} from '../types/enterprise.ts';
import { erpRequest, fmtUsd } from './enterprise/erpApi.ts';
import { AiEmployeeChatPanel } from './workforce/AiEmployeeChatPanel.tsx';
import { AiModelAnalyzerPanel } from './workforce/AiModelAnalyzerPanel.tsx';
import { SeoAutomationPanel } from './workforce/SeoAutomationPanel.tsx';
import { AffiliateWalletLedgerPanel } from './workforce/AffiliateWalletLedgerPanel.tsx';
import { CompanyMonthlyReportsPanel } from './workforce/CompanyMonthlyReportsPanel.tsx';
import { UnifiedInboxPanel } from './workforce/UnifiedInboxPanel.tsx';
import { AiLeadSheetsPanel } from './workforce/AiLeadSheetsPanel.tsx';

export type AiWorkforceSubTab =
  | 'agents'
  | 'chat'
  | 'inbox'
  | 'approvals'
  | 'models'
  | 'seo'
  | 'sheets'
  | 'wallets'
  | 'monthly_reports'
  | 'tasks'
  | 'reports'
  | 'history'
  | 'permissions';

export interface AiWorkforceHubViewProps {
  activeSubTab: AiWorkforceSubTab;
  onSelectSubTab: (tab: AiWorkforceSubTab) => void;
  isAdmin: boolean;
}

const CARD = 'rounded-xl qb-panel p-4 sm:p-5';
const INPUT =
  'w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition disabled:opacity-50';
const BTN_SEC =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition';

async function downloadAiReportPdf(report: ErpRecordDTO) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const data = (report.dataJson || {}) as {
    companyName?: string;
    agentName?: string;
    agentCode?: string;
    generatedAt?: string;
    sections?: Array<{ metric: string; value: string; note: string }>;
  };
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(report.title, 40, 46);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Company: ${data.companyName || 'HQ'} | Agent: ${data.agentCode || ''} ${data.agentName || ''} | Date: ${
      data.generatedAt ? new Date(data.generatedAt).toLocaleString() : new Date(report.createdAt).toLocaleString()
    }`,
    40,
    62
  );
  autoTable(doc, {
    startY: 80,
    head: [['Metric', 'Value', 'Note']],
    body: (data.sections || []).map((s) => [s.metric, s.value, s.note]),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 9, cellPadding: 6 },
  });
  doc.save(`${report.code.toLowerCase()}_ai_report.pdf`);
}

function downloadAiReportCsv(report: ErpRecordDTO) {
  const sections = ((report.dataJson || {}).sections || []) as Array<{ metric: string; value: string; note: string }>;
  const csv = [
    ['Metric', 'Value', 'Note'],
    ...sections.map((s) => [s.metric, s.value, s.note]),
  ]
    .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${report.code.toLowerCase()}_ai_report.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const TABS: Array<{ id: AiWorkforceSubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'inbox', label: 'Unified Inbox', icon: Inbox },
  { id: 'agents', label: 'Agents', icon: Bot },
  { id: 'chat', label: 'AI Messaging', icon: MessageSquare },
  { id: 'approvals', label: 'Approvals', icon: ShieldCheck },
  { id: 'models', label: 'Model Analyzer', icon: Cpu },
  { id: 'seo', label: 'SEO Center', icon: Globe },
  { id: 'sheets', label: 'Lead & Data Sheets', icon: Table2 },
  { id: 'wallets', label: 'Affiliate Wallets', icon: Wallet },
  { id: 'monthly_reports', label: 'Monthly Reports', icon: FileBarChart2 },
  { id: 'tasks', label: 'Task Creator', icon: ClipboardPlus },
  { id: 'reports', label: 'AI Reports', icon: FileBarChart2 },
  { id: 'history', label: 'History', icon: History },
  { id: 'permissions', label: 'Permissions', icon: SlidersHorizontal },
];

export const AiWorkforceHubView: React.FC<AiWorkforceHubViewProps> = ({
  activeSubTab,
  onSelectSubTab,
  isAdmin,
}) => {
  const { getToken } = useAuth();
  const [companies, setCompanies] = useState<ErpCompanyDTO[]>([]);
  const [companyId, setCompanyId] = useState<number>(1);
  const [agents, setAgents] = useState<ErpAiAgentDTO[]>([]);
  const [approvals, setApprovals] = useState<ErpAiApprovalDTO[]>([]);
  const [reports, setReports] = useState<ErpRecordDTO[]>([]);
  const [logs, setLogs] = useState<ErpAuditLogDTO[]>([]);
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'err' } | null>(null);

  // Scoped Brief / Add Agent
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [briefModule, setBriefModule] = useState('01_business_os');
  const [briefPrompt, setBriefPrompt] = useState('Summarize priorities and risks for this company.');
  const [showAddAgent, setShowAddAgent] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('AI Analyst');

  // Approvals
  const [approvalFilter, setApprovalFilter] = useState('all');
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [offlineEmailForId, setOfflineEmailForId] = useState<number | null>(null);
  const [offlineRecipient, setOfflineRecipient] = useState('');
  const [offlineBusy, setOfflineBusy] = useState(false);

  // Task Creator
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskDept, setTaskDept] = useState('Operations');
  const [taskPriority, setTaskPriority] = useState('medium');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskDue, setTaskDue] = useState('');
  const [taskDest, setTaskDest] = useState<'kanban' | 'module'>('kanban');
  const [taskModule, setTaskModule] = useState('01_business_os');

  // AI Reports
  const [reportType, setReportType] = useState('executive');
  const [reportTitle, setReportTitle] = useState('');
  const [activeReport, setActiveReport] = useState<ErpRecordDTO | null>(null);

  const notify = useCallback((msg: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ msg, tone });
    setTimeout(() => setToast((p) => (p?.msg === msg ? null : p)), 4500);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const cRes = await erpRequest<{ companies: ErpCompanyDTO[] }>(getToken, null, '/companies');
      setCompanies(cRes.companies);
      const activeCid =
        cRes.companies.some((c) => c.id === companyId) ? companyId : cRes.companies[0]?.id || 1;
      if (activeCid !== companyId) setCompanyId(activeCid);

      const [agRes, apRes, rpRes, lgRes] = await Promise.all([
        erpRequest<{ agents: ErpAiAgentDTO[] }>(getToken, activeCid, '/ai/agents'),
        erpRequest<{ items: ErpAiApprovalDTO[] }>(getToken, activeCid, '/ai/approvals'),
        erpRequest<{ items: ErpRecordDTO[] }>(getToken, activeCid, '/ai/reports'),
        erpRequest<{ logs: ErpAuditLogDTO[] }>(getToken, activeCid, '/audit-logs'),
      ]);
      setAgents(agRes.agents);
      setApprovals(apRes.items);
      setReports(rpRes.items);
      setLogs(lgRes.logs.filter((l) => l.moduleKey === '17_ai_workforce' || l.action.startsWith('ai_')));
      if (agRes.agents.length > 0 && !agRes.agents.some((a) => String(a.id) === selectedAgentId)) {
        setSelectedAgentId(String(agRes.agents[0].id));
        if (agRes.agents[0].allowedModulesJson[0]) {
          setBriefModule(agRes.agents[0].allowedModulesJson[0]);
          setTaskModule(agRes.agents[0].allowedModulesJson[0]);
        }
      }
      if (!activeReport && rpRes.items.length > 0) setActiveReport(rpRes.items[0]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load AI Workforce data', 'err');
    }
  }, [getToken, companyId, selectedAgentId, activeReport, notify]);

  useEffect(() => {
    loadAll();
  }, [companyId]); // eslint-disable-line react-hooks/exhaustive-deps

  const pendingCount = approvals.filter((a) => a.status === 'pending').length;
  const totalTokens = agents.reduce((s, a) => s + Number(a.tokensUsed || 0), 0);
  const totalCost = agents.reduce((s, a) => s + Number(a.costUsd || 0), 0);

  const handleRunBrief = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await erpRequest<{ item: ErpAiApprovalDTO }>(getToken, companyId, '/ai/run', {
        method: 'POST',
        body: JSON.stringify({ agentId: Number(selectedAgentId), requestedModule: briefModule, prompt: briefPrompt }),
      });
      notify(`Briefing queued (${res.item.status}).`);
      loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Request blocked', 'err');
    }
  };

  const handleAddAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpRequest(getToken, companyId, '/ai/agents', {
        method: 'POST',
        body: JSON.stringify({
          code: newCode,
          name: newName,
          roleTitle: newRole,
          allowedModulesJson: ['01_business_os', '06_projects'],
          requiresHumanApproval: true,
        }),
      });
      setNewCode('');
      setNewName('');
      setShowAddAgent(false);
      notify('AI employee added strictly to this company.');
      loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create agent', 'err');
    }
  };

  const handleReview = async (id: number, decision: 'approved' | 'rejected') => {
    try {
      const res = await erpRequest<{ executedTaskId?: number | null }>(getToken, companyId, `/ai/approvals/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, reviewNote: reviewNotes[id] || '' }),
      });
      notify(
        decision === 'approved'
          ? `Approved & executed${res.executedTaskId ? ` (created task #${res.executedTaskId})` : ''}.`
          : 'Request rejected.'
      );
      loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Review failed', 'err');
    }
  };

  const handleReviewExtended = async (id: number, decision: 'changes_requested' | 'cancelled') => {
    try {
      await erpRequest(getToken, companyId, `/ai/approvals/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, reviewNote: reviewNotes[id] || '' }),
      });
      notify(decision === 'changes_requested' ? 'Changes requested on plan.' : 'Approval request cancelled.');
      loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed', 'err');
    }
  };

  const handleOfflineNotify = async (id: number) => {
    if (!offlineRecipient.includes('@')) {
      notify('Enter a valid email address.', 'err');
      return;
    }
    setOfflineBusy(true);
    try {
      const res = await erpRequest<{ ok: boolean; error?: string }>(getToken, companyId, `/ai/approvals/${id}/notify-offline`, {
        method: 'POST',
        body: JSON.stringify({ recipientEmail: offlineRecipient.trim(), escalationLevel: 1 }),
      });
      if (res.ok) {
        notify(`Offline approval email sent to ${offlineRecipient.trim()}.`);
        setOfflineEmailForId(null);
        setOfflineRecipient('');
      } else {
        notify(res.error || 'Could not send email (check SMTP settings).', 'err');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Offline notification failed', 'err');
    } finally {
      setOfflineBusy(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await erpRequest<{ mode: 'queued' | 'created' }>(getToken, companyId, '/ai/tasks', {
        method: 'POST',
        body: JSON.stringify({
          agentId: Number(selectedAgentId),
          title: taskTitle,
          description: taskDesc,
          department: taskDept,
          priority: taskPriority,
          assigneeEmail: taskAssignee,
          dueDate: taskDue,
          destination: taskDest,
          targetModule: taskModule,
        }),
      });
      setTaskTitle('');
      setTaskDesc('');
      notify(
        res.mode === 'queued'
          ? 'Task sent to Approval Queue (Human approval enabled for this agent).'
          : `Task created directly in ${taskDest === 'kanban' ? 'Operations Kanban' : taskModule}.`
      );
      loadAll();
      if (res.mode === 'queued') onSelectSubTab('approvals');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Task creation blocked', 'err');
    }
  };

  const handleGenerateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await erpRequest<{ report: ErpRecordDTO }>(getToken, companyId, '/ai/reports', {
        method: 'POST',
        body: JSON.stringify({
          agentId: Number(selectedAgentId),
          reportType,
          title: reportTitle || undefined,
        }),
      });
      setReportTitle('');
      setActiveReport(res.report);
      notify(`Generated ${reportType.toUpperCase()} report.`);
      loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Report blocked by permissions', 'err');
    }
  };

  const updateAgent = async (id: number, patch: Record<string, unknown>) => {
    try {
      await erpRequest(getToken, companyId, `/ai/agents/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      notify('Agent updated.');
      loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed', 'err');
    }
  };

  const toggleAllowedModule = (ag: ErpAiAgentDTO, modKey: string) => {
    const curr = new Set(ag.allowedModulesJson || []);
    if (curr.has(modKey)) curr.delete(modKey);
    else curr.add(modKey);
    updateAgent(ag.id, { allowedModulesJson: Array.from(curr) });
  };

  const filteredApprovals = approvals.filter((a) => approvalFilter === 'all' || a.status === approvalFilter);
  const activeSections = ((activeReport?.dataJson || {}).sections || []) as Array<{ metric: string; value: string; note: string }>;

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-cyan-500/15 text-cyan-600 dark:text-cyan-400">
                <Bot className="w-4 h-4" />
              </span>
              <h2 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50">AI Workforce</h2>
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                Company Isolated
              </span>
              {pendingCount > 0 && (
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300">
                  {pendingCount} Pending Approval
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Manage AI employees, approvals, task creation, live reports, and module permissions.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <select
              value={companyId}
              onChange={(e) => setCompanyId(Number(e.target.value))}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.14]"
            >
              {companies.length === 0 && <option value={1}>Qubrix HQ</option>}
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
              ))}
            </select>
            <button onClick={loadAll} className={BTN_SEC} title="Refresh"><RefreshCw className="w-3.5 h-3.5" /></button>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Active Agents</div>
            <div className="text-base font-bold">{agents.filter((a) => a.status === 'active').length} / {agents.length}</div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Pending Approvals</div>
            <div className={`text-base font-bold ${pendingCount > 0 ? 'text-amber-600 dark:text-amber-400' : ''}`}>{pendingCount}</div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Saved AI Reports</div>
            <div className="text-base font-bold text-cyan-600 dark:text-cyan-400">{reports.length}</div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Tokens / Cost</div>
            <div className="text-base font-bold">{totalTokens.toLocaleString()} <span className="text-xs font-normal text-slate-500">({fmtUsd(totalCost)})</span></div>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200 dark:border-white/[0.07]">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeSubTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => onSelectSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  active
                    ? 'bg-cyan-600 text-white'
                    : 'bg-slate-100 dark:bg-white/[0.05] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/[0.1]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {t.id === 'approvals' && pendingCount > 0 && (
                  <span className={`text-[10px] px-1.5 rounded-full ${active ? 'bg-white/25' : 'bg-amber-500/25 text-amber-700 dark:text-amber-300'}`}>
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {toast && (
        <div className={`rounded-lg px-3 py-2 text-xs font-semibold border ${toast.tone === 'err' ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'}`}>
          {toast.msg}
        </div>
      )}

      {/* 1. AGENTS */}
      {activeSubTab === 'agents' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-between gap-2">
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-cyan-500" /> Strictly scoped to Company #{companyId}.
            </div>
            {isAdmin && (
              <button onClick={() => setShowAddAgent((v) => !v)} className={BTN}>
                <Plus className="w-3.5 h-3.5" /> New AI Agent
              </button>
            )}
          </div>

          {showAddAgent && isAdmin && (
            <form onSubmit={handleAddAgent} className={`${CARD} grid sm:grid-cols-4 gap-2`}>
              <input className={INPUT} placeholder="Code (e.g. AI-OPS)" value={newCode} onChange={(e) => setNewCode(e.target.value)} required />
              <input className={INPUT} placeholder="Name" value={newName} onChange={(e) => setNewName(e.target.value)} required />
              <input className={INPUT} placeholder="Role Title" value={newRole} onChange={(e) => setNewRole(e.target.value)} />
              <button type="submit" className={`${BTN} justify-center`}>Create Agent</button>
            </form>
          )}

          <form onSubmit={handleRunBrief} className={`${CARD} grid sm:grid-cols-4 gap-2`}>
            <select className={INPUT} value={selectedAgentId} onChange={(e) => setSelectedAgentId(e.target.value)}>
              {agents.map((ag) => <option key={ag.id} value={ag.id}>{ag.code} — {ag.name}</option>)}
            </select>
            <select className={INPUT} value={briefModule} onChange={(e) => setBriefModule(e.target.value)}>
              {ENTERPRISE_MODULES.filter((m) => m.key !== '17_ai_workforce').map((m) => (
                <option key={m.key} value={m.key}>{m.code} · {m.shortLabel}</option>
              ))}
            </select>
            <input className={INPUT} value={briefPrompt} onChange={(e) => setBriefPrompt(e.target.value)} placeholder="Ask for a scoped briefing..." />
            <button type="submit" className={`${BTN} justify-center`}><Bot className="w-3.5 h-3.5" /> Run Brief</button>
          </form>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
            {agents.map((ag) => (
              <div key={ag.id} className={`${CARD} space-y-2.5 text-xs`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-slate-50">{ag.name}</div>
                    <div className="text-[11px] text-slate-500">{ag.code} · {ag.roleTitle}</div>
                  </div>
                  {isAdmin ? (
                    <button
                      onClick={() => updateAgent(ag.id, { status: ag.status === 'active' ? 'paused' : 'active' })}
                      className={`text-[10px] px-2 py-0.5 rounded-full uppercase font-semibold ${ag.status === 'active' ? 'bg-emerald-500/15 text-emerald-600' : 'bg-slate-200 dark:bg-white/[0.1] text-slate-500'}`}
                    >
                      {ag.status}
                    </button>
                  ) : (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 uppercase font-semibold">{ag.status}</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {ag.allowedModulesJson.map((m) => (
                    <span key={m} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.08] font-mono">{m}</span>
                  ))}
                </div>
                <div className="flex justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-200 dark:border-white/[0.06]">
                  <span>{ag.requiresHumanApproval ? 'Needs Approval' : 'Direct Execution'}</span>
                  <span>{ag.tokensUsed.toLocaleString()} / {ag.monthlyTokenBudget.toLocaleString()}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 1B. AI MESSAGING */}
      {activeSubTab === 'chat' && (
        <AiEmployeeChatPanel
          companyId={companyId}
          agents={agents}
          isAdmin={isAdmin}
          onNotify={notify}
          onJumpToApprovals={() => onSelectSubTab('approvals')}
          onDataChanged={loadAll}
        />
      )}

      {/* 1C. MODEL COST & PERFORMANCE ANALYZER */}
      {activeSubTab === 'models' && (
        <AiModelAnalyzerPanel
          companyId={companyId}
          agents={agents}
          isAdmin={isAdmin}
          onNotify={notify}
          onDataChanged={loadAll}
        />
      )}

      {/* 1D. AI SEO AUTOMATION CENTER */}
      {activeSubTab === 'seo' && (
        <SeoAutomationPanel
          companyId={companyId}
          onNotify={notify}
          onJumpToApprovals={() => onSelectSubTab('approvals')}
          onDataChanged={loadAll}
        />
      )}

      {/* 1D-B. AI LEAD & DATA COLLECTION SHEETS */}
      {activeSubTab === 'sheets' && (
        <AiLeadSheetsPanel
          companyId={companyId}
          agents={agents}
          onNotify={notify}
          onDataChanged={loadAll}
        />
      )}

      {/* 1E. UNIFIED TASK & APPROVAL INBOX */}
      {activeSubTab === 'inbox' && (
        <UnifiedInboxPanel
          companyId={companyId}
          isAdmin={isAdmin}
          onNotify={notify}
          onNavigateSubTab={(t) => onSelectSubTab(t)}
          onDataChanged={loadAll}
        />
      )}

      {/* 1F. ATOMIC AFFILIATE WALLET LEDGER */}
      {activeSubTab === 'wallets' && (
        <AffiliateWalletLedgerPanel
          companyId={companyId}
          isAdmin={isAdmin}
          onNotify={notify}
        />
      )}

      {/* 1G. UNIFIED COMPANY MONTHLY REPORTS */}
      {activeSubTab === 'monthly_reports' && (
        <CompanyMonthlyReportsPanel
          companyId={companyId}
          onNotify={notify}
        />
      )}

      {/* 2. APPROVALS */}
      {activeSubTab === 'approvals' && (
        <section className={`${CARD} space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-cyan-500" /> Approval Queue</h3>
            <select className="px-2.5 py-1 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]" value={approvalFilter} onChange={(e) => setApprovalFilter(e.target.value)}>
              <option value="all">All Status</option>
              <option value="pending">Pending</option>
              <option value="changes_requested">Changes Requested</option>
              <option value="executed">Executed</option>
              <option value="rejected">Rejected</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          {filteredApprovals.length === 0 && <p className="text-xs text-slate-500 py-4 text-center">No items in this queue.</p>}
          <div className="space-y-2.5">
            {filteredApprovals.map((a) => (
              <div key={a.id} className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold flex flex-wrap items-center gap-2">
                    <Bot className="w-3.5 h-3.5 text-cyan-500" />
                    <span>{a.agentCode} · {a.workflowName}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/[0.08] font-mono">{a.actionType}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-700 dark:text-cyan-300">{a.targetModule}</span>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full uppercase font-semibold ${a.status === 'pending' ? 'bg-amber-500/20 text-amber-600' : a.status === 'rejected' ? 'bg-rose-500/20 text-rose-600' : 'bg-emerald-500/20 text-emerald-600'}`}>
                    {a.status}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300">{a.summary}</p>
                {a.reviewNote && <div className="text-[11px] text-slate-500">Note: {a.reviewNote}</div>}
                {isAdmin && (a.status === 'pending' || a.status === 'changes_requested') && (
                  <div className="space-y-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        className="flex-1 min-w-[160px] px-2.5 py-1 text-xs rounded bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                        placeholder="Optional review note..."
                        value={reviewNotes[a.id] || ''}
                        onChange={(e) => setReviewNotes((p) => ({ ...p, [a.id]: e.target.value }))}
                      />
                      <button onClick={() => handleReview(a.id, 'approved')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold">
                        <CheckCircle2 className="w-3 h-3" /> Approve &amp; Execute
                      </button>
                      <button onClick={() => handleReviewExtended(a.id, 'changes_requested')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 text-white text-[11px] font-semibold">
                        Request Changes
                      </button>
                      <button onClick={() => handleReview(a.id, 'rejected')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold">
                        <XCircle className="w-3 h-3" /> Reject
                      </button>
                      <button onClick={() => handleReviewExtended(a.id, 'cancelled')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-white/[0.16] text-slate-600 dark:text-slate-300 text-[11px] font-semibold">
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => setOfflineEmailForId((cur) => (cur === a.id ? null : a.id))}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-cyan-500/40 text-cyan-600 dark:text-cyan-400 text-[11px] font-semibold"
                      >
                        <Mail className="w-3 h-3" /> Email Approver
                      </button>
                    </div>
                    {offlineEmailForId === a.id && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="email"
                          placeholder="Approver email address"
                          className="flex-1 min-w-[200px] px-2.5 py-1 text-xs rounded bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                          value={offlineRecipient}
                          onChange={(e) => setOfflineRecipient(e.target.value)}
                        />
                        <button
                          type="button"
                          disabled={offlineBusy}
                          onClick={() => handleOfflineNotify(a.id)}
                          className={BTN}
                        >
                          {offlineBusy ? 'Sending…' : 'Send Offline Review Link'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. TASK CREATOR */}
      {activeSubTab === 'tasks' && (
        <section className={`${CARD} space-y-3`}>
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2"><ClipboardPlus className="w-4 h-4 text-cyan-500" /> AI Task Creator</h3>
            <p className="text-xs text-slate-500">Create tasks for Operations Kanban or any permitted module. Agents with Human Approval enabled send tasks to the Approval Queue first.</p>
          </div>
          <form onSubmit={handleCreateTask} className="grid sm:grid-cols-3 gap-2.5">
            <select className={INPUT} value={selectedAgentId} onChange={(e) => setSelectedAgentId(e.target.value)}>
              {agents.map((ag) => <option key={ag.id} value={ag.id}>{ag.code} — {ag.name} {ag.requiresHumanApproval ? '(Approval)' : '(Direct)'}</option>)}
            </select>
            <select className={INPUT} value={taskDest} onChange={(e) => setTaskDest(e.target.value as 'kanban' | 'module')}>
              <option value="kanban">Operations Kanban (BOS)</option>
              <option value="module">Module Task Record</option>
            </select>
            <select className={INPUT} value={taskModule} onChange={(e) => setTaskModule(e.target.value)}>
              {ENTERPRISE_MODULES.filter((m) => m.key !== '17_ai_workforce').map((m) => (
                <option key={m.key} value={m.key}>{m.code} · {m.shortLabel}</option>
              ))}
            </select>
            <input className={`${INPUT} sm:col-span-2`} placeholder="Task Title" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} required />
            <select className={INPUT} value={taskPriority} onChange={(e) => setTaskPriority(e.target.value)}>
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
              <option value="critical">Critical</option>
            </select>
            <input className={INPUT} placeholder="Department (e.g. Operations)" value={taskDept} onChange={(e) => setTaskDept(e.target.value)} />
            <input className={INPUT} placeholder="Assignee Email" value={taskAssignee} onChange={(e) => setTaskAssignee(e.target.value)} />
            <input className={INPUT} type="date" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
            <textarea rows={3} className={`${INPUT} sm:col-span-3`} placeholder="Task details, checklist, or acceptance criteria..." value={taskDesc} onChange={(e) => setTaskDesc(e.target.value)} />
            <div className="sm:col-span-3 flex justify-end">
              <button type="submit" className={BTN}><ClipboardPlus className="w-3.5 h-3.5" /> Submit AI Task</button>
            </div>
          </form>
        </section>
      )}

      {/* 4. AI REPORTS */}
      {activeSubTab === 'reports' && (
        <div className="space-y-4">
          <form onSubmit={handleGenerateReport} className={`${CARD} grid sm:grid-cols-4 gap-2`}>
            <select className={INPUT} value={selectedAgentId} onChange={(e) => setSelectedAgentId(e.target.value)}>
              {agents.map((ag) => <option key={ag.id} value={ag.id}>{ag.code} — {ag.name}</option>)}
            </select>
            <select className={INPUT} value={reportType} onChange={(e) => setReportType(e.target.value)}>
              <option value="executive">Executive Summary</option>
              <option value="finance">Finance Report (Needs Finance Read)</option>
              <option value="crm">CRM Report (Needs CRM Read)</option>
              <option value="hr">HR Report (Needs HR Read)</option>
              <option value="projects">Projects Report</option>
              <option value="inventory">Inventory &amp; Assets Report</option>
            </select>
            <input className={INPUT} placeholder="Custom Report Title (optional)" value={reportTitle} onChange={(e) => setReportTitle(e.target.value)} />
            <button type="submit" className={`${BTN} justify-center`}><FileBarChart2 className="w-3.5 h-3.5" /> Generate Report</button>
          </form>

          <div className="grid lg:grid-cols-3 gap-4">
            <div className={`${CARD} space-y-2`}>
              <h4 className="text-xs font-bold uppercase text-slate-500">Saved Reports ({reports.length})</h4>
              {reports.length === 0 && <p className="text-xs text-slate-500 py-4">No reports generated yet.</p>}
              <div className="space-y-1.5 max-h-96 overflow-y-auto">
                {reports.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setActiveReport(r)}
                    className={`w-full text-left rounded-lg p-2.5 text-xs border transition ${activeReport?.id === r.id ? 'border-cyan-500 bg-cyan-500/10' : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.04]'}`}
                  >
                    <div className="font-semibold truncate">{r.title}</div>
                    <div className="text-[11px] text-slate-500">{r.code} · {r.counterparty}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className={`${CARD} lg:col-span-2 space-y-3`}>
              {!activeReport ? (
                <p className="text-xs text-slate-500 py-8 text-center">Generate or select a report to view &amp; download.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold">{activeReport.title}</h4>
                      <div className="text-[11px] text-slate-500">{activeReport.code} · Generated by {activeReport.counterparty}</div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => void downloadAiReportPdf(activeReport).catch(() => notify('Failed to generate PDF report.', 'err'))} className={BTN}><Download className="w-3.5 h-3.5" /> PDF</button>
                      <button onClick={() => downloadAiReportCsv(activeReport)} className={BTN_SEC}><Download className="w-3.5 h-3.5" /> CSV</button>
                    </div>
                  </div>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                        <th className="py-2 pr-3">Metric</th><th className="py-2 pr-3">Value</th><th className="py-2">Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeSections.map((s, idx) => (
                        <tr key={idx} className="border-b border-slate-100 dark:border-white/[0.05]">
                          <td className="py-2 pr-3 font-medium">{s.metric}</td>
                          <td className="py-2 pr-3 font-bold text-cyan-600 dark:text-cyan-400">{s.value}</td>
                          <td className="py-2 text-slate-500">{s.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. HISTORY */}
      {activeSubTab === 'history' && (
        <section className={`${CARD} overflow-x-auto`}>
          <h3 className="text-sm font-bold mb-3 flex items-center gap-2"><History className="w-4 h-4 text-cyan-500" /> AI Activity &amp; Audit History</h3>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                <th className="py-2 pr-3">Time</th><th className="py-2 pr-3">Actor</th><th className="py-2 pr-3">Action</th><th className="py-2">Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-slate-500">No AI activity logged yet.</td></tr>}
              {logs.map((l) => (
                <tr key={l.id} className="border-b border-slate-100 dark:border-white/[0.05]">
                  <td className="py-2 pr-3 text-[11px] text-slate-500 whitespace-nowrap">{new Date(l.createdAt).toLocaleString()}</td>
                  <td className="py-2 pr-3">{l.actorEmail}</td>
                  <td className="py-2 pr-3 uppercase text-[10px] font-semibold text-cyan-600">{l.action}</td>
                  <td className="py-2">{l.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* 6. PERMISSIONS & BUDGETS */}
      {activeSubTab === 'permissions' && (
        <div className="space-y-3">
          {!isAdmin && (
            <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
              Read-only view. Admin role is required to edit AI agent permissions and budgets.
            </div>
          )}
          {agents.map((ag) => (
            <div key={ag.id} className={`${CARD} space-y-3 text-xs`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-900 dark:text-slate-50">{ag.name}</span>{' '}
                  <span className="text-slate-500">({ag.code} · {ag.roleTitle})</span>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {(['canReadFinancials', 'canReadHr', 'canReadCrm', 'requiresHumanApproval'] as const).map((flag) => (
                    <label key={flag} className="inline-flex items-center gap-1 cursor-pointer">
                      <input type="checkbox" disabled={!isAdmin} checked={ag[flag]} onChange={() => updateAgent(ag.id, { [flag]: !ag[flag] })} />
                      <span>{flag === 'canReadFinancials' ? 'Finance' : flag === 'canReadHr' ? 'HR' : flag === 'canReadCrm' ? 'CRM' : 'Approval Req'}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200 dark:border-white/[0.06]">
                {ENTERPRISE_MODULES.filter((m) => m.key !== '17_ai_workforce').map((m) => {
                  const enabled = ag.allowedModulesJson.includes(m.key);
                  return (
                    <button
                      key={m.key}
                      type="button"
                      disabled={!isAdmin}
                      onClick={() => toggleAllowedModule(ag, m.key)}
                      className={`px-2 py-1 rounded text-[10.5px] font-semibold transition ${enabled ? 'bg-cyan-600 text-white' : 'bg-slate-100 dark:bg-white/[0.05] text-slate-500'}`}
                    >
                      {m.code} {m.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
