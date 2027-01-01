import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  CreditCard,
  Download,
  Home,
  Megaphone,
  RefreshCw,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import type { AdminUserRecord } from '../types/access.ts';
import { AgencyPartnersTab } from './admin/AgencyPartnersTab.tsx';
import { BillingInvoicesTab } from './admin/BillingInvoicesTab.tsx';
import { RetentionCrmTab } from './admin/RetentionCrmTab.tsx';
import { CommsFeedbackTab } from './admin/CommsFeedbackTab.tsx';

export type GrowthSubTab = 'agencies' | 'billing' | 'crm' | 'comms';

export interface GrowthHubViewProps {
  activeSubTab?: GrowthSubTab;
  onChangeSubTab?: (next: GrowthSubTab) => void;
  hideSubNav?: boolean;
  onOpenMailForMembers?: (userIds: number[]) => void;
  canGoBack?: boolean;
  previousPageLabel?: string | null;
  onGoBack?: () => void;
  canGoForward?: boolean;
  nextPageLabel?: string | null;
  onGoForward?: () => void;
  onReturnToOverview?: () => void;
}

const GROWTH_TABS: Array<{
  id: GrowthSubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'agencies', label: 'Agency Partners', icon: Briefcase },
  { id: 'billing', label: 'Billing & Invoices', icon: CreditCard },
  { id: 'crm', label: 'Retention CRM', icon: Users },
  { id: 'comms', label: 'Comms & Feedback', icon: Megaphone },
];

export const GrowthHubView: React.FC<GrowthHubViewProps> = ({
  activeSubTab,
  onChangeSubTab,
  hideSubNav = false,
  onOpenMailForMembers,
  canGoBack,
  previousPageLabel,
  onGoBack,
  canGoForward,
  nextPageLabel,
  onGoForward,
  onReturnToOverview,
}) => {
  const { getToken } = useAuth();
  const [internalTab, setInternalTab] = useState<GrowthSubTab>('agencies');
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [refreshingUsers, setRefreshingUsers] = useState(false);

  const subTab = activeSubTab ?? internalTab;
  const setSubTab = useCallback(
    (next: GrowthSubTab) => {
      if (onChangeSubTab) onChangeSubTab(next);
      else setInternalTab(next);
    },
    [onChangeSubTab]
  );

  const loadMemberDirectory = useCallback(async () => {
    setRefreshingUsers(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const json = (await res.json()) as { users?: AdminUserRecord[] };
      if (Array.isArray(json.users)) setUsers(json.users);
    } catch {
      // ignore silent directory sync errors
    } finally {
      setRefreshingUsers(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadMemberDirectory();
  }, [loadMemberDirectory]);

  return (
    <div className="space-y-6">
      {/* Business & Growth Header */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className={`flex flex-wrap items-center justify-between gap-4 ${!hideSubNav ? 'border-b border-slate-200 dark:border-white/[0.07] pb-4' : ''}`}>
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
              <Briefcase className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
              <span>Commercial &amp; Partner Operations</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {users.length} members tracked
              </span>
            </div>
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50">
              Business, Partners, Billing &amp; Retention Hub
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dedicated workspace for marketing agency profit-sharing deals, payment ledger &amp; refunds, member retention CRM, and product announcements.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(onGoBack || onGoForward) && (
              <div
                className="inline-flex items-center rounded-lg border border-sky-500/35 bg-slate-50 dark:bg-[#080C14] overflow-hidden shrink-0"
                role="group"
                aria-label="Growth page navigation"
              >
                {onGoBack && (
                  <button
                    type="button"
                    onClick={onGoBack}
                    disabled={!canGoBack}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-700 dark:text-sky-200 hover:bg-sky-500/15 disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{previousPageLabel ? `Back · ${previousPageLabel}` : 'Back'}</span>
                  </button>
                )}
                {onGoForward && (
                  <>
                    <span className="w-px h-5 bg-slate-200 dark:bg-white/[0.1]" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={onGoForward}
                      disabled={!canGoForward}
                      aria-label={nextPageLabel ? `Forward to ${nextPageLabel}` : 'Forward'}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            )}
            {onReturnToOverview && (
              <button
                type="button"
                onClick={onReturnToOverview}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.07] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Exit to Overview</span>
              </button>
            )}
            <a
              href="/decks/Qubrix_Marketing_Agency_RevShare_Offers.pptx"
              download="Qubrix_Marketing_Agency_RevShare_Offers.pptx"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/35 bg-emerald-500/15 text-xs font-semibold text-emerald-700 dark:text-emerald-200 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Agency Offers (.pptx)</span>
            </a>
            <button
              type="button"
              onClick={loadMemberDirectory}
              disabled={refreshingUsers}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingUsers ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          </div>
        </div>

        {!hideSubNav && (
          <nav
            aria-label="Business and growth sections"
            className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]"
          >
            {GROWTH_TABS.map((t) => {
              const Icon = t.icon;
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white dark:bg-[#141E30] text-sky-700 dark:text-sky-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </section>

      {subTab === 'agencies' && <AgencyPartnersTab />}
      {subTab === 'billing' && (
        <BillingInvoicesTab
          users={users}
          onRefreshAdminOverview={loadMemberDirectory}
        />
      )}
      {subTab === 'crm' && (
        <RetentionCrmTab
          onOpenMailForMembers={(ids) => {
            if (onOpenMailForMembers) onOpenMailForMembers(ids);
          }}
        />
      )}
      {subTab === 'comms' && <CommsFeedbackTab />}
    </div>
  );
};
