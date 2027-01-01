import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithRetry as lazy } from './utils/lazyWithRetry.ts';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  BrainCircuit,
  Briefcase,
  Building2,
  CalendarClock,
  CandlestickChart,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Coins,
  Columns2,
  Compass,
  Crown,
  FileSignature,
  FileText,
  Flame,
  GitBranch,
  Globe2,
  History,
  Home,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Send,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Target,
  Terminal,
  Trash2,
  TrendingUp,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  Waves,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { siteFetch, SiteAccessProvider, useSiteAccess } from './context/SiteAccessContext.tsx';
import { AgencyAuthProvider, useAgencyAuth } from './context/AgencyAuthContext.tsx';
import { AccessControlProvider, useAccessControl } from './context/AccessControlContext.tsx';
import { useTheme } from './context/ThemeContext.tsx';
const AgencyPortalView = lazy(() =>
  import('./components/AgencyPortalView.tsx').then((m) => ({ default: m.AgencyPortalView }))
);
import { FeatureKey } from './types/access.ts';
import {
  AlertRule,
  AlphaMarketOverview,
  AlphaTokenRecord,
  CoinSummaryQuant,
  GlobalMarketOverview,
  LivePriceTick,
  NotificationItem,
  PaperTradeRecord,
  StockAssetSummary,
  StockMarketOverview,
  SupportNoteRecord,
} from './types/quant.ts';
import { AppErrorBoundary } from './components/AppErrorBoundary.tsx';
import { QubrixLogo } from './components/QubrixLogo.tsx';
import { OverviewView } from './components/OverviewView.tsx';
const ExplorerView = lazy(() =>
  import('./components/ExplorerView.tsx').then((m) => ({ default: m.ExplorerView }))
);
const ScannerView = lazy(() =>
  import('./components/ScannerView.tsx').then((m) => ({ default: m.ScannerView }))
);
import { LiveMarketTape } from './components/LiveMarketTape.tsx';
import { LivePriceValue } from './components/LivePriceValue.tsx';
import type { AdminSubTab } from './components/AdminControlView.tsx';
import type { GrowthSubTab } from './components/GrowthHubView.tsx';
import type { PortalTab } from './components/MemberPortalView.tsx';
import type { FeatureSwitchboardSubTab } from './components/FeatureSwitchboardView.tsx';
import type { BosSubTab, HrEmployeeDto, HrmSubTab, QuestionnaireSubTab } from './types/operations.ts';
import type { LettersSubTab } from './types/documents.ts';
import type { PaperTradePrefill, PaperSubTab } from './components/PaperTradingView.tsx';
import type { PocketbookSubTab } from './utils/qubrixManualData.ts';
import type { SmartWalletModuleId } from './types/smartWalletPro.ts';
import type { ReportsSubTab } from './components/ReportsHubView.tsx';
const CommandPaletteModal = lazy(() =>
  import('./components/CommandPaletteModal.tsx').then((m) => ({ default: m.CommandPaletteModal }))
);
import { FeatureLockedPanel } from './components/FeatureLockedPanel.tsx';
import { FirebaseAuthGate } from './components/FirebaseAuthGate.tsx';
import { PriceAlertModal, formatAlertRuleSummary } from './components/PriceAlertModal.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { PersonalPasswordGate } from './components/PersonalPasswordGate.tsx';
const OnboardingTour = lazy(() =>
  import('./components/OnboardingTour.tsx').then((m) => ({ default: m.OnboardingTour }))
);
const QubiCompanionWidget = lazy(() =>
  import('./components/QubiCompanionWidget.tsx').then((m) => ({ default: m.QubiCompanionWidget }))
);
import { classifyBullBearCandidates } from './utils/bullBearClassifier.ts';
import { classifyAlphaLongCandidates } from './utils/alphaLongClassifier.ts';
import { formatPct, formatPrice, formatTimestamp } from './utils/format.ts';
import { playPriceAlertSound, unlockAlertAudio } from './utils/alertAudio.ts';
import { useSwipeNavigation } from './hooks/useSwipeNavigation.ts';
import { useAutoCheckCountdown } from './hooks/useAutoCheckCountdown.ts';
import { getVersionRolloverTooltip } from './utils/versionCounter.ts';

const BullBearRadarView = lazy(() =>
  import('./components/BullBearRadarView.tsx').then((m) => ({ default: m.BullBearRadarView }))
);
const BullBearAccuracyView = lazy(() =>
  import('./components/BullBearAccuracyView.tsx').then((m) => ({ default: m.BullBearAccuracyView }))
);
const CoinIntelligenceView = lazy(() =>
  import('./components/CoinIntelligenceView.tsx').then((m) => ({ default: m.CoinIntelligenceView }))
);
const ResearchTerminalView = lazy(() =>
  import('./components/ResearchTerminalView.tsx').then((m) => ({ default: m.ResearchTerminalView }))
);
const WatchlistsView = lazy(() =>
  import('./components/WatchlistsView.tsx').then((m) => ({ default: m.WatchlistsView }))
);
const BacktestingView = lazy(() =>
  import('./components/BacktestingView.tsx').then((m) => ({ default: m.BacktestingView }))
);
const ModelRegistryView = lazy(() =>
  import('./components/ModelRegistryView.tsx').then((m) => ({ default: m.ModelRegistryView }))
);
const VersionRoadmapView = lazy(() =>
  import('./components/VersionRoadmapView.tsx').then((m) => ({ default: m.VersionRoadmapView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView.tsx').then((m) => ({ default: m.SettingsView }))
);
const PackagesView = lazy(() =>
  import('./components/PackagesView.tsx').then((m) => ({ default: m.PackagesView }))
);
const ReportsHubView = lazy(() =>
  import('./components/ReportsHubView.tsx').then((m) => ({ default: m.ReportsHubView }))
);
const AdminControlView = lazy(() =>
  import('./components/AdminControlView.tsx').then((m) => ({ default: m.AdminControlView }))
);
const GrowthHubView = lazy(() =>
  import('./components/GrowthHubView.tsx').then((m) => ({ default: m.GrowthHubView }))
);
const MemberPortalView = lazy(() =>
  import('./components/MemberPortalView.tsx').then((m) => ({ default: m.MemberPortalView }))
);
const BosWorkspaceView = lazy(() =>
  import('./components/BosWorkspaceView.tsx').then((m) => ({ default: m.BosWorkspaceView }))
);
const HrmWorkspaceView = lazy(() =>
  import('./components/HrmWorkspaceView.tsx').then((m) => ({ default: m.HrmWorkspaceView }))
);
const EmployeeChatView = lazy(() =>
  import('./components/EmployeeChatView.tsx').then((m) => ({ default: m.EmployeeChatView }))
);
const QuestionnairesView = lazy(() =>
  import('./components/QuestionnairesView.tsx').then((m) => ({ default: m.QuestionnairesView }))
);
const LetterheadStudioView = lazy(() =>
  import('./components/LetterheadStudioView.tsx').then((m) => ({ default: m.LetterheadStudioView }))
);
const EnterpriseSuiteView = lazy(() =>
  import('./components/EnterpriseSuiteView.tsx').then((m) => ({ default: m.EnterpriseSuiteView }))
);
const AiWorkforceHubView = lazy(() =>
  import('./components/AiWorkforceHubView.tsx').then((m) => ({ default: m.AiWorkforceHubView }))
);
import type { AiWorkforceSubTab } from './components/AiWorkforceHubView.tsx';
import {
  CustomizeSidebarModal,
  type NavPreferenceState,
  type SidebarCustomizerItem,
} from './components/CustomizeSidebarModal.tsx';
import { ENTERPRISE_MODULES, SYSTEM_ADMIN_MODULE } from './data/enterpriseSuiteCatalog.ts';
import type { ErpModuleKey } from './types/enterprise.ts';
const SupportTicketsTab = lazy(() =>
  import('./components/admin/SupportTicketsTab.tsx').then((m) => ({ default: m.SupportTicketsTab }))
);
const TeamPerformanceTab = lazy(() =>
  import('./components/admin/TeamPerformanceTab.tsx').then((m) => ({
    default: m.TeamPerformanceTab,
  }))
);
const OnChainWhaleView = lazy(() =>
  import('./components/OnChainWhaleView.tsx').then((m) => ({ default: m.OnChainWhaleView }))
);
const TopGainerWalletScannerView = lazy(() =>
  import('./components/TopGainerWalletScannerView.tsx').then((m) => ({
    default: m.TopGainerWalletScannerView,
  }))
);
const Next7DaysTopGainersView = lazy(() =>
  import('./components/Next7DaysTopGainersView.tsx').then((m) => ({
    default: m.Next7DaysTopGainersView,
  }))
);
const WhaleFlowAlertsView = lazy(() =>
  import('./components/WhaleFlowAlertsView.tsx').then((m) => ({
    default: m.WhaleFlowAlertsView,
  }))
);
const HighConvictionConfluenceView = lazy(() =>
  import('./components/HighConvictionConfluenceView.tsx').then((m) => ({
    default: m.HighConvictionConfluenceView,
  }))
);
const SmartWalletIntelligenceView = lazy(() =>
  import('./components/SmartWalletIntelligenceView.tsx').then((m) => ({
    default: m.SmartWalletIntelligenceView,
  }))
);
const PaperTradingView = lazy(() =>
  import('./components/PaperTradingView.tsx').then((m) => ({ default: m.PaperTradingView }))
);
const StockExplorerView = lazy(() =>
  import('./components/StockExplorerView.tsx').then((m) => ({ default: m.StockExplorerView }))
);
const StockIntelligenceView = lazy(() =>
  import('./components/StockIntelligenceView.tsx').then((m) => ({
    default: m.StockIntelligenceView,
  }))
);
const StockAccuracyView = lazy(() =>
  import('./components/StockAccuracyView.tsx').then((m) => ({ default: m.StockAccuracyView }))
);
const MultiChartSplitView = lazy(() =>
  import('./components/MultiChartSplitView.tsx').then((m) => ({ default: m.MultiChartSplitView }))
);
const FeatureSwitchboardView = lazy(() =>
  import('./components/FeatureSwitchboardView.tsx').then((m) => ({
    default: m.FeatureSwitchboardView,
  }))
);
const AlphaPredictorView = lazy(() =>
  import('./components/AlphaPredictorView.tsx').then((m) => ({
    default: m.AlphaPredictorView,
  }))
);
const AlphaLongRadarView = lazy(() =>
  import('./components/AlphaLongRadarView.tsx').then((m) => ({
    default: m.AlphaLongRadarView,
  }))
);
const AlphaAccuracyView = lazy(() =>
  import('./components/AlphaAccuracyView.tsx').then((m) => ({
    default: m.AlphaAccuracyView,
  }))
);
const QubrixPocketbookView = lazy(() =>
  import('./components/QubrixPocketbookView.tsx').then((m) => ({
    default: m.QubrixPocketbookView,
  }))
);
const SocialImageStudioView = lazy(() =>
  import('./components/SocialImageStudioView.tsx').then((m) => ({
    default: m.SocialImageStudioView,
  }))
);

function ViewLoadingFallback() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-24 rounded-xl qb-panel" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 h-72 rounded-xl qb-panel" />
        <div className="lg:col-span-4 h-72 rounded-xl qb-panel" />
      </div>
    </div>
  );
}

const SidebarSyncStatus = React.memo(function SidebarSyncStatus({
  wsLive,
  lastScanAt,
  autoCheckEnabled,
  autoCheckIntervalSec,
}: {
  wsLive: boolean;
  lastScanAt: number;
  autoCheckEnabled: boolean;
  autoCheckIntervalSec: number;
}) {
  const nextCheckInSec = useAutoCheckCountdown(
    lastScanAt,
    autoCheckEnabled,
    autoCheckIntervalSec
  );
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);
  const clockText = new Date(now).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return (
    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
      <span>
        {wsLive ? (
          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
            Live · {autoCheckIntervalSec}s
          </span>
        ) : (
          `Auto-Check ${autoCheckEnabled ? `${nextCheckInSec}s` : 'Paused'}`
        )}
      </span>
      <span>{clockText}</span>
    </div>
  );
});

const HeaderSyncBadge = React.memo(function HeaderSyncBadge({
  wsLive,
  lastScanAt,
  autoCheckEnabled,
  autoCheckIntervalSec,
}: {
  wsLive: boolean;
  lastScanAt: number;
  autoCheckEnabled: boolean;
  autoCheckIntervalSec: number;
}) {
  const nextCheckInSec = useAutoCheckCountdown(
    lastScanAt,
    autoCheckEnabled,
    autoCheckIntervalSec
  );
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);
  const clockText = new Date(now).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return (
    <span
      className={`hidden md:inline-flex items-center gap-1.5 ml-2 px-2 py-0.5 rounded-md border text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 ${
        wsLive
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
          : 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/25 dark:bg-blue-500/10 dark:text-blue-300'
      }`}
      title={`Live market stream · Next automatic scan in ${nextCheckInSec}s`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          wsLive ? 'bg-emerald-500 dark:bg-emerald-400 animate-pulse' : 'bg-blue-500 dark:bg-blue-400'
        }`}
      />
      <span>{wsLive ? 'WS LIVE' : 'AUTO-SYNC'}</span>
      <span className="text-slate-400 dark:text-slate-500">·</span>
      <span>{clockText}</span>
    </span>
  );
});

type ActiveTab =
  | 'overview'
  | 'explorer'
  | 'alpha_explorer'
  | 'alpha_predictor'
  | 'alpha_radar'
  | 'alpha_accuracy'
  | 'bullbear'
  | 'onchain'
  | 'gainer_wallets'
  | 'gainer_forecast_7d'
  | 'whale_flow_alerts'
  | 'gainer_confluence'
  | 'smart_wallet_intel'
  | 'accuracy'
  | 'stocks_explorer'
  | 'stock_detail'
  | 'stock_accuracy'
  | 'coin'
  | 'multichart'
  | 'predictions'
  | 'scanner'
  | 'terminal'
  | 'watchlists'
  | 'paper'
  | 'backtesting'
  | 'reports'
  | 'packages'
  | 'features'
  | 'pocketbook'
  | 'social_studio'
  | 'help'
  | 'questionnaires'
  | 'bos'
  | 'hrm'
  | 'letters'
  | 'chat'
  | 'erp_suite'
  | 'ai_workforce'
  | 'support'
  | 'growth'
  | 'admin'
  | 'settings'
  | 'models'
  | 'version';

interface NavSubItem {
  id: string;
  label: string;
  adminOnly?: boolean;
}

interface NavGroup {
  group: string;
  accent?: 'crypto' | 'alpha' | 'stock';
  adminOnly?: boolean;
  supportOnly?: boolean;
  staffOnly?: boolean;
  items: Array<{
    id: ActiveTab;
    navKey?: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    featureKey?: FeatureKey;
    defaultAdminSubTab?: AdminSubTab;
    matchAdminSubTabs?: AdminSubTab[];
    erpModuleKey?: ErpModuleKey;
    subItems?: NavSubItem[];
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    group: 'Market Pulse',
    items: [
      { id: 'overview', label: 'Overview', icon: Compass, featureKey: 'market_overview' },
      { id: 'scanner', label: 'AI Market Scanner', icon: Radar, featureKey: 'ai_market_scanner' },
      { id: 'terminal', label: 'AI Terminal', icon: Terminal, featureKey: 'ai_research_engine' },
    ],
  },
  {
    group: 'Crypto',
    accent: 'crypto',
    items: [
      { id: 'explorer', label: 'Crypto Explorer', icon: BarChart3, featureKey: 'market_explorer' },
      {
        id: 'coin',
        label: 'Coin Details & Predictions',
        icon: CandlestickChart,
        featureKey: 'coin_intelligence',
      },
      { id: 'multichart', label: 'Split Desk', icon: Columns2, featureKey: 'split_chart_desk' },
      { id: 'bullbear', label: 'Bull / Bear Radar', icon: Flame, featureKey: 'bull_bear_radar' },
      { id: 'onchain', label: 'On-Chain & Whale Flow', icon: Waves, featureKey: 'onchain_whale_flow' },
      { id: 'accuracy', label: 'Goal Accuracy', icon: Target, featureKey: 'goal_accuracy_reports' },
    ],
  },
  {
    group: 'Top Gainer & Buyer Wallet Scanner',
    accent: 'crypto',
    items: [
      {
        id: 'smart_wallet_intel',
        label: 'Smart Wallet Intelligence',
        icon: ShieldCheck,
        featureKey: 'onchain_whale_flow',
        subItems: [
          { id: 'discovery', label: '01 Early Buyer Discovery' },
          { id: 'whales', label: '02 Whale Wallet Tracker' },
          { id: 'radar', label: '03 Smart Money Radar' },
          { id: 'monitor', label: '04 Transaction Monitor' },
          { id: 'performance', label: '05 Wallet Performance Lab' },
          { id: 'gainers_dex', label: '06 Exchange Gainers → DEX' },
          { id: 'hunter', label: '07 Profitable Hunter' },
          { id: 'profiles', label: '08 Wallet Dossiers' },
          { id: 'graph', label: '09 Relationship Graph' },
          { id: 'live_monitor', label: '10 Live Monitor' },
          { id: 'notifications', label: '11 Alerts & Webhooks' },
          { id: 'research_reports', label: '12 Research Reports' },
          { id: 'next_gainers', label: '★ Next Higher Gainers' },
        ],
      },
      { id: 'gainer_wallets', label: 'Gainer & Buyer Scanner', icon: Wallet, featureKey: 'onchain_whale_flow' },
      { id: 'gainer_forecast_7d', label: 'Next 1–7D Top Forecast', icon: TrendingUp, featureKey: 'onchain_whale_flow' },
      { id: 'whale_flow_alerts', label: 'Whale & Exchange Alerts', icon: ArrowLeftRight, featureKey: 'onchain_whale_flow' },
      { id: 'gainer_confluence', label: 'High-Conviction Confluence', icon: Zap, featureKey: 'onchain_whale_flow' },
    ],
  },
  {
    group: 'Alpha Zone',
    accent: 'alpha',
    items: [
      { id: 'alpha_explorer', label: 'Alpha Explorer', icon: Sparkles, featureKey: 'market_explorer' },
      { id: 'alpha_predictor', label: 'Alpha Price Predictor', icon: Compass, featureKey: 'market_explorer' },
      { id: 'alpha_radar', label: 'Alpha Long Radar', icon: Flame, featureKey: 'bull_bear_radar' },
      { id: 'alpha_accuracy', label: 'Alpha Goal Accuracy', icon: Target, featureKey: 'goal_accuracy_reports' },
    ],
  },
  {
    group: 'Equities & Macro',
    accent: 'stock',
    items: [
      { id: 'stocks_explorer', label: 'Stock Explorer', icon: Globe2, featureKey: 'market_explorer' },
      { id: 'stock_detail', label: 'Equity Intelligence', icon: Building2, featureKey: 'coin_intelligence' },
      { id: 'stock_accuracy', label: 'Stock Accuracy', icon: Target, featureKey: 'goal_accuracy_reports' },
    ],
  },
  {
    group: 'Portfolio & Validation',
    items: [
      { id: 'watchlists', label: 'Watchlists & Alerts', icon: Bell, featureKey: 'watchlists_alerts' },
      {
        id: 'paper',
        label: 'Paper Journal',
        icon: Briefcase,
        featureKey: 'paper_trading_journal',
        subItems: [
          { id: 'journal', label: 'Execution Journal' },
          { id: 'portfolio_sync', label: 'Live Portfolio Sync' },
        ],
      },
      { id: 'backtesting', label: 'Backtesting', icon: Activity, featureKey: 'backtesting_lab' },
      {
        id: 'reports',
        label: 'Reports & Builder',
        icon: FileText,
        subItems: [
          { id: 'repeated_sl', label: 'Repeated SL Coins' },
          { id: 'builder', label: 'Report Builder' },
          { id: 'library', label: 'Library & Downloads' },
        ],
      },
    ],
  },
  {
    group: 'Account & Plan',
    items: [
      { id: 'packages', label: 'Packages & Plan', icon: Layers },
      {
        id: 'features',
        label: 'Feature Switchboard',
        icon: SlidersHorizontal,
        subItems: [
          { id: 'all', label: 'All Features' },
          { id: 'markets', label: 'Markets & Alpha' },
          { id: 'quant', label: 'Quant, AI & Reports' },
          { id: 'trading', label: 'Alerts & Tools' },
        ],
      },
      {
        id: 'help',
        label: 'Help & Support',
        icon: LifeBuoy,
        featureKey: 'support_help_center',
        subItems: [
          { id: 'tickets', label: 'Support Tickets' },
          { id: 'invoices', label: 'Billing Invoices' },
          { id: 'changelog', label: 'Announcements' },
          { id: 'feedback', label: 'Bugs & Feedback' },
          { id: 'legal', label: 'Legal & FAQ' },
        ],
      },
      {
        id: 'questionnaires',
        label: 'Questionnaires',
        icon: ClipboardCheck,
        featureKey: 'support_help_center',
        subItems: [
          { id: 'member', label: 'Member Surveys' },
          { id: 'builder', label: 'Survey Builder', adminOnly: true },
          { id: 'analytics', label: 'Response Analytics', adminOnly: true },
        ],
      },
      {
        id: 'pocketbook',
        label: 'Qubrix Pocketbook',
        icon: BookOpen,
        featureKey: 'qubrix_pocketbook',
        subItems: [
          { id: 'showcase', label: 'Platform Showcase' },
          { id: 'howto', label: 'How-To & Tour' },
          { id: 'pdf_studio', label: 'Download PDF Manual' },
        ],
      },
      {
        id: 'social_studio',
        label: 'Social Media Studio',
        icon: ImageIcon,
        featureKey: 'social_media_studio',
      },
      { id: 'settings', label: 'Settings', icon: Settings },
      { id: 'models', label: 'AI & ML Architecture', icon: BrainCircuit },
      { id: 'version', label: 'Version & Upgrades', icon: GitBranch },
    ],
  },
  {
    group: 'Business Operating System',
    staffOnly: true,
    items: [
      {
        id: 'erp_suite' as ActiveTab,
        navKey: 'erp-hub',
        label: 'Business Suite (01–16)',
        icon: Building2,
        subItems: ENTERPRISE_MODULES.filter((m) => m.key !== '17_ai_workforce').map((m) => ({
          id: m.key,
          label: `${m.code} · ${m.shortLabel}`,
        })),
      },
    ],
  },
  {
    group: 'AI Workforce (17)',
    staffOnly: true,
    items: [
      {
        id: 'ai_workforce' as ActiveTab,
        navKey: 'ai-workforce-hub',
        label: 'AI Workforce',
        icon: Bot,
        subItems: [
          { id: 'inbox', label: 'Unified Inbox' },
          { id: 'agents', label: 'Agents & Briefs' },
          { id: 'chat', label: 'AI Messaging' },
          { id: 'approvals', label: 'Approval Queue' },
          { id: 'models', label: 'Model Analyzer' },
          { id: 'seo', label: 'SEO Center' },
          { id: 'sheets', label: 'Lead & Data Sheets' },
          { id: 'wallets', label: 'Affiliate Wallets', adminOnly: true },
          { id: 'monthly_reports', label: 'Monthly Reports' },
          { id: 'tasks', label: 'Task Creator' },
          { id: 'reports', label: 'AI Reports' },
          { id: 'history', label: 'History' },
          { id: 'permissions', label: 'Permissions' },
        ],
      },
    ],
  },
  {
    group: 'Support Operations',
    supportOnly: true,
    items: [
      {
        id: 'support',
        label: 'Support Desk',
        icon: ShieldCheck,
        subItems: [
          { id: 'tickets', label: 'Ticket Queue' },
          { id: 'team', label: 'Team Performance' },
          { id: 'diagnostics', label: 'Member Diagnostics' },
        ],
      },
    ],
  },
  {
    group: 'Business & Growth',
    adminOnly: true,
    items: [
      {
        id: 'growth',
        label: 'Partners, Billing & CRM',
        icon: Briefcase,
        subItems: [
          { id: 'agencies', label: 'Agency Partners' },
          { id: 'billing', label: 'Billing & Invoices' },
          { id: 'crm', label: 'Retention CRM' },
          { id: 'comms', label: 'Comms & Feedback' },
        ],
      },
    ],
  },
  {
    group: 'Administration',
    adminOnly: true,
    items: [
      {
        id: 'admin',
        navKey: 'admin-overview',
        label: 'Admin Overview',
        icon: Crown,
        defaultAdminSubTab: 'global',
        matchAdminSubTabs: ['global', 'analytics'],
        subItems: [
          { id: 'global', label: 'All Features' },
          { id: 'analytics', label: 'Usage & Revenue' },
        ],
      },
      {
        id: 'admin',
        navKey: 'admin-users',
        label: 'Users & Access',
        icon: Users,
        defaultAdminSubTab: 'users',
        matchAdminSubTabs: ['users', 'invites', 'team'],
        subItems: [
          { id: 'users', label: 'Members' },
          { id: 'invites', label: 'Invites & Requests' },
          { id: 'team', label: 'Team Performance' },
        ],
      },
      {
        id: 'admin',
        navKey: 'admin-billing',
        label: 'Plans & Payments',
        icon: Wallet,
        defaultAdminSubTab: 'packages',
        matchAdminSubTabs: ['packages', 'gateways', 'coupons'],
        subItems: [
          { id: 'packages', label: 'Packages' },
          { id: 'gateways', label: 'Payment Gateways' },
          { id: 'coupons', label: 'Coupon Codes' },
        ],
      },
      {
        id: 'admin',
        navKey: 'admin-jobs',
        label: 'Careers & Jobs',
        icon: Briefcase,
        defaultAdminSubTab: 'jobs',
        matchAdminSubTabs: ['jobs'],
      },
      {
        id: 'admin',
        navKey: 'admin-mail',
        label: 'Mail & SMTP',
        icon: Mail,
        defaultAdminSubTab: 'mail',
        matchAdminSubTabs: ['mail'],
      },
      {
        id: 'admin',
        navKey: 'admin-system',
        label: 'System & Security',
        icon: Server,
        defaultAdminSubTab: 'system',
        matchAdminSubTabs: ['health', 'system', 'governance', 'rbac', 'security', 'integrations', 'branding', 'upgrades'],
        subItems: [
          { id: 'health', label: 'Website Health' },
          { id: 'system', label: 'Website & Risk Controls' },
          { id: 'branding', label: 'Branding & Logos' },
          { id: 'governance', label: 'Kill-Switch & Approvals' },
          { id: 'rbac', label: 'RBAC & Departments' },
          { id: 'security', label: 'Security & CMS' },
          { id: 'integrations', label: 'API Integrations' },
          { id: 'upgrades', label: 'Upgrades & Migrations' },
        ],
      },
      {
        id: 'erp_suite',
        navKey: 'erp-sys_admin',
        erpModuleKey: 'sys_admin',
        label: 'System Admin (5)',
        icon: Settings,
        subItems: SYSTEM_ADMIN_MODULE.submodules.map((s) => ({ id: s.id, label: s.label })),
      },
    ],
  },
  {
    group: 'TELEGRAM CONTROL CENTER',
    adminOnly: true,
    items: [
      {
        id: 'admin',
        navKey: 'tg-overview',
        label: 'Overview Dashboard',
        icon: LayoutDashboard,
        defaultAdminSubTab: 'tg_overview',
        matchAdminSubTabs: ['tg_overview'],
      },
      {
        id: 'admin',
        navKey: 'tg-destinations',
        label: 'Group & Channel Mgmt',
        icon: Users,
        defaultAdminSubTab: 'tg_destinations',
        matchAdminSubTabs: ['tg_destinations'],
      },
      {
        id: 'admin',
        navKey: 'tg-notifications',
        label: 'Auto Trading Alerts',
        icon: Zap,
        defaultAdminSubTab: 'tg_notifications',
        matchAdminSubTabs: ['tg_notifications'],
      },
      {
        id: 'admin',
        navKey: 'tg-coins',
        label: 'Coin Publishing',
        icon: Coins,
        defaultAdminSubTab: 'tg_coins',
        matchAdminSubTabs: ['tg_coins'],
      },
      {
        id: 'admin',
        navKey: 'tg-approvals',
        label: 'News & Approvals',
        icon: ShieldCheck,
        defaultAdminSubTab: 'tg_approvals',
        matchAdminSubTabs: ['tg_approvals'],
      },
      {
        id: 'admin',
        navKey: 'tg-composer',
        label: 'Message Composer',
        icon: Send,
        defaultAdminSubTab: 'tg_composer',
        matchAdminSubTabs: ['tg_composer'],
      },
      {
        id: 'admin',
        navKey: 'tg-scheduled',
        label: 'Scheduled Messages',
        icon: CalendarClock,
        defaultAdminSubTab: 'tg_scheduled',
        matchAdminSubTabs: ['tg_scheduled'],
      },
      {
        id: 'admin',
        navKey: 'tg-templates',
        label: 'Message Templates',
        icon: FileText,
        defaultAdminSubTab: 'tg_templates',
        matchAdminSubTabs: ['tg_templates'],
      },
      {
        id: 'admin',
        navKey: 'tg-history',
        label: 'Publishing History',
        icon: History,
        defaultAdminSubTab: 'tg_history',
        matchAdminSubTabs: ['tg_history'],
      },
      {
        id: 'admin',
        navKey: 'tg-bot',
        label: 'Bot Config & Access',
        icon: Bot,
        defaultAdminSubTab: 'tg_bot',
        matchAdminSubTabs: ['tg_bot'],
      },
      {
        id: 'admin',
        navKey: 'tg-rules',
        label: 'Rules & Settings',
        icon: Sliders,
        defaultAdminSubTab: 'tg_rules',
        matchAdminSubTabs: ['tg_rules'],
      },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const CRYPTO_FEATURE_TABS = new Set<ActiveTab>([
  'overview',
  'explorer',
  'alpha_explorer',
  'alpha_predictor',
  'alpha_radar',
  'alpha_accuracy',
  'bullbear',
  'onchain',
  'gainer_wallets',
  'gainer_forecast_7d',
  'whale_flow_alerts',
  'gainer_confluence',
  'smart_wallet_intel',
  'accuracy',
  'coin',
  'predictions',
  'scanner',
  'backtesting',
]);

const ALPHA_FEATURE_TABS = new Set<ActiveTab>([
  'alpha_explorer',
  'alpha_predictor',
  'alpha_radar',
  'alpha_accuracy',
]);

const STOCK_FEATURE_TABS = new Set<ActiveTab>([
  'stocks_explorer',
  'stock_detail',
  'stock_accuracy',
]);
const VALID_TABS = new Set<ActiveTab>([...ALL_NAV_ITEMS.map((n) => n.id), 'predictions']);
const VALID_ADMIN_SUBTABS = new Set<AdminSubTab>([
  'global',
  'packages',
  'gateways',
  'users',
  'coupons',
  'invites',
  'mail',
  'analytics',
  'team',
  'governance',
  'rbac',
  'security',
  'branding',
  'health',
  'system',
  'jobs',
  'upgrades',
  'integrations',
  'tg_overview',
  'tg_destinations',
  'tg_notifications',
  'tg_coins',
  'tg_approvals',
  'tg_composer',
  'tg_scheduled',
  'tg_templates',
  'tg_history',
  'tg_bot',
  'tg_rules',
]);

const ADMIN_SUBTAB_LABELS: Record<AdminSubTab, string> = {
  global: 'All Features',
  packages: 'Packages',
  gateways: 'Payment Gateways',
  users: 'Members',
  coupons: 'Coupon Codes',
  invites: 'Invites & Requests',
  mail: 'Mail & SMTP',
  analytics: 'Usage & Revenue',
  team: 'Team Performance',
  governance: 'Kill-Switch & Approvals',
  rbac: 'RBAC & Departments',
  security: 'Security & CMS',
  branding: 'Branding & Logos',
  health: 'Website Health',
  system: 'Website & System',
  jobs: 'Careers & Jobs',
  upgrades: 'Upgrades & Migrations',
  integrations: 'API Integrations',
  tg_overview: 'Telegram Overview',
  tg_destinations: 'Telegram Destinations',
  tg_notifications: 'Auto Trading Alerts',
  tg_coins: 'Coin Publishing Controls',
  tg_approvals: 'News & Approvals',
  tg_composer: 'Message Composer',
  tg_scheduled: 'Scheduled Messages',
  tg_templates: 'Message Templates',
  tg_history: 'Publishing History',
  tg_bot: 'Bot Config & Access',
  tg_rules: 'Rules & Settings',
};

const VALID_GROWTH_SUBTABS = new Set<GrowthSubTab>([
  'agencies',
  'billing',
  'crm',
  'comms',
]);

const GROWTH_SUBTAB_LABELS: Record<GrowthSubTab, string> = {
  agencies: 'Agency Partners',
  billing: 'Billing & Invoices',
  crm: 'Retention CRM',
  comms: 'Comms & Feedback',
};

const VALID_FEATURE_SUBTABS = new Set<FeatureSwitchboardSubTab>([
  'all',
  'markets',
  'quant',
  'trading',
]);

const FEATURE_SUBTAB_LABELS: Record<FeatureSwitchboardSubTab, string> = {
  all: 'All Features',
  markets: 'Markets & Alpha',
  quant: 'Quant, AI & Reports',
  trading: 'Alerts & Tools',
};

const VALID_POCKETBOOK_SUBTABS = new Set<PocketbookSubTab>([
  'academy',
  'showcase',
  'howto',
  'pdf_studio',
]);

const POCKETBOOK_SUBTAB_LABELS: Record<PocketbookSubTab, string> = {
  academy: 'Crypto & Coin Details Academy',
  showcase: 'Platform Showcase',
  howto: 'How-To & Tour',
  pdf_studio: 'Download PDF Manual',
};

const VALID_SMART_WALLET_SUBTABS = new Set<SmartWalletModuleId>([
  'discovery',
  'whales',
  'radar',
  'monitor',
  'performance',
  'gainers_dex',
  'hunter',
  'profiles',
  'graph',
  'live_monitor',
  'notifications',
  'research_reports',
  'next_gainers',
]);

const SMART_WALLET_SUBTAB_LABELS: Record<SmartWalletModuleId, string> = {
  discovery: '01 Early Buyer Discovery',
  whales: '02 Whale Wallet Tracker',
  radar: '03 Smart Money Radar',
  monitor: '04 Transaction Monitor',
  performance: '05 Wallet Performance Lab',
  gainers_dex: '06 Exchange Gainers → DEX',
  hunter: '07 Profitable Hunter',
  profiles: '08 Wallet Dossiers',
  graph: '09 Relationship Graph',
  live_monitor: '10 Live Monitor',
  notifications: '11 Alerts & Webhooks',
  research_reports: '12 Research Reports',
  next_gainers: 'Next Higher Gainers',
};

const NAV_STORAGE_KEY = 'qubrix_nav_history_v1';

interface PanelHistoryEntry {
  tab: ActiveTab;
  symbol: string;
  adminSubTab?: AdminSubTab;
  growthSubTab?: GrowthSubTab;
  subTab?: string;
}

function formatPanelHash(entry: PanelHistoryEntry): string {
  if (
    entry.tab === 'coin' ||
    entry.tab === 'predictions' ||
    entry.tab === 'backtesting' ||
    entry.tab === 'stock_detail'
  ) {
    const def = entry.tab === 'stock_detail' ? 'NVDA' : 'BTC';
    return `#/${entry.tab}/${encodeURIComponent(entry.symbol || def)}`;
  }
  if (entry.tab === 'admin') {
    return `#/admin/${entry.adminSubTab || 'global'}`;
  }
  if (entry.tab === 'growth') {
    return `#/growth/${entry.growthSubTab || 'agencies'}`;
  }
  if (
    entry.tab === 'features' ||
    entry.tab === 'pocketbook' ||
    entry.tab === 'smart_wallet_intel' ||
    entry.tab === 'alpha_predictor' ||
    entry.tab === 'paper' ||
    entry.tab === 'bos' ||
    entry.tab === 'hrm' ||
    entry.tab === 'letters' ||
    entry.tab === 'chat' ||
    entry.tab === 'questionnaires' ||
    entry.tab === 'help' ||
    entry.tab === 'support'
  ) {
    return entry.subTab ? `#/${entry.tab}/${encodeURIComponent(entry.subTab)}` : `#/${entry.tab}`;
  }
  return `#/${entry.tab}`;
}

