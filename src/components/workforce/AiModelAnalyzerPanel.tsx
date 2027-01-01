import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Cpu,
  Plus,
  RefreshCw,
  Sparkles,
  Upload,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type { ErpAiAgentDTO } from '../../types/enterprise.ts';
import { erpRequest, fmtUsd } from '../enterprise/erpApi.ts';

interface ModelCatalogRow {
  id: number;
  provider: string;
  modelId: string;
  displayName: string;
  inputPer1MUsd: number;
  outputPer1MUsd: number;
  cachedPer1MUsd: number;
  contextWindow: number;
  reasoningScore: number;
  speedScore: number;
  pricingSource: string;
  isActive: boolean;
}

interface UsageRow {
  id: number;
  employeeName: string;
  taskName: string;
  taskCategory: string;
  provider: string;
  modelId: string;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  latencyMs: number | null;
  status: string;
  source: string;
  recordedAt: string;
}

interface ModelChangeRequestRow {
  id: number;
  agentId: number;
  fromModel: string;
  toModel: string;
  reason: string;
  estimatedMonthlySavingsUsd: number;
  status: string;
  requestedByEmail: string;
  reviewedByEmail: string | null;
  createdAt: string;
}

interface AnalyzerSummary {
  totals: {
    totalRequests: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCostUsd: number;
    failedCount: number;
    successRatePct: number | null;
    avgLatencyMs: number | null;
  };
  recommendations: {
    cheapestModel: ModelCatalogRow | null;
    bestOverallModel: ModelCatalogRow | null;
    note: string;
  };
  models: ModelCatalogRow[];
  usage: UsageRow[];
  changeRequests: ModelChangeRequestRow[];
}

export interface AiModelAnalyzerPanelProps {
  companyId: number;
  agents: ErpAiAgentDTO[];
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  onDataChanged: () => void;
}

const CARD = 'rounded-xl qb-panel p-4 sm:p-5';
const INPUT =
  'w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition disabled:opacity-50';
const BTN_SEC =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition disabled:opacity-50';

function parseCsvRows(text: string): Array<Record<string, string>> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const splitLine = (line: string) => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitLine(lines[0]).map((h) => h.replace(/^"|"$/g, '').trim());
  return lines.slice(1).map((line) => {
    const cols = splitLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    return obj;
  });
}

