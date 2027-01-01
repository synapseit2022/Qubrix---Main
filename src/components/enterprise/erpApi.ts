import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import ExcelJS from 'exceljs';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import type { ErpBiSnapshotDTO, ErpRecordDTO } from '../../types/enterprise.ts';

export async function erpRequest<T = any>(
  getToken: () => Promise<string | null>,
  companyId: number | null,
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (companyId) headers['x-company-id'] = String(companyId);

  const sep = path.includes('?') ? '&' : '?';
  const url = companyId ? `/api/erp${path}${sep}companyId=${companyId}` : `/api/erp${path}`;

  const res = await siteFetch(url, { ...options, headers });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || `Request failed (${res.status})`);
  return json as T;
}

export function fmtUsd(val: number | undefined | null): string {
  const n = Number(val || 0);
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2,
  }).format(n);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportErpRecordsCsv(title: string, rows: ErpRecordDTO[]) {
  const headers = ['Code', 'Title', 'Status', 'Priority', 'Category', 'Department', 'Counterparty', 'Owner', 'Amount (USD)', 'Due Date', 'Summary'];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [
    headers.map(esc).join(','),
    ...rows.map((r) =>
      [r.code, r.title, r.status, r.priority, r.category, r.department, r.counterparty, r.ownerEmail, r.amountUsd, r.dueDate, r.summary]
        .map(esc)
        .join(',')
    ),
  ].join('\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`);
}

export function exportBiSnapshotPdf(snapshot: ErpBiSnapshotDTO) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(`${snapshot.company?.name || 'Qubrix'} — Executive BI Report`, 40, 42);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${new Date().toLocaleString()} | Currency: ${snapshot.company?.currency || 'USD'}`, 40, 58);

  autoTable(doc, {
    startY: 74,
    head: [['Domain', 'Key Metric 1', 'Key Metric 2', 'Key Metric 3', 'Key Metric 4']],
    body: [
      ['Finance', `Revenue: ${fmtUsd(snapshot.finance.totalIncomeUsd)}`, `Expenses: ${fmtUsd(snapshot.finance.totalExpensesUsd)}`, `Payroll: ${fmtUsd(snapshot.finance.totalPayrollUsd)}`, `Net Profit: ${fmtUsd(snapshot.finance.netProfitUsd)}`],
      ['AR / AP & Cash', `Cash & Bank: ${fmtUsd(snapshot.finance.cashBalanceUsd)}`, `Receivable (AR): ${fmtUsd(snapshot.finance.accountsReceivableUsd)}`, `Payable (AP): ${fmtUsd(snapshot.finance.accountsPayableUsd)}`, `Payroll Synced: ${snapshot.finance.payrollSyncedCount}`],
      ['HRM & People', `Headcount: ${snapshot.hr.headcount}`, `Active: ${snapshot.hr.activeEmployees}`, `Pending Leaves: ${snapshot.hr.pendingLeaves}`, `Approved Payroll: ${fmtUsd(snapshot.hr.monthlyPayrollUsd)}`],
      ['CRM & Sales', `Leads: ${snapshot.crm.totalLeads}`, `Customers: ${snapshot.crm.customers}`, `Pipeline: ${fmtUsd(snapshot.crm.pipelineValueUsd)}`, `Win Rate: ${snapshot.crm.conversionRatePct}%`],
      ['Projects', `Total: ${snapshot.projects.totalProjects}`, `Active: ${snapshot.projects.activeProjects}`, `Budget: ${fmtUsd(snapshot.projects.totalBudgetUsd)}`, `Logged Hrs: ${snapshot.projects.totalLoggedHours}`],
      ['Inventory & Assets', `SKUs: ${snapshot.inventory.totalSkus}`, `Assets: ${snapshot.inventory.totalAssets}`, `Low Stock: ${snapshot.inventory.lowStockCount}`, `Total Value: ${fmtUsd(snapshot.inventory.totalInventoryValueUsd + snapshot.inventory.totalAssetValueUsd)}`],
      ['AI Workforce', `Agents: ${snapshot.ai.totalAgents}`, `Active: ${snapshot.ai.activeAgents}`, `Pending Approvals: ${snapshot.ai.pendingApprovals}`, `Cost: ${fmtUsd(snapshot.ai.costUsd)}`],
    ],
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 9, cellPadding: 6 },
  });

  if (snapshot.finance.monthlySeries.length > 0) {
    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 20,
      head: [['Month', 'Income', 'Operating + Payroll Expense', 'Payroll Portion', 'Net Profit']],
      body: snapshot.finance.monthlySeries.map((m) => [
        m.month,
        fmtUsd(m.incomeUsd),
        fmtUsd(m.expenseUsd),
        fmtUsd(m.payrollUsd),
        fmtUsd(m.profitUsd),
      ]),
      theme: 'grid',
      headStyles: { fillColor: [8, 145, 178] },
      styles: { fontSize: 8.5, cellPadding: 5 },
    });
  }

  doc.save(`qubrix_bi_${(snapshot.company?.code || 'hq').toLowerCase()}.pdf`);
}

export async function exportBiSnapshotExcel(snapshot: ErpBiSnapshotDTO) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Executive Summary');
  ws.addRow(['Domain', 'Metric', 'Value']);
  ws.addRow(['Finance', 'Total Income (USD)', snapshot.finance.totalIncomeUsd]);
  ws.addRow(['Finance', 'Total Expenses (USD)', snapshot.finance.totalExpensesUsd]);
  ws.addRow(['Finance', 'Payroll Expenses (USD)', snapshot.finance.totalPayrollUsd]);
  ws.addRow(['Finance', 'Net Profit (USD)', snapshot.finance.netProfitUsd]);
  ws.addRow(['Finance', 'Cash & Bank (USD)', snapshot.finance.cashBalanceUsd]);
  ws.addRow(['Finance', 'Accounts Receivable (USD)', snapshot.finance.accountsReceivableUsd]);
  ws.addRow(['Finance', 'Accounts Payable (USD)', snapshot.finance.accountsPayableUsd]);
  ws.addRow(['HRM', 'Total Headcount', snapshot.hr.headcount]);
  ws.addRow(['HRM', 'Pending Leave Requests', snapshot.hr.pendingLeaves]);
  ws.addRow(['CRM', 'Pipeline Value (USD)', snapshot.crm.pipelineValueUsd]);
  ws.addRow(['CRM', 'Conversion Rate (%)', snapshot.crm.conversionRatePct]);
  ws.addRow(['Projects', 'Active Projects', snapshot.projects.activeProjects]);
  ws.addRow(['Projects', 'Logged Hours', snapshot.projects.totalLoggedHours]);
  ws.addRow(['Inventory', 'Inventory + Asset Value (USD)', snapshot.inventory.totalInventoryValueUsd + snapshot.inventory.totalAssetValueUsd]);
  ws.addRow(['AI Workforce', 'Active AI Agents', snapshot.ai.activeAgents]);
  ws.addRow(['AI Workforce', 'Tokens Used', snapshot.ai.tokensUsed]);
  ws.getRow(1).font = { bold: true };
  ws.columns = [{ width: 18 }, { width: 32 }, { width: 18 }];

  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `qubrix_bi_${(snapshot.company?.code || 'hq').toLowerCase()}.xlsx`
  );
}

export function exportBiSnapshotCsv(snapshot: ErpBiSnapshotDTO) {
  const rows = [
    ['Domain', 'Metric', 'Value'],
    ['Finance', 'Total Income USD', snapshot.finance.totalIncomeUsd],
    ['Finance', 'Total Expenses USD', snapshot.finance.totalExpensesUsd],
    ['Finance', 'Payroll Expenses USD', snapshot.finance.totalPayrollUsd],
    ['Finance', 'Net Profit USD', snapshot.finance.netProfitUsd],
    ['Finance', 'Cash & Bank USD', snapshot.finance.cashBalanceUsd],
    ['Finance', 'AR USD', snapshot.finance.accountsReceivableUsd],
    ['Finance', 'AP USD', snapshot.finance.accountsPayableUsd],
    ['HRM', 'Headcount', snapshot.hr.headcount],
    ['CRM', 'Pipeline USD', snapshot.crm.pipelineValueUsd],
    ['CRM', 'Conversion %', snapshot.crm.conversionRatePct],
    ['Projects', 'Active', snapshot.projects.activeProjects],
    ['Projects', 'Logged Hours', snapshot.projects.totalLoggedHours],
    ['Inventory', 'Low Stock', snapshot.inventory.lowStockCount],
    ['AI Workforce', 'Pending Approvals', snapshot.ai.pendingApprovals],
  ];
  const csv = rows.map((r) => r.map((c) => `"${String(c)}"`).join(',')).join('\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `qubrix_bi_${(snapshot.company?.code || 'hq').toLowerCase()}.csv`);
}