function parsePanelHash(rawHash: string): PanelHistoryEntry | null {
  const clean = rawHash.replace(/^#\/?/, '').trim();
  if (!clean) return null;
  const [rawTab, rawSecond] = clean.split('/');
  const tab = rawTab as ActiveTab;
  if (!VALID_TABS.has(tab)) return null;
  if (tab === 'admin') {
    if (rawSecond === 'tickets') {
      return { tab: 'support', symbol: 'BTC' };
    }
    if (rawSecond && VALID_GROWTH_SUBTABS.has(rawSecond as GrowthSubTab)) {
      return {
        tab: 'growth',
        symbol: 'BTC',
        growthSubTab: rawSecond as GrowthSubTab,
      };
    }
    const sub = rawSecond as AdminSubTab;
    return {
      tab: 'admin',
      symbol: 'BTC',
      adminSubTab: VALID_ADMIN_SUBTABS.has(sub) ? sub : 'global',
    };
  }
  if (tab === 'growth') {
    const sub = rawSecond as GrowthSubTab;
    return {
      tab: 'growth',
      symbol: 'BTC',
      growthSubTab: VALID_GROWTH_SUBTABS.has(sub) ? sub : 'agencies',
    };
  }
  if (
    (tab === 'coin' || tab === 'predictions' || tab === 'backtesting' || tab === 'stock_detail') &&
    rawSecond
  ) {
    return {
      tab,
      symbol: decodeURIComponent(rawSecond).toUpperCase(),
    };
  }
  if (
    (tab === 'features' ||
      tab === 'pocketbook' ||
      tab === 'smart_wallet_intel' ||
      tab === 'alpha_predictor' ||
      tab === 'paper' ||
      tab === 'bos' ||
      tab === 'hrm' ||
      tab === 'letters' ||
      tab === 'chat' ||
      tab === 'questionnaires' ||
      tab === 'help' ||
      tab === 'support') &&
    rawSecond
  ) {
    return {
      tab,
      symbol: 'BTC',
      subTab: decodeURIComponent(rawSecond),
    };
  }
  return { tab, symbol: tab === 'stock_detail' ? 'NVDA' : 'BTC' };
}

function formatHistoryEntryLabel(entry: PanelHistoryEntry): string {
  const base =
    entry.tab === 'predictions'
      ? 'Coin Details & Predictions'
      : ALL_NAV_ITEMS.find((n) => n.id === entry.tab)?.label || 'Overview';
  if (
    entry.tab === 'features' &&
    entry.subTab &&
    VALID_FEATURE_SUBTABS.has(entry.subTab as FeatureSwitchboardSubTab) &&
    entry.subTab !== 'all'
  ) {
    return `${base} · ${FEATURE_SUBTAB_LABELS[entry.subTab as FeatureSwitchboardSubTab]}`;
  }
  if (
    entry.tab === 'pocketbook' &&
    entry.subTab &&
    VALID_POCKETBOOK_SUBTABS.has(entry.subTab as PocketbookSubTab)
  ) {
    return `${base} · ${POCKETBOOK_SUBTAB_LABELS[entry.subTab as PocketbookSubTab]}`;
  }
  if (
    entry.tab === 'smart_wallet_intel' &&
    entry.subTab &&
    VALID_SMART_WALLET_SUBTABS.has(entry.subTab as SmartWalletModuleId)
  ) {
    return `${base} · ${SMART_WALLET_SUBTAB_LABELS[entry.subTab as SmartWalletModuleId]}`;
  }
  if (entry.tab === 'paper' && entry.subTab && entry.subTab !== 'journal') {
    const subLabel =
      entry.subTab === 'portfolio_sync' ? 'Live Portfolio Sync' : entry.subTab;
    return `${base} · ${subLabel}`;
  }
  if (entry.tab === 'admin' && entry.adminSubTab && entry.adminSubTab !== 'global') {
    return `${base} · ${ADMIN_SUBTAB_LABELS[entry.adminSubTab]}`;
  }
  if (entry.tab === 'growth' && entry.growthSubTab) {
    return `${base} · ${GROWTH_SUBTAB_LABELS[entry.growthSubTab]}`;
  }
  if (
    entry.tab === 'coin' ||
    entry.tab === 'predictions' ||
    entry.tab === 'backtesting' ||
    entry.tab === 'stock_detail'
  ) {
    return `${base} (${entry.symbol})`;
  }
  return base;
}

function loadInitialNavState(): {
  history: PanelHistoryEntry[];
  cursor: number;
} {
  if (typeof window !== 'undefined') {
    const hashEntry = parsePanelHash(window.location.hash);
    try {
      const savedRaw = sessionStorage.getItem(NAV_STORAGE_KEY);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw) as {
          history?: PanelHistoryEntry[];
          cursor?: number;
        };
        if (Array.isArray(parsed.history) && parsed.history.length > 0) {
          const validHistory = parsed.history.filter((e) => e && VALID_TABS.has(e.tab));
          if (validHistory.length > 0) {
            const safeCursor = Math.max(
              0,
              Math.min(validHistory.length - 1, Number(parsed.cursor) || 0)
            );
            if (hashEntry) {
              const cur = validHistory[safeCursor];
              if (
                cur.tab === hashEntry.tab &&
                (cur.tab !== 'admin' || cur.adminSubTab === hashEntry.adminSubTab)
              ) {
                return { history: validHistory, cursor: safeCursor };
              }
              const appended = [...validHistory.slice(0, safeCursor + 1), hashEntry].slice(-50);
              return { history: appended, cursor: appended.length - 1 };
            }
            return { history: validHistory, cursor: safeCursor };
          }
        }
      }
    } catch {
      // ignore malformed session history
    }
    if (hashEntry) {
      return { history: [hashEntry], cursor: 0 };
    }
  }
  return {
    history: [{ tab: 'overview', symbol: 'BTC', adminSubTab: 'global' }],
    cursor: 0,
  };
}

