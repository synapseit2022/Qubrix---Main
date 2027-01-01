import { useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  FileSearch,
  FileText,
  Layers,
  Loader2,
  Send,
  Sparkles,
  Terminal,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import {
  downloadMarkdownReport,
  downloadResearchTranscriptPdf,
  formatResearchTranscriptAsMarkdown,
} from '../utils/exportReport.ts';
import {
  DataOpsAndSimulatorWorkspace,
  HybridRagCatalystWorkspace,
  PortfolioRiskCopulaWorkspace,
  SmartWalletCohortWorkspace,
} from './QuantTerminalWorkspaces.tsx';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  meta?: {
    provider: string;
    modelName: string;
    tokens: number;
    costUsd: number;
  };
}

interface ResearchTerminalViewProps {
  aiEnabled?: boolean;
  onToggleAiEnabled?: () => void;
}

const PRESET_PROMPTS = [
  'Give actionable price ideas for BTC across 1h, 2h, 6h, 12h, and 24h timeframes.',
  'Which coins have the strongest bullish probability?',
  'Compare ETH and SOL across trend, momentum, and derivatives.',
  'Find coins with unusual Open Interest or volume breakouts.',
  'Identify potential liquidity sweeps and oversold RSI setups.',
  'Generate a detailed weekly market report from current quant data.',
];

export function ResearchTerminalView({
  aiEnabled = false,
  onToggleAiEnabled,
}: ResearchTerminalViewProps) {
  const { getToken } = useAuth();
  const [workspaceTab, setWorkspaceTab] = useState<
    'ai_briefs' | 'rag' | 'data_ops' | 'portfolio_risk' | 'wallet_cohorts'
  >('ai_briefs');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const submitQuery = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || loading) return;

    setMessages((prev) => [...prev, { role: 'user', content: q }]);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const token = await getToken();
      const res = await siteFetch('/api/ai/research', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ question: q, allowAi: aiEnabled }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      const json = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: json.answer,
          meta: {
            provider: json.provider,
            modelName: json.modelName,
            tokens: (json.promptTokens || 0) + (json.completionTokens || 0),
            costUsd: json.estimatedCostUsd || 0,
          },
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Research query failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (idx: number, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx((cur) => (cur === idx ? null : cur)), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Terminal Workspace Switcher */}
      <div className="p-2 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'ai_briefs' as const, label: 'AI Research Briefs', icon: Terminal },
            { id: 'rag' as const, label: 'Hybrid EDGAR & pgvector RAG', icon: FileSearch },
            { id: 'data_ops' as const, label: 'Data Ops & Execution Sim', icon: Database },
            { id: 'portfolio_risk' as const, label: 'Risk-Parity & Copula EVT', icon: Layers },
            { id: 'wallet_cohorts' as const, label: 'Smart Wallet Cohorts', icon: Users },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = workspaceTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setWorkspaceTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        {onToggleAiEnabled && (
          <button
            onClick={onToggleAiEnabled}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              aiEnabled
                ? 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiEnabled ? 'AI Mode: ON' : '0-Token Quant Mode (AI OFF)'}
          </button>
        )}
      </div>

      {workspaceTab === 'rag' && <HybridRagCatalystWorkspace aiEnabled={aiEnabled} />}
      {workspaceTab === 'data_ops' && <DataOpsAndSimulatorWorkspace />}
      {workspaceTab === 'portfolio_risk' && <PortfolioRiskCopulaWorkspace />}
      {workspaceTab === 'wallet_cohorts' && <SmartWalletCohortWorkspace />}

      {workspaceTab === 'ai_briefs' && (
        <>
          <div className="p-5 rounded-xl qb-panel space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-50 flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-sky-400" />
                  AI Quantitative Research Terminal
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Grounded strictly in real-time exchange telemetry, technical indicators, SMC, derivatives, Hybrid pgvector RAG &amp; 12-horizon ML price ideas
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {messages.length > 0 && (
                  <>
                    <button
                      onClick={() => downloadResearchTranscriptPdf(messages)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 transition-colors whitespace-nowrap shrink-0"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Download PDF
                    </button>
                    <button
                      onClick={() =>
                        downloadMarkdownReport(
                          `qubrix-transcript-${Date.now()}.md`,
                          formatResearchTranscriptAsMarkdown(messages)
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download .MD
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {PRESET_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => submitQuery(p)}
                  disabled={loading}
                  className="px-3.5 py-2.5 text-xs rounded-lg bg-[#06090F] border border-white/[0.08] text-slate-300 hover:border-sky-400/40 hover:text-slate-50 hover:bg-white/[0.02] transition-colors text-left leading-relaxed"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {/* Transcript Workspace */}
          <div className="rounded-xl qb-panel flex flex-col min-h-[440px] overflow-hidden">
        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[560px]">
          {messages.length === 0 ? (
            <div className="h-72 flex flex-col items-center justify-center text-center space-y-2.5 text-slate-400">
              <div className="w-10 h-10 rounded-xl border border-white/[0.08] bg-white/[0.03] flex items-center justify-center">
                <Terminal className="w-5 h-5 text-sky-400" />
              </div>
              <div className="text-sm font-semibold text-slate-200">Ready for Quantitative Synthesis</div>
              <p className="text-xs max-w-md leading-relaxed">
                Ask about any discovered coin, compare assets across exchanges, scan derivatives anomalies, or
                request a multi-horizon quantitative briefing.
              </p>
            </div>
          ) : (
            messages.map((m, i) => (
              <div
                key={i}
                className={`p-4 rounded-xl border text-sm ${
                  m.role === 'user'
                    ? 'bg-sky-500/[0.07] border-sky-400/20 text-slate-100 ml-6 sm:ml-14'
                    : 'bg-[#070B13] border-white/[0.08] text-slate-200 mr-2 sm:mr-8'
                }`}
              >
                <div className="text-[11px] font-mono text-slate-400 mb-2 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
                  <span className={m.role === 'user' ? 'text-sky-300 font-semibold' : 'text-emerald-300 font-semibold'}>
                    {m.role === 'user' ? 'Analyst Query' : 'Qubrix AI Synthesis'}
                  </span>
                  <div className="flex items-center gap-3">
                    {m.meta && (
                      <span className="tabular-nums">
                        {m.meta.provider} · {m.meta.modelName} · {m.meta.tokens} tok · $
                        {m.meta.costUsd.toFixed(5)}
                      </span>
                    )}
                    {m.role === 'assistant' && (
                      <button
                        onClick={() => handleCopy(i, m.content)}
                        className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-100 transition-colors"
                        title="Copy response"
                      >
                        {copiedIdx === i ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
                <div className="whitespace-pre-wrap leading-relaxed text-xs sm:text-sm">{m.content}</div>
              </div>
            ))
          )}
          {loading && (
            <div className="p-4 rounded-xl bg-[#070B13] border border-white/[0.08] text-xs text-slate-300 flex items-center gap-2.5">
              <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
              Querying live quantitative snapshot and synthesizing briefing...
            </div>
          )}
          {error && (
            <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuery(input);
          }}
          className="p-3.5 border-t border-white/[0.07] bg-[#080C14] flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask e.g. 'Analyze SOL and AVAX derivatives and 7D forecasts'..."
            className="flex-1 px-3.5 py-2 text-sm bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
          />
          <button
            type="submit"
            disabled={loading || input.trim().length < 3}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 disabled:opacity-45 transition-all whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Run Query
          </button>
        </form>
      </div>
        </>
      )}
    </div>
  );
}
