import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, GitBranch, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import type { WalletRelationshipGraphResponse } from '../../types/smartWalletPro.ts';

interface Props {
  initialCenterWallet?: string | null;
  onOpenProfile: (address: string, chain: string) => void;
}

function nodeColor(type: string): string {
  if (type === 'main') return '#38bdf8';
  if (type === 'high_value') return '#10b981';
  if (type === 'exchange') return '#f59e0b';
  if (type === 'new') return '#a78bfa';
  if (type === 'unknown') return '#64748b';
  return '#60a5fa';
}

function shortAddr(addr: string): string {
  return addr.length > 12 ? `${addr.slice(0, 5)}…${addr.slice(-4)}` : addr;
}

export const WalletRelationshipGraphTab: React.FC<Props> = ({
  initialCenterWallet = null,
  onOpenProfile,
}) => {
  const { getToken } = useAuth();
  const [centerWallet, setCenterWallet] = useState<string>(initialCenterWallet || '');
  const [tokenFilter, setTokenFilter] = useState('');
  const [edgeType, setEdgeType] = useState('all');
  const [minUsd, setMinUsd] = useState<number>(0);
  const [graph, setGraph] = useState<WalletRelationshipGraphResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  useEffect(() => {
    if (initialCenterWallet) setCenterWallet(initialCenterWallet);
  }, [initialCenterWallet]);

  const loadGraph = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const qs = new URLSearchParams({ limit: '50' });
      if (centerWallet.trim()) qs.set('centerWallet', centerWallet.trim());
      if (tokenFilter.trim()) qs.set('token', tokenFilter.trim());
      if (edgeType !== 'all') qs.set('edgeType', edgeType);
      if (minUsd > 0) qs.set('minUsd', String(minUsd));
      const res = await siteFetch(`/api/smart-wallet/graph?${qs.toString()}`, {
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      if (res.ok) setGraph((await res.json()) as WalletRelationshipGraphResponse);
    } finally {
      setLoading(false);
    }
  }, [centerWallet, edgeType, getToken, minUsd, tokenFilter]);

  useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  // Deterministic circular/radial SVG layout
  const layout = useMemo(() => {
    const nodes = graph?.nodes || [];
    const edges = graph?.edges || [];
    const width = 880;
    const height = 430;
    const cx = width / 2;
    const cy = height / 2;
    const pos = new Map<string, { x: number; y: number }>();

    const mainNode = nodes.find((n) => n.nodeType === 'main');
    const others = nodes.filter((n) => n.id !== mainNode?.id);
    if (mainNode) pos.set(mainNode.id, { x: cx, y: cy });

    others.forEach((n, idx) => {
      const ring = others.length > 16 && idx % 2 === 1 ? 175 : 132;
      const angle = (idx / Math.max(1, others.length)) * Math.PI * 2 - Math.PI / 2;
      pos.set(n.id, {
        x: cx + Math.cos(angle) * (mainNode ? ring : ring + 22),
        y: cy + Math.sin(angle) * (mainNode ? ring * 0.85 : ring),
      });
    });

    return { width, height, pos, nodes, edges };
  }, [graph]);

  const exportJson = () => {
    if (!graph) return;
    const blob = new Blob([JSON.stringify(graph, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qubrix-wallet-graph-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const selectedEdge = layout.edges.find((e) => e.id === selectedEdgeId) || null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <GitBranch className="h-4 w-4 text-indigo-400" />
            Module 09 · Wallet Relationship & Link Graph
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Visualizes transaction-linked transfers, co-accumulation pairs, and exchange destinations. Click any node to open its full Wallet Intelligence Dossier.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={loadGraph}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            onClick={exportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200"
          >
            <Download className="h-3.5 w-3.5" /> Export JSON
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3 md:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
          <input
            type="search"
            value={centerWallet}
            onChange={(e) => setCenterWallet(e.target.value)}
            placeholder="Focus wallet address..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-2 text-xs text-white"
          />
        </div>
        <input
          type="text"
          value={tokenFilter}
          onChange={(e) => setTokenFilter(e.target.value)}
          placeholder="Token (e.g. BTC, SOL)"
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
        />
        <select
          value={edgeType}
          onChange={(e) => setEdgeType(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="all">All Link Types</option>
          <option value="direct_transfer">Direct Transfers</option>
          <option value="co_accumulation">Co-Accumulation</option>
          <option value="common_exchange_dest">Common Exchange Dest</option>
          <option value="shared_funding">Shared Funding</option>
          <option value="similar_timing">Similar Timing</option>
        </select>
        <input
          type="number"
          min={0}
          value={minUsd || ''}
          onChange={(e) => setMinUsd(Number(e.target.value || 0))}
          placeholder="Min USD Moved"
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
        />
      </div>

      {/* Interactive SVG Canvas */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-3">
            {[
              ['Main Wallet', '#38bdf8'],
              ['High-Value', '#10b981'],
              ['Exchange-Labeled', '#f59e0b'],
              ['Related', '#60a5fa'],
              ['Newly Discovered', '#a78bfa'],
              ['Unknown', '#64748b'],
            ].map(([label, color]) => (
              <span key={label} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
                {label}
              </span>
            ))}
          </div>
          {graph && (
            <span>
              {graph.summary.totalNodes} nodes · {graph.summary.totalEdges} edges
            </span>
          )}
        </div>

        {loading ? (
          <div className="py-24 text-center text-xs text-slate-400">Rendering relationship graph...</div>
        ) : layout.nodes.length === 0 ? (
          <div className="py-20 text-center text-xs text-slate-400">
            No transaction-linked edges match the current filter.
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            className="h-[420px] w-full rounded-lg bg-slate-950"
          >
            {layout.edges.map((e) => {
              const p1 = layout.pos.get(e.sourceWallet.toLowerCase());
              const p2 = layout.pos.get(e.targetWallet.toLowerCase());
              if (!p1 || !p2) return null;
              const isSelected = e.id === selectedEdgeId;
              const strokeColor =
                e.edgeType === 'direct_transfer'
                  ? '#38bdf8'
                  : e.edgeType === 'common_exchange_dest'
                  ? '#f59e0b'
                  : '#6366f1';
              return (
                <line
                  key={e.id}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 3 : 1.5}
                  strokeOpacity={isSelected ? 0.95 : 0.45}
                  className="cursor-pointer transition-opacity hover:opacity-100"
                  onClick={() => setSelectedEdgeId(e.id)}
                />
              );
            })}
            {layout.nodes.map((n) => {
              const p = layout.pos.get(n.id);
              if (!p) return null;
              const r = n.nodeType === 'main' ? 18 : Math.min(15, Math.max(9, 8 + n.degree));
              return (
                <g
                  key={n.id}
                  className="cursor-pointer"
                  onClick={() => onOpenProfile(n.address, n.chain)}
                >
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={r}
                    fill={nodeColor(n.nodeType)}
                    fillOpacity={0.22}
                    stroke={nodeColor(n.nodeType)}
                    strokeWidth={2}
                  />
                  <circle cx={p.x} cy={p.y} r={4} fill={nodeColor(n.nodeType)} />
                  <text
                    x={p.x}
                    y={p.y + r + 11}
                    textAnchor="middle"
                    fill="#cbd5e1"
                    fontSize="9"
                    fontFamily="monospace"
                  >
                    {shortAddr(n.address)}
                  </text>
                </g>
              );
            })}
          </svg>
        )}

        {selectedEdge && (
          <div className="mt-3 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-slate-200">
            <div className="font-semibold text-sky-300">
              {selectedEdge.edgeType.replace(/_/g, ' ').toUpperCase()} · {selectedEdge.tokenSymbol} · ${Math.round(selectedEdge.totalUsdMoved).toLocaleString()}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-300">
              {shortAddr(selectedEdge.sourceWallet)} ↔ {shortAddr(selectedEdge.targetWallet)} ({selectedEdge.interactionCount} interactions · {selectedEdge.confidenceLabel} confidence)
            </div>
            <div className="mt-1 text-[10px] text-amber-200">{selectedEdge.evidenceNote}</div>
          </div>
        )}
      </div>

      {graph && (
        <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200">
          {graph.disclaimer}
        </div>
      )}
    </div>
  );
};
