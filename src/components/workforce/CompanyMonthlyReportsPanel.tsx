import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { erpRequest, fmtUsd } from '../enterprise/erpApi.ts';

interface MonthlySnapshot {
  periodMonth: string;
  generatedAt: string;
  company: { id: number; name: string; code: string; currency: string };
  finance: {
    incomeUsd: number;
    expenseUsd: number;
    payrollUsd: number;
    netProfitUsd: number;
    openInvoicesCount: number;
    openBillsCount: number;
    subscriptionRevenueUsd: number;
    subscriptionPaymentsCount: number;
    affiliatePayoutsPaidUsd: number;
  };
  crm: { totalRecords: number; customers: number; openLeads: number; pipelineValueUsd: number };
  projects: { totalProjects: number; activeProjects: number; openTasks: number; completedTasks: number };
  inventory: { totalItems: number; totalValueUsd: number };
  aiWorkforce: {
    totalAgents: number;
    activeAgents: number;
    monthlyRequests: number;
    monthlyTokens: number;
    estimatedCostUsd: number;
    pendingApprovals: number;
    executedApprovals: number;
  };
  seo: { websitesTracked: number; auditsRun: number; avgAuditScore: number | null; keywordsTracked: number };
}

interface SavedMonthlyReportRow {
  id: number;
  companyId: number;
  periodMonth: string;
  title: string;
  summaryJson: MonthlySnapshot;
  generatedByEmail: string;
  createdAt: string;
}