export const AiModelAnalyzerPanel: React.FC<AiModelAnalyzerPanelProps> = ({
  companyId,
  agents,
  isAdmin,
  onNotify,
  onDataChanged,
}) => {
  const { getToken } = useAuth();
  const [summary, setSummary] = useState<AnalyzerSummary | null>(null);
  const [loading, setLoading] = useState(false);

  // Add/Edit Model Catalog form
  const [showModelForm, setShowModelForm] = useState(false);
  const [provider, setProvider] = useState('google');
  const [modelId, setModelId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [inputPrice, setInputPrice] = useState('0.10');
  const [outputPrice, setOutputPrice] = useState('0.40');
  const [reasoningScore, setReasoningScore] = useState('86');
  const [speedScore, setSpeedScore] = useState('92');

  // Model change request form
  const [reqAgentId, setReqAgentId] = useState('');
  const [reqToModel, setReqToModel] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [reqSavings, setReqSavings] = useState('0');
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (agents.length > 0 && !agents.some((a) => String(a.id) === reqAgentId)) {
      setReqAgentId(String(agents[0].id));
    }
  }, [agents, reqAgentId]);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpRequest<AnalyzerSummary>(getToken, companyId, '/ai/models/summary');
      setSummary(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load model analyzer', 'err');
    } finally {
      setLoading(false);
    }
  }, [getToken, companyId, onNotify]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpRequest(getToken, companyId, '/ai/models/catalog', {
        method: 'POST',
        body: JSON.stringify({
          provider,
          modelId,
          displayName: displayName || modelId,
          inputPer1MUsd: Number(inputPrice),
          outputPer1MUsd: Number(outputPrice),
          reasoningScore: Number(reasoningScore),
          speedScore: Number(speedScore),
        }),
      });
      setModelId('');
      setDisplayName('');
      setShowModelForm(false);
      onNotify('Model catalog entry saved.');
      loadSummary();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save model', 'err');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setImporting(true);
    try {
      const raw = await file.text();
      let rows: Array<Record<string, unknown>> = [];
      if (file.name.toLowerCase().endsWith('.json') || raw.trim().startsWith('[') || raw.trim().startsWith('{')) {
        const parsed = JSON.parse(raw);
        rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.rows) ? parsed.rows : [parsed];
      } else {
        rows = parseCsvRows(raw);
      }
      if (rows.length === 0) {
        onNotify('No valid rows found in uploaded CSV/JSON report.', 'err');
        return;
      }
      const res = await erpRequest<{ importedCount: number }>(getToken, companyId, '/ai/models/import-usage', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      onNotify(`Imported ${res.importedCount} usage record(s).`);
      loadSummary();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Report import failed', 'err');
    } finally {
      setImporting(false);
    }
  };

  const handleRequestSwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqAgentId || !reqToModel.trim()) return;
    try {
      await erpRequest(getToken, companyId, '/ai/models/change-requests', {
        method: 'POST',
        body: JSON.stringify({
          agentId: Number(reqAgentId),
          toModel: reqToModel.trim(),
          reason: reqReason.trim(),
          estimatedMonthlySavingsUsd: Number(reqSavings || 0),
        }),
      });
      setReqToModel('');
      setReqReason('');
      setReqSavings('0');
      onNotify('Model change request submitted for admin approval.');
      loadSummary();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not submit change request', 'err');
    }
  };

  const handleDecideSwitch = async (id: number, decision: 'approved' | 'rejected') => {
    try {
      await erpRequest(getToken, companyId, `/ai/models/change-requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      onNotify(`Model switch request ${decision}.`);
      loadSummary();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update request', 'err');
    }
  };

  const t = summary?.totals;
  const recs = summary?.recommendations;

  return (
    <div className="space-y-4">
      {/* Header & KPIs */}
      <section className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-slate-50">
              <Cpu className="w-4 h-4 text-cyan-500" /> AI Model Cost &amp; Performance Analyzer
            </h3>
            <p className="text-[11px] text-slate-500">
              Track live &amp; uploaded usage, configure catalog rates, and request approval-gated model switches.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <>
                <label className={`${BTN_SEC} cursor-pointer`}>
                  <Upload className="w-3.5 h-3.5" /> {importing ? 'Importing…' : 'Upload CSV/JSON'}
                  <input type="file" accept=".csv,.json,text/csv,application/json" className="hidden" onChange={handleImportFile} disabled={importing} />
                </label>
                <button type="button" onClick={() => setShowModelForm((v) => !v)} className={BTN}>
                  <Plus className="w-3.5 h-3.5" /> Add / Edit Model
                </button>
              </>
            )}
            <button type="button" onClick={loadSummary} className={BTN_SEC} title="Refresh">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Total Requests</div>
            <div className="text-base font-bold tabular-nums">{t ? t.totalRequests.toLocaleString() : '—'}</div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Tokens (In / Out)</div>
            <div className="text-base font-bold tabular-nums">
              {t ? `${(t.totalInputTokens + t.totalOutputTokens).toLocaleString()}` : '—'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Estimated Cost</div>
            <div className="text-base font-bold tabular-nums text-cyan-600 dark:text-cyan-400">
              {t ? fmtUsd(t.totalCostUsd) : '—'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Success / Latency</div>
            <div className="text-base font-bold tabular-nums">
              {t?.successRatePct !== null && t?.successRatePct !== undefined ? `${t.successRatePct}%` : '—'}{' '}
              <span className="text-[11px] font-normal text-slate-500">
                {t?.avgLatencyMs !== null && t?.avgLatencyMs !== undefined ? `· ${t.avgLatencyMs}ms` : ''}
              </span>
            </div>
          </div>
        </div>

        {(recs?.cheapestModel || recs?.bestOverallModel) && (
          <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/[0.06] p-3 text-xs space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1 font-bold text-cyan-700 dark:text-cyan-300">
                <Sparkles className="w-3.5 h-3.5" /> Catalog Recommendations
              </span>
              {recs.cheapestModel && (
                <span>
                  Cheapest: <strong>{recs.cheapestModel.displayName}</strong> ({recs.cheapestModel.provider})
                </span>
              )}
              {recs.bestOverallModel && (
                <span>
                  Best Overall: <strong>{recs.bestOverallModel.displayName}</strong> ({recs.bestOverallModel.provider})
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{recs.note}</p>
          </div>
        )}
      </section>

      {/* Admin Add/Edit Model Form */}
      {showModelForm && isAdmin && (
        <form onSubmit={handleSaveModel} className={`${CARD} grid sm:grid-cols-4 gap-2.5`}>
          <input className={INPUT} placeholder="Provider (e.g. google, openai)" value={provider} onChange={(e) => setProvider(e.target.value)} required />
          <input className={INPUT} placeholder="Model ID (e.g. gemini-2.5-flash)" value={modelId} onChange={(e) => setModelId(e.target.value)} required />
          <input className={INPUT} placeholder="Display Name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          <input className={INPUT} type="number" step="0.01" placeholder="Input $/1M" value={inputPrice} onChange={(e) => setInputPrice(e.target.value)} required />
          <input className={INPUT} type="number" step="0.01" placeholder="Output $/1M" value={outputPrice} onChange={(e) => setOutputPrice(e.target.value)} required />
          <input className={INPUT} type="number" min="1" max="100" placeholder="Reasoning (1-100)" value={reasoningScore} onChange={(e) => setReasoningScore(e.target.value)} />
          <input className={INPUT} type="number" min="1" max="100" placeholder="Speed (1-100)" value={speedScore} onChange={(e) => setSpeedScore(e.target.value)} />
          <button type="submit" className={`${BTN} justify-center`}>Save Model Rate</button>
        </form>
      )}

      {/* Catalog Table */}
      <section className={`${CARD} overflow-x-auto space-y-2.5`}>
        <h4 className="text-xs font-bold uppercase text-slate-500">Configured Model Catalog ({summary?.models.length || 0})</h4>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
              <th className="py-2 pr-3">Provider</th>
              <th className="py-2 pr-3">Model</th>
              <th className="py-2 pr-3">In / 1M</th>
              <th className="py-2 pr-3">Out / 1M</th>
              <th className="py-2 pr-3">Reasoning</th>
              <th className="py-2 pr-3">Speed</th>
              <th className="py-2">Source</th>
            </tr>
          </thead>
          <tbody>
            {!summary?.models.length && (
              <tr>
                <td colSpan={7} className="py-5 text-center text-slate-500">
                  No models configured yet. {isAdmin ? 'Add pricing entries to enable cost comparisons.' : 'Ask an admin to configure catalog pricing.'}
                </td>
              </tr>
            )}
            {(summary?.models || []).map((m) => (
              <tr key={m.id} className="border-b border-slate-100 dark:border-white/[0.05]">
                <td className="py-2 pr-3 uppercase text-[10.5px] font-semibold text-slate-500">{m.provider}</td>
                <td className="py-2 pr-3">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{m.displayName}</div>
                  <div className="font-mono text-[10.5px] text-slate-500">{m.modelId}</div>
                </td>
                <td className="py-2 pr-3 tabular-nums">${m.inputPer1MUsd.toFixed(2)}</td>
                <td className="py-2 pr-3 tabular-nums">${m.outputPer1MUsd.toFixed(2)}</td>
                <td className="py-2 pr-3 tabular-nums">{m.reasoningScore}/100</td>
                <td className="py-2 pr-3 tabular-nums">{m.speedScore}/100</td>
                <td className="py-2 text-[10.5px] text-slate-500">{m.pricingSource}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Model Switch Requests */}
      <section className={`${CARD} space-y-3`}>
        <h4 className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
          <ArrowRightLeft className="w-3.5 h-3.5 text-cyan-500" /> Approval-Gated Model Switch Requests
        </h4>
        <form onSubmit={handleRequestSwitch} className="grid sm:grid-cols-5 gap-2">
          <select className={INPUT} value={reqAgentId} onChange={(e) => setReqAgentId(e.target.value)}>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
            ))}
          </select>
          <input className={INPUT} placeholder="Target model ID" value={reqToModel} onChange={(e) => setReqToModel(e.target.value)} required />
          <input className={INPUT} placeholder="Reason / benchmark note" value={reqReason} onChange={(e) => setReqReason(e.target.value)} />
          <input className={INPUT} type="number" step="0.01" placeholder="Est. $/mo savings" value={reqSavings} onChange={(e) => setReqSavings(e.target.value)} />
          <button type="submit" className={`${BTN} justify-center`}>Request Switch</button>
        </form>

        <div className="space-y-2">
          {!summary?.changeRequests.length && (
            <p className="text-xs text-slate-500 text-center py-3">No model switch requests recorded.</p>
          )}
          {(summary?.changeRequests || []).map((r) => (
            <div key={r.id} className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="font-semibold">
                  Agent #{r.agentId}: <span className="font-mono text-slate-500">{r.fromModel}</span> →{' '}
                  <span className="font-mono text-cyan-600 dark:text-cyan-400">{r.toModel}</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {r.reason || 'No reason provided'} · Est. savings {fmtUsd(r.estimatedMonthlySavingsUsd)}/mo · By {r.requestedByEmail}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-[10px] px-2 py-0.5 rounded-full uppercase font-semibold ${
                  r.status === 'pending'
                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                    : r.status === 'approved'
                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                }`}>
                  {r.status}
                </span>
                {isAdmin && r.status === 'pending' && (
                  <>
                    <button onClick={() => handleDecideSwitch(r.id, 'approved')} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white text-[10.5px] font-semibold">
                      <CheckCircle2 className="w-3 h-3" /> Approve
                    </button>
                    <button onClick={() => handleDecideSwitch(r.id, 'rejected')} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-600 text-white text-[10.5px] font-semibold">
                      <XCircle className="w-3 h-3" /> Reject
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Recent Usage */}
      <section className={`${CARD} overflow-x-auto space-y-2.5`}>
        <h4 className="text-xs font-bold uppercase text-slate-500">Recent Usage Records ({summary?.usage.length || 0})</h4>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
              <th className="py-2 pr-3">Task</th>
              <th className="py-2 pr-3">Model</th>
              <th className="py-2 pr-3">In / Out</th>
              <th className="py-2 pr-3">Cost</th>
              <th className="py-2 pr-3">Latency</th>
              <th className="py-2 pr-3">Source</th>
              <th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {!summary?.usage.length && (
              <tr>
                <td colSpan={7} className="py-5 text-center text-slate-500">
                  No usage logs yet. Send an AI employee message or upload a CSV/JSON usage report.
                </td>
              </tr>
            )}
            {(summary?.usage || []).slice(0, 30).map((u) => (
              <tr key={u.id} className="border-b border-slate-100 dark:border-white/[0.05]">
                <td className="py-2 pr-3 max-w-[240px] truncate">{u.taskName}</td>
                <td className="py-2 pr-3 font-mono text-[10.5px] text-slate-500">{u.modelId}</td>
                <td className="py-2 pr-3 tabular-nums">
                  {u.inputTokens ?? '—'} / {u.outputTokens ?? '—'}
                </td>
                <td className="py-2 pr-3 tabular-nums">{u.costUsd !== null ? fmtUsd(u.costUsd) : '—'}</td>
                <td className="py-2 pr-3 tabular-nums">{u.latencyMs !== null ? `${u.latencyMs}ms` : '—'}</td>
                <td className="py-2 pr-3 uppercase text-[10px] text-slate-500">{u.source}</td>
                <td className="py-2">
                  <span className={`text-[10px] px-1.5 py-0.5 rounded uppercase font-semibold ${
                    u.status === 'success' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  }`}>
                    {u.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
};
