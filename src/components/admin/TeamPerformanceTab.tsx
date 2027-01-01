import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Clock, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import type { TeamPerformanceDto } from '../../types/management.ts';

interface TeamPerformanceTabProps {
  onNavigateToTickets?: () => void;
}

export const TeamPerformanceTab: React.FC<TeamPerformanceTabProps> = ({
  onNavigateToTickets,
}) => {
  const { getToken } = useAuth();
  const [windowFilter, setWindowFilter] = useState<'7d' | '30d' | 'all'>('30d');
  const [data, setData] = useState<TeamPerformanceDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/admin/team-performance?window=${windowFilter}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load team performance metrics.');
      setData(json as TeamPerformanceDto);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load team performance.');
    } finally {
      setLoading(false);
    }
  }, [getToken, windowFilter]);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  const realAgents = (data?.agents || []).filter((a) => a.role !== 'queue');
  const workloadAgents = data?.agents || [];

  const responseChartData = realAgents.map((a) => ({
    name: a.agentName,
    avgResponseMin: a.avgResponseMinutes,
    slaPct: a.slaWithin2hPct,
  }));

  const resolvedChartData = realAgents.map((a) => ({
    name: a.agentName,
    resolvedTickets: a.resolvedTickets,
    resolvedNotes: a.resolvedNotes,
  }));

  const workloadChartData = workloadAgents.map((a) => ({
    name: a.agentName,
    openQueue: a.activeOpenTickets,
    inProgressAndNotes: a.activeWorkloadCount - a.activeOpenTickets,
  }));

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-sky-500 dark:text-sky-400" />
            Team Performance &amp; Support SLA Analytics
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Visualizes support first-response speed, resolved tickets per agent, and active workload distribution across Support &amp; Admin staff.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
            {(
              [
                { id: '7d', label: 'Last 7 Days' },
                { id: '30d', label: 'Last 30 Days' },
                { id: 'all', label: 'All Time' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setWindowFilter(opt.id)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  windowFilter === opt.id
                    ? 'bg-white dark:bg-[#141E30] text-sky-600 dark:text-sky-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadMetrics}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.04] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.08] whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {onNavigateToTickets && (
            <button
              type="button"
              onClick={onNavigateToTickets}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              Open Ticket Queue
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-200">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-72 rounded-xl qb-panel animate-pulse bg-slate-100/60 dark:bg-white/[0.02]" />
          ))}
        </div>
      ) : data ? (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-px bg-slate-200 dark:bg-white/[0.06] rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.08]">
            <div className="p-4 bg-white dark:bg-[#080C14] space-y-1">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-sky-500" />
                Avg First-Response Time
              </div>
              <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                {data.summary.avgFirstResponseMinutes > 0
                  ? `${data.summary.avgFirstResponseMinutes}m`
                  : '—'}
              </div>
              <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                {data.summary.slaCompliancePct}% within 2h SLA target
              </div>
            </div>

            <div className="p-4 bg-white dark:bg-[#080C14] space-y-1">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                Resolved Tickets &amp; Notes
              </div>
              <div className="text-2xl font-mono font-bold text-emerald-600 dark:text-emerald-300 tabular-nums">
                {data.summary.totalResolvedItems}
              </div>
              <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                Avg resolution: {data.summary.avgResolutionHours > 0 ? `${data.summary.avgResolutionHours}h` : '—'}
              </div>
            </div>

            <div className="p-4 bg-white dark:bg-[#080C14] space-y-1">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-indigo-500" />
                Active Queue Workload
              </div>
              <div className="text-2xl font-mono font-bold text-amber-600 dark:text-amber-300 tabular-nums">
                {data.summary.totalActiveWorkload}
              </div>
              <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                Open &amp; in-progress items
              </div>
            </div>

            <div className="p-4 bg-white dark:bg-[#080C14] space-y-1">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Active Support Agents</div>
              <div className="text-2xl font-mono font-bold text-sky-600 dark:text-sky-300 tabular-nums">
                {data.summary.totalAgents}
              </div>
              <div className="text-[11px] font-mono text-slate-500">Admin &amp; Support staff</div>
            </div>
          </div>

          {/* 3 Simple Bar Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Bar Chart 1: Support Response Times */}
            <section className="p-5 rounded-xl qb-panel space-y-3">
              <div className="border-b border-slate-200 dark:border-white/[0.07] pb-2.5">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Support Response Times
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Average first-response minutes per agent (lower is faster)
                </p>
              </div>
              {responseChartData.length === 0 ? (
                <div className="h-60 flex flex-col items-center justify-center text-xs text-slate-500 text-center px-4">
                  No staff response data recorded in this window yet. Reply to a support ticket to populate response metrics.
                </div>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={responseChartData} margin={{ top: 10, right: 12, left: -12, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} unit="m" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0F172A',
                          border: '1px solid rgba(255,255,255,0.12)',
                          borderRadius: 8,
                          fontSize: 12,
                          color: '#F8FAFC',
                        }}
                        formatter={(value) => [`${Number(value ?? 0)} min`, 'Avg Response']}
                      />
                      <Bar dataKey="avgResponseMin" name="Avg Response (min)" radius={[6, 6, 0, 0]} maxBarSize={44}>
                        {responseChartData.map((entry, idx) => (
                          <Cell
                            key={`resp-${idx}`}
                            fill={entry.avgResponseMin > 120 ? '#F59E0B' : '#38BDF8'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            {/* Bar Chart 2: Resolved Tickets per Agent */}
            <section className="p-5 rounded-xl qb-panel space-y-3">
              <div className="border-b border-slate-200 dark:border-white/[0.07] pb-2.5">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Resolved Tickets per Agent
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Completed member tickets &amp; resolved diagnostic notes
                </p>
              </div>
              {resolvedChartData.length === 0 ? (
                <div className="h-60 flex flex-col items-center justify-center text-xs text-slate-500 text-center px-4">
                  No resolved items recorded yet in this window.
                </div>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={resolvedChartData} margin={{ top: 10, right: 12, left: -12, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0F172A',
                          border: '1px solid rgba(255,255,255,0.12)',
                          borderRadius: 8,
                          fontSize: 12,
                          color: '#F8FAFC',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="resolvedTickets" name="Tickets Resolved" stackId="res" fill="#10B981" radius={[0, 0, 0, 0]} maxBarSize={44} />
                      <Bar dataKey="resolvedNotes" name="Notes Resolved" stackId="res" fill="#818CF8" radius={[6, 6, 0, 0]} maxBarSize={44} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            {/* Bar Chart 3: Active Workload Distribution */}
            <section className="p-5 rounded-xl qb-panel space-y-3">
              <div className="border-b border-slate-200 dark:border-white/[0.07] pb-2.5">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Active Workload Distribution
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Open &amp; in-progress assignments across team &amp; unassigned queue
                </p>
              </div>
              {workloadChartData.length === 0 ? (
                <div className="h-60 flex flex-col items-center justify-center text-xs text-slate-500 text-center px-4">
                  Zero active open tickets or unresolved notes — queue is clear.
                </div>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={workloadChartData} margin={{ top: 10, right: 12, left: -12, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0F172A',
                          border: '1px solid rgba(255,255,255,0.12)',
                          borderRadius: 8,
                          fontSize: 12,
                          color: '#F8FAFC',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="openQueue" name="Open Tickets" stackId="wl" fill="#F59E0B" maxBarSize={44} />
                      <Bar dataKey="inProgressAndNotes" name="In Progress / Open Notes" stackId="wl" fill="#38BDF8" radius={[6, 6, 0, 0]} maxBarSize={44} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>

          {/* Agent Breakdown Table */}
          <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-white/[0.07] pb-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Agent SLA &amp; Resolution Scorecard ({data.agents.length})
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Individual breakdown of response speed, resolution rate, and active queue load
                </p>
              </div>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-3.5 font-medium">Agent / Queue</th>
                    <th className="py-2.5 px-3.5 font-medium">Role</th>
                    <th className="py-2.5 px-3.5 font-medium text-right">Avg Response</th>
                    <th className="py-2.5 px-3.5 font-medium text-right">Avg Resolution</th>
                    <th className="py-2.5 px-3.5 font-medium text-right">Tickets Resolved</th>
                    <th className="py-2.5 px-3.5 font-medium text-right">Notes Resolved</th>
                    <th className="py-2.5 px-3.5 font-medium text-right">Active Load</th>
                    <th className="py-2.5 px-3.5 font-medium text-right">2h SLA %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
                  {data.agents.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-500 font-sans">
                        No Support or Admin staff accounts found yet. Assign the Support role to a member in Members tab.
                      </td>
                    </tr>
                  ) : (
                    data.agents.map((a) => (
                      <tr key={a.agentEmail} className="even:bg-slate-50/60 dark:even:bg-white/[0.02]">
                        <td className="py-2.5 px-3.5 font-sans">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {a.agentName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">{a.agentEmail}</div>
                        </td>
                        <td className="py-2.5 px-3.5 uppercase text-sky-600 dark:text-sky-300">
                          {a.role}
                        </td>
                        <td className="py-2.5 px-3.5 text-right text-slate-700 dark:text-slate-200">
                          {a.avgResponseMinutes > 0 ? `${a.avgResponseMinutes} min` : '—'}
                        </td>
                        <td className="py-2.5 px-3.5 text-right text-slate-700 dark:text-slate-200">
                          {a.avgResolutionHours > 0 ? `${a.avgResolutionHours} hr` : '—'}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-semibold text-emerald-600 dark:text-emerald-300">
                          {a.resolvedTickets}
                        </td>
                        <td className="py-2.5 px-3.5 text-right text-indigo-600 dark:text-indigo-300">
                          {a.resolvedNotes}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-semibold text-amber-600 dark:text-amber-300">
                          {a.activeWorkloadCount}
                        </td>
                        <td className="py-2.5 px-3.5 text-right text-slate-700 dark:text-slate-200">
                          {a.slaWithin2hPct}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
};
