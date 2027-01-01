import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import type {
  ResearchReportType,
  WalletResearchReportDto,
} from '../../types/smartWalletPro.ts';
import {
  downloadResearchReportJson,
  downloadResearchReportPdf,
} from '../../utils/walletProfileReportExport.ts';

const REPORT_TYPES: Array<{ id: ResearchReportType; label: string }> = [
  { id: 'smart_money_performance', label: 'Smart Money Performance Report' },
  { id: 'individual_wallet', label: 'Individual Wallet Intelligence Dossier' },
  { id: 'early_buyer_discovery', label: 'Early Buyer Discovery Report' },
  { id: 'multi_wallet_accumulation', label: 'Multi-Wallet Accumulation Report' },
  { id: 'whale_intelligence', label: 'Whale Intelligence Report' },
  { id: 'exchange_flow', label: 'Exchange Flow & Large Transfers Report' },
  { id: 'relationship_analysis', label: 'Wallet Relationship Graph Report' },
  { id: 'daily_summary', label: 'Daily Intelligence Summary' },
  { id: 'weekly_summary', label: 'Weekly Intelligence Summary' },
  { id: 'monthly_summary', label: 'Monthly Intelligence Summary' },
];

export const WalletResearchReportCenterTab: React.FC = () => {
  const { getToken } = useAuth();
  const [reports, setReports] = useState<WalletResearchReportDto[]>([]);
  const [reportType, setReportType] = useState<ResearchReportType>('smart_money_performance');
  const [walletAddress, setWalletAddress] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = useCallback(async () => {
    const token = await getToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, [getToken]);

  const loadReports = useCallback(async () => {
    const res = await siteFetch('/api/smart-wallet/research-reports', {
      headers: await authHeaders(),
    });
    if (res.ok) {
      const json = await res.json();
      setReports(Array.isArray(json.reports) ? json.reports : []);
    }
  }, [authHeaders]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await siteFetch('/api/smart-wallet/research-reports', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          reportType,
          walletAddress: walletAddress.trim() || undefined,
          format: 'pdf',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to generate report.');
      setWalletAddress('');
      await loadReports();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Report generation failed.');
    } finally {
      setCreating(false);
    }
  };

  const handleDownload = async (id: number, kind: 'pdf' | 'json') => {
    const res = await siteFetch(`/api/smart-wallet/research-reports/${id}`, {
      headers: await authHeaders(),
    });
    if (!res.ok) return;
    const full = (await res.json()) as WalletResearchReportDto;
    if (kind === 'pdf') downloadResearchReportPdf(full);
    else downloadResearchReportJson(full);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <FileText className="h-4 w-4 text-sky-400" />
          Module 12 · Wallet Research &amp; Report Archive Center
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Generate, archive, and export structured intelligence dossiers with timestamps, sources, methodology, and coverage status.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      <form onSubmit={handleCreate} className="grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-900/50 p-4 md:grid-cols-3">
        <select
          value={reportType}
          onChange={(e) => setReportType(e.target.value as ResearchReportType)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200"
        >
          {REPORT_TYPES.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={walletAddress}
          onChange={(e) => setWalletAddress(e.target.value)}
          placeholder="Wallet address (required for individual dossier)"
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
        />
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          {creating ? 'Generating...' : 'Generate & Archive Report'}
        </button>
      </form>

      <div className="space-y-2">
        {reports.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-xs text-slate-400">
            No archived research reports yet. Generate your first dossier above.
          </div>
        ) : (
          reports.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
              <div>
                <div className="text-xs font-semibold text-white">{r.title}</div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  {r.reportType.replace(/_/g, ' ')} · Coverage: {r.coverageStatus} · {r.dateFrom || '-'} → {r.dateTo || '-'} · {r.createdAt.slice(0, 10)}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => handleDownload(r.id, 'pdf')}
                  className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25"
                >
                  <Download className="h-3 w-3" /> PDF
                </button>
                <button
                  onClick={() => handleDownload(r.id, 'json')}
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                >
                  <Download className="h-3 w-3" /> JSON
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
