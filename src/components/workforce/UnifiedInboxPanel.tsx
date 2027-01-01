import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Inbox,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { erpRequest } from '../enterprise/erpApi.ts';

interface UnifiedInboxItem {
  id: string;
  source:
    | 'ai_approval'
    | 'model_change'
    | 'governance'
    | 'affiliate_payout'
    | 'project_task'
    | 'support_ticket'
    | 'manual_payment'
    | 'upgrade_request';
  entityId: number;
  title: string;
  subtitle: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: string;
  department: string;
  createdAt: string;
}

interface InboxSnapshot {
  total: number;
  bySource: Record<string, number>;
  items: UnifiedInboxItem[];
}

export interface UnifiedInboxPanelProps {
  companyId: number;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  onNavigateSubTab: (tab: 'approvals' | 'models' | 'wallets') => void;
  onDataChanged: () => void;
}

const CARD = 'rounded-xl qb-panel p-4 sm:p-5';
const BTN_SEC =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition disabled:opacity-50';

const SOURCE_LABELS: Record<string, string> = {
  all: 'All Items',
  ai_approval: 'AI Approvals',
  model_change: 'Model Switches',
  governance: 'Governance',
  affiliate_payout: 'Affiliate Payouts',
  project_task: 'Project Tasks',
  support_ticket: 'Support Tickets',
  manual_payment: 'Manual Payments',
  upgrade_request: 'Upgrade Requests',
};

export const UnifiedInboxPanel: React.FC<UnifiedInboxPanelProps> = ({
  companyId,
  isAdmin,
  onNotify,
  onNavigateSubTab,
  onDataChanged,
}) => {
  const { getToken } = useAuth();
  const [data, setData] = useState<InboxSnapshot | null>(null);
  const [filter, setFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpRequest<InboxSnapshot>(getToken, companyId, '/inbox');
      setData(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load unified inbox', 'err');
    } finally {
      setLoading(false);
    }
  }, [getToken, companyId, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleQuickAction = async (item: UnifiedInboxItem, decision: 'approved' | 'rejected') => {
    try {
      if (item.source === 'ai_approval') {
        await erpRequest(getToken, companyId, `/ai/approvals/${item.entityId}/review`, {
          method: 'POST',
          body: JSON.stringify({ decision }),
        });
      } else if (item.source === 'model_change') {
        await erpRequest(getToken, companyId, `/ai/models/change-requests/${item.entityId}`, {
          method: 'PATCH',
          body: JSON.stringify({ decision }),
        });
      } else if (item.source === 'affiliate_payout') {
        await erpRequest(getToken, companyId, `/affiliates/payout-requests/${item.entityId}/process`, {
          method: 'POST',
          body: JSON.stringify({ decision: decision === 'approved' ? 'approved' : 'rejected' }),
        });
      }
      onNotify(`${item.title} marked ${decision}.`);
      loadData();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action failed', 'err');
    }
  };

  const needle = searchQuery.trim().toLowerCase();
  const filtered = (data?.items || []).filter((i) => {
    if (filter !== 'all' && i.source !== filter) return false;
    if (priorityFilter !== 'all' && i.priority !== priorityFilter) return false;
    if (needle) {
      const hay = `${i.title} ${i.subtitle} ${i.department} ${i.status} ${i.source}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <section className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-slate-50">
              <Inbox className="w-4 h-4 text-cyan-500" /> Unified Task &amp; Approval Inbox
            </h3>
            <p className="text-[11px] text-slate-500">
              One central queue aggregating AI approvals, model switches, governance, affiliate payouts, payments, upgrades, tasks, and support tickets.
            </p>
          </div>
          <button type="button" onClick={loadData} className={BTN_SEC}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh ({data?.total ?? 0})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks, approvals, tickets, departments..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="Filter by priority"
            className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {Object.keys(SOURCE_LABELS).map((k) => {
            const count = k === 'all' ? data?.total || 0 : data?.bySource?.[k] || 0;
            if (k !== 'all' && count === 0) return null;
            const active = filter === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition tabular-nums ${
                  active
                    ? 'bg-cyan-600 text-white'
                    : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/[0.1]'
                }`}
              >
                {SOURCE_LABELS[k]} ({count})
              </button>
            );
          })}
        </div>
      </section>

      <section className={`${CARD} space-y-2`}>
        {!filtered.length && (
          <p className="text-xs text-slate-500 text-center py-8">
            All caught up — no pending items match this filter.
          </p>
        )}
        {filtered.map((item) => {
          const canQuickDecide =
            isAdmin &&
            (item.source === 'ai_approval' || item.source === 'model_change' || item.source === 'affiliate_payout');
          return (
            <div
              key={item.id}
              className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3 text-xs flex flex-wrap items-center justify-between gap-2"
            >
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200">
                    {SOURCE_LABELS[item.source] || item.source}
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                      item.priority === 'urgent' || item.priority === 'high'
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : item.priority === 'medium'
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {item.priority}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-slate-100 truncate">{item.title}</span>
                </div>
                <div className="text-[11px] text-slate-500 truncate">{item.subtitle}</div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {canQuickDecide && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleQuickAction(item, 'approved')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickAction(item, 'rejected')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold"
                    >
                      <XCircle className="w-3 h-3" /> Reject
                    </button>
                  </>
                )}
                {item.source === 'ai_approval' && (
                  <button type="button" onClick={() => onNavigateSubTab('approvals')} className={BTN_SEC}>Open</button>
                )}
                {item.source === 'model_change' && (
                  <button type="button" onClick={() => onNavigateSubTab('models')} className={BTN_SEC}>Open</button>
                )}
                {item.source === 'affiliate_payout' && (
                  <button type="button" onClick={() => onNavigateSubTab('wallets')} className={BTN_SEC}>Open</button>
                )}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
};