function TerminalWorkspace() {
  const { user, signIn, logout, getToken } = useAuth();
  const { lockWorkspace, isPersonalUnlocked } = useSiteAccess();
  const { session, isAdmin, isAppTester, hasFeature } = useAccessControl();
  const { theme, toggleTheme } = useTheme();
  const isSupportRole = session?.user?.role === 'support';

  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [paperTrades, setPaperTrades] = useState<PaperTradeRecord[]>([]);
  const [maxPortfolioHeatPct, setMaxPortfolioHeatPct] = useState<number>(6);
  const [pushAlertsEnabled, setPushAlertsEnabled] = useState<boolean>(false);
  const [supportMembers, setSupportMembers] = useState<
    Array<{
      id: number;
      email: string;
      displayName: string | null;
      role: string;
      packageSlug: string;
      isSuspended: boolean;
      subscriptionExpiresAt: string | null;
      lastActiveAt: string;
    }>
  >([]);
  const [supportUpgradeRequests, setSupportUpgradeRequests] = useState<
    Array<{
      id: number;
      userId: number;
      requestedPackageSlug: string;
      note: string;
      status: string;
      createdAt: string;
    }>
  >([]);
  const [supportNotes, setSupportNotes] = useState<SupportNoteRecord[]>([]);
  const [supportPayments, setSupportPayments] = useState<
    Array<{
      id: number;
      userId: number;
      packageSlug: string;
      billingCycle: string;
      paymentMethod: string;
      amountUsd: number;
      txOrSessionRef: string;
      status: string;
      grantedUntil: string | null;
      createdAt: string;
    }>
  >([]);
  const [supportSearch, setSupportSearch] = useState('');
  const [supportSelectedUserId, setSupportSelectedUserId] = useState<number | ''>('');
  const [supportNoteCategory, setSupportNoteCategory] = useState<'billing' | 'access' | 'technical' | 'general'>('billing');
  const [supportNoteText, setSupportNoteText] = useState('');
  const [supportSavingNote, setSupportSavingNote] = useState(false);
  const [supportRefreshing, setSupportRefreshing] = useState(false);
  const [supportDeskView, setSupportDeskView] = useState<'diagnostics' | 'tickets' | 'team'>('tickets');
  const [portalSubTab, setPortalSubTab] = useState<PortalTab>('tickets');
  const [reportsSubTab, setReportsSubTab] = useState<ReportsSubTab>('repeated_sl');
  const [mobileNavSearch, setMobileNavSearch] = useState('');
  const [bosSubTab, setBosSubTab] = useState<BosSubTab>('overview');
  const [hrmSubTab, setHrmSubTab] = useState<HrmSubTab>('directory');
  const [lettersSubTab, setLettersSubTab] = useState<LettersSubTab>('composer');
  const [erpModuleKey, setErpModuleKey] = useState<ErpModuleKey>('01_business_os');
  const [erpSubmoduleId, setErpSubmoduleId] = useState<string>('overview');
  const [aiWorkforceSubTab, setAiWorkforceSubTab] = useState<AiWorkforceSubTab>('agents');
  const [letterPrefillEmployee, setLetterPrefillEmployee] = useState<HrEmployeeDto | null>(null);
  const [chatChannelSlug, setChatChannelSlug] = useState<string>('general');
  const [questionnaireSubTab, setQuestionnaireSubTab] = useState<QuestionnaireSubTab>('member');
  const [expandedSidebarMenus, setExpandedSidebarMenus] = useState<Record<string, boolean>>({});
  const [customizeSidebarOpen, setCustomizeSidebarOpen] = useState(false);
  const [navPrefs, setNavPrefs] = useState<NavPreferenceState>({
    hiddenKeysJson: [],
    pinnedKeysJson: [],
    orderKeysJson: [],
    compactMode: false,
  });
  const [navDefaults, setNavDefaults] = useState<{
    disabledKeysJson: string[];
    customLabelsJson: Record<string, string>;
    orderKeysJson: string[];
  }>({
    disabledKeysJson: [],
    customLabelsJson: {},
    orderKeysJson: [],
  });

  useEffect(() => {
    let active = true;
    if (!user) return;
    (async () => {
      try {
        const token = await getToken();
        if (!token) return;
        const res = await siteFetch('/api/navigation/preferences', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;
        if (data?.preferences) {
          setNavPrefs({
            hiddenKeysJson: Array.isArray(data.preferences.hiddenKeysJson) ? data.preferences.hiddenKeysJson : [],
            pinnedKeysJson: Array.isArray(data.preferences.pinnedKeysJson) ? data.preferences.pinnedKeysJson : [],
            orderKeysJson: Array.isArray(data.preferences.orderKeysJson) ? data.preferences.orderKeysJson : [],
            compactMode: Boolean(data.preferences.compactMode),
          });
        }
        if (data?.defaults) {
          setNavDefaults({
            disabledKeysJson: Array.isArray(data.defaults.disabledKeysJson) ? data.defaults.disabledKeysJson : [],
            customLabelsJson:
              data.defaults.customLabelsJson && typeof data.defaults.customLabelsJson === 'object'
                ? data.defaults.customLabelsJson
                : {},
            orderKeysJson: Array.isArray(data.defaults.orderKeysJson) ? data.defaults.orderKeysJson : [],
          });
        }
      } catch {
        // Keep default sidebar layout if preferences cannot be loaded
      }
    })();
    return () => {
      active = false;
    };
  }, [user, getToken]);

  const handleSaveNavPrefs = useCallback(
    async (next: NavPreferenceState) => {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/navigation/preferences', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          hiddenKeys: next.hiddenKeysJson,
          pinnedKeys: next.pinnedKeysJson,
          orderKeys: next.orderKeysJson,
          compactMode: next.compactMode,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.preferences) {
          setNavPrefs({
            hiddenKeysJson: data.preferences.hiddenKeysJson || [],
            pinnedKeysJson: data.preferences.pinnedKeysJson || [],
            orderKeysJson: data.preferences.orderKeysJson || [],
            compactMode: Boolean(data.preferences.compactMode),
          });
        }
      }
    },
    [getToken]
  );

  const handleResetNavPrefs = useCallback(async () => {
    const token = await getToken();
    if (!token) return;
    const res = await siteFetch('/api/navigation/preferences', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setNavPrefs({ hiddenKeysJson: [], pinnedKeysJson: [], orderKeysJson: [], compactMode: false });
    }
  }, [getToken]);

  const customizerItems = useMemo<SidebarCustomizerItem[]>(() => {
    return NAV_GROUPS.filter(
      (g) =>
        (!g.adminOnly || isAdmin) &&
        (!g.supportOnly || isSupportRole || isAdmin) &&
        (!g.staffOnly || isAdmin || isSupportRole || isAppTester)
    ).flatMap((g) =>
      g.items.map((it) => ({
        navKey: it.navKey || it.id,
        label: navDefaults.customLabelsJson[it.navKey || it.id] || it.label,
        group: g.group,
      }))
    );
  }, [isAdmin, isSupportRole, isAppTester, navDefaults.customLabelsJson]);
  const [versionBadge, setVersionBadge] = useState<{ version: string; count: number }>({
    version: 'v3.8.05',
    count: 25,
  });
  const rolloverTooltip = useMemo(
    () => getVersionRolloverTooltip(versionBadge.version, versionBadge.count),
    [versionBadge.version, versionBadge.count]
  );

  const initialNav = useMemo(() => loadInitialNavState(), []);
  const initialEntry = initialNav.history[initialNav.cursor] || {
    tab: 'overview' as ActiveTab,
    symbol: 'BTC',
    adminSubTab: 'global' as AdminSubTab,
  };
  const [paperSubTab, setPaperSubTab] = useState<PaperSubTab>(() =>
    initialEntry.tab === 'paper' &&
    (initialEntry.subTab === 'journal' || initialEntry.subTab === 'portfolio_sync')
      ? initialEntry.subTab
      : 'journal'
  );
  const [featureSwitchboardSubTab, setFeatureSwitchboardSubTab] =
    useState<FeatureSwitchboardSubTab>(() =>
      initialEntry.tab === 'features' &&
      initialEntry.subTab &&
      VALID_FEATURE_SUBTABS.has(initialEntry.subTab as FeatureSwitchboardSubTab)
        ? (initialEntry.subTab as FeatureSwitchboardSubTab)
        : 'all'
    );
  const [pocketbookSubTab, setPocketbookSubTab] = useState<PocketbookSubTab>(() =>
    initialEntry.tab === 'pocketbook' &&
    initialEntry.subTab &&
    VALID_POCKETBOOK_SUBTABS.has(initialEntry.subTab as PocketbookSubTab)
      ? (initialEntry.subTab as PocketbookSubTab)
      : 'academy'
  );
  const [smartWalletSubTab, setSmartWalletSubTab] = useState<SmartWalletModuleId>(() =>
    initialEntry.tab === 'smart_wallet_intel' &&
    initialEntry.subTab &&
    VALID_SMART_WALLET_SUBTABS.has(initialEntry.subTab as SmartWalletModuleId)
      ? (initialEntry.subTab as SmartWalletModuleId)
      : 'discovery'
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>(initialEntry.tab);
  const [selectedSymbol, setSelectedSymbol] = useState(
    initialEntry.tab === 'stock_detail' ? 'BTC' : initialEntry.symbol || 'BTC'
  );
  const [selectedStockSymbol, setSelectedStockSymbol] = useState(
    initialEntry.tab === 'stock_detail' ? initialEntry.symbol || 'NVDA' : 'NVDA'
  );
  const [adminSubTab, setAdminSubTab] = useState<AdminSubTab>(
    initialEntry.adminSubTab && VALID_ADMIN_SUBTABS.has(initialEntry.adminSubTab)
      ? initialEntry.adminSubTab
      : 'global'
  );
  const [growthSubTab, setGrowthSubTab] = useState<GrowthSubTab>(
    initialEntry.growthSubTab && VALID_GROWTH_SUBTABS.has(initialEntry.growthSubTab)
      ? initialEntry.growthSubTab
      : 'agencies'
  );
  const [pendingMailSelection, setPendingMailSelection] = useState<{
    userIds: number[];
    nonce: number;
  } | null>(null);
  const [navHistory, setNavHistory] = useState<PanelHistoryEntry[]>(initialNav.history);
  const [navCursor, setNavCursor] = useState(initialNav.cursor);
  const [panelHistoryOpen, setPanelHistoryOpen] = useState(false);
  const [paperPrefill, setPaperPrefill] = useState<PaperTradePrefill | null>(null);
  const [tourRunNonce, setTourRunNonce] = useState(0);
  const panelHistoryRef = useRef<HTMLDivElement | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const navSessionIdRef = useRef(
    `qb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  );
  const baseSessionOffsetRef = useRef(initialNav.cursor);

  const navStateRef = useRef({
    history: initialNav.history,
    cursor: initialNav.cursor,
    activeTab: initialEntry.tab,
    selectedSymbol: initialEntry.tab === 'stock_detail' ? 'BTC' : initialEntry.symbol || 'BTC',
    selectedStockSymbol:
      initialEntry.tab === 'stock_detail' ? initialEntry.symbol || 'NVDA' : 'NVDA',
    adminSubTab: (
      initialEntry.adminSubTab && VALID_ADMIN_SUBTABS.has(initialEntry.adminSubTab)
        ? initialEntry.adminSubTab
        : 'global'
    ) as AdminSubTab,
    growthSubTab: (
      initialEntry.growthSubTab && VALID_GROWTH_SUBTABS.has(initialEntry.growthSubTab)
        ? initialEntry.growthSubTab
        : 'agencies'
    ) as GrowthSubTab,
  });
  navStateRef.current = {
    history: navHistory,
    cursor: navCursor,
    activeTab,
    selectedSymbol,
    selectedStockSymbol,
    adminSubTab,
    growthSubTab,
  };

  const persistNavToStorage = useCallback((history: PanelHistoryEntry[], cursor: number) => {
    try {
      sessionStorage.setItem(NAV_STORAGE_KEY, JSON.stringify({ history, cursor }));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const syncBrowserHistoryUrl = useCallback(
    (entry: PanelHistoryEntry, cursor: number, mode: 'push' | 'replace') => {
      if (typeof window === 'undefined') return;
      const hash = formatPanelHash(entry);
      const nextUrl = `${window.location.pathname}${window.location.search}${hash}`;
      const statePayload = {
        qubrixNav: true,
        sessionId: navSessionIdRef.current,
        cursor,
        entry,
      };
      try {
        if (mode === 'push') {
          window.history.pushState(statePayload, '', nextUrl);
        } else {
          window.history.replaceState(statePayload, '', nextUrl);
        }
      } catch {
        // ignore sandboxed history errors
      }
    },
    []
  );

  // Stamp initial browser history entry & capture ?ref= referral param once on mount
  useEffect(() => {
    syncBrowserHistoryUrl(initialEntry, initialNav.cursor, 'replace');
    persistNavToStorage(initialNav.history, initialNav.cursor);
    try {
      const params = new URLSearchParams(window.location.search);
      const refCode = params.get('ref');
      if (refCode && refCode.trim()) {
        const cleanRef = refCode.trim().toUpperCase();
        localStorage.setItem('qubrix_pending_referral_code_v1', cleanRef);
        const clickGuardKey = `qubrix_ref_clicked_${cleanRef}`;
        if (!sessionStorage.getItem(clickGuardKey) && /^QB-REF-[A-F0-9]{6}$/.test(cleanRef)) {
          sessionStorage.setItem(clickGuardKey, '1');
          siteFetch('/api/public/referrals/track-click', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: cleanRef }),
          }).catch(() => {});
        }
      }
    } catch {
      // ignore storage/url issues
    }
  }, []);

  // Global Ctrl+K / Cmd+K Command Palette Shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Sync sidebar version count badge dynamically on auth & whenever VersionRoadmapView updates
  useEffect(() => {
    let active = true;
    const onVersionUpdate = (evt: Event) => {
      const detail = (evt as CustomEvent<{ currentVersion?: string; shippedCount?: number }>).detail;
      if (detail?.currentVersion && typeof detail.shippedCount === 'number') {
        setVersionBadge({ version: detail.currentVersion, count: detail.shippedCount });
      }
    };
    window.addEventListener('qubrix-version-updated', onVersionUpdate);

    (async () => {
      try {
        const token = await getToken();
        if (!token || !active) return;
        const res = await siteFetch('/api/versions/summary', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !active) return;
        const json = await res.json();
        if (json?.summary?.currentVersion && typeof json.summary.shippedCount === 'number') {
          setVersionBadge({
            version: json.summary.currentVersion,
            count: json.summary.shippedCount,
          });
        }
      } catch {
        // non-fatal background sync
      }
    })();

    return () => {
      active = false;
      window.removeEventListener('qubrix-version-updated', onVersionUpdate);
    };
  }, [getToken]);

  const scrollPanelToTop = useCallback(() => {
    requestAnimationFrame(() => {
      mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }, []);

  const applyNavEntryToState = useCallback(
    (entry: PanelHistoryEntry, nextCursor: number, history: PanelHistoryEntry[]) => {
      const nextCryptoSym =
        entry.tab === 'stock_detail'
          ? navStateRef.current.selectedSymbol
          : entry.symbol || navStateRef.current.selectedSymbol;
      const nextStockSym =
        entry.tab === 'stock_detail'
          ? entry.symbol || navStateRef.current.selectedStockSymbol
          : navStateRef.current.selectedStockSymbol;
      navStateRef.current = {
        history,
        cursor: nextCursor,
        activeTab: entry.tab,
        selectedSymbol: nextCryptoSym,
        selectedStockSymbol: nextStockSym,
        adminSubTab: entry.adminSubTab || navStateRef.current.adminSubTab || 'global',
        growthSubTab: entry.growthSubTab || navStateRef.current.growthSubTab || 'agencies',
      };
      setNavCursor(nextCursor);
      setActiveTab(entry.tab);
      if (entry.tab === 'stock_detail') {
        if (entry.symbol) setSelectedStockSymbol(entry.symbol);
      } else if (entry.symbol) {
        setSelectedSymbol(entry.symbol);
      }
      if (entry.tab === 'admin') {
        setAdminSubTab(
          entry.adminSubTab && VALID_ADMIN_SUBTABS.has(entry.adminSubTab)
            ? entry.adminSubTab
            : 'global'
        );
      }
      if (entry.tab === 'growth') {
        setGrowthSubTab(
          entry.growthSubTab && VALID_GROWTH_SUBTABS.has(entry.growthSubTab)
            ? entry.growthSubTab
            : 'agencies'
        );
      }
      if (entry.subTab) {
        if (
          entry.tab === 'features' &&
          VALID_FEATURE_SUBTABS.has(entry.subTab as FeatureSwitchboardSubTab)
        ) {
          setFeatureSwitchboardSubTab(entry.subTab as FeatureSwitchboardSubTab);
        }
        if (
          entry.tab === 'pocketbook' &&
          VALID_POCKETBOOK_SUBTABS.has(entry.subTab as PocketbookSubTab)
        ) {
          setPocketbookSubTab(entry.subTab as PocketbookSubTab);
        }
        if (
          entry.tab === 'smart_wallet_intel' &&
          VALID_SMART_WALLET_SUBTABS.has(entry.subTab as SmartWalletModuleId)
        ) {
          setSmartWalletSubTab(entry.subTab as SmartWalletModuleId);
        }
        if (entry.tab === 'alpha_predictor' && entry.subTab) {
          setSelectedAlphaTokenId(entry.subTab);
        }
        if (
          entry.tab === 'paper' &&
          (entry.subTab === 'journal' || entry.subTab === 'portfolio_sync')
        ) {
          setPaperSubTab(entry.subTab);
        }
        if (entry.tab === 'help') setPortalSubTab(entry.subTab as PortalTab);
        if (entry.tab === 'reports') setReportsSubTab(entry.subTab as ReportsSubTab);
        if (entry.tab === 'support')
          setSupportDeskView(entry.subTab as 'diagnostics' | 'tickets' | 'team');
        if (entry.tab === 'bos') setBosSubTab(entry.subTab as BosSubTab);
        if (entry.tab === 'hrm') setHrmSubTab(entry.subTab as HrmSubTab);
        if (entry.tab === 'letters') setLettersSubTab(entry.subTab as LettersSubTab);
        if (entry.tab === 'chat') setChatChannelSlug(entry.subTab);
        if (entry.tab === 'questionnaires')
          setQuestionnaireSubTab(entry.subTab as QuestionnaireSubTab);
      }
      setMobileMenuOpen(false);
      persistNavToStorage(history, nextCursor);
      scrollPanelToTop();
    },
    [persistNavToStorage, scrollPanelToTop]
  );

  const navigateTo = useCallback(
    (
      tab: ActiveTab,
      nextSymbol?: string,
      nextAdminSubTab?: AdminSubTab,
      nextGrowthSubTab?: GrowthSubTab,
      nextGenericSubTab?: string
    ) => {
      const {
        history,
        cursor,
        selectedSymbol: curSymbol,
        selectedStockSymbol: curStockSymbol,
        adminSubTab: curAdminSubTab,
        growthSubTab: curGrowthSubTab,
      } = navStateRef.current;
      const targetSymbol =
        tab === 'stock_detail' ? nextSymbol ?? curStockSymbol : nextSymbol ?? curSymbol;
      const targetAdminSubTab =
        tab === 'admin' ? nextAdminSubTab ?? curAdminSubTab : undefined;
      const targetGrowthSubTab =
        tab === 'growth' ? nextGrowthSubTab ?? curGrowthSubTab : undefined;
      const current = history[cursor];
      setPanelHistoryOpen(false);

      if (
        current &&
        current.tab === tab &&
        current.symbol === targetSymbol &&
        (tab !== 'admin' || (current.adminSubTab || 'global') === targetAdminSubTab) &&
        (tab !== 'growth' || (current.growthSubTab || 'agencies') === targetGrowthSubTab) &&
        (!nextGenericSubTab || current.subTab === nextGenericSubTab)
      ) {
        setActiveTab(tab);
        if (nextSymbol) {
          if (tab === 'stock_detail') setSelectedStockSymbol(nextSymbol);
          else setSelectedSymbol(nextSymbol);
        }
        if (tab === 'admin' && targetAdminSubTab) setAdminSubTab(targetAdminSubTab);
        if (tab === 'growth' && targetGrowthSubTab) setGrowthSubTab(targetGrowthSubTab);
        if (nextGenericSubTab) {
          if (
            tab === 'features' &&
            VALID_FEATURE_SUBTABS.has(nextGenericSubTab as FeatureSwitchboardSubTab)
          ) {
            setFeatureSwitchboardSubTab(nextGenericSubTab as FeatureSwitchboardSubTab);
          }
          if (
            tab === 'pocketbook' &&
            VALID_POCKETBOOK_SUBTABS.has(nextGenericSubTab as PocketbookSubTab)
          ) {
            setPocketbookSubTab(nextGenericSubTab as PocketbookSubTab);
          }
          if (
            tab === 'smart_wallet_intel' &&
            VALID_SMART_WALLET_SUBTABS.has(nextGenericSubTab as SmartWalletModuleId)
          ) {
            setSmartWalletSubTab(nextGenericSubTab as SmartWalletModuleId);
          }
          if (tab === 'alpha_predictor') {
            setSelectedAlphaTokenId(nextGenericSubTab);
          }
          if (
            tab === 'paper' &&
            (nextGenericSubTab === 'journal' || nextGenericSubTab === 'portfolio_sync')
          ) {
            setPaperSubTab(nextGenericSubTab);
          }
          if (tab === 'help') setPortalSubTab(nextGenericSubTab as PortalTab);
          if (tab === 'reports') setReportsSubTab(nextGenericSubTab as ReportsSubTab);
          if (tab === 'support')
            setSupportDeskView(nextGenericSubTab as 'diagnostics' | 'tickets' | 'team');
          if (tab === 'bos') setBosSubTab(nextGenericSubTab as BosSubTab);
          if (tab === 'hrm') setHrmSubTab(nextGenericSubTab as HrmSubTab);
          if (tab === 'letters') setLettersSubTab(nextGenericSubTab as LettersSubTab);
          if (tab === 'chat') setChatChannelSlug(nextGenericSubTab);
          if (tab === 'questionnaires')
            setQuestionnaireSubTab(nextGenericSubTab as QuestionnaireSubTab);
        }
        setMobileMenuOpen(false);
        scrollPanelToTop();
        return;
      }

      if (cursor < baseSessionOffsetRef.current) {
        baseSessionOffsetRef.current = cursor;
      }

      const nextEntry: PanelHistoryEntry = {
        tab,
        symbol: targetSymbol,
        ...(tab === 'admin' ? { adminSubTab: targetAdminSubTab } : {}),
        ...(tab === 'growth' ? { growthSubTab: targetGrowthSubTab } : {}),
        ...(nextGenericSubTab ? { subTab: nextGenericSubTab } : {}),
      };
      const truncated = history.slice(0, cursor + 1);
      const rawUpdated = [...truncated, nextEntry];
      const trimCount = Math.max(0, rawUpdated.length - 50);
      const updated = rawUpdated.slice(-50);
      if (trimCount > 0) {
        baseSessionOffsetRef.current = Math.max(0, baseSessionOffsetRef.current - trimCount);
      }
      const nextCursor = updated.length - 1;

      syncBrowserHistoryUrl(nextEntry, nextCursor, 'push');
      navStateRef.current = {
        history: updated,
        cursor: nextCursor,
        activeTab: tab,
        selectedSymbol: tab === 'stock_detail' ? curSymbol : targetSymbol,
        selectedStockSymbol: tab === 'stock_detail' ? targetSymbol : curStockSymbol,
        adminSubTab: targetAdminSubTab || curAdminSubTab,
        growthSubTab: targetGrowthSubTab || curGrowthSubTab,
      };
      setNavHistory(updated);
      applyNavEntryToState(nextEntry, nextCursor, updated);
    },
    [applyNavEntryToState, scrollPanelToTop, syncBrowserHistoryUrl]
  );

  const handleGoBack = useCallback(() => {
    const { history, cursor, activeTab: curTab } = navStateRef.current;
    setPanelHistoryOpen(false);
    if (cursor > 0) {
      const nextCursor = cursor - 1;
      const target = history[nextCursor];
      if (cursor > baseSessionOffsetRef.current) {
        window.history.go(-1);
        return;
      }
      baseSessionOffsetRef.current = nextCursor;
      syncBrowserHistoryUrl(target, nextCursor, 'replace');
      applyNavEntryToState(target, nextCursor, history);
      return;
    }
    if (curTab !== 'overview') {
      navigateTo('overview');
    }
  }, [applyNavEntryToState, navigateTo, syncBrowserHistoryUrl]);

  const handleGoForward = useCallback(() => {
    const { history, cursor } = navStateRef.current;
    setPanelHistoryOpen(false);
    if (cursor < history.length - 1) {
      const nextCursor = cursor + 1;
      const target = history[nextCursor];
      if (nextCursor > baseSessionOffsetRef.current) {
        window.history.go(1);
        return;
      }
      syncBrowserHistoryUrl(target, nextCursor, 'replace');
      applyNavEntryToState(target, nextCursor, history);
    }
  }, [applyNavEntryToState, syncBrowserHistoryUrl]);

  const handleJumpHistory = useCallback(
    (index: number) => {
      const { history, cursor } = navStateRef.current;
      const target = history[index];
      setPanelHistoryOpen(false);
      if (!target || index === cursor) return;
      if (cursor >= baseSessionOffsetRef.current && index >= baseSessionOffsetRef.current) {
        window.history.go(index - cursor);
        return;
      }
      baseSessionOffsetRef.current = Math.min(baseSessionOffsetRef.current, index);
      syncBrowserHistoryUrl(target, index, 'replace');
      applyNavEntryToState(target, index, history);
    },
    [applyNavEntryToState, syncBrowserHistoryUrl]
  );

  // Sync Browser Back / Forward buttons, swipe gestures, and manual hash links
  useEffect(() => {
    const onPopState = (ev: PopStateEvent) => {
      const st = ev.state as {
        qubrixNav?: boolean;
        sessionId?: string;
        cursor?: number;
        entry?: PanelHistoryEntry;
      } | null;

      if (st?.qubrixNav && st.sessionId === navSessionIdRef.current && st.entry) {
        const { history } = navStateRef.current;
        const safeCursor = Math.max(
          0,
          Math.min(history.length - 1, Number(st.cursor) || 0)
        );
        applyNavEntryToState(st.entry, safeCursor, history);
        return;
      }

      const parsed = parsePanelHash(window.location.hash);
      if (parsed) {
        const { history, cursor } = navStateRef.current;
        const nextEntry: PanelHistoryEntry = {
          tab: parsed.tab,
          symbol: parsed.symbol || navStateRef.current.selectedSymbol,
          adminSubTab: parsed.adminSubTab,
          growthSubTab: parsed.growthSubTab,
          subTab: parsed.subTab,
        };
        const updated = [...history.slice(0, cursor + 1), nextEntry].slice(-50);
        const nextCursor = updated.length - 1;
        baseSessionOffsetRef.current = nextCursor;
        setNavHistory(updated);
        syncBrowserHistoryUrl(nextEntry, nextCursor, 'replace');
        applyNavEntryToState(nextEntry, nextCursor, updated);
      } else if (navStateRef.current.cursor > 0) {
        const target = navStateRef.current.history[0] || {
          tab: 'overview' as ActiveTab,
          symbol: 'BTC',
          adminSubTab: 'global' as AdminSubTab,
        };
        baseSessionOffsetRef.current = 0;
        syncBrowserHistoryUrl(target, 0, 'replace');
        applyNavEntryToState(target, 0, navStateRef.current.history);
      }
    };

    const onMouseUp = (ev: MouseEvent) => {
      if (ev.button === 3) {
        ev.preventDefault();
        handleGoBack();
      } else if (ev.button === 4) {
        ev.preventDefault();
        handleGoForward();
      }
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [applyNavEntryToState, handleGoBack, handleGoForward, syncBrowserHistoryUrl]);

  useEffect(() => {
    if (!panelHistoryOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPanelHistoryOpen(false);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (panelHistoryRef.current && !panelHistoryRef.current.contains(e.target as Node)) {
        setPanelHistoryOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [panelHistoryOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        handleGoBack();
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        handleGoForward();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleGoBack, handleGoForward]);

  const [cachedMarketInit] = useState<{
    overview: GlobalMarketOverview | null;
    summaries: CoinSummaryQuant[];
    savedAt: number;
  } | null>(() => {
    try {
      const raw = localStorage.getItem('qubrix_market_cache_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        overview?: GlobalMarketOverview | null;
        summaries?: CoinSummaryQuant[];
        savedAt?: number;
      };
      if (
        !parsed ||
        !Array.isArray(parsed.summaries) ||
        parsed.summaries.length === 0 ||
        typeof parsed.savedAt !== 'number' ||
        Date.now() - parsed.savedAt > 30 * 60_000
      ) {
        return null;
      }
      return {
        overview: parsed.overview ?? null,
        summaries: parsed.summaries,
        savedAt: parsed.savedAt,
      };
    } catch {
      return null;
    }
  });

  const [overview, setOverview] = useState<GlobalMarketOverview | null>(
    () => cachedMarketInit?.overview ?? null
  );
  const [summaries, setSummaries] = useState<CoinSummaryQuant[]>(
    () => cachedMarketInit?.summaries ?? []
  );
  const [alphaOverview, setAlphaOverview] = useState<AlphaMarketOverview | null>(null);
  const [alphaLoading, setAlphaLoading] = useState(false);
  const [selectedAlphaTokenId, setSelectedAlphaTokenId] = useState<string | null>(() =>
    initialEntry.tab === 'alpha_predictor' && initialEntry.subTab ? initialEntry.subTab : null
  );
  const [stockOverview, setStockOverview] = useState<StockMarketOverview | null>(null);
  const [stockSummaries, setStockSummaries] = useState<StockAssetSummary[]>([]);
  const [stockLoading, setStockLoading] = useState(false);
  const [loading, setLoading] = useState(() => !(cachedMarketInit?.summaries?.length));
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wsLive, setWsLive] = useState(false);
  const [liveTicks, setLiveTicks] = useState<Record<string, LivePriceTick>>({});
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('qubrix_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('qubrix_sidebar_collapsed', String(sidebarCollapsed));
    } catch {
      // ignore storage errors
    }
  }, [sidebarCollapsed]);

  // Continuous Auto-Check & Live Clock Engine (tick countdowns isolated to leaf components)
  const [autoCheckEnabled, setAutoCheckEnabled] = useState(true);
  const [autoCheckIntervalSec, setAutoCheckIntervalSec] = useState(45);
  const [lastScanAt, setLastScanAt] = useState(() => Date.now());
  const [lastAlphaScanAt, setLastAlphaScanAt] = useState(() => Date.now());
  const userChangedIntervalRef = useRef(false);
  const [dismissedBannerKey, setDismissedBannerKey] = useState<string | null>(null);

  // Global AI Token Cost-Saver Toggle (Default OFF = 0 AI tokens spent)
  const [aiEnabled, setAiEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('qubrix_ai_enabled') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('qubrix_ai_enabled', String(aiEnabled));
    } catch {
      // ignore storage errors
    }
  }, [aiEnabled]);

  // Global Longs-Only Signal Filter Toggle (Turn OFF all Short / Bearish signals website-wide)
  const [longOnlyMode, setLongOnlyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('qubrix_long_only_mode') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('qubrix_long_only_mode', String(longOnlyMode));
    } catch {
      // ignore storage errors
    }
  }, [longOnlyMode]);

  const handleToggleLongOnlyMode = useCallback((nextValue?: boolean) => {
    setLongOnlyMode((prev) => (typeof nextValue === 'boolean' ? nextValue : !prev));
  }, []);

  // Audio Notifications for Price Alerts (browser-native Web Audio chime)
  const [audioAlertsEnabled, setAudioAlertsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('qubrix_audio_alerts_enabled') === 'true';
    } catch {
      return false;
    }
  });
  const audioAlertsEnabledRef = useRef(audioAlertsEnabled);
  audioAlertsEnabledRef.current = audioAlertsEnabled;

  useEffect(() => {
    try {
      localStorage.setItem('qubrix_audio_alerts_enabled', String(audioAlertsEnabled));
    } catch {
      // ignore storage errors
    }
  }, [audioAlertsEnabled]);

  useEffect(() => {
    if (!audioAlertsEnabled) return;
    const handleUnlock = () => unlockAlertAudio();
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, [audioAlertsEnabled]);

  const handleToggleAudioAlerts = useCallback((nextValue?: boolean) => {
    setAudioAlertsEnabled((prev) => {
      const next = typeof nextValue === 'boolean' ? nextValue : !prev;
      if (next) unlockAlertAudio();
      return next;
    });
  }, []);

  const shortSignalsPermitted = hasFeature('short_signals_access');
  const liveWsPermitted = hasFeature('live_ws_streaming');
  const cryptoSuiteEnabled = session ? hasFeature('crypto_market_suite') : true;
  const stockSuiteEnabled = session ? hasFeature('stock_market_suite') : true;
  const alphaSuiteEnabled = session ? hasFeature('alpha_zone_suite') : true;
  const effectiveLongOnlyMode = longOnlyMode || !shortSignalsPermitted;

  const getBlockedFeatureKeyForTab = useCallback(
    (tab: ActiveTab, itemFeatureKey?: FeatureKey): FeatureKey | null => {
      if (CRYPTO_FEATURE_TABS.has(tab) && !cryptoSuiteEnabled) {
        return 'crypto_market_suite';
      }
      if (ALPHA_FEATURE_TABS.has(tab) && !alphaSuiteEnabled) {
        return 'alpha_zone_suite';
      }
      if (STOCK_FEATURE_TABS.has(tab) && !stockSuiteEnabled) {
        return 'stock_market_suite';
      }
      if (itemFeatureKey && !hasFeature(itemFeatureKey)) {
        return itemFeatureKey;
      }
      return null;
    },
    [cryptoSuiteEnabled, alphaSuiteEnabled, stockSuiteEnabled, hasFeature]
  );

  useEffect(() => {
    const defaultSec = session?.platformSettings?.defaultScanIntervalSec;
    if (!userChangedIntervalRef.current && typeof defaultSec === 'number' && defaultSec >= 15) {
      setAutoCheckIntervalSec(defaultSec);
    }
  }, [session?.platformSettings?.defaultScanIntervalSec]);

  // Watchlist, Alerts & Top-Bar Dropdown State
  const [defaultWatchlistId, setDefaultWatchlistId] = useState<number | null>(null);
  const [watchlistSymbols, setWatchlistSymbols] = useState<Set<string>>(new Set());
  const [userAlerts, setUserAlerts] = useState<AlertRule[]>([]);
  const [userNotifications, setUserNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [alertsDropdownOpen, setAlertsDropdownOpen] = useState(false);
  const alertsDropdownRef = useRef<HTMLDivElement | null>(null);
  const soundedAlertIdsRef = useRef<Set<number>>(new Set());
  const seenNotificationIdsRef = useRef<Set<number>>(new Set());
  const notificationsHydratedRef = useRef(false);
  const [liveAlertToast, setLiveAlertToast] = useState<{
    id: number;
    symbol: string;
    assetClass?: 'crypto' | 'stock';
    message: string;
    direction: 'bullish' | 'bearish';
  } | null>(null);

  const [alertModalState, setAlertModalState] = useState<{
    open: boolean;
    symbol: string;
    assetClass: 'crypto' | 'stock';
    tab: 'configure' | 'manage';
  }>({ open: false, symbol: 'BTC', assetClass: 'crypto', tab: 'configure' });

  const loadMarketData = useCallback(
    async (force = false, silent = false) => {
      if (session && !hasFeature('crypto_market_suite')) {
        setOverview(null);
        setSummaries([]);
        setWsLive(false);
        setError(null);
        setLoading(false);
        try {
          localStorage.removeItem('qubrix_market_cache_v1');
        } catch {
          // ignore
        }
        return;
      }
      const hasWarmRows = summaries.length > 0;
      if (!silent && !hasWarmRows) setLoading(true);
      if (!silent) setError(null);
      try {
        let lastError: Error | null = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          const token = await getToken(attempt > 0);
          try {
            const res = await siteFetch(`/api/market/overview${force ? '?refresh=1' : ''}`, {
              headers: token ? { Authorization: `Bearer ${token}` } : {},
            });
            if (res.status === 403) {
              setOverview(null);
              setSummaries([]);
              setWsLive(false);
              setError(null);
              try {
                localStorage.removeItem('qubrix_market_cache_v1');
              } catch {
                // ignore
              }
              return;
            }
            if (res.ok) {
              const json = await res.json();
              const nextSummaries = Array.isArray(json.summaries)
                ? (json.summaries as CoinSummaryQuant[])
                : [];
              setOverview(json.overview ?? null);
              if (nextSummaries.length > 0 || summaries.length === 0) {
                setSummaries(nextSummaries);
              }
              setWsLive(Boolean(json.wsLive));
              setLastScanAt(Date.now());
              setError(null);
              try {
                if (nextSummaries.length > 0) {
                  localStorage.setItem(
                    'qubrix_market_cache_v1',
                    JSON.stringify({
                      savedAt: Date.now(),
                      overview: json.overview ?? null,
                      summaries: nextSummaries.slice(0, 140),
                    })
                  );
                }
              } catch {
                // ignore storage quota errors
              }
              return;
            }
            lastError = new Error(`Market feed error (${res.status})`);
            if (res.status !== 401 && res.status < 500) {
              throw lastError;
            }
          } catch (err) {
            lastError = err instanceof Error ? err : new Error('Unable to connect to market backend');
          }
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, attempt === 0 ? 500 : 1200));
          }
        }
        throw lastError || new Error('Unable to connect to market backend');
      } catch (err) {
        if (!silent && summaries.length === 0) {
          setError(err instanceof Error ? err.message : 'Unable to connect to market backend');
        }
      } finally {
        setLoading(false);
      }
    },
    [getToken, session, hasFeature, summaries.length]
  );

  const loadAlphaMarketData = useCallback(
    async (force = false, silent = false) => {
      if (session && !hasFeature('crypto_market_suite')) {
        setAlphaOverview(null);
        setAlphaLoading(false);
        return;
      }
      if (!silent) setAlphaLoading(true);
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          const token = (await getToken(attempt > 0)) || (await getToken(true));
          if (!token) {
            if (attempt < 2) {
              await new Promise((r) => setTimeout(r, 700));
              continue;
            }
            return;
          }
          const res = await siteFetch(`/api/market/alpha${force ? '?refresh=1' : ''}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.status === 403) {
            setAlphaOverview(null);
            return;
          }
          if (res.ok) {
            const json = (await res.json()) as AlphaMarketOverview & { alpha?: AlphaMarketOverview };
            const resolved = json?.alpha ?? json;
            if (resolved && Array.isArray(resolved.tokens)) {
              setAlphaOverview(resolved);
              setLastAlphaScanAt(Date.now());
              return;
            }
          }
          if (attempt < 2 && (res.status === 401 || res.status >= 500)) {
            await new Promise((r) => setTimeout(r, attempt === 0 ? 700 : 1500));
            continue;
          }
          return;
        }
      } catch {
        // non-fatal Alpha background load error
      } finally {
        if (!silent) setAlphaLoading(false);
      }
    },
    [getToken, session, hasFeature]
  );

  const loadStockMarketData = useCallback(
    async (force = false, silent = false) => {
      if (session && !hasFeature('stock_market_suite')) {
        setStockOverview(null);
        setStockSummaries([]);
        setStockLoading(false);
        return;
      }
      if (!silent) setStockLoading(true);
      try {
        const token = await getToken();
        const res = await siteFetch(`/api/stocks/overview${force ? '?refresh=1' : ''}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          const json = await res.json();
          setStockOverview(json.overview ?? null);
          setStockSummaries(Array.isArray(json.summaries) ? json.summaries : []);
        } else if (res.status === 403) {
          setStockOverview(null);
          setStockSummaries([]);
        }
      } catch {
        // ignore transient background stock feed error
      } finally {
        if (!silent) setStockLoading(false);
      }
    },
    [getToken, session, hasFeature]
  );

  const loadUserWatchlistState = useCallback(async () => {
    if (!user) {
      setWatchlistSymbols(new Set());
      setDefaultWatchlistId(null);
      setUserAlerts([]);
      setUserNotifications([]);
      setUnreadCount(0);
      soundedAlertIdsRef.current.clear();
      seenNotificationIdsRef.current.clear();
      notificationsHydratedRef.current = false;
      return;
    }
    try {
      const token = await getToken();
      if (!token) return;
      const headers = { Authorization: `Bearer ${token}` };
      const [wlRes, alRes] = await Promise.all([
        siteFetch('/api/watchlists', { headers }),
        siteFetch('/api/alerts', { headers }),
      ]);
      if (wlRes.ok) {
        const lists = (await wlRes.json()) as Array<{
          id: number;
          items: Array<{ symbol: string }>;
        }>;
        if (lists.length > 0) {
          setDefaultWatchlistId(lists[0].id);
          const syms = new Set<string>();
          for (const l of lists) {
            for (const it of l.items) syms.add(it.symbol);
          }
          setWatchlistSymbols(syms);
        }
      }
      if (alRes.ok) {
        const alJson = await alRes.json();
        const alertsList = Array.isArray(alJson.alerts) ? (alJson.alerts as AlertRule[]) : [];
        const notifList = Array.isArray(alJson.notifications)
          ? (alJson.notifications as NotificationItem[])
          : [];

        if (!notificationsHydratedRef.current) {
          for (const n of notifList) {
            seenNotificationIdsRef.current.add(n.id);
          }
          notificationsHydratedRef.current = true;
        } else {
          for (const n of notifList) {
            if (seenNotificationIdsRef.current.has(n.id)) continue;
            seenNotificationIdsRef.current.add(n.id);
            if (n.isRead) continue;

            const alreadySounded = n.alertId != null && soundedAlertIdsRef.current.has(n.alertId);
            if (n.alertId != null) {
              soundedAlertIdsRef.current.add(n.alertId);
            }
            if (!alreadySounded) {
              const dir: 'bullish' | 'bearish' = n.severity === 'bearish' ? 'bearish' : 'bullish';
              if (audioAlertsEnabledRef.current) {
                playPriceAlertSound(dir);
              }
              if (pushAlertsEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                try {
                  new Notification(n.title, { body: n.message });
                } catch {
                  // ignore notification errors in sandboxed iframes
                }
              }
              const matchingAlert = alertsList.find((a) => a.id === n.alertId);
              const inferredClass: 'crypto' | 'stock' =
                matchingAlert?.assetClass === 'stock' ? 'stock' : 'crypto';
              setLiveAlertToast({
                id: n.id,
                symbol: n.symbol,
                assetClass: inferredClass,
                message: n.message,
                direction: dir,
              });
            }
          }
        }

        setUserAlerts(alertsList);
        setUserNotifications(notifList);
        setUnreadCount(notifList.filter((n) => !n.isRead).length);
      }

      const [paperRes, chRes] = await Promise.all([
        siteFetch('/api/paper-trades', { headers }),
        siteFetch('/api/account/channels', { headers }),
      ]);
      if (paperRes.ok) {
        const pJson = await paperRes.json();
        if (Array.isArray(pJson.trades)) setPaperTrades(pJson.trades);
      }
      if (chRes.ok) {
        const cJson = await chRes.json();
        if (typeof cJson.maxPortfolioHeatPct === 'number') {
          setMaxPortfolioHeatPct(cJson.maxPortfolioHeatPct);
        }
        setPushAlertsEnabled(Boolean(cJson.pushAlertsEnabled));
      }
    } catch {
      // ignore non-critical sync error
    }
  }, [user, getToken, pushAlertsEnabled]);

  const loadSupportDiagnostics = useCallback(async () => {
    if (!isSupportRole && !isAdmin) return;
    setSupportRefreshing(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/support/members', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.members)) {
          setSupportMembers(json.members);
          setSupportSelectedUserId((prev) =>
            prev === '' && json.members.length > 0 ? json.members[0].id : prev
          );
        }
        if (Array.isArray(json.upgradeRequests)) setSupportUpgradeRequests(json.upgradeRequests);
        if (Array.isArray(json.supportNotes)) setSupportNotes(json.supportNotes);
        if (Array.isArray(json.recentPayments)) setSupportPayments(json.recentPayments);
      }
    } catch {
      // ignore diagnostics load error
    } finally {
      setSupportRefreshing(false);
    }
  }, [isSupportRole, isAdmin, getToken]);

  const handleCreateSupportNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportSelectedUserId || !supportNoteText.trim()) return;
    setSupportSavingNote(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/support/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          targetUserId: Number(supportSelectedUserId),
          category: supportNoteCategory,
          note: supportNoteText.trim(),
        }),
      });
      if (res.ok) {
        const created = (await res.json()) as SupportNoteRecord;
        setSupportNotes((prev) => [created, ...prev]);
        setSupportNoteText('');
      }
    } finally {
      setSupportSavingNote(false);
    }
  };

  const handleToggleSupportNoteStatus = async (note: SupportNoteRecord) => {
    const nextStatus = note.status === 'open' ? 'resolved' : 'open';
    const token = await getToken();
    if (!token) return;
    const res = await siteFetch(`/api/support/notes/${note.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      const updated = (await res.json()) as SupportNoteRecord;
      setSupportNotes((prev) => prev.map((n) => (n.id === note.id ? updated : n)));
    }
  };

  // Load read-only support diagnostics when viewing the Support Desk tab
  useEffect(() => {
    if (activeTab !== 'support' || (!isSupportRole && !isAdmin)) return;
    loadSupportDiagnostics();
  }, [activeTab, isSupportRole, isAdmin, loadSupportDiagnostics]);

  useEffect(() => {
    if (!isPersonalUnlocked) return;
    loadMarketData(false, Boolean(cachedMarketInit?.summaries?.length));
    loadAlphaMarketData(false, true);
    if (STOCK_FEATURE_TABS.has(initialEntry.tab)) {
      loadStockMarketData(false, true);
      return;
    }
    const deferredStockTimer = setTimeout(() => {
      loadStockMarketData(false, true);
    }, 1500);
    return () => clearTimeout(deferredStockTimer);
  }, [isPersonalUnlocked, initialEntry.tab, cachedMarketInit, loadMarketData, loadAlphaMarketData, loadStockMarketData]);

  useEffect(() => {
    if (
      stockSuiteEnabled &&
      (activeTab === 'stocks_explorer' ||
        activeTab === 'stock_detail' ||
        activeTab === 'stock_accuracy' ||
        activeTab === 'paper' ||
        activeTab === 'watchlists') &&
      stockSummaries.length === 0
    ) {
      loadStockMarketData(false, false);
    }
  }, [activeTab, stockSummaries.length, stockSuiteEnabled, loadStockMarketData]);

  useEffect(() => {
    loadUserWatchlistState();
  }, [loadUserWatchlistState]);

  // Real-time browser price-threshold detection across live WebSocket ticks & market summaries
  useEffect(() => {
    if (!user || userAlerts.length === 0) return;

    const priceMap = new Map<string, number>();
    for (const s of stockSummaries) {
      if (Number.isFinite(s.currentPrice) && s.currentPrice > 0) {
        priceMap.set(`stock:${s.symbol}`, s.currentPrice);
      }
    }
    for (const s of summaries) {
      if (Number.isFinite(s.asset.currentPrice) && s.asset.currentPrice > 0) {
        priceMap.set(`crypto:${s.asset.symbol}`, s.asset.currentPrice);
        priceMap.set(s.asset.symbol, s.asset.currentPrice);
      }
    }
    for (const [sym, tick] of Object.entries(liveTicks)) {
      if (tick && Number.isFinite(tick.price) && tick.price > 0) {
        priceMap.set(`crypto:${sym}`, tick.price);
        priceMap.set(sym, tick.price);
      }
    }

    let crossedAny = false;
    for (const al of userAlerts) {
      if (!al.isActive || soundedAlertIdsRef.current.has(al.id)) continue;
      const clsKey = `${al.assetClass || 'crypto'}:${al.symbol}`;
      const livePrice = priceMap.get(clsKey) ?? priceMap.get(al.symbol);
      if (livePrice == null) continue;

      const crossedAbove = al.conditionType === 'price_above' && livePrice >= al.threshold;
      const crossedBelow = al.conditionType === 'price_below' && livePrice <= al.threshold;
      if (!crossedAbove && !crossedBelow) continue;

      soundedAlertIdsRef.current.add(al.id);
      crossedAny = true;

      const direction: 'bullish' | 'bearish' = crossedAbove ? 'bullish' : 'bearish';
      if (audioAlertsEnabled) {
        playPriceAlertSound(direction);
      }
      setLiveAlertToast({
        id: al.id,
        symbol: al.symbol,
        assetClass: al.assetClass === 'stock' ? 'stock' : 'crypto',
        message: crossedAbove
          ? `${al.symbol} crossed above ${formatPrice(al.threshold)} (Live: ${formatPrice(livePrice)})`
          : `${al.symbol} dropped below ${formatPrice(al.threshold)} (Live: ${formatPrice(livePrice)})`,
        direction,
      });
    }

    if (crossedAny) {
      const syncTimer = setTimeout(() => {
        loadUserWatchlistState();
      }, 1500);
      return () => clearTimeout(syncTimer);
    }
  }, [user, userAlerts, summaries, stockSummaries, liveTicks, audioAlertsEnabled, loadUserWatchlistState]);

  useEffect(() => {
    if (!liveAlertToast) return;
    const t = setTimeout(() => setLiveAlertToast(null), 9000);
    return () => clearTimeout(t);
  }, [liveAlertToast]);

  // Refs for latest callbacks inside auto-check polling timer (pauses cleanly when tab hidden)
  const loadMarketDataRef = useRef(loadMarketData);
  const loadAlphaMarketDataRef = useRef(loadAlphaMarketData);
  const loadUserWatchlistRef = useRef(loadUserWatchlistState);

  useEffect(() => {
    loadMarketDataRef.current = loadMarketData;
    loadAlphaMarketDataRef.current = loadAlphaMarketData;
    loadUserWatchlistRef.current = loadUserWatchlistState;
  }, [loadMarketData, loadAlphaMarketData, loadUserWatchlistState]);

  useEffect(() => {
    if (!autoCheckEnabled) return;
    const ms = Math.max(15, autoCheckIntervalSec) * 1000;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      loadMarketDataRef.current(false, true);
      loadAlphaMarketDataRef.current(false, true);
      loadUserWatchlistRef.current();
    }, ms);
    return () => clearInterval(timer);
  }, [autoCheckEnabled, autoCheckIntervalSec]);

  // Close Top-Bar Alerts Dropdown on Escape or click outside
  useEffect(() => {
    if (!alertsDropdownOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAlertsDropdownOpen(false);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (
        alertsDropdownRef.current &&
        !alertsDropdownRef.current.contains(e.target as Node)
      ) {
        setAlertsDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [alertsDropdownOpen]);

  // Real-time WebSocket tick listener with automatic reconnect (gated by live_ws_streaming & crypto_market_suite)
  useEffect(() => {
    if (!liveWsPermitted || !cryptoSuiteEnabled) {
      setWsLive(false);
      return;
    }
    let unmounted = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const pendingTicks = new Map<string, LivePriceTick>();
    let latestLiveState: boolean | null = null;

    const flushTicks = () => {
      flushTimer = null;
      if (unmounted) return;
      if (typeof document !== 'undefined' && document.hidden) {
        pendingTicks.clear();
        return;
      }
      if (latestLiveState !== null) {
        const nextLive = latestLiveState;
        latestLiveState = null;
        setWsLive((prev) => (prev === nextLive ? prev : nextLive));
      }
      if (pendingTicks.size === 0) return;
      const batch = Array.from(pendingTicks.values());
      const tickMap = new Map(pendingTicks);
      pendingTicks.clear();

      setLiveTicks((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const t of batch) {
          const existing = prev[t.symbol];
          if (!existing || existing.price !== t.price || existing.change24hPct !== t.change24hPct) {
            next[t.symbol] = t;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      setSummaries((prev) => {
        let changed = false;
        const mapped = prev.map((item) => {
          const t = tickMap.get(item.asset.symbol);
          if (!t) return item;
          const roundedChange = Number(t.change24hPct.toFixed(2));
          if (item.asset.currentPrice === t.price && item.asset.change24hPct === roundedChange) {
            return item;
          }
          changed = true;
          return {
            ...item,
            asset: {
              ...item.asset,
              currentPrice: t.price,
              change24hPct: roundedChange,
              lastUpdated: t.updatedAt,
            },
          };
        });
        return changed ? mapped : prev;
      });
    };

    const scheduleFlush = () => {
      if (flushTimer !== null) return;
      flushTimer = setTimeout(flushTicks, 450);
    };

    const connect = () => {
      if (unmounted) return;
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${window.location.host}/ws/market`, ['qubrix-market']);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as {
            type: string;
            live?: boolean;
            data?: LivePriceTick[];
          };
          if (typeof msg.live === 'boolean') {
            latestLiveState = msg.live;
            scheduleFlush();
          }
          if (msg.type === 'ticks' && Array.isArray(msg.data) && msg.data.length > 0) {
            for (const t of msg.data) {
              pendingTicks.set(t.symbol, t);
            }
            scheduleFlush();
          }
        } catch {
          // ignore malformed tick frame
        }
      };
      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          // ignore close errors
        }
      };
      ws.onclose = () => {
        setWsLive(false);
        if (!unmounted) {
          reconnectTimer = setTimeout(connect, 3500);
        }
      };
    };

    connect();
    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (flushTimer) clearTimeout(flushTimer);
      ws?.close();
    };
  }, [liveWsPermitted, cryptoSuiteEnabled]);

  const handleSelectCoin = useCallback(
    (symbol: string) => {
      navigateTo('coin', symbol);
    },
    [navigateTo]
  );

  const handleSelectStock = useCallback(
    (symbol: string) => {
      navigateTo('stock_detail', symbol);
    },
    [navigateTo]
  );

  const handleToggleWatchlist = async (
    symbol: string,
    pair: string,
    exchange: string,
    assetClass: 'crypto' | 'stock' = 'crypto'
  ) => {
    if (!user) {
      await signIn();
      return;
    }
    const token = await getToken();
    if (!token || !defaultWatchlistId) return;
    const isStarred = watchlistSymbols.has(symbol);
    if (isStarred) {
      await siteFetch(`/api/watchlists/${defaultWatchlistId}/items/${symbol}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
    } else {
      await siteFetch(`/api/watchlists/${defaultWatchlistId}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ symbol, pair, exchange, assetClass }),
      });
    }
    await loadUserWatchlistState();
  };

  const handleOpenAlertModal = useCallback(
    (
      symbol?: string,
      tab: 'configure' | 'manage' = 'configure',
      assetClass: 'crypto' | 'stock' = 'crypto'
    ) => {
      setAlertsDropdownOpen(false);
      setAlertModalState({
        open: true,
        symbol: symbol || (assetClass === 'stock' ? selectedStockSymbol : selectedSymbol) || 'BTC',
        assetClass,
        tab,
      });
    },
    [selectedSymbol, selectedStockSymbol]
  );

  const handleCreateAlert = useCallback(
    async (payload: {
      symbol: string;
      assetClass?: 'crypto' | 'stock';
      conditionType: string;
      threshold: number;
      timeframe: string;
      notifyEmail?: boolean;
    }): Promise<boolean> => {
      const token = await getToken();
      if (!token) return false;
      const res = await siteFetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        await loadUserWatchlistState();
        setTimeout(() => {
          loadUserWatchlistState();
        }, 1200);
        return true;
      }
      return false;
    },
    [getToken, loadUserWatchlistState]
  );

  const handleDeleteAlert = useCallback(
    async (id: number) => {
      const token = await getToken();
      if (!token) return;
      await siteFetch(`/api/alerts/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      await loadUserWatchlistState();
    },
    [getToken, loadUserWatchlistState]
  );

  const handleMarkAllNotificationsRead = useCallback(async () => {
    const token = await getToken();
    if (!token) return;
    await siteFetch('/api/notifications/read-all', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    await loadUserWatchlistState();
  }, [getToken, loadUserWatchlistState]);

  const handleManualCheckNow = useCallback(() => {
    setLastScanAt(Date.now());
    setIsManualRefreshing(true);
    const keepVisible = summaries.length > 0;
    Promise.allSettled([
      loadMarketData(true, keepVisible),
      loadAlphaMarketData(true, true),
      loadStockMarketData(true, true),
      loadUserWatchlistState(),
    ]).finally(() => {
      setIsManualRefreshing(false);
    });
  }, [summaries.length, loadMarketData, loadAlphaMarketData, loadStockMarketData, loadUserWatchlistState]);

  const availableSymbols = useMemo(
    () => summaries.map((s) => s.asset.symbol),
    [summaries]
  );
  const availableSymbolsSet = useMemo(() => new Set(availableSymbols), [availableSymbols]);

  const availableStockSymbols = useMemo(
    () => stockSummaries.map((s) => s.symbol),
    [stockSummaries]
  );

  const benchmarkTickers = useMemo(() => {
    const targets = ['BTC', 'ETH', 'SOL'];
    const map = new Map(summaries.map((s) => [s.asset.symbol, s]));
    return targets.map((t) => map.get(t)).filter((v): v is CoinSummaryQuant => Boolean(v));
  }, [summaries]);

  const bullBearCounts = useMemo(
    () => classifyBullBearCandidates(summaries),
    [summaries]
  );

  const alphaLongCounts = useMemo(
    () =>
      classifyAlphaLongCandidates(alphaOverview?.tokens ?? [], {
        researchMode: 'strict',
        includeGuarded: false,
        minScore: 68,
        maxCandidates: 10,
      }),
    [alphaOverview?.tokens]
  );

  const activeAlertSymbols = useMemo(() => {
    const set = new Set<string>();
    for (const al of userAlerts) {
      if (al.isActive) set.add(al.symbol);
    }
    return set;
  }, [userAlerts]);

  const activeAlertsCount = useMemo(
    () => userAlerts.filter((al) => al.isActive).length,
    [userAlerts]
  );

  const activeNavLabel =
    activeTab === 'predictions'
      ? 'Coin Details & Predictions'
      : ALL_NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Overview';

  const orderedNavItems = useMemo(() => {
    const seen = new Set<ActiveTab>();
    return NAV_GROUPS.filter(
      (g) =>
        (!g.adminOnly || isAdmin) &&
        (!g.supportOnly || isSupportRole || isAdmin) &&
        (!g.staffOnly || isAdmin || isSupportRole || isAppTester)
    ).flatMap((g) =>
      g.items
        .filter((item) => {
          if (getBlockedFeatureKeyForTab(item.id, item.featureKey) !== null) return false;
          if (seen.has(item.id)) return false;
          seen.add(item.id);
          return true;
        })
        .map((item) => ({
          id: item.id,
          label:
            item.id === 'bullbear' && effectiveLongOnlyMode ? 'Long Radar' : item.label,
        }))
    );
  }, [isAdmin, isSupportRole, isAppTester, effectiveLongOnlyMode, getBlockedFeatureKeyForTab]);

  const openPaperTrades = useMemo(
    () => paperTrades.filter((t) => t.status === 'open'),
    [paperTrades]
  );

  const {
    touchHandlers: swipeTouchHandlers,
    swipePreview,
    adjacentTabs,
    prefersReducedMotion,
  } = useSwipeNavigation({
    items: orderedNavItems,
    activeId: activeTab,
    enabled:
      !mobileMenuOpen &&
      !alertModalState.open &&
      !alertsDropdownOpen &&
      !panelHistoryOpen &&
      !commandPaletteOpen,
    boundaryRef: mainScrollRef,
    onNavigate: (tab) => navigateTo(tab),
  });

  const getCurrentSubTabIdFor = (tab: ActiveTab): string | null => {
    if (tab === 'features') return featureSwitchboardSubTab;
    if (tab === 'pocketbook') return pocketbookSubTab;
    if (tab === 'smart_wallet_intel') return smartWalletSubTab;
    if (tab === 'paper') return paperSubTab;
    if (tab === 'admin') return adminSubTab;
    if (tab === 'growth') return growthSubTab;
    if (tab === 'help') return portalSubTab;
    if (tab === 'reports') return reportsSubTab;
    if (tab === 'support') return supportDeskView;
    if (tab === 'bos') return bosSubTab;
    if (tab === 'hrm') return hrmSubTab;
    if (tab === 'letters') return lettersSubTab;
    if (tab === 'chat') return chatChannelSlug;
    if (tab === 'questionnaires') return questionnaireSubTab;
    if (tab === 'erp_suite') return erpModuleKey === 'sys_admin' ? erpSubmoduleId : erpModuleKey;
    if (tab === 'ai_workforce') return aiWorkforceSubTab;
    return null;
  };

  const handleSelectSidebarSubItem = (
    tab: ActiveTab,
    subId: string,
    onItemClick?: () => void,
    itemErpModuleKey?: ErpModuleKey
  ) => {
    if (tab === 'ai_workforce') {
      setAiWorkforceSubTab(subId as AiWorkforceSubTab);
      navigateTo('ai_workforce');
    } else if (tab === 'erp_suite') {
      if (itemErpModuleKey === 'sys_admin') {
        if (!isAdmin) return;
        setErpModuleKey('sys_admin');
        setErpSubmoduleId(subId);
      } else {
        const modDef = ENTERPRISE_MODULES.find((m) => m.key === subId);
        setErpModuleKey((subId as ErpModuleKey) || '01_business_os');
        setErpSubmoduleId(modDef?.submodules[0]?.id || 'overview');
      }
      navigateTo('erp_suite');
    } else if (tab === 'admin') {
      navigateTo('admin', undefined, subId as AdminSubTab);
    } else if (tab === 'growth') {
      navigateTo('growth', undefined, undefined, subId as GrowthSubTab);
    } else {
      navigateTo(tab, undefined, undefined, undefined, subId);
    }
    onItemClick?.();
  };

  const renderNavGroups = (onItemClick?: () => void, mini = false) => {
    const hiddenSet = new Set(navPrefs.hiddenKeysJson || []);
    const pinnedSet = new Set(navPrefs.pinnedKeysJson || []);
    const disabledSet = new Set(isAdmin ? [] : navDefaults.disabledKeysJson || []);
    const orderList = navPrefs.orderKeysJson?.length ? navPrefs.orderKeysJson : navDefaults.orderKeysJson || [];
    const orderRank = (key: string) => {
      const idx = orderList.indexOf(key);
      return idx === -1 ? 9999 : idx;
    };
    const isCompact = Boolean(navPrefs.compactMode);

    return (
    <div className={mini ? 'space-y-3' : isCompact ? 'space-y-2.5' : 'space-y-4'}>
      {NAV_GROUPS.filter(
        (g) =>
          (!g.adminOnly || isAdmin) &&
          (!g.supportOnly || isSupportRole || isAdmin) &&
          (!g.staffOnly || isAdmin || isSupportRole || isAppTester)
      ).map((group, groupIdx) => {
        const groupHeaderColor =
          group.accent === 'crypto'
            ? 'text-sky-600 dark:text-sky-400'
            : group.accent === 'alpha'
            ? 'text-amber-600 dark:text-amber-400'
            : group.accent === 'stock'
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-slate-500 dark:text-slate-400';

        const visibleGroupItems = group.items
          .filter((item) => {
            const nk = item.navKey || item.id;
            return !hiddenSet.has(nk) && !disabledSet.has(nk);
          })
          .sort((a, b) => {
            const ka = a.navKey || a.id;
            const kb = b.navKey || b.id;
            const pinDiff = (pinnedSet.has(kb) ? 1 : 0) - (pinnedSet.has(ka) ? 1 : 0);
            if (pinDiff !== 0) return pinDiff;
            return orderRank(ka) - orderRank(kb);
          });

        if (visibleGroupItems.length === 0) return null;

        return (
        <div
          key={group.group}
          className={`${mini ? 'space-y-1 flex flex-col items-center' : isCompact ? 'space-y-0.5' : 'space-y-1'} ${
            groupIdx > 0
              ? mini
                ? 'pt-2.5 border-t border-slate-200/70 dark:border-white/[0.06] w-full'
                : isCompact
                ? 'pt-2 border-t border-slate-200/70 dark:border-white/[0.06]'
                : 'pt-3.5 border-t border-slate-200/70 dark:border-white/[0.06]'
              : ''
          }`}
        >
          {!mini && (
            <div className={`px-3 pb-1 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-[0.08em] ${groupHeaderColor}`}>
              <span>{group.group}</span>
            </div>
          )}
          {visibleGroupItems.map((item) => {
            const Icon = item.icon;
            const navKey = item.navKey || item.id;
            const active =
              item.id === 'erp_suite'
                ? item.erpModuleKey === 'sys_admin'
                  ? activeTab === 'erp_suite' && erpModuleKey === 'sys_admin'
                  : activeTab === 'erp_suite' && erpModuleKey !== 'sys_admin'
                : item.matchAdminSubTabs
                ? activeTab === 'admin' && item.matchAdminSubTabs.includes(adminSubTab)
                : activeTab === item.id || (item.id === 'coin' && activeTab === 'predictions');
            const isLocked = getBlockedFeatureKeyForTab(item.id, item.featureKey) !== null;
            const visibleSubItems = (item.subItems || []).filter(
              (s) => !s.adminOnly || isAdmin
            );
            const hasSubMenu = visibleSubItems.length > 0 && !isLocked;
            const isExpanded =
              !mini && hasSubMenu && (expandedSidebarMenus[navKey] ?? active);
            const activeSubId = getCurrentSubTabIdFor(item.id);
            const displayLabel =
              navDefaults.customLabelsJson[navKey] ||
              (item.id === 'bullbear' && effectiveLongOnlyMode ? 'Long Radar' : item.label);
            const miniBadgeCount =
              item.id === 'watchlists'
                ? unreadCount > 0
                  ? unreadCount
                  : activeAlertsCount > 0
                  ? activeAlertsCount
                  : 0
                : 0;

            return (
              <div key={navKey} className={mini ? 'w-full flex justify-center' : 'space-y-0.5'}>
                <div className={`flex items-center ${mini ? 'justify-center w-full' : ''}`}>
                  <button
                    data-tour={`nav-${navKey}`}
                    onClick={() => {
                      if (!mini && hasSubMenu) {
                        setExpandedSidebarMenus((prev) => ({
                          ...prev,
                          [navKey]: true,
                        }));
                      }
                      if (item.id === 'erp_suite') {
                        if (item.erpModuleKey === 'sys_admin') {
                          setErpModuleKey('sys_admin');
                          if (item.subItems?.[0]?.id) setErpSubmoduleId(item.subItems[0].id);
                        } else if (erpModuleKey === 'sys_admin') {
                          setErpModuleKey('01_business_os');
                          setErpSubmoduleId('overview');
                        }
                        navigateTo('erp_suite');
                      } else if (item.id === 'admin' && item.defaultAdminSubTab) {
                        navigateTo('admin', undefined, item.defaultAdminSubTab);
                      } else {
                        navigateTo(item.id);
                      }
                      if (!hasSubMenu || mini) onItemClick?.();
                    }}
                    title={
                      mini
                        ? `${displayLabel}${isLocked ? ' (Locked)' : miniBadgeCount > 0 ? ` (${miniBadgeCount})` : ''}`
                        : undefined
                    }
                    aria-label={mini ? displayLabel : undefined}
                    className={`relative transition-colors whitespace-nowrap flex items-center ${
                      mini
                        ? `w-10 h-10 justify-center rounded-lg ${
                            active
                              ? 'text-[#0F172A] dark:text-[#F8FAFC] bg-blue-50/95 dark:bg-blue-500/[0.16]'
                              : isLocked
                              ? 'text-slate-400 dark:text-slate-600 hover:bg-slate-100/80 dark:hover:bg-white/[0.04]'
                              : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100/90 dark:hover:bg-white/[0.05]'
                          }`
                        : `flex-1 min-w-0 pl-3.5 pr-2.5 py-2 rounded-lg text-[13px] font-medium gap-2 ${
                            active
                              ? 'text-[#0F172A] dark:text-[#F8FAFC] font-semibold bg-blue-50/90 dark:bg-blue-500/[0.12]'
                              : isLocked
                              ? 'text-slate-400 dark:text-slate-500 hover:text-[#475569] dark:hover:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-white/[0.03]'
                              : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100/90 dark:hover:bg-white/[0.04]'
                          }`
                    }`}
                  >
                    {active && (
                      <span
                        className={`absolute ${
                          mini ? '-left-[14px]' : 'left-0'
                        } top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#2563EB] dark:bg-[#3B82F6]`}
                        aria-hidden="true"
                      />
                    )}
                    {mini ? (
                      <>
                        <Icon
                          className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                            active
                              ? 'text-[#2563EB] dark:text-[#60A5FA]'
                              : item.id === 'admin'
                              ? 'text-amber-600 dark:text-amber-400'
                              : item.id === 'support'
                              ? 'text-cyan-600 dark:text-cyan-400'
                              : isLocked
                              ? 'text-slate-400 dark:text-slate-600'
                              : 'text-[#64748B] dark:text-slate-400'
                          }`}
                        />
                        {isLocked && (
                          <Lock className="w-2.5 h-2.5 absolute bottom-1 right-1 text-slate-400 dark:text-slate-500" />
                        )}
                        {!isLocked && miniBadgeCount > 0 && (
                          <span
                            className={`absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full font-mono text-[9px] font-bold tabular-nums flex items-center justify-center ${
                              unreadCount > 0
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-blue-500 text-white'
                            }`}
                          >
                            {miniBadgeCount > 99 ? '99+' : miniBadgeCount}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="relative z-10 flex items-center gap-2.5 min-w-0 flex-1">
                          <Icon
                            className={`w-4 h-4 shrink-0 transition-colors ${
                              active
                                ? 'text-[#2563EB] dark:text-[#60A5FA]'
                                : item.id === 'admin'
                                ? 'text-amber-600 dark:text-amber-400'
                                : item.id === 'support'
                                ? 'text-cyan-600 dark:text-cyan-400'
                                : 'text-[#64748B] dark:text-slate-500'
                            }`}
                          />
                          <span className="truncate">{displayLabel}</span>
                        </span>
                        <span className="relative z-10 ml-auto flex items-center justify-end gap-1 shrink-0">
                          {isLocked ? (
                            <Lock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-600 shrink-0" />
                          ) : (
                            <>
                              {item.id === 'bullbear' && summaries.length > 0 && (
                                <span className="inline-flex items-center justify-center gap-1 font-mono tabular-nums text-[10px] min-w-[34px] px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.05] border border-[#E2E8F0] dark:border-slate-400/[0.14]">
                                  <span className="text-emerald-600 dark:text-emerald-400">↑{bullBearCounts.bullish.length}</span>
                                  {!effectiveLongOnlyMode && (
                                    <>
                                      <span className="text-slate-400 dark:text-slate-600">/</span>
                                      <span className="text-rose-600 dark:text-rose-400">↓{bullBearCounts.bearish.length}</span>
                                    </>
                                  )}
                                </span>
                              )}
                              {item.id === 'alpha_radar' && (alphaOverview?.tokens?.length ?? 0) > 0 && (
                                <span className="inline-flex items-center justify-center gap-1 font-mono tabular-nums text-[10px] min-w-[34px] px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.05] border border-[#E2E8F0] dark:border-slate-400/[0.14]">
                                  <span className="text-emerald-600 dark:text-emerald-400">
                                    ↑{alphaLongCounts.candidates.length}
                                  </span>
                                </span>
                              )}
                              {item.id === 'watchlists' && unreadCount > 0 && (
                                <span className="inline-flex items-center justify-center font-mono tabular-nums text-[10px] font-semibold min-w-[22px] px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/25">
                                  {unreadCount}
                                </span>
                              )}
                              {item.id === 'watchlists' && unreadCount === 0 && activeAlertsCount > 0 && (
                                <span className="inline-flex items-center justify-center font-mono tabular-nums text-[10px] font-semibold min-w-[22px] px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/25">
                                  {activeAlertsCount}
                                </span>
                              )}
                            </>
                          )}
                          {hasSubMenu && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedSidebarMenus((prev) => ({
                                  ...prev,
                                  [navKey]: !isExpanded,
                                }));
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setExpandedSidebarMenus((prev) => ({
                                    ...prev,
                                    [navKey]: !isExpanded,
                                  }));
                                }
                              }}
                              aria-label={`Toggle ${item.label} sub-menu`}
                              aria-expanded={isExpanded}
                              className="p-0.5 rounded text-[#64748B] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-200/70 dark:hover:bg-white/[0.08] shrink-0"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </span>
                          )}
                        </span>
                      </>
                    )}
                  </button>
                </div>

                {isExpanded && (
                  <div className="ml-4 pl-3 border-l border-slate-200 dark:border-white/[0.08] space-y-0.5 py-0.5">
                    {visibleSubItems.map((sub) => {
                      const subActive = active && activeSubId === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() =>
                            handleSelectSidebarSubItem(item.id, sub.id, onItemClick, item.erpModuleKey)
                          }
                          className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors truncate ${
                            subActive
                              ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300 font-semibold'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.03]'
                          }`}
                        >
                          {sub.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        );
      })}
    </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#070A11] text-[#0F172A] dark:text-[#F8FAFC] flex transition-colors duration-200">
      {/* Desktop Sidebar (Full or Mini Icon Rail) */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:shrink-0 border-r border-[#E2E8F0] dark:border-slate-400/[0.14] qb-sidebar-grid transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-64'
        }`}
      >
        <div
          className={`h-16 border-b border-[#E2E8F0] dark:border-slate-400/[0.14] flex items-center ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            onClick={() => navigateTo('overview')}
            className="text-left focus-visible:outline-none min-w-0"
            aria-label="Go to Overview"
            title={sidebarCollapsed ? 'Go to Overview' : undefined}
          >
            <QubrixLogo variant={sidebarCollapsed ? 'mark' : 'full'} />
          </button>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className="p-1.5 rounded-lg text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors shrink-0"
              aria-label="Collapse sidebar to mini menu"
              aria-expanded={true}
              title="Mini menu"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav
          data-tour="sidebar-nav"
          className={`flex-1 overflow-y-auto ${sidebarCollapsed ? 'px-3 py-4' : 'px-3 py-5'}`}
        >
          {renderNavGroups(undefined, sidebarCollapsed)}
        </nav>

        {sidebarCollapsed ? (
          <div className="py-3 px-2 border-t border-[#E2E8F0] dark:border-slate-400/[0.14] flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="w-10 h-10 rounded-lg flex items-center justify-center text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
              aria-label="Expand sidebar menu"
              aria-expanded={false}
              title="Expand menu"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigateTo('version')}
              className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/25 font-mono text-[9.5px] text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 transition-colors tabular-nums"
              title={`${versionBadge.version} (${versionBadge.count} Shipped Upgrades)`}
              aria-label={`${versionBadge.version} release log`}
            >
              {versionBadge.version}
            </button>
          </div>
        ) : (
          <div className="px-5 py-4 border-t border-[#E2E8F0] dark:border-slate-400/[0.14] space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-slate-700 dark:text-slate-300">Qubrix by Zorted Labs</span>
              <div className="relative group">
                <button
                  type="button"
                  onClick={() => navigateTo('version')}
                  className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/25 font-mono text-[10px] text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 transition-colors tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50"
                  aria-label={
                    rolloverTooltip
                      ? `${versionBadge.version} (${versionBadge.count} upgrades). ${rolloverTooltip.headline}`
                      : `${versionBadge.version} (${versionBadge.count} Shipped Upgrades)`
                  }
                  aria-describedby={rolloverTooltip ? 'sidebar-version-rollover-tooltip' : undefined}
                  title={
                    rolloverTooltip
                      ? undefined
                      : `${versionBadge.version} (${versionBadge.count} Shipped Upgrades)`
                  }
                >
                  {versionBadge.version}
                </button>
                {rolloverTooltip && (
                  <div
                    id="sidebar-version-rollover-tooltip"
                    role="tooltip"
                    className="pointer-events-none absolute bottom-full right-0 mb-2 w-52 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D131F] px-2.5 py-2 text-left shadow-lg opacity-0 translate-y-1 transition-all duration-150 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 z-50"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-sky-700 dark:text-sky-300">
                      <span className="font-semibold">{versionBadge.version}</span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {versionBadge.count} upgrades
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] font-medium text-slate-800 dark:text-slate-100 leading-snug">
                      {rolloverTooltip.headline}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {rolloverTooltip.detail}
                    </p>
                  </div>
                )}
              </div>
            </div>
            <SidebarSyncStatus
              wsLive={wsLive}
              lastScanAt={lastScanAt}
              autoCheckEnabled={autoCheckEnabled}
              autoCheckIntervalSec={autoCheckIntervalSec}
            />
            {user && (
              <button
                type="button"
                onClick={() => setCustomizeSidebarOpen(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                Customize Menu
              </button>
            )}
            <p className="text-[11px] leading-relaxed text-slate-500">
              Probabilistic quantitative estimates, not financial advice.
            </p>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/55 dark:bg-black/75 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-[min(86vw,310px)] h-[100dvh] qb-sidebar-grid border-r border-[#E2E8F0] dark:border-slate-400/[0.14] flex flex-col shadow-2xl pb-safe">
            <div className="h-14 px-4 border-b border-[#E2E8F0] dark:border-slate-400/[0.14] flex items-center justify-between gap-2 shrink-0">
              <QubrixLogo variant="compact" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                aria-label="Close navigation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-3 pt-3 pb-2 border-b border-[#E2E8F0] dark:border-slate-400/[0.1] space-y-2.5 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={mobileNavSearch}
                  onChange={(e) => setMobileNavSearch(e.target.value)}
                  placeholder="Jump to module..."
                  className="w-full min-h-[38px] pl-8 pr-3 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#070B12] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    navigateTo('reports', undefined, undefined, undefined, 'repeated_sl');
                    setMobileMenuOpen(false);
                  }}
                  className="min-h-[36px] px-2 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-[11px] font-semibold text-rose-700 dark:text-rose-200 truncate"
                >
                  SL Audit Report
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigateTo('help', undefined, undefined, undefined, 'tickets');
                    setMobileMenuOpen(false);
                  }}
                  className="min-h-[36px] px-2 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10 text-[11px] font-semibold text-blue-700 dark:text-blue-200 truncate"
                >
                  Support Tickets
                </button>
              </div>
            </div>
            <nav className="flex-1 px-3 py-3 overflow-y-auto overscroll-contain">
              {mobileNavSearch.trim() ? (
                <div className="space-y-1">
                  {ALL_NAV_ITEMS.filter((item) => {
                    const q = mobileNavSearch.trim().toLowerCase();
                    return item.label.toLowerCase().includes(q) || item.id.toLowerCase().includes(q);
                  })
                    .slice(0, 20)
                    .map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.navKey || item.id}
                          type="button"
                          onClick={() => {
                            if (item.id === 'admin' && item.defaultAdminSubTab) {
                              navigateTo('admin', undefined, item.defaultAdminSubTab);
                            } else {
                              navigateTo(item.id);
                            }
                            setMobileNavSearch('');
                            setMobileMenuOpen(false);
                          }}
                          className="w-full min-h-[42px] px-3 rounded-lg flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] text-left"
                        >
                          <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                </div>
              ) : (
                renderNavGroups(() => setMobileMenuOpen(false))
              )}
            </nav>
            <div className="px-3 py-2.5 border-t border-[#E2E8F0] dark:border-slate-400/[0.12] flex items-center justify-between gap-2 shrink-0 bg-slate-50/80 dark:bg-[#070A11]">
              <button
                type="button"
                onClick={toggleTheme}
                className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.12] inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
                {theme === 'dark' ? 'Light' : 'Dark'}
              </button>
              <button
                type="button"
                onClick={() => setAiEnabled((prev) => !prev)}
                className={`min-h-[38px] px-2.5 rounded-lg border inline-flex items-center gap-1.5 text-xs font-mono font-medium ${
                  aiEnabled
                    ? 'border-blue-300 dark:border-blue-500/35 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-200'
                    : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {aiEnabled ? 'AI ON' : 'AI OFF'}
              </button>
              <button
                type="button"
                onClick={() => {
                  handleManualCheckNow();
                  setMobileMenuOpen(false);
                }}
                disabled={loading || isManualRefreshing}
                aria-label="Refresh feed"
                className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 dark:border-white/[0.12] flex items-center justify-center text-slate-700 dark:text-slate-200"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading || isManualRefreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 max-w-full overflow-x-clip">
        {/* Top Bar — Adaptive height & clutter-free on mobile, full utility cluster on desktop */}
        <header className="sticky top-0 z-30 h-12 md:h-14 lg:h-16 px-2.5 sm:px-5 lg:px-6 border-b border-[#E2E8F0] dark:border-slate-400/[0.14] qb-topbar-grid flex items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
            <button
              data-tour="mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-h-[36px] min-w-[36px] sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-white/[0.03] text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              className="hidden lg:inline-flex items-center justify-center p-2 rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-white/[0.03] text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white transition-colors shrink-0"
              aria-label={sidebarCollapsed ? 'Expand sidebar menu' : 'Collapse sidebar to mini menu'}
              aria-expanded={!sidebarCollapsed}
              title={sidebarCollapsed ? 'Expand menu' : 'Mini menu'}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
            {/* Compact Single Back / Forward / History Control */}
            {(() => {
              const prevEntry = navCursor > 0 ? navHistory[navCursor - 1] : null;
              const prevLabel = prevEntry
                ? formatHistoryEntryLabel(prevEntry)
                : activeTab !== 'overview'
                ? 'Overview'
                : null;
              const canGoBack = navCursor > 0 || activeTab !== 'overview';
              const canGoForward = navCursor < navHistory.length - 1;
              const nextEntry = canGoForward ? navHistory[navCursor + 1] : null;
              const nextLabel = nextEntry ? formatHistoryEntryLabel(nextEntry) : null;

              return (
                <div ref={panelHistoryRef} className="relative shrink-0">
                  <div
                    data-tour="nav-switch"
                    className="inline-flex items-center rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-[#121826] overflow-hidden shrink-0"
                    role="group"
                    aria-label="Entire-panel navigation switch"
                  >
                    {activeTab !== 'overview' && (
                      <>
                        <button
                          type="button"
                          onClick={() => navigateTo('overview')}
                          title="Switch to Overview home panel"
                          aria-label="Return to Overview"
                          className="p-1.5 text-[#475569] dark:text-[#94A3B8] hover:text-[#2563EB] dark:hover:text-[#60A5FA] hover:bg-slate-200/70 dark:hover:bg-white/[0.07] transition-colors"
                        >
                          <Home className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-px h-4 bg-[#E2E8F0] dark:bg-slate-400/[0.14]" aria-hidden="true" />
                      </>
                    )}
                    <button
                      type="button"
                      onClick={handleGoBack}
                      disabled={!canGoBack}
                      title={prevLabel ? `Back to ${prevLabel}` : 'Already at starting page'}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-200/70 dark:hover:bg-white/[0.07] disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                      <span className="hidden sm:inline">Back</span>
                    </button>
                    <span className="w-px h-4 bg-slate-200 dark:bg-white/[0.08]" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={handleGoForward}
                      disabled={!canGoForward}
                      aria-label={nextLabel ? `Forward to ${nextLabel}` : 'Go forward'}
                      title={nextLabel ? `Forward to ${nextLabel}` : 'No forward page'}
                      className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.07] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-px h-4 bg-slate-200 dark:bg-white/[0.08]" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => setPanelHistoryOpen((prev) => !prev)}
                      aria-label="Open visited pages switch"
                      aria-expanded={panelHistoryOpen}
                      title="Switch to any visited page"
                      className={`inline-flex items-center gap-1 px-1.5 py-1.5 text-[10px] font-mono tabular-nums transition-colors ${
                        panelHistoryOpen
                          ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/[0.07]'
                      }`}
                    >
                      <span className="hidden md:inline">
                        {navCursor + 1}/{navHistory.length}
                      </span>
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>

                  {panelHistoryOpen && (
                    <div className="absolute left-0 mt-2 w-80 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0B1019] shadow-2xl shadow-slate-900/20 dark:shadow-black/75 z-50 overflow-hidden">
                      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                          Visited Pages Switch
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          Step {navCursor + 1} of {navHistory.length}
                        </span>
                      </div>
                      <div className="max-h-72 overflow-y-auto p-1.5 space-y-1">
                        {[...navHistory]
                          .map((entry, idx) => ({ entry, idx }))
                          .reverse()
                          .slice(0, 15)
                          .map(({ entry, idx }) => {
                            const label =
                              entry.tab === 'predictions'
                                ? 'Coin Details & Predictions'
                                : ALL_NAV_ITEMS.find((n) => n.id === entry.tab)?.label || entry.tab;
                            const isCurrent = idx === navCursor;
                            const showSymbol =
                              entry.tab === 'coin' ||
                              entry.tab === 'predictions' ||
                              entry.tab === 'backtesting' ||
                              entry.tab === 'stock_detail';
                            const adminSubLabel =
                              entry.tab === 'admin' && entry.adminSubTab
                                ? ADMIN_SUBTAB_LABELS[entry.adminSubTab]
                                : entry.tab === 'growth' && entry.growthSubTab
                                ? GROWTH_SUBTAB_LABELS[entry.growthSubTab]
                                : null;
                            return (
                              <button
                                key={`${entry.tab}-${entry.symbol}-${entry.adminSubTab || entry.growthSubTab || ''}-${idx}`}
                                type="button"
                                onClick={() => handleJumpHistory(idx)}
                                className={`w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 text-left transition-colors ${
                                  isCurrent
                                    ? 'bg-sky-500/15 border border-sky-400/30 text-sky-200 font-semibold'
                                    : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                                }`}
                              >
                                <span className="truncate flex items-center gap-1.5">
                                  <span className="font-mono text-[10px] text-slate-500">
                                    #{idx + 1}
                                  </span>
                                  <span className="truncate">{label}</span>
                                </span>
                                <span className="flex items-center gap-1.5 shrink-0">
                                  {showSymbol && (
                                    <span className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] font-mono text-[10px] text-slate-300">
                                      {entry.symbol}
                                    </span>
                                  )}
                                  {adminSubLabel && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-400/25 font-mono text-[10px] text-amber-200">
                                      {adminSubLabel}
                                    </span>
                                  )}
                                  {isCurrent && (
                                    <span className="text-[10px] font-mono text-sky-300">
                                      ACTIVE
                                    </span>
                                  )}
                                </span>
                              </button>
                            );
                          })}
                      </div>
                      <div className="px-2.5 py-2 border-t border-white/[0.07] bg-[#080C14] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => navigateTo('overview')}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-300 hover:text-sky-200"
                        >
                          <Home className="w-3 h-3" />
                          Overview Home
                        </button>
                        <button
                          type="button"
                          onClick={() => setPanelHistoryOpen(false)}
                          className="text-[11px] text-slate-400 hover:text-slate-200"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="lg:hidden">
                <QubrixLogo variant="mark" className="scale-75 -mx-1" />
              </span>
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">Qubrix · Zorted Labs</span>
              <span className="text-slate-300 dark:text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-900 dark:text-slate-50 truncate">{activeNavLabel}</h1>
              <HeaderSyncBadge
                wsLive={wsLive}
                lastScanAt={lastScanAt}
                autoCheckEnabled={autoCheckEnabled}
                autoCheckIntervalSec={autoCheckIntervalSec}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Instant Benchmark Quick-Jump (2XL desktops only to prevent header crowding) */}
            {benchmarkTickers.length > 0 && (
              <div className="hidden 2xl:flex items-center divide-x divide-[#E2E8F0] dark:divide-slate-400/[0.14] rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-[#121826] px-1 py-1 mr-1">
                {benchmarkTickers.map((b) => {
                  const isActiveCoin =
                    (activeTab === 'coin' || activeTab === 'predictions') &&
                    selectedSymbol === b.asset.symbol;
                  return (
                    <button
                      key={b.asset.symbol}
                      onClick={() => handleSelectCoin(b.asset.symbol)}
                      className={`px-2 py-0.5 text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap tabular-nums ${
                        isActiveCoin ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
                      }`}
                    >
                      <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{b.asset.symbol}</span>
                      <LivePriceValue
                        price={b.asset.currentPrice}
                        className="font-mono tabular-nums text-[#0F172A] dark:text-[#F8FAFC]"
                      />
                      <span
                        className={`font-mono tabular-nums text-[11px] ${
                          b.asset.change24hPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatPct(b.asset.change24hPct, 1)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Global Search / Command Palette Trigger (Ctrl+K) */}
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Open global search command palette"
              title="Search any Crypto Coin, Stock Ticker, Terminal View, or Alert (Ctrl+K / Cmd+K)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-white/[0.03] text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5 text-[#64748B] dark:text-[#94A3B8]" />
              <span className="hidden lg:inline">Search</span>
              <span className="hidden xl:inline font-mono text-[10px] px-1 rounded bg-slate-200/70 dark:bg-white/[0.08] text-[#64748B] dark:text-[#94A3B8]">
                ⌘K
              </span>
            </button>

            {/* Alerts & Triggers Dropdown */}
            <div ref={alertsDropdownRef} className="relative">
              <button
                data-tour="alerts-trigger"
                onClick={() => setAlertsDropdownOpen((prev) => !prev)}
                aria-label="Manage price alerts and notifications"
                className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  alertsDropdownOpen || activeAlertsCount > 0 || unreadCount > 0
                    ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/12 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-500/20'
                    : 'border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-white/[0.03] text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.07]'
                }`}
              >
                <Bell className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Alerts</span>
                {(activeAlertsCount > 0 || unreadCount > 0) && (
                  <span
                    className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded ${
                      unreadCount > 0
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                        : 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300'
                    }`}
                  >
                    {unreadCount > 0 ? unreadCount : activeAlertsCount}
                  </span>
                )}
              </button>

              {alertsDropdownOpen && (
                <div className="absolute right-0 mt-2 w-88 sm:w-96 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0B1019] shadow-2xl shadow-slate-900/20 dark:shadow-black/70 z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Price Alerts & Live Triggers
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                        {activeAlertsCount} active · {unreadCount} unread
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleAudioAlerts()}
                        title={
                          audioAlertsEnabled
                            ? 'Audio alert chimes ON (click to mute)'
                            : 'Audio alert chimes OFF (click to enable)'
                        }
                        aria-label={
                          audioAlertsEnabled
                            ? 'Mute audio notifications for price alerts'
                            : 'Enable audio notifications for price alerts'
                        }
                        className={`p-1.5 rounded-md border transition-colors ${
                          audioAlertsEnabled
                            ? 'border-sky-400/35 bg-sky-500/15 text-sky-300'
                            : 'border-white/[0.1] text-slate-400 hover:text-slate-200 hover:bg-white/[0.05]'
                        }`}
                      >
                        {audioAlertsEnabled ? (
                          <Volume2 className="w-3.5 h-3.5" />
                        ) : (
                          <VolumeX className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        onClick={() => handleOpenAlertModal(selectedSymbol, 'configure')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        New Alert
                      </button>
                      <button
                        onClick={() => {
                          setAlertsDropdownOpen(false);
                          navigateTo('watchlists');
                        }}
                        className="px-2 py-1 text-[11px] font-medium rounded-md border border-white/[0.1] text-slate-300 hover:text-white hover:bg-white/[0.05] whitespace-nowrap"
                      >
                        All Rules
                      </button>
                    </div>
                  </div>

                  {!user ? (
                    <div className="p-5 text-center space-y-3">
                      <p className="text-xs text-slate-400">
                        Sign in to create price triggers and receive automated live notifications.
                      </p>
                      <button
                        onClick={() => {
                          setAlertsDropdownOpen(false);
                          signIn();
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        Sign In with Google
                      </button>
                    </div>
                  ) : (
                    <div className="max-h-96 overflow-y-auto divide-y divide-white/[0.07]">
                      {/* Active Triggers */}
                      <div className="p-3 space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
                          <span className="font-medium text-slate-300">Active Price & Quant Alerts</span>
                          <span className="inline-flex items-center gap-1 font-mono text-slate-500">
                            <Clock className="w-3 h-3" />
                            45s scan
                          </span>
                        </div>
                        {userAlerts.filter((a) => a.isActive).length === 0 ? (
                          <div className="px-2 py-3 text-xs text-slate-500 text-center">
                            No active alerts. Click + New Alert to configure one.
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {userAlerts
                              .filter((a) => a.isActive)
                              .slice(0, 6)
                              .map((al) => (
                                <div
                                  key={al.id}
                                  className="px-2.5 py-2 rounded-lg bg-[#080C14] border border-white/[0.06] flex items-center justify-between gap-2 text-xs"
                                >
                                  <button
                                    onClick={() => {
                                      setAlertsDropdownOpen(false);
                                      if (al.assetClass === 'stock') {
                                        handleSelectStock(al.symbol);
                                      } else {
                                        handleSelectCoin(al.symbol);
                                      }
                                    }}
                                    className="min-w-0 text-left flex-1"
                                  >
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-semibold text-slate-100">
                                        {al.symbol}/{al.assetClass === 'stock' ? 'USD' : 'USDT'}
                                      </span>
                                      <span className="text-[10px] font-mono text-sky-300">
                                        {al.timeframe}
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-400 truncate">
                                      {formatAlertRuleSummary(al)}
                                    </div>
                                  </button>
                                  <button
                                    onClick={() => handleDeleteAlert(al.id)}
                                    aria-label={`Delete alert ${al.id}`}
                                    className="p-1 text-slate-500 hover:text-rose-400 transition-colors shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            {userAlerts.filter((a) => a.isActive).length > 6 && (
                              <button
                                onClick={() => handleOpenAlertModal(selectedSymbol, 'manage')}
                                className="w-full py-1.5 text-[11px] text-sky-400 hover:text-sky-300 font-medium"
                              >
                                Manage all {userAlerts.length} alerts →
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Recent Triggered Notifications */}
                      <div className="p-3 space-y-2">
                        <div className="flex items-center justify-between px-1">
                          <span className="text-[11px] font-medium text-slate-300">
                            Triggered Notifications
                          </span>
                          {unreadCount > 0 && (
                            <button
                              onClick={handleMarkAllNotificationsRead}
                              className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300"
                            >
                              <CheckCheck className="w-3 h-3" />
                              Mark read
                            </button>
                          )}
                        </div>
                        {userNotifications.length === 0 ? (
                          <div className="px-2 py-3 text-xs text-slate-500 text-center">
                            No triggered alerts yet.
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {userNotifications.slice(0, 5).map((n) => (
                              <div
                                key={n.id}
                                className={`px-2.5 py-2 rounded-lg border text-xs ${
                                  n.isRead
                                    ? 'bg-[#080C14]/50 border-white/[0.04] text-slate-400'
                                    : 'bg-amber-500/[0.08] border-amber-500/25 text-slate-200'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold truncate">{n.title}</span>
                                  <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                    {new Date(n.createdAt).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </div>
                                <div className="text-[11px] mt-1 text-slate-300 whitespace-pre-line font-mono leading-relaxed">
                                  {n.message}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* PC / Mobile Standalone Software Install Trigger */}
            <PWAInstallButton variant="header" />

            {/* Personal Workspace Lock Quick Trigger */}
            {user && session && (
              <button
                onClick={lockWorkspace}
                title="Lock your terminal screen now (requires your personal security password to unlock)"
                aria-label="Lock workspace"
                className="hidden sm:inline-flex items-center justify-center p-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-white/[0.03] text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.07] transition-colors shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Persistent Soft Slate Light / Trading-Grade Dark Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to Soft Slate Light theme' : 'Switch to Trading-Grade Dark theme'}
              title={theme === 'dark' ? 'Switch to Soft Slate Light mode' : 'Switch to Trading-Grade Dark mode'}
              className="hidden md:inline-flex items-center justify-center p-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-white/[0.03] text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.07] transition-colors shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[#475569]" />
              )}
            </button>

            {/* Longs-Only Quick Indicator & Settings Shortcut */}
            <button
              onClick={() => navigateTo('settings')}
              title={
                longOnlyMode
                  ? 'Longs-Only Mode Active (Short signals are OFF). Click to adjust in Settings.'
                  : 'Both Long & Short signals ON. Click to open Settings.'
              }
              aria-label={longOnlyMode ? 'Longs Only settings' : 'Settings'}
              className={`hidden md:inline-flex items-center gap-1.5 p-1.5 ${longOnlyMode ? 'px-2.5' : ''} text-xs font-mono font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                longOnlyMode
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:text-emerald-300 hover:bg-emerald-100/70'
                  : 'border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-white/[0.03] text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.07]'
              }`}
            >
              <Settings className={`w-3.5 h-3.5 ${longOnlyMode ? 'text-emerald-600 dark:text-emerald-400' : ''}`} />
              {longOnlyMode && <span className="hidden lg:inline">LONGS</span>}
            </button>

            {/* Global AI Engine Cost-Saver Toggle */}
            <button
              onClick={() => setAiEnabled((prev) => !prev)}
              aria-label={aiEnabled ? 'Turn AI Engine OFF to save tokens' : 'Turn AI Engine ON'}
              title={
                aiEnabled
                  ? 'AI Engine is ON (uses Gemini tokens on Generate AI Report / AI Terminal). Click to turn OFF (0-Token Quant Mode).'
                  : 'AI Engine is OFF (0 AI tokens used). Price predictions & quant reports still run at 100% accuracy. Click to turn AI ON.'
              }
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                aiEnabled
                  ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-500/20'
                  : 'border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-white/[0.03] text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.07]'
              }`}
            >
              <Sparkles className={`w-3.5 h-3.5 ${aiEnabled ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#64748B]'}`} />
              <span>{aiEnabled ? 'AI ON' : 'AI OFF'}</span>
            </button>

            <button
              onClick={handleManualCheckNow}
              disabled={loading || isManualRefreshing}
              title={isManualRefreshing ? 'Refreshing market feed...' : 'Refresh market feed'}
              aria-label="Refresh market feed"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-white/[0.03] text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.07] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading || isManualRefreshing ? 'animate-spin text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#475569] dark:text-[#94A3B8]'}`} />
              <span className="hidden xl:inline">{isManualRefreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>

            <span className="hidden sm:block w-px h-5 bg-[#E2E8F0] dark:bg-slate-400/[0.14] mx-0.5 shrink-0" aria-hidden="true" />

            {user ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => navigateTo(isAdmin ? 'admin' : 'packages')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    isAppTester
                      ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300'
                      : 'border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-white/[0.03] text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.07]'
                  }`}
                  title={
                    isAdmin
                      ? `${user.email} — Open Admin Control Center`
                      : isAppTester
                      ? `${user.email} — AppTester Mode`
                      : `${user.email} — View Subscription Packages`
                  }
                >
                  {isAdmin && <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />}
                  {isAppTester && <Sparkles className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />}
                  <span>
                    {isAdmin
                      ? 'ADMIN'
                      : isAppTester
                      ? 'TESTER'
                      : session?.package?.slug?.toUpperCase() || 'FREE'}
                  </span>
                </button>
                <button
                  onClick={() => logout()}
                  title={`Sign out (${user.email})`}
                  aria-label="Sign out"
                  className="inline-flex items-center gap-1.5 p-1.5 2xl:px-2.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-white/[0.03] text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden 2xl:inline">Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                onClick={() => signIn()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg qb-btn-primary whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </header>

        {/* Active View Viewport */}
        <main
          ref={mainScrollRef}
          {...swipeTouchHandlers}
          className="relative flex-1 px-3 py-3.5 pb-20 sm:px-5 sm:py-5 md:pb-6 lg:px-6 lg:py-6 xl:px-8 overflow-y-auto overflow-x-clip qb-atmosphere touch-pan-y"
        >
          {swipePreview && (
            <div
              role="status"
              aria-live="polite"
              className={`pointer-events-none fixed top-1/2 -translate-y-1/2 z-40 px-3.5 py-2 rounded-xl border backdrop-blur-md shadow-2xl shadow-black/70 flex items-center gap-2 text-xs font-medium whitespace-nowrap transition-opacity duration-150 ${
                swipePreview.direction === 'prev' ? 'left-3 sm:left-5' : 'right-3 sm:right-5'
              } ${
                swipePreview.committedReady
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                  : 'border-white/[0.15] bg-[#0B1019]/92 text-slate-300'
              }`}
            >
              {swipePreview.direction === 'prev' && (
                <ArrowLeft
                  className={`w-3.5 h-3.5 shrink-0 ${
                    swipePreview.committedReady ? 'text-sky-300' : 'text-slate-400'
                  }`}
                />
              )}
              <span>{swipePreview.targetLabel}</span>
              {swipePreview.direction === 'next' && (
                <ArrowRight
                  className={`w-3.5 h-3.5 shrink-0 ${
                    swipePreview.committedReady ? 'text-sky-300' : 'text-slate-400'
                  }`}
                />
              )}
            </div>
          )}

          <div
            className="max-w-[1600px] mx-auto"
            style={
              swipePreview && !prefersReducedMotion
                ? {
                    transform: `translate3d(${swipePreview.offsetX}px, 0, 0)`,
                    opacity: Math.max(0.86, 1 - swipePreview.progress * 0.14),
                    transition: 'none',
                  }
                : undefined
            }
          >
            {isAdmin &&
              (session?.platformSettings?.siteClosed ||
                session?.platformSettings?.signalsKillSwitch ||
                session?.platformSettings?.highSecurityMode) && (
                <div className="mb-3 px-4 py-2.5 rounded-lg bg-rose-500/[0.12] border border-rose-400/40 text-xs text-rose-100 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" />
                    <span className="font-semibold">Emergency Controls Active:</span>
                    {session?.platformSettings?.siteClosed && (
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-rose-500/30 border border-rose-400/40 text-rose-100">
                        SITE CLOSED
                      </span>
                    )}
                    {session?.platformSettings?.signalsKillSwitch && (
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-amber-500/25 border border-amber-400/40 text-amber-100">
                        SIGNALS OFF
                      </span>
                    )}
                    {session?.platformSettings?.highSecurityMode && (
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-indigo-500/25 border border-indigo-400/40 text-indigo-100">
                        HIGH SECURITY LOCKDOWN
                      </span>
                    )}
                  </span>
                  <button
                    onClick={() => navigateTo('admin', undefined, 'governance')}
                    className="font-semibold underline hover:text-white shrink-0"
                  >
                    Open Kill-Switch &amp; Approvals
                  </button>
                </div>
              )}

            {isAdmin && session?.platformSettings?.maintenanceMode && (
              <div className="mb-4 px-4 py-2.5 rounded-lg bg-amber-500/[0.1] border border-amber-400/35 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2">
                  <Wrench className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>
                    <strong>Maintenance Mode Active:</strong> Non-admin members currently see the scheduled maintenance screen.
                  </span>
                </span>
                <button
                  onClick={() => navigateTo('admin')}
                  className="font-semibold underline hover:text-amber-100 shrink-0"
                >
                  Manage in Admin Control
                </button>
              </div>
            )}

            {session?.platformSettings?.bannerEnabled &&
              (session.platformSettings.bannerTitle || session.platformSettings.bannerMessage) &&
              dismissedBannerKey !==
                `${session.platformSettings.bannerTitle}:${session.platformSettings.bannerMessage}` && (
                <div
                  className={`mb-5 px-4 py-3 rounded-lg border text-xs flex items-start justify-between gap-3 ${
                    session.platformSettings.bannerSeverity === 'warning'
                      ? 'bg-amber-500/[0.09] border-amber-400/35 text-amber-200'
                      : session.platformSettings.bannerSeverity === 'success'
                      ? 'bg-emerald-500/[0.09] border-emerald-400/35 text-emerald-200'
                      : 'bg-sky-500/[0.09] border-sky-400/35 text-sky-200'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {session.platformSettings.bannerSeverity === 'warning' ? (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <Megaphone className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <div>
                      {session.platformSettings.bannerTitle && (
                        <div className="font-semibold">{session.platformSettings.bannerTitle}</div>
                      )}
                      {session.platformSettings.bannerMessage && (
                        <div className="opacity-90 mt-0.5">{session.platformSettings.bannerMessage}</div>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      setDismissedBannerKey(
                        `${session.platformSettings.bannerTitle}:${session.platformSettings.bannerMessage}`
                      )
                    }
                    aria-label="Dismiss announcement banner"
                    className="p-0.5 opacity-70 hover:opacity-100 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

            {error && (
              <div className="mb-5 px-4 py-3 rounded-lg bg-rose-500/[0.08] border border-rose-500/25 text-xs text-rose-300 flex items-center justify-between">
                <span>{error}</span>
                <button
                  onClick={handleManualCheckNow}
                  className="font-medium underline hover:text-rose-200 ml-3 shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {(() => {
              const prevEntry = navCursor > 0 ? navHistory[navCursor - 1] : null;
              const prevLabel = prevEntry
                ? formatHistoryEntryLabel(prevEntry)
                : activeTab !== 'overview'
                ? 'Overview'
                : null;
              const canGoBack = navCursor > 0 || activeTab !== 'overview';
              const canGoForward = navCursor < navHistory.length - 1;
              const nextEntry = canGoForward ? navHistory[navCursor + 1] : null;
              const nextLabel = nextEntry ? formatHistoryEntryLabel(nextEntry) : null;

              const currentSubLabel =
                activeTab === 'features'
                  ? FEATURE_SUBTAB_LABELS[featureSwitchboardSubTab]
                  : activeTab === 'pocketbook'
                  ? POCKETBOOK_SUBTAB_LABELS[pocketbookSubTab]
                  : activeTab === 'smart_wallet_intel'
                  ? SMART_WALLET_SUBTAB_LABELS[smartWalletSubTab]
                  : activeTab === 'admin'
                  ? ADMIN_SUBTAB_LABELS[adminSubTab]
                  : activeTab === 'growth'
                  ? GROWTH_SUBTAB_LABELS[growthSubTab]
                  : activeTab === 'bos' ||
                    activeTab === 'hrm' ||
                    activeTab === 'letters' ||
                    activeTab === 'chat' ||
                    activeTab === 'questionnaires' ||
                    activeTab === 'help' ||
                    activeTab === 'support'
                  ? getCurrentSubTabIdFor(activeTab)
                  : activeTab === 'stock_detail'
                  ? `${selectedStockSymbol}/USD`
                  : activeTab === 'coin' || activeTab === 'predictions' || activeTab === 'backtesting'
                  ? selectedSymbol
                  : null;

              return (
                <>
                  {activeTab !== 'overview' && (
                    <div className="mb-4 pb-2.5 border-b border-[#E2E8F0] dark:border-slate-400/[0.14] flex flex-wrap items-center justify-between gap-3">
                      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#64748B] dark:text-[#94A3B8] truncate">
                        <button
                          type="button"
                          onClick={() => navigateTo('overview')}
                          className="hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap"
                        >
                          Overview
                        </button>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">/</span>
                        <span className="text-[#0F172A] dark:text-[#F8FAFC] font-medium whitespace-nowrap">
                          {activeNavLabel}
                        </span>
                        {currentSubLabel && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">/</span>
                            <span className="font-mono text-[#2563EB] dark:text-[#60A5FA] whitespace-nowrap">
                              {currentSubLabel}
                            </span>
                          </>
                        )}
                      </nav>
                      {canGoForward && (
                        <button
                          type="button"
                          onClick={handleGoForward}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
                          title={nextLabel ? `Forward to ${nextLabel}` : 'Forward'}
                        >
                          <span>{nextLabel ? `Next: ${nextLabel}` : 'Forward'}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {(adjacentTabs.prev || adjacentTabs.next) && (
                    <div className="lg:hidden mb-4 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        {adjacentTabs.prev && (
                          <button
                            type="button"
                            onClick={() => navigateTo(adjacentTabs.prev!.id)}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white/90 dark:bg-[#0B1019]/80 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-white/[0.16] transition-colors max-w-full whitespace-nowrap"
                          >
                            <ArrowLeft className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400 shrink-0" />
                            <span className="truncate max-w-[125px]">{adjacentTabs.prev.label}</span>
                          </button>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0 px-1">
                        Swipe tabs
                      </span>
                      <div className="min-w-0 flex-1 flex justify-end">
                        {adjacentTabs.next && (
                          <button
                            type="button"
                            onClick={() => navigateTo(adjacentTabs.next!.id)}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white/90 dark:bg-[#0B1019]/80 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-white/[0.16] transition-colors max-w-full whitespace-nowrap"
                          >
                            <span className="truncate max-w-[125px]">{adjacentTabs.next.label}</span>
                            <ArrowRight className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400 shrink-0" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {cryptoSuiteEnabled &&
                    summaries.length > 0 &&
                    [
                      'overview',
                      'explorer',
                      'alpha_explorer',
                      'predictions',
                      'coin',
                      'scanner',
                      'bullbear',
                      'radar_accuracy',
                      'onchain',
                      'gainer_wallets',
                      'gainer_forecast_7d',
                      'whale_flow_alerts',
                      'gainer_confluence',
                      'smart_wallet_intel',
                      'derivatives',
                      'alpha_predictor',
                      'alpha_radar',
                      'alpha_accuracy',
                      'multichart',
                      'watchlists',
                      'paper',
                      'backtesting',
                      'terminal',
                      'models',
                    ].includes(activeTab) && (
                      <LiveMarketTape
                        summaries={summaries}
                        selectedSymbol={selectedSymbol}
                        wsLive={wsLive}
                        longOnlyMode={effectiveLongOnlyMode}
                        bullCount={bullBearCounts.bullish.length}
                        bearCount={bullBearCounts.bearish.length}
                        onSelectCoin={handleSelectCoin}
                      />
                    )}

                  <AppErrorBoundary key={activeTab}>
                    <Suspense fallback={<ViewLoadingFallback />}>
                      <div key={activeTab} className="qb-view-enter">
                      {activeTab === 'overview' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('overview', 'market_overview');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <OverviewView
                              overview={overview}
                              summaries={summaries}
                              alphaOverview={alphaOverview}
                              alphaLoading={alphaLoading}
                              loading={loading}
                              longOnlyMode={effectiveLongOnlyMode}
                              onSelectCoin={handleSelectCoin}
                              onNavigate={(tab) => navigateTo(tab)}
                              onRefresh={() => loadMarketData(true, false)}
                              onOpenAlphaExplorer={() => navigateTo('alpha_explorer')}
                              onPredictAlpha={(tok: AlphaTokenRecord) => {
                                setSelectedAlphaTokenId(tok.id);
                                navigateTo('alpha_predictor', tok.symbol, undefined, undefined, tok.id);
                              }}
                            />
                          );
                        })()}

                      {activeTab === 'explorer' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('explorer', 'market_explorer');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <ExplorerView
                              key="explorer-spot"
                              summaries={summaries}
                              alphaOverview={alphaOverview}
                              alphaLoading={alphaLoading}
                              initialMarketMode="spot"
                              onSwitchMarketMode={(mode) =>
                                navigateTo(mode === 'alpha' ? 'alpha_explorer' : 'explorer')
                              }
                              loading={loading}
                              longOnlyMode={effectiveLongOnlyMode}
                              watchlistSymbols={watchlistSymbols}
                              activeAlertSymbols={activeAlertSymbols}
                              activeAlertCount={activeAlertsCount}
                              onSelectCoin={handleSelectCoin}
                              onToggleWatchlist={handleToggleWatchlist}
                              onOpenAlertModal={handleOpenAlertModal}
                              onRefreshSpot={() => loadMarketData(true, false)}
                              onRefreshAlpha={() => loadAlphaMarketData(true, false)}
                              onPredictAlpha={(tok: AlphaTokenRecord) => {
                                setSelectedAlphaTokenId(tok.id);
                                navigateTo('alpha_predictor', tok.symbol, undefined, undefined, tok.id);
                              }}
                              onOpenAlphaPredictor={() => navigateTo('alpha_predictor')}
                              onOpenAlphaRadar={() => navigateTo('alpha_radar')}
                            />
                          );
                        })()}

                      {activeTab === 'alpha_explorer' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('alpha_explorer', 'market_explorer');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={
                                blocked === 'crypto_market_suite'
                                  ? 'Crypto Market Features Disabled'
                                  : blocked === 'alpha_zone_suite'
                                    ? 'Alpha Zone Features Disabled'
                                    : undefined
                              }
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <ExplorerView
                              key="explorer-alpha"
                              summaries={summaries}
                              alphaOverview={alphaOverview}
                              alphaLoading={alphaLoading}
                              initialMarketMode="alpha"
                              onSwitchMarketMode={(mode) =>
                                navigateTo(mode === 'alpha' ? 'alpha_explorer' : 'explorer')
                              }
                              loading={loading}
                              longOnlyMode={effectiveLongOnlyMode}
                              watchlistSymbols={watchlistSymbols}
                              activeAlertSymbols={activeAlertSymbols}
                              activeAlertCount={activeAlertsCount}
                              onSelectCoin={handleSelectCoin}
                              onToggleWatchlist={handleToggleWatchlist}
                              onOpenAlertModal={handleOpenAlertModal}
                              onRefreshSpot={() => loadMarketData(true, false)}
                              onRefreshAlpha={() => loadAlphaMarketData(true, false)}
                              onPredictAlpha={(tok: AlphaTokenRecord) => {
                                setSelectedAlphaTokenId(tok.id);
                                navigateTo('alpha_predictor', tok.symbol, undefined, undefined, tok.id);
                              }}
                              onOpenAlphaPredictor={() => navigateTo('alpha_predictor')}
                              onOpenAlphaRadar={() => navigateTo('alpha_radar')}
                            />
                          );
                        })()}

                      {activeTab === 'alpha_predictor' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('alpha_predictor', 'market_explorer');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={
                                blocked === 'crypto_market_suite'
                                  ? 'Crypto Market Features Disabled'
                                  : blocked === 'alpha_zone_suite'
                                    ? 'Alpha Zone Features Disabled'
                                    : undefined
                              }
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <AlphaPredictorView
                              alphaOverview={alphaOverview}
                              selectedTokenId={selectedAlphaTokenId}
                              selectedSymbol={selectedSymbol}
                              longOnlyMode={effectiveLongOnlyMode}
                              onSelectToken={(tok) => setSelectedAlphaTokenId(tok.id)}
                              onRefreshAlpha={() => loadAlphaMarketData(true, false)}
                              onPaperTradeCreated={loadUserWatchlistState}
                              onOpenPaperJournal={() => navigateTo('paper')}
                              onOpenAlphaAccuracy={() => navigateTo('alpha_accuracy')}
                              onOpenAlphaRadar={() => navigateTo('alpha_radar')}
                              onOpenAlertModal={(sym, tab, cls) =>
                                handleOpenAlertModal(sym, tab ?? 'configure', cls ?? 'crypto')
                              }
                              onQuickPaperTrade={(prefill) => {
                                setPaperPrefill(prefill);
                                navigateTo('paper');
                              }}
                              onSetupDispatched={loadUserWatchlistState}
                              onCreateChartAlert={(sym, conditionType, threshold, timeframe) =>
                                handleCreateAlert({
                                  symbol: sym,
                                  assetClass: 'crypto',
                                  conditionType,
                                  threshold,
                                  timeframe,
                                })
                              }
                              activeAlerts={userAlerts}
                              onDeleteChartAlert={handleDeleteAlert}
                              openTrades={openPaperTrades}
                            />
                          );
                        })()}

                      {activeTab === 'alpha_radar' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('alpha_radar', 'bull_bear_radar');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={
                                blocked === 'crypto_market_suite'
                                  ? 'Crypto Market Features Disabled'
                                  : blocked === 'alpha_zone_suite'
                                    ? 'Alpha Zone Features Disabled'
                                    : undefined
                              }
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <AlphaLongRadarView
                              alphaOverview={alphaOverview}
                              loading={alphaLoading}
                              lastScanAt={lastAlphaScanAt}
                              autoCheckEnabled={autoCheckEnabled}
                              autoCheckIntervalSec={autoCheckIntervalSec}
                              onToggleAutoCheck={() => setAutoCheckEnabled((prev) => !prev)}
                              onChangeIntervalSec={(sec) => {
                                userChangedIntervalRef.current = true;
                                setAutoCheckIntervalSec(sec);
                              }}
                              onTriggerScanAlpha={() => loadAlphaMarketData(true, false)}
                              onPredictAlpha={(tok: AlphaTokenRecord) => {
                                setSelectedAlphaTokenId(tok.id);
                                navigateTo('alpha_predictor', tok.symbol, undefined, undefined, tok.id);
                              }}
                              onOpenAlphaExplorer={() => navigateTo('alpha_explorer')}
                              onOpenAlphaPredictor={() => navigateTo('alpha_predictor')}
                              onOpenAlphaAccuracy={() => navigateTo('alpha_accuracy')}
                              onOpenAlertModal={(sym) => handleOpenAlertModal(sym, 'configure')}
                              onPaperTradeCreated={loadUserWatchlistState}
                              onOpenPaperJournal={() => navigateTo('paper')}
                            />
                          );
                        })()}

                      {activeTab === 'alpha_accuracy' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab(
                            'alpha_accuracy',
                            'goal_accuracy_reports'
                          );
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={
                                blocked === 'crypto_market_suite'
                                  ? 'Crypto Market Features Disabled'
                                  : blocked === 'alpha_zone_suite'
                                    ? 'Alpha Zone Features Disabled'
                                    : undefined
                              }
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <AlphaAccuracyView
                              longOnlyMode={effectiveLongOnlyMode}
                              onSelectAlpha={(sym) => navigateTo('alpha_predictor', sym)}
                              onOpenAlphaPredictor={() => navigateTo('alpha_predictor')}
                              onOpenAlphaRadar={() => navigateTo('alpha_radar')}
                            />
                          );
                        })()}

                      {activeTab === 'bullbear' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('bullbear', 'bull_bear_radar');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <BullBearRadarView
                              summaries={summaries}
                              loading={loading}
                              wsLive={wsLive}
                              longOnlyMode={effectiveLongOnlyMode}
                              lastScanAt={lastScanAt}
                              autoCheckEnabled={autoCheckEnabled}
                              autoCheckIntervalSec={autoCheckIntervalSec}
                              onToggleAutoCheck={() => setAutoCheckEnabled((prev) => !prev)}
                              onChangeIntervalSec={(sec) => {
                                userChangedIntervalRef.current = true;
                                setAutoCheckIntervalSec(sec);
                              }}
                              onTriggerScanNow={handleManualCheckNow}
                              onSelectCoin={handleSelectCoin}
                              onOpenAlertModal={(sym) => handleOpenAlertModal(sym, 'configure')}
                              onOpenAccuracy={() => navigateTo('accuracy')}
                              onSetupDispatched={loadUserWatchlistState}
                            />
                          );
                        })()}

                      {activeTab === 'onchain' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('onchain', 'onchain_whale_flow');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <OnChainWhaleView
                              summaries={summaries}
                              selectedSymbol={selectedSymbol}
                              longOnlyMode={effectiveLongOnlyMode}
                              onSelectCoin={handleSelectCoin}
                            />
                          );
                        })()}

                      {activeTab === 'gainer_wallets' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('gainer_wallets', 'onchain_whale_flow');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <TopGainerWalletScannerView />
                          );
                        })()}

                      {activeTab === 'gainer_forecast_7d' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('gainer_forecast_7d', 'onchain_whale_flow');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <Next7DaysTopGainersView
                              onOpenCoin={handleSelectCoin}
                              onOpenBuyerScanner={() => navigateTo('gainer_wallets')}
                            />
                          );
                        })()}

                      {activeTab === 'whale_flow_alerts' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('whale_flow_alerts', 'onchain_whale_flow');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <WhaleFlowAlertsView onOpenCoin={handleSelectCoin} />
                          );
                        })()}

                      {activeTab === 'gainer_confluence' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('gainer_confluence', 'onchain_whale_flow');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <HighConvictionConfluenceView
                              onOpenCoin={handleSelectCoin}
                              onOpenBuyerScanner={() => navigateTo('gainer_wallets')}
                              onOpenWhaleAlerts={() => navigateTo('whale_flow_alerts')}
                            />
                          );
                        })()}

                      {activeTab === 'smart_wallet_intel' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('smart_wallet_intel', 'onchain_whale_flow');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <SmartWalletIntelligenceView
                              initialModule={smartWalletSubTab}
                              hideInternalTabs
                              onSelectModule={(mod) =>
                                navigateTo('smart_wallet_intel', undefined, undefined, undefined, mod)
                              }
                              onOpenCoin={handleSelectCoin}
                              onNavigateTab={(tab) => navigateTo(tab)}
                            />
                          );
                        })()}

                      {activeTab === 'accuracy' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('accuracy', 'goal_accuracy_reports');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <BullBearAccuracyView
                              liveTicks={liveTicks}
                              summaries={summaries}
                              overview={overview}
                              longOnlyMode={effectiveLongOnlyMode}
                              onSelectCoin={handleSelectCoin}
                            />
                          );
                        })()}

                      {activeTab === 'coin' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('coin', 'coin_intelligence');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <CoinIntelligenceView
                              symbol={selectedSymbol}
                              onSelectSymbol={(sym) => navigateTo('coin', sym)}
                              availableSymbols={availableSymbols}
                              liveTick={liveTicks[selectedSymbol] ?? null}
                              wsLive={wsLive}
                              longOnlyMode={effectiveLongOnlyMode}
                              onOpenAlertModal={(sym) => handleOpenAlertModal(sym, 'configure')}
                              onQuickPaperTrade={(prefill) => {
                                setPaperPrefill(prefill);
                                navigateTo('paper');
                              }}
                              onCreateChartAlert={(sym, conditionType, threshold, timeframe) =>
                                handleCreateAlert({ symbol: sym, conditionType, threshold, timeframe })
                              }
                              activeAlerts={userAlerts}
                              onDeleteChartAlert={handleDeleteAlert}
                              aiEnabled={aiEnabled && hasFeature('ai_research_engine')}
                              onToggleAiEnabled={() => setAiEnabled((prev) => !prev)}
                              onOpenOnChain={() => navigateTo('onchain')}
                              onSetupDispatched={loadUserWatchlistState}
                              openTrades={openPaperTrades}
                              maxPortfolioHeatPct={maxPortfolioHeatPct}
                              pricePredictionsEnabled={hasFeature('price_predictions')}
                              initialFocusSection="chart"
                            />
                          );
                        })()}

                      {activeTab === 'multichart' &&
                        (hasFeature('split_chart_desk') ? (
                          <MultiChartSplitView
                            summaries={summaries}
                            stockSummaries={stockSummaries}
                            onSelectCoin={handleSelectCoin}
                            onSelectStock={handleSelectStock}
                          />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="split_chart_desk"
                            onOpenPackages={() => navigateTo('packages')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'predictions' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('predictions', 'price_predictions');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <CoinIntelligenceView
                              symbol={selectedSymbol}
                              onSelectSymbol={(sym) => navigateTo('coin', sym)}
                              availableSymbols={availableSymbols}
                              liveTick={liveTicks[selectedSymbol] ?? null}
                              wsLive={wsLive}
                              longOnlyMode={effectiveLongOnlyMode}
                              onOpenAlertModal={(sym) => handleOpenAlertModal(sym, 'configure')}
                              onQuickPaperTrade={(prefill) => {
                                setPaperPrefill(prefill);
                                navigateTo('paper');
                              }}
                              onCreateChartAlert={(sym, conditionType, threshold, timeframe) =>
                                handleCreateAlert({ symbol: sym, conditionType, threshold, timeframe })
                              }
                              activeAlerts={userAlerts}
                              onDeleteChartAlert={handleDeleteAlert}
                              aiEnabled={aiEnabled && hasFeature('ai_research_engine')}
                              onToggleAiEnabled={() => setAiEnabled((prev) => !prev)}
                              onOpenOnChain={() => navigateTo('onchain')}
                              onSetupDispatched={loadUserWatchlistState}
                              openTrades={openPaperTrades}
                              maxPortfolioHeatPct={maxPortfolioHeatPct}
                              pricePredictionsEnabled={hasFeature('price_predictions')}
                              initialFocusSection="predictions"
                            />
                          );
                        })()}

                      {activeTab === 'scanner' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('scanner', 'ai_market_scanner');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <ScannerView
                              summaries={summaries}
                              alphaOverview={alphaOverview}
                              alphaLoading={alphaLoading}
                              loading={loading}
                              longOnlyMode={effectiveLongOnlyMode}
                              onSelectCoin={handleSelectCoin}
                              onRefreshSpot={() => loadMarketData(true, false)}
                            />
                          );
                        })()}

                      {activeTab === 'terminal' &&
                        (hasFeature('ai_research_engine') ? (
                          <ResearchTerminalView
                            aiEnabled={aiEnabled}
                            onToggleAiEnabled={() => setAiEnabled((prev) => !prev)}
                          />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="ai_research_engine"
                            onOpenPackages={() => navigateTo('packages')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'stocks_explorer' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('stocks_explorer', 'market_explorer');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'stock_market_suite' ? 'Stock Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <StockExplorerView
                              overview={stockOverview}
                              summaries={stockSummaries}
                              loading={stockLoading}
                              longOnlyMode={effectiveLongOnlyMode}
                              watchlistSymbols={watchlistSymbols}
                              activeAlertSymbols={activeAlertSymbols}
                              onRefresh={() => loadStockMarketData(true, false)}
                              onSelectStock={handleSelectStock}
                              onToggleWatchlist={handleToggleWatchlist}
                              onOpenAlertModal={handleOpenAlertModal}
                            />
                          );
                        })()}

                      {activeTab === 'stock_detail' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('stock_detail', 'coin_intelligence');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'stock_market_suite' ? 'Stock Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <StockIntelligenceView
                              symbol={selectedStockSymbol}
                              onSelectSymbol={(sym) => navigateTo('stock_detail', sym)}
                              availableSymbols={availableStockSymbols}
                              longOnlyMode={effectiveLongOnlyMode}
                              onOpenAlertModal={(sym, tab, cls) =>
                                handleOpenAlertModal(sym, tab ?? 'configure', cls ?? 'stock')
                              }
                              onQuickPaperTrade={(prefill) => {
                                setPaperPrefill(prefill);
                                navigateTo('paper');
                              }}
                              onCreateChartAlert={(sym, conditionType, threshold, timeframe) =>
                                handleCreateAlert({
                                  symbol: sym,
                                  assetClass: 'stock',
                                  conditionType,
                                  threshold,
                                  timeframe,
                                })
                              }
                              activeAlerts={userAlerts}
                              onDeleteChartAlert={handleDeleteAlert}
                              onSetupDispatched={loadUserWatchlistState}
                              openTrades={openPaperTrades}
                              maxPortfolioHeatPct={maxPortfolioHeatPct}
                            />
                          );
                        })()}

                      {activeTab === 'stock_accuracy' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('stock_accuracy', 'goal_accuracy_reports');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'stock_market_suite' ? 'Stock Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <StockAccuracyView
                              longOnlyMode={effectiveLongOnlyMode}
                              onSelectStock={handleSelectStock}
                            />
                          );
                        })()}

                      {activeTab === 'watchlists' &&
                        (hasFeature('watchlists_alerts') ? (
                          <WatchlistsView
                            summaries={summaries}
                            stockSummaries={stockSummaries}
                            longOnlyMode={effectiveLongOnlyMode}
                            onSelectCoin={handleSelectCoin}
                            onSelectStock={handleSelectStock}
                            onRefreshWatchlistsParent={loadUserWatchlistState}
                            onWeightsUpdated={handleManualCheckNow}
                          />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="watchlists_alerts"
                            onOpenPackages={() => navigateTo('packages')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'paper' &&
                        (hasFeature('paper_trading_journal') ? (
                          <PaperTradingView
                            summaries={summaries}
                            stockSummaries={stockSummaries}
                            longOnlyMode={effectiveLongOnlyMode}
                            prefill={paperPrefill}
                            onClearPrefill={() => setPaperPrefill(null)}
                            onSelectCoin={handleSelectCoin}
                            onSelectStock={handleSelectStock}
                            onTradesUpdated={setPaperTrades}
                            activeSubTab={paperSubTab}
                            onSubTabChange={(next) =>
                              navigateTo('paper', undefined, undefined, undefined, next)
                            }
                          />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="paper_trading_journal"
                            onOpenPackages={() => navigateTo('packages')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'backtesting' &&
                        (() => {
                          const blocked = getBlockedFeatureKeyForTab('backtesting', 'backtesting_lab');
                          return blocked ? (
                            <FeatureLockedPanel
                              featureKey={blocked}
                              title={blocked === 'crypto_market_suite' ? 'Crypto Market Features Disabled' : undefined}
                              onOpenPackages={() => navigateTo('packages')}
                              canGoBack={canGoBack}
                              previousPageLabel={prevLabel}
                              onGoBack={handleGoBack}
                            />
                          ) : (
                            <BacktestingView
                              symbol={selectedSymbol}
                              onSelectSymbol={(sym) => navigateTo('backtesting', sym)}
                              availableSymbols={availableSymbols}
                              onApplyWeights={handleManualCheckNow}
                            />
                          );
                        })()}

                      {activeTab === 'reports' && (
                        <ReportsHubView
                          activeSubTab={reportsSubTab}
                          onSubTabChange={(next) => {
                            setReportsSubTab(next);
                          }}
                          onSelectCoin={handleSelectCoin}
                        />
                      )}

                      {activeTab === 'packages' && (
                        <PackagesView onOpenAdmin={isAdmin ? () => navigateTo('admin') : undefined} />
                      )}

                      {activeTab === 'features' && (
                        <FeatureSwitchboardView
                          activeSubTab={featureSwitchboardSubTab}
                          onChangeSubTab={(next) =>
                            navigateTo('features', undefined, undefined, undefined, next)
                          }
                          aiEnabled={aiEnabled}
                          onToggleAiEnabled={(next) => setAiEnabled(next)}
                          longOnlyMode={longOnlyMode}
                          onToggleLongOnlyMode={(next) => handleToggleLongOnlyMode(next)}
                          autoCheckEnabled={autoCheckEnabled}
                          onToggleAutoCheckEnabled={(next) => setAutoCheckEnabled(next)}
                          soundAlertsEnabled={audioAlertsEnabled}
                          onToggleSoundAlertsEnabled={(next) => handleToggleAudioAlerts(next)}
                          onOpenPackages={() => navigateTo('packages')}
                        />
                      )}

                      {activeTab === 'pocketbook' &&
                        (hasFeature('qubrix_pocketbook') ? (
                          <QubrixPocketbookView
                            activeSubTab={pocketbookSubTab}
                            onChangeSubTab={(next) =>
                              navigateTo('pocketbook', undefined, undefined, undefined, next)
                            }
                            overview={overview}
                            summaries={summaries}
                            alphaOverview={alphaOverview}
                            stockOverview={stockOverview}
                            paperTrades={paperTrades}
                            versionTag={versionBadge.version}
                            onNavigateTab={(tab) => navigateTo(tab as ActiveTab)}
                            onStartTour={() => {
                              navigateTo('overview');
                              setTourRunNonce((n) => n + 1);
                            }}
                          />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="qubrix_pocketbook"
                            onOpenPackages={() => navigateTo('packages')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'social_studio' &&
                        (hasFeature('social_media_studio') ? (
                          <SocialImageStudioView
                            summaries={summaries}
                            alphaTokens={alphaOverview?.tokens ?? []}
                            stockSummaries={stockSummaries}
                          />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="social_media_studio"
                            onOpenPackages={() => navigateTo('packages')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'help' &&
                        (hasFeature('support_help_center') ? (
                          <MemberPortalView activeSubTab={portalSubTab} hideSubNav />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="support_help_center"
                            onOpenPackages={() => navigateTo('packages')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'questionnaires' &&
                        (hasFeature('support_help_center') || isAdmin ? (
                          <QuestionnairesView
                            activeSubTab={isAdmin ? questionnaireSubTab : 'member'}
                          />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="support_help_center"
                            onOpenPackages={() => navigateTo('packages')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'bos' &&
                        (isAdmin || isSupportRole || isAppTester ? (
                          <BosWorkspaceView activeSubTab={bosSubTab} />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="market_overview"
                            title="Business Operating System Restricted"
                            onOpenPackages={() => navigateTo('overview')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'hrm' &&
                        (isAdmin || isSupportRole || isAppTester ? (
                          <HrmWorkspaceView
                            activeSubTab={hrmSubTab}
                            onWriteLetterForEmployee={(emp) => {
                              setLetterPrefillEmployee(emp);
                              navigateTo('letters', undefined, undefined, undefined, 'composer');
                            }}
                          />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="market_overview"
                            title="HRM Workspace Restricted"
                            onOpenPackages={() => navigateTo('overview')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'letters' &&
                        (isAdmin || isSupportRole || isAppTester ? (
                          <LetterheadStudioView
                            activeSubTab={lettersSubTab}
                            isAdmin={isAdmin}
                            prefillEmployee={letterPrefillEmployee}
                            onConsumePrefillEmployee={() => setLetterPrefillEmployee(null)}
                          />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="market_overview"
                            title="Official Letters & Pads Restricted"
                            onOpenPackages={() => navigateTo('overview')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'chat' &&
                        (isAdmin || isSupportRole || isAppTester ? (
                          <EmployeeChatView
                            selectedChannelSlug={chatChannelSlug}
                            onSelectChannelSlug={(slug) => setChatChannelSlug(slug)}
                          />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="market_overview"
                            title="Employee Chat Restricted"
                            onOpenPackages={() => navigateTo('overview')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'erp_suite' &&
                        (isAdmin || isSupportRole || isAppTester ? (
                          <EnterpriseSuiteView
                            moduleKey={erpModuleKey}
                            submoduleId={erpSubmoduleId}
                            onSelectModule={(mk, sid) => {
                              setErpModuleKey(mk);
                              setErpSubmoduleId(sid);
                            }}
                            onSelectSubmodule={(sid) => setErpSubmoduleId(sid)}
                            isAdmin={isAdmin}
                          />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="market_overview"
                            title="Business Operating System Restricted"
                            onOpenPackages={() => navigateTo('overview')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'ai_workforce' &&
                        (isAdmin || isSupportRole || isAppTester ? (
                          <AiWorkforceHubView
                            activeSubTab={aiWorkforceSubTab}
                            onSelectSubTab={(t) => setAiWorkforceSubTab(t)}
                            isAdmin={isAdmin}
                          />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="market_overview"
                            title="AI Workforce Restricted"
                            onOpenPackages={() => navigateTo('overview')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'support' &&
                        (isSupportRole || isAdmin ? (
                          <div className="space-y-6">
                            {supportDeskView === 'tickets' && <SupportTicketsTab />}
                            {supportDeskView === 'team' && (
                              <TeamPerformanceTab
                                onNavigateToTickets={() => setSupportDeskView('tickets')}
                              />
                            )}
                            {supportDeskView === 'diagnostics' && (
                              <>
                            <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
                              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.07] pb-4">
                                <div>
                                  <h2 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                                    <ShieldCheck className="w-5 h-5 text-cyan-500 dark:text-cyan-400" />
                                    Support Operations Desk &amp; Member Diagnostics
                                  </h2>
                                  <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Inspect member tiers, payment verification logs, and record support resolution notes without altering Admin kill-switches.
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <div className="relative">
                                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                    <input
                                      type="text"
                                      value={supportSearch}
                                      onChange={(e) => setSupportSearch(e.target.value)}
                                      placeholder="Search email, role, or plan..."
                                      className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={loadSupportDiagnostics}
                                    disabled={supportRefreshing}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
                                  >
                                    <RefreshCw className={`w-3.5 h-3.5 ${supportRefreshing ? 'animate-spin' : ''}`} />
                                    Refresh
                                  </button>
                                </div>
                              </div>

                              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                                      <th className="py-2.5 px-3.5">Member</th>
                                      <th className="py-2.5 px-3.5">Role</th>
                                      <th className="py-2.5 px-3.5">Package</th>
                                      <th className="py-2.5 px-3.5">Plan Expiry</th>
                                      <th className="py-2.5 px-3.5">Status</th>
                                      <th className="py-2.5 px-3.5">Last Active</th>
                                      <th className="py-2.5 px-3.5 text-right">Notes</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
                                    {supportMembers
                                      .filter((m) => {
                                        const q = supportSearch.trim().toLowerCase();
                                        if (!q) return true;
                                        return (
                                          m.email.toLowerCase().includes(q) ||
                                          (m.displayName || '').toLowerCase().includes(q) ||
                                          m.packageSlug.toLowerCase().includes(q) ||
                                          m.role.toLowerCase().includes(q)
                                        );
                                      })
                                      .map((m) => (
                                        <tr
                                          key={m.id}
                                          className={`even:bg-slate-50/50 dark:even:bg-white/[0.02] ${
                                            supportSelectedUserId === m.id ? 'bg-sky-500/[0.08]' : ''
                                          }`}
                                        >
                                          <td className="py-2.5 px-3.5 font-sans">
                                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                                              {m.displayName || m.email.split('@')[0]}
                                            </div>
                                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                              {m.email}
                                            </div>
                                          </td>
                                          <td className="py-2.5 px-3.5 uppercase">{m.role}</td>
                                          <td className="py-2.5 px-3.5 uppercase text-sky-600 dark:text-sky-300">
                                            {m.packageSlug}
                                          </td>
                                          <td className="py-2.5 px-3.5">
                                            {m.subscriptionExpiresAt
                                              ? new Date(m.subscriptionExpiresAt).toLocaleDateString()
                                              : '—'}
                                          </td>
                                          <td className="py-2.5 px-3.5">
                                            <span className={m.isSuspended ? 'text-rose-500' : 'text-emerald-500'}>
                                              {m.isSuspended ? 'SUSPENDED' : 'ACTIVE'}
                                            </span>
                                          </td>
                                          <td className="py-2.5 px-3.5 text-slate-500">
                                            {formatTimestamp(m.lastActiveAt)}
                                          </td>
                                          <td className="py-2.5 px-3.5 text-right">
                                            <button
                                              type="button"
                                              onClick={() => setSupportSelectedUserId(m.id)}
                                              className="px-2 py-1 rounded border border-sky-500/35 bg-sky-500/10 text-[11px] font-sans font-medium text-sky-700 dark:text-sky-200 hover:bg-sky-500/20 whitespace-nowrap"
                                            >
                                              Select Member
                                            </button>
                                          </td>
                                        </tr>
                                      ))}
                                  </tbody>
                                </table>
                              </div>
                            </section>

                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                              {/* Support Ticket & Resolution Notes */}
                              <section className="lg:col-span-7 p-5 sm:p-6 rounded-xl qb-panel space-y-4">
                                <div className="flex items-center justify-between">
                                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    Member Support Notes &amp; Resolution Queue ({supportNotes.length})
                                  </h3>
                                  <span className="text-[11px] font-mono text-slate-500">
                                    Open: {supportNotes.filter((n) => n.status === 'open').length}
                                  </span>
                                </div>

                                <form onSubmit={handleCreateSupportNote} className="space-y-3 p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08]">
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <select
                                      value={supportSelectedUserId}
                                      onChange={(e) => setSupportSelectedUserId(e.target.value ? Number(e.target.value) : '')}
                                      className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                                    >
                                      {supportMembers.map((m) => (
                                        <option key={m.id} value={m.id}>
                                          {m.email} ({m.packageSlug.toUpperCase()})
                                        </option>
                                      ))}
                                    </select>
                                    <select
                                      value={supportNoteCategory}
                                      onChange={(e) =>
                                        setSupportNoteCategory(
                                          e.target.value as 'billing' | 'access' | 'technical' | 'general'
                                        )
                                      }
                                      className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                                    >
                                      <option value="billing">Billing &amp; Checkout</option>
                                      <option value="access">Access &amp; Entitlements</option>
                                      <option value="technical">Technical Issue</option>
                                      <option value="general">General Note</option>
                                    </select>
                                  </div>
                                  <div className="flex flex-col sm:flex-row gap-2">
                                    <input
                                      type="text"
                                      value={supportNoteText}
                                      onChange={(e) => setSupportNoteText(e.target.value)}
                                      placeholder="Log investigation finding, payment reference, or resolution step..."
                                      maxLength={600}
                                      className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                                    />
                                    <button
                                      type="submit"
                                      disabled={supportSavingNote || !supportSelectedUserId || !supportNoteText.trim()}
                                      className="px-3.5 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 whitespace-nowrap shrink-0"
                                    >
                                      {supportSavingNote ? 'Saving...' : 'Add Support Note'}
                                    </button>
                                  </div>
                                </form>

                                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                                  {supportNotes.length === 0 ? (
                                    <div className="py-6 text-center text-xs text-slate-500">
                                      No support notes logged yet. Select a member above to start a resolution thread.
                                    </div>
                                  ) : (
                                    supportNotes.map((n) => {
                                      const member = supportMembers.find((m) => m.id === n.targetUserId);
                                      return (
                                        <div
                                          key={n.id}
                                          className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#080C14] flex flex-wrap items-start justify-between gap-2"
                                        >
                                          <div className="space-y-1 flex-1 min-w-[200px]">
                                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                                {member?.email || `User #${n.targetUserId}`}
                                              </span>
                                              <span className="uppercase text-sky-600 dark:text-sky-300">
                                                {n.category}
                                              </span>
                                              <span className="text-slate-400">· by {n.authorEmail}</span>
                                            </div>
                                            <p className="text-xs text-slate-700 dark:text-slate-200">{n.note}</p>
                                            <div className="text-[10px] font-mono text-slate-400">
                                              {formatTimestamp(n.updatedAt)}
                                            </div>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => handleToggleSupportNoteStatus(n)}
                                            className={`px-2.5 py-1 rounded border text-[10px] font-mono font-semibold uppercase whitespace-nowrap shrink-0 ${
                                              n.status === 'resolved'
                                                ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                : 'border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                            }`}
                                          >
                                            {n.status === 'resolved' ? 'Resolved ✓' : 'Open · Mark Resolved'}
                                          </button>
                                        </div>
                                      );
                                    })
                                  )}
                                </div>
                              </section>

                              {/* Recent Billing & Upgrade Audit */}
                              <section className="lg:col-span-5 p-5 sm:p-6 rounded-xl qb-panel space-y-4">
                                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  Payment Verification &amp; Upgrade Audit
                                </h3>
                                <div className="space-y-2 max-h-96 overflow-y-auto pr-1 text-xs">
                                  {supportPayments.map((p) => {
                                    const member = supportMembers.find((m) => m.id === p.userId);
                                    return (
                                      <div
                                        key={`pay-${p.id}`}
                                        className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#070B12] space-y-1"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                            {member?.email || `User #${p.userId}`}
                                          </span>
                                          <span
                                            className={`font-mono text-[10px] uppercase font-semibold ${
                                              p.status === 'completed'
                                                ? 'text-emerald-600 dark:text-emerald-400'
                                                : 'text-amber-600 dark:text-amber-300'
                                            }`}
                                          >
                                            {p.paymentMethod} · {p.status}
                                          </span>
                                        </div>
                                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                          <span>
                                            {p.packageSlug.toUpperCase()} ({p.billingCycle}) · ${p.amountUsd}
                                          </span>
                                          <span>{formatTimestamp(p.createdAt)}</span>
                                        </div>
                                        {p.txOrSessionRef && (
                                          <div className="text-[10px] font-mono text-slate-400 truncate" title={p.txOrSessionRef}>
                                            Ref: {p.txOrSessionRef}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}

                                  {supportUpgradeRequests.slice(0, 8).map((r) => {
                                    const member = supportMembers.find((m) => m.id === r.userId);
                                    return (
                                      <div
                                        key={`req-${r.id}`}
                                        className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#080C14] space-y-1"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                            {member?.email || `User #${r.userId}`}
                                          </span>
                                          <span className="font-mono text-[10px] uppercase text-sky-600 dark:text-sky-300">
                                            Req: {r.requestedPackageSlug} ({r.status})
                                          </span>
                                        </div>
                                        {r.note && (
                                          <div className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                                            {r.note}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}

                                  {supportPayments.length === 0 && supportUpgradeRequests.length === 0 && (
                                    <div className="py-6 text-center text-xs text-slate-500">
                                      No checkout payments or upgrade requests logged yet.
                                    </div>
                                  )}
                                </div>
                              </section>
                            </div>
                              </>
                            )}
                          </div>
                        ) : (
                          <FeatureLockedPanel
                            featureKey="market_overview"
                            title="Support Diagnostics Restricted"
                            onOpenPackages={() => navigateTo('overview')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'growth' &&
                        (isAdmin ? (
                          <GrowthHubView
                            activeSubTab={growthSubTab}
                            onChangeSubTab={(sub) => navigateTo('growth', undefined, undefined, sub)}
                            hideSubNav
                            onOpenMailForMembers={(ids) => {
                              setPendingMailSelection({ userIds: ids, nonce: Date.now() });
                              navigateTo('admin', undefined, 'mail');
                            }}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                            canGoForward={canGoForward}
                            nextPageLabel={nextLabel}
                            onGoForward={handleGoForward}
                            onReturnToOverview={() => navigateTo('overview')}
                          />
                        ) : (
                          <FeatureLockedPanel
                            featureKey="market_overview"
                            title="Business & Growth Workspace Restricted"
                            onOpenPackages={() => navigateTo('overview')}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                          />
                        ))}

                      {activeTab === 'admin' &&
                        (isAdmin ? (
                          <AdminControlView
                            activeSubTab={adminSubTab}
                            onChangeSubTab={(sub) => navigateTo('admin', undefined, sub)}
                            hideSubNav
                            onOpenSupportDesk={() => {
                              setSupportDeskView('tickets');
                              navigateTo('support');
                            }}
                            onOpenFeatureSwitchboard={() =>
                              navigateTo('features', undefined, undefined, undefined, 'all')
                            }
                            onOpenBillingDesk={() =>
                              navigateTo('growth', undefined, undefined, 'billing')
                            }
                            initialCustomMailSelection={pendingMailSelection}
                            canGoBack={canGoBack}
                            previousPageLabel={prevLabel}
                            onGoBack={handleGoBack}
                            canGoForward={canGoForward}
                            nextPageLabel={nextLabel}
                            onGoForward={handleGoForward}
                            onReturnToOverview={() => navigateTo('overview')}
                          />
                        ) : (
                          <div className="max-w-2xl mx-auto my-8 p-6 sm:p-8 rounded-xl qb-panel space-y-5">
                            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-white/[0.07] pb-4">
                              <div className="space-y-1">
                                <div className="text-xs font-mono text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
                                  <Crown className="w-3.5 h-3.5" />
                                  <span>ADMIN ONLY CONTROL CENTER</span>
                                </div>
                                <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50">
                                  Administrator Privileges Required
                                </h2>
                              </div>
                            </div>
                            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                              {isAppTester
                                ? 'Your account is running in AppTester Mode: all trading, crypto, stock, and research modules are unlocked, while Admin Control operations remain restricted to the platform Owner Admin.'
                                : 'The Admin Control Center is restricted exclusively to authorized Owner Admin accounts.'}
                            </p>
                            <div className="pt-2 border-t border-slate-200 dark:border-white/[0.07] flex items-center gap-3">
                              {canGoBack && (
                                <button
                                  type="button"
                                  onClick={handleGoBack}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-medium transition-colors"
                                >
                                  <ArrowLeft className="w-3.5 h-3.5 text-sky-600 dark:text-sky-300" />
                                  <span>{prevLabel ? `Back to ${prevLabel}` : 'Back to Previous Page'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => navigateTo('overview')}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500"
                              >
                                <Home className="w-3.5 h-3.5" />
                                <span>Go to Overview</span>
                              </button>
                            </div>
                          </div>
                        ))}

                {activeTab === 'settings' && (
                  <SettingsView
                    summaries={summaries}
                    loading={loading}
                    wsLive={wsLive}
                    lastScanAt={lastScanAt}
                    longOnlyMode={effectiveLongOnlyMode}
                    onToggleLongOnlyMode={handleToggleLongOnlyMode}
                    aiEnabled={aiEnabled}
                    onToggleAiEnabled={(nextVal) =>
                      setAiEnabled((prev) => (typeof nextVal === 'boolean' ? nextVal : !prev))
                    }
                    audioAlertsEnabled={audioAlertsEnabled}
                    onToggleAudioAlerts={handleToggleAudioAlerts}
                    autoCheckEnabled={autoCheckEnabled}
                    onToggleAutoCheck={() => setAutoCheckEnabled((prev) => !prev)}
                    autoCheckIntervalSec={autoCheckIntervalSec}
                    onChangeIntervalSec={(sec) => {
                      userChangedIntervalRef.current = true;
                      setAutoCheckIntervalSec(sec);
                    }}
                    onTriggerScanNow={handleManualCheckNow}
                    onWeightsUpdated={handleManualCheckNow}
                    onNavigate={(tab) => navigateTo(tab)}
                    onRestartTour={() => {
                      navigateTo('overview');
                      setTourRunNonce((n) => n + 1);
                    }}
                    onChannelsUpdated={(heatPct, pushEnabled) => {
                      setMaxPortfolioHeatPct(heatPct);
                      setPushAlertsEnabled(pushEnabled);
                    }}
                  />
                )}

                {activeTab === 'models' && (
                  <ModelRegistryView onNavigateTab={(tab) => navigateTo(tab as ActiveTab)} />
                )}

                {activeTab === 'version' && <VersionRoadmapView />}
                      </div>
                    </Suspense>
                  </AppErrorBoundary>
                </>
              );
            })()}
          </div>
        </main>
      </div>

      {/* Global Command Palette Modal (Ctrl+K / Cmd+K) */}
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPaletteModal
            isOpen={commandPaletteOpen}
            onClose={() => setCommandPaletteOpen(false)}
            summaries={summaries}
            stockSummaries={stockSummaries}
            alerts={userAlerts}
            navItems={orderedNavItems}
            cryptoAllowed={cryptoSuiteEnabled}
            stockAllowed={stockSuiteEnabled}
            onSelectCoin={handleSelectCoin}
            onSelectStock={handleSelectStock}
            onNavigateTab={(tabId) => navigateTo(tabId as ActiveTab)}
          />
        </Suspense>
      )}

      {/* Price Alert Configuration & Management Modal */}
      <PriceAlertModal
        isOpen={alertModalState.open}
        initialSymbol={alertModalState.symbol}
        initialAssetClass={alertModalState.assetClass}
        initialTab={alertModalState.tab}
        summaries={summaries}
        stockSummaries={stockSummaries}
        alerts={userAlerts}
        isAuthenticated={Boolean(user)}
        onSignIn={signIn}
        onClose={() => setAlertModalState((prev) => ({ ...prev, open: false }))}
        onCreateAlert={handleCreateAlert}
        onDeleteAlert={handleDeleteAlert}
        onSelectCoin={(sym) => {
          setAlertModalState((prev) => ({ ...prev, open: false }));
          handleSelectCoin(sym);
        }}
        onSelectStock={(sym) => {
          setAlertModalState((prev) => ({ ...prev, open: false }));
          handleSelectStock(sym);
        }}
      />

      {liveAlertToast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-22 right-5 z-50 max-w-sm rounded-xl border p-3.5 shadow-2xl shadow-slate-900/20 dark:shadow-black/70 backdrop-blur-md flex items-start gap-3 ${
            liveAlertToast.direction === 'bullish'
              ? 'border-emerald-500/40 bg-emerald-50/95 dark:bg-[#071412]/95 text-emerald-950 dark:text-emerald-100'
              : 'border-rose-500/40 bg-rose-50/95 dark:bg-[#17090F]/95 text-rose-950 dark:text-rose-100'
          }`}
        >
          <Bell
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              liveAlertToast.direction === 'bullish' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-xs font-semibold flex items-center gap-2">
              <span>Price Alert Triggered · {liveAlertToast.symbol}</span>
              {audioAlertsEnabled && <Volume2 className="w-3 h-3 text-sky-600 dark:text-sky-300" />}
            </div>
            <p className="text-[11px] text-slate-700 dark:text-slate-200 font-mono leading-relaxed whitespace-pre-line">
              {liveAlertToast.message}
            </p>
            <div className="flex items-center gap-3 pt-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  if (liveAlertToast.assetClass === 'stock') {
                    handleSelectStock(liveAlertToast.symbol);
                  } else {
                    handleSelectCoin(liveAlertToast.symbol);
                  }
                  setLiveAlertToast(null);
                }}
                className="font-semibold text-sky-300 hover:text-sky-200"
              >
                Open {liveAlertToast.symbol} Chart
              </button>
              <button
                type="button"
                onClick={() => setLiveAlertToast(null)}
                className="text-slate-400 hover:text-slate-200"
              >
                Dismiss
              </button>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close alert notification"
            onClick={() => setLiveAlertToast(null)}
            className="text-slate-400 hover:text-slate-200 p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <Suspense fallback={null}>
        <OnboardingTour
          enabled={Boolean(user && session)}
          runNonce={tourRunNonce}
          activeTab={activeTab}
          onSwitchTab={(tab) => navigateTo(tab as ActiveTab)}
          canAccessTab={(tab) => {
            if (tab === 'features' || tab === 'pocketbook') return true;
            if (!cryptoSuiteEnabled) return false;
            if (tab === 'overview') return hasFeature('market_overview');
            if (
              tab === 'explorer' ||
              tab === 'alpha_explorer' ||
              tab === 'alpha_predictor'
            ) {
              return hasFeature('market_explorer');
            }
            if (tab === 'alpha_radar') {
              return hasFeature('bull_bear_radar');
            }
            return hasFeature('ai_market_scanner');
          }}
          onDownloadPocketbookPdf={() => {
            void import('./utils/qubrixManualPdf.ts').then(({ generateQubrixPocketbookPdf }) => {
              generateQubrixPocketbookPdf({
                context: {
                  overview,
                  summaries,
                  alphaOverview,
                  stockOverview,
                  paperTrades,
                  packages: session?.packages ?? [],
                  features: [],
                  versionTag: versionBadge.version,
                },
                preset: 'full',
                theme: theme === 'dark' ? 'terminal_dark' : 'editorial_light',
                includeScreenshots: true,
                includeShowcasePlan: true,
                includePackagesMatrix: true,
              });
            });
          }}
        />
      </Suspense>

      <Suspense fallback={null}>
        <QubiCompanionWidget
          mode="workspace"
          overview={overview}
          summaries={summaries}
          alphaOverview={alphaOverview}
          longOnlyMode={longOnlyMode}
          onSelectCoin={(sym) => handleSelectCoin(sym)}
          onNavigate={(tabId) => navigateTo(tabId as ActiveTab)}
        />
      </Suspense>

      <OfflineIndicator />

      {/* Mobile Bottom Navigation Bar — Thumb-zone access (< 768px) */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 pb-safe bg-white/95 dark:bg-[#090D16]/95 backdrop-blur-md border-t border-[#E2E8F0] dark:border-slate-400/[0.16]"
      >
        <div className="grid grid-cols-5 h-[52px]">
          {[
            {
              key: 'overview',
              label: 'Home',
              icon: Home,
              active: activeTab === 'overview',
              onClick: () => navigateTo('overview'),
            },
            {
              key: 'bullbear',
              label: 'Radar',
              icon: Flame,
              active: activeTab === 'bullbear' || activeTab === 'alpha_radar',
              onClick: () => navigateTo('bullbear'),
            },
            {
              key: 'reports',
              label: 'Reports',
              icon: FileText,
              active: activeTab === 'reports',
              onClick: () => navigateTo('reports', undefined, undefined, undefined, 'repeated_sl'),
            },
            {
              key: 'tickets',
              label: 'Tickets',
              icon: LifeBuoy,
              active: activeTab === 'help' || activeTab === 'support',
              onClick: () => navigateTo('help', undefined, undefined, undefined, 'tickets'),
            },
            {
              key: 'menu',
              label: 'Menu',
              icon: Menu,
              active: mobileMenuOpen,
              onClick: () => setMobileMenuOpen(true),
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                  item.active
                    ? 'text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="text-[10px] font-medium leading-none tracking-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <CustomizeSidebarModal
        open={customizeSidebarOpen}
        onClose={() => setCustomizeSidebarOpen(false)}
        items={customizerItems}
        prefs={navPrefs}
        onSave={handleSaveNavPrefs}
        onReset={handleResetNavPrefs}
      />
    </div>
  );
}

const AgencyAwareRoot: React.FC = () => {
  const { workspace } = useAgencyAuth();
  if (workspace) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#06090F] flex items-center justify-center text-xs text-slate-400">Loading partner portal...</div>}>
        <AgencyPortalView />
      </Suspense>
    );
  }
  return (
    <AccessControlProvider>
      <FirebaseAuthGate>
        <PersonalPasswordGate>
          <TerminalWorkspace />
        </PersonalPasswordGate>
      </FirebaseAuthGate>
    </AccessControlProvider>
  );
};

export default function App() {
  return (
    <AppErrorBoundary>
      <SiteAccessProvider>
        <AuthProvider>
          <AgencyAuthProvider>
            <AgencyAwareRoot />
          </AgencyAuthProvider>
        </AuthProvider>
      </SiteAccessProvider>
    </AppErrorBoundary>
  );
}