export interface CompanyMonthlyReportsPanelProps {
  companyId: number;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

const CARD = 'rounded-xl qb-panel p-4 sm:p-5';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition disabled:opacity-50';
const BTN_SEC =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition disabled:opacity-50';

function toMetricRows(s: MonthlySnapshot): Array<[string, string, string]> {
  return [
    ['Finance', 'Journal Income', fmtUsd(s.finance.incomeUsd)],
    ['Finance', 'Expenses & Payroll', fmtUsd(s.finance.expenseUsd)],
    ['Finance', 'Payroll Portion', fmtUsd(s.finance.payrollUsd)],
    ['Finance', 'Net Profit', fmtUsd(s.finance.netProfitUsd)],
    ['Finance', 'Subscription Revenue', `${fmtUsd(s.finance.subscriptionRevenueUsd)} (${s.finance.subscriptionPaymentsCount} tx)`],
    ['Finance', 'Affiliate Payouts Settled', fmtUsd(s.finance.affiliatePayoutsPaidUsd)],
    ['Finance', 'Open Invoices / Bills', `${s.finance.openInvoicesCount} / ${s.finance.openBillsCount}`],
    ['CRM', 'Total Records / Customers', `${s.crm.totalRecords} / ${s.crm.customers}`],
    ['CRM', 'Open Leads / Pipeline', `${s.crm.openLeads} / ${fmtUsd(s.crm.pipelineValueUsd)}`],
    ['Projects', 'Active / Total Projects', `${s.projects.activeProjects} / ${s.projects.totalProjects}`],
    ['Projects', 'Open / Completed Tasks', `${s.projects.openTasks} / ${s.projects.completedTasks}`],
    ['Inventory', 'Items / Total Value', `${s.inventory.totalItems} / ${fmtUsd(s.inventory.totalValueUsd)}`],
    ['AI Workforce', 'Active / Total Agents', `${s.aiWorkforce.activeAgents} / ${s.aiWorkforce.totalAgents}`],
    ['AI Workforce', 'Monthly Requests / Tokens', `${s.aiWorkforce.monthlyRequests} / ${s.aiWorkforce.monthlyTokens.toLocaleString()}`],
    ['AI Workforce', 'Estimated AI Cost', fmtUsd(s.aiWorkforce.estimatedCostUsd)],
    ['AI Workforce', 'Pending / Executed Approvals', `${s.aiWorkforce.pendingApprovals} / ${s.aiWorkforce.executedApprovals}`],
    ['SEO', 'Websites / Audits Run', `${s.seo.websitesTracked} / ${s.seo.auditsRun}`],
    ['SEO', 'Avg Audit Score / Keywords', `${s.seo.avgAuditScore !== null ? `${s.seo.avgAuditScore}/100` : '—'} / ${s.seo.keywordsTracked}`],
  ];
}

async function downloadMonthlyPdf(s: MonthlySnapshot) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(`${s.company.name} — Monthly Executive Report (${s.periodMonth})`, 40, 44);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${new Date(s.generatedAt).toLocaleString()} | Currency: ${s.company.currency}`, 40, 60);
  autoTable(doc, {
    startY: 78,
    head: [['Domain', 'Metric', 'Value']],
    body: toMetricRows(s),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 9, cellPadding: 6 },
  });
  doc.save(`${s.company.code.toLowerCase()}_monthly_${s.periodMonth}.pdf`);
}

async function downloadMonthlyXlsx(s: MonthlySnapshot) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`Report ${s.periodMonth}`);
  ws.addRow(['Domain', 'Metric', 'Value']);
  for (const row of toMetricRows(s)) ws.addRow(row);
  ws.getRow(1).font = { bold: true };
  ws.columns = [{ width: 18 }, { width: 32 }, { width: 26 }];
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${s.company.code.toLowerCase()}_monthly_${s.periodMonth}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const CompanyMonthlyReportsPanel: React.FC<CompanyMonthlyReportsPanelProps> = ({
  companyId,
  onNotify,
}) => {
  const { getToken } = useAuth();
  const [periodMonth, setPeriodMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [preview, setPreview] = useState<MonthlySnapshot | null>(null);
  const [reports, setReports] = useState<SavedMonthlyReportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpRequest<{ reports: SavedMonthlyReportRow[]; preview: MonthlySnapshot }>(
        getToken,
        companyId,
        `/monthly-reports?periodMonth=${encodeURIComponent(periodMonth)}`
      );
      setReports(res.reports || []);
      setPreview(res.preview || null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load monthly reports', 'err');
    } finally {
      setLoading(false);
    }
  }, [getToken, companyId, periodMonth, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveSnapshot = async () => {
    setSaving(true);
    try {
      const res = await erpRequest<{ report: SavedMonthlyReportRow }>(getToken, companyId, '/monthly-reports', {
        method: 'POST',
        body: JSON.stringify({ periodMonth }),
      });
      onNotify(`Saved snapshot: ${res.report.title}`);
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save monthly report', 'err');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-slate-50">
              <FileBarChart2 className="w-4 h-4 text-cyan-500" /> Unified Company Monthly Reporting Center
            </h3>
            <p className="text-[11px] text-slate-500">
              Live cross-module snapshot across Finance, Subscriptions, Affiliate Payouts, CRM, Projects, Inventory, AI Workforce, and SEO.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <input
                type="month"
                value={periodMonth}
                onChange={(e) => setPeriodMonth(e.target.value)}
                className="px-2.5 py-1 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
              />
            </div>
            <button type="button" onClick={loadData} className={BTN_SEC}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button type="button" disabled={saving || !preview} onClick={handleSaveSnapshot} className={BTN}>
              {saving ? 'Saving…' : 'Save Snapshot'}
            </button>
            {preview && (
              <>
                <button
                  type="button"
                  onClick={() => void downloadMonthlyPdf(preview).catch(() => onNotify('Failed to generate PDF report.', 'err'))}
                  className={BTN_SEC}
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
                <button
                  type="button"
                  onClick={() => void downloadMonthlyXlsx(preview).catch(() => onNotify('Failed to generate XLSX report.', 'err'))}
                  className={BTN_SEC}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> XLSX
                </button>
              </>
            )}
          </div>
        </div>

        {preview && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                  <th className="py-2 pr-3">Domain</th>
                  <th className="py-2 pr-3">Metric</th>
                  <th className="py-2">Value</th>
                </tr>
              </thead>
              <tbody>
                {toMetricRows(preview).map(([domain, metric, val], idx) => (
                  <tr key={idx} className="border-b border-slate-100 dark:border-white/[0.05]">
                    <td className="py-2 pr-3 uppercase text-[10.5px] font-semibold text-slate-500">{domain}</td>
                    <td className="py-2 pr-3 font-medium">{metric}</td>
                    <td className="py-2 font-bold tabular-nums text-cyan-600 dark:text-cyan-400">{val}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={`${CARD} space-y-2.5`}>
        <h4 className="text-xs font-bold uppercase text-slate-500">Saved Monthly Snapshots ({reports.length})</h4>
        {!reports.length && (
          <p className="text-xs text-slate-500 text-center py-4">No saved monthly snapshots yet. Click Save Snapshot to archive this month.</p>
        )}
        <div className="space-y-2">
          {reports.map((r) => (
            <div key={r.id} className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold">{r.title}</div>
                <div className="text-[11px] text-slate-500">
                  Saved {new Date(r.createdAt).toLocaleString()} · By {r.generatedByEmail}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void downloadMonthlyPdf(r.summaryJson).catch(() => onNotify('Failed to generate PDF report.', 'err'))}
                  className={BTN_SEC}
                >
                  <Download className="w-3 h-3" /> PDF
                </button>
                <button
                  type="button"
                  onClick={() => void downloadMonthlyXlsx(r.summaryJson).catch(() => onNotify('Failed to generate XLSX report.', 'err'))}
                  className={BTN_SEC}
                >
                  <FileSpreadsheet className="w-3 h-3" /> XLSX
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
