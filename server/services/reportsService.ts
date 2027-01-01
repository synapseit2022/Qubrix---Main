import AdmZip from 'adm-zip';
import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { desc, gte, lte, and, eq, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminAuditLogs,
  alerts,
  bullBearCalls,
  couponCodes,
  emailCampaigns,
  feedbackItems,
  forecastSnapshots,
  marketingAgencies,
  paperTrades,
  subscriptionPayments,
  supportTickets,
} from '../../src/db/schema.ts';
import {
  MIN_TRADE_PROFIT_PCT,
  meetsMinProfitThreshold,
} from '../../src/utils/bullBearClassifier.ts';
import {
  addPdfRunningChrome,
  drawKpiCardGrid,
  drawReportMasthead,
  drawSectionHeading,
  ensureSpace,
  getPdfDirectionalColor,
  getPdfStatusColor,
  sanitizePdfText,
  type PdfKpiCardSpec,
  type PdfRgb,
} from '../../src/utils/qubrixPdfTheme.ts';

export type ReportTypeId =
  | 'repeated_stop_loss'
  | 'all_signals_ledger'
  | 'winning_tp_hits'
  | 'asset_performance'
  | 'daily_summary'
  | 'forecast_accuracy'
  | 'support_tickets_summary'
  | 'platform_executive_brief'
  | 'long_vs_short_bias'
  | 'horizon_matrix'
  | 'open_pending_signals'
  | 'high_confidence_audit'
  | 'drawdown_streak_audit'
  | 'market_class_comparison'
  | 'weekly_performance_digest'
  | 'paper_trading_journal'
  | 'price_alerts_log'
  | 'subscriptions_revenue_ledger'
  | 'email_campaigns_report'
  | 'coupons_usage_report'
  | 'agency_partners_report'
  | 'feedback_roadmap_report'
  | 'admin_audit_trail';

export type ReportExportFormat = 'xlsx' | 'pdf' | 'docx' | 'csv' | 'json';

export interface ReportColumnDef {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  format?: 'text' | 'number' | 'price' | 'pct' | 'date' | 'status';
  defaultVisible: boolean;
}

export interface ReportCatalogItem {
  id: ReportTypeId;
  title: string;
  shortTitle: string;
  description: string;
  category:
    | 'Risk & Audit'
    | 'Signals & Performance'
    | 'Forecasts'
    | 'Portfolio'
    | 'Billing & Growth'
    | 'Operations'
    | 'Executive';
  staffOnly?: boolean;
  columns: ReportColumnDef[];
}

export interface ReportFilterInput {
  reportType?: ReportTypeId;
  assetClass?: 'all' | 'crypto' | 'alpha' | 'stock';
  direction?: 'all' | 'bullish' | 'bearish';
  days?: number | 'all';
  dateFrom?: string;
  dateTo?: string;
  statuses?: string[];
  symbols?: string[];
  search?: string;
  minFailures?: number;
  includeMissed?: boolean;
  minReturnPct?: number | null;
  maxReturnPct?: number | null;
  horizon?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  limit?: number;
  selectedColumns?: string[];
  customTitle?: string;
  customNotes?: string;
}

export interface ReportKpi {
  label: string;
  value: string;
  tone?: 'neutral' | 'positive' | 'negative' | 'warning';
}

export interface FailedCallDetail {
  id: number;
  symbol: string;
  pair: string;
  assetClass: string;
  direction: string;
  status: string;
  horizon: string;
  entryPrice: number;
  goalPrice: number;
  stopLossPrice: number;
  settledPrice: number | null;
  returnPct: number | null;
  expectedChangePct: number;
  probabilityScore: number;
  announcementRef: string | null;
  createdAt: string;
  gradedAt: string | null;
}

export interface RepeatedStopLossRow {
  symbol: string;
  pair: string;
  assetClass: string;
  totalGraded: number;
  stopHitCount: number;
  missedCount: number;
  totalFailCount: number;
  tp1HitCount: number;
  tp2HitCount: number;
  dirCorrectCount: number;
  winRatePct: number;
  failRatePct: number;
  avgReturnPct: number;
  avgLossPct: number;
  worstReturnPct: number;
  totalReturnPct: number;
  maxFailStreak: number;
  lastStatus: string;
  lastFailAt: string;
  riskTier: 'CRITICAL' | 'HIGH' | 'WATCH';
  recentFailures: FailedCallDetail[];
}

export interface GeneratedReportResult {
  reportType: ReportTypeId;
  title: string;
  subtitle: string;
  generatedAt: string;
  feeFloorPct: number;
  kpis: ReportKpi[];
  columns: ReportColumnDef[];
  allColumns: ReportColumnDef[];
  rows: Array<Record<string, string | number | boolean | null>>;
  totalMatched: number;
  appliedFilters: Record<string, string | number | boolean | string[]>;
  notes: string[];
}

export const REPORT_CATALOG: ReportCatalogItem[] = [
  {
    id: 'repeated_stop_loss',
    title: 'Repeated Stop-Loss & Failed Coins Audit',
    shortTitle: 'Repeated SL Audit',
    description:
      'Flags coins and tickers that hit stop-loss or missed target multiple times, with failure streaks, worst drawdown, win/loss ratio, and recent failed trade drilldowns.',
    category: 'Risk & Audit',
    columns: [
      { key: 'symbol', label: 'Symbol', align: 'left', format: 'text', defaultVisible: true },
      { key: 'assetClass', label: 'Market', align: 'center', format: 'text', defaultVisible: true },
      { key: 'riskTier', label: 'Risk Tier', align: 'center', format: 'status', defaultVisible: true },
      { key: 'stopHitCount', label: 'SL Hits', align: 'right', format: 'number', defaultVisible: true },
      { key: 'missedCount', label: 'Missed', align: 'right', format: 'number', defaultVisible: true },
      { key: 'totalFailCount', label: 'Total Fails', align: 'right', format: 'number', defaultVisible: true },
      { key: 'totalGraded', label: 'Graded Calls', align: 'right', format: 'number', defaultVisible: true },
      { key: 'failRatePct', label: 'Fail Rate %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'winRatePct', label: 'Win Rate %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'maxFailStreak', label: 'Max Streak', align: 'right', format: 'number', defaultVisible: true },
      { key: 'avgLossPct', label: 'Avg Loss %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'worstReturnPct', label: 'Worst %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'totalReturnPct', label: 'Net Return %', align: 'right', format: 'pct', defaultVisible: false },
      { key: 'tp1HitCount', label: 'TP1 Hits', align: 'right', format: 'number', defaultVisible: false },
      { key: 'tp2HitCount', label: 'TP2 Hits', align: 'right', format: 'number', defaultVisible: false },
      { key: 'lastStatus', label: 'Last Fail Status', align: 'center', format: 'status', defaultVisible: false },
      { key: 'lastFailAt', label: 'Last Failed At', align: 'left', format: 'date', defaultVisible: true },
    ],
  },
  {
    id: 'all_signals_ledger',
    title: 'Full Trade Signals Ledger',
    shortTitle: 'Signals Ledger',
    description:
      'Complete chronological ledger of all quantitative signals clearing the >0.20% exchange-fee floor, including entry, TP1, TP2, SL, status, and locked return.',
    category: 'Signals & Performance',
    columns: [
      { key: 'id', label: 'ID', align: 'right', format: 'number', defaultVisible: false },
      { key: 'symbol', label: 'Symbol', align: 'left', format: 'text', defaultVisible: true },
      { key: 'assetClass', label: 'Market', align: 'center', format: 'text', defaultVisible: true },
      { key: 'direction', label: 'Side', align: 'center', format: 'status', defaultVisible: true },
      { key: 'horizon', label: 'Horizon', align: 'center', format: 'text', defaultVisible: true },
      { key: 'status', label: 'Status', align: 'center', format: 'status', defaultVisible: true },
      { key: 'entryPrice', label: 'Entry', align: 'right', format: 'price', defaultVisible: true },
      { key: 'goalPrice', label: 'TP1', align: 'right', format: 'price', defaultVisible: true },
      { key: 'stretchGoalPrice', label: 'TP2', align: 'right', format: 'price', defaultVisible: false },
      { key: 'stopLossPrice', label: 'Stop Loss', align: 'right', format: 'price', defaultVisible: true },
      { key: 'settledPrice', label: 'Settled', align: 'right', format: 'price', defaultVisible: false },
      { key: 'expectedChangePct', label: 'Target %', align: 'right', format: 'pct', defaultVisible: false },
      { key: 'returnPct', label: 'Return %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'probabilityScore', label: 'Prob %', align: 'right', format: 'number', defaultVisible: false },
      { key: 'createdAt', label: 'Created At', align: 'left', format: 'date', defaultVisible: true },
      { key: 'gradedAt', label: 'Graded At', align: 'left', format: 'date', defaultVisible: false },
    ],
  },
  {
    id: 'winning_tp_hits',
    title: 'Winning TP1 & TP2 Profit Hits Report',
    shortTitle: 'Winning TP Hits',
    description:
      'Verified winning setups that reached TP1 (Goal Hit) or TP2 (Stretch Goal Hit) with realized percentage moves and timing.',
    category: 'Signals & Performance',
    columns: [
      { key: 'symbol', label: 'Symbol', align: 'left', format: 'text', defaultVisible: true },
      { key: 'assetClass', label: 'Market', align: 'center', format: 'text', defaultVisible: true },
      { key: 'direction', label: 'Side', align: 'center', format: 'status', defaultVisible: true },
      { key: 'status', label: 'Outcome', align: 'center', format: 'status', defaultVisible: true },
      { key: 'horizon', label: 'Horizon', align: 'center', format: 'text', defaultVisible: true },
      { key: 'entryPrice', label: 'Entry', align: 'right', format: 'price', defaultVisible: true },
      { key: 'goalPrice', label: 'TP1 Target', align: 'right', format: 'price', defaultVisible: true },
      { key: 'stretchGoalPrice', label: 'TP2 Target', align: 'right', format: 'price', defaultVisible: true },
      { key: 'settledPrice', label: 'Achieved Price', align: 'right', format: 'price', defaultVisible: false },
      { key: 'returnPct', label: 'Return %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'probabilityScore', label: 'Prob %', align: 'right', format: 'number', defaultVisible: false },
      { key: 'achievedAt', label: 'Achieved At', align: 'left', format: 'date', defaultVisible: true },
    ],
  },
  {
    id: 'asset_performance',
    title: 'Per-Coin Win / Loss & ROI Scorecard',
    shortTitle: 'Coin Scorecard',
    description:
      'Aggregated accuracy scorecard ranking every coin and ticker by total calls, TP hits, stop-loss hits, win rate, and cumulative return.',
    category: 'Signals & Performance',
    columns: [
      { key: 'symbol', label: 'Symbol', align: 'left', format: 'text', defaultVisible: true },
      { key: 'assetClass', label: 'Market', align: 'center', format: 'text', defaultVisible: true },
      { key: 'totalCalls', label: 'Total Calls', align: 'right', format: 'number', defaultVisible: true },
      { key: 'gradedCalls', label: 'Graded', align: 'right', format: 'number', defaultVisible: true },
      { key: 'tp1HitCount', label: 'TP1', align: 'right', format: 'number', defaultVisible: true },
      { key: 'tp2HitCount', label: 'TP2', align: 'right', format: 'number', defaultVisible: true },
      { key: 'stopHitCount', label: 'SL Hits', align: 'right', format: 'number', defaultVisible: true },
      { key: 'missedCount', label: 'Missed', align: 'right', format: 'number', defaultVisible: false },
      { key: 'winRatePct', label: 'Win Rate %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'avgReturnPct', label: 'Avg Return %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'totalReturnPct', label: 'Cumulative %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'bestReturnPct', label: 'Best %', align: 'right', format: 'pct', defaultVisible: false },
      { key: 'worstReturnPct', label: 'Worst %', align: 'right', format: 'pct', defaultVisible: false },
    ],
  },
  {
    id: 'daily_summary',
    title: 'Daily Signal Performance Summary',
    shortTitle: 'Daily Summary',
    description:
      'Day-by-day rollup of signal volume, TP1/TP2 hits, stop-loss hits, missed setups, win rate, and average locked return.',
    category: 'Signals & Performance',
    columns: [
      { key: 'date', label: 'Date', align: 'left', format: 'text', defaultVisible: true },
      { key: 'totalSignals', label: 'Signals', align: 'right', format: 'number', defaultVisible: true },
      { key: 'graded', label: 'Graded', align: 'right', format: 'number', defaultVisible: true },
      { key: 'tp1Hits', label: 'TP1 Hits', align: 'right', format: 'number', defaultVisible: true },
      { key: 'tp2Hits', label: 'TP2 Hits', align: 'right', format: 'number', defaultVisible: true },
      { key: 'stopHits', label: 'SL Hits', align: 'right', format: 'number', defaultVisible: true },
      { key: 'missed', label: 'Missed', align: 'right', format: 'number', defaultVisible: true },
      { key: 'winRatePct', label: 'Win Rate %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'avgReturnPct', label: 'Avg Return %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'netReturnPct', label: 'Net Return %', align: 'right', format: 'pct', defaultVisible: true },
    ],
  },
  {
    id: 'forecast_accuracy',
    title: 'ML Horizon Forecast Accuracy Report',
    shortTitle: 'Forecast Accuracy',
    description:
      'Evaluates stored machine-learning forecast snapshots by horizon and market, including direction hit rate, average absolute error, and TP/SL outcomes.',
    category: 'Forecasts',
    columns: [
      { key: 'symbol', label: 'Symbol', align: 'left', format: 'text', defaultVisible: true },
      { key: 'assetClass', label: 'Market', align: 'center', format: 'text', defaultVisible: true },
      { key: 'horizon', label: 'Horizon', align: 'center', format: 'text', defaultVisible: true },
      { key: 'modelName', label: 'Model', align: 'left', format: 'text', defaultVisible: true },
      { key: 'totalForecasts', label: 'Samples', align: 'right', format: 'number', defaultVisible: true },
      { key: 'directionCorrectRate', label: 'Dir Acc %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'avgAbsErrorPct', label: 'Avg Err %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'tp1Count', label: 'TP1 Hit', align: 'right', format: 'number', defaultVisible: true },
      { key: 'slCount', label: 'SL Hit', align: 'right', format: 'number', defaultVisible: true },
      { key: 'avgConfidence', label: 'Avg Conf %', align: 'right', format: 'number', defaultVisible: true },
    ],
  },
  {
    id: 'support_tickets_summary',
    title: 'Support Desk Tickets & SLA Summary',
    shortTitle: 'Support Tickets',
    description:
      'Operational summary of member support tickets by department, category, priority, and resolution status (staff/admin access only).',
    category: 'Operations',
    staffOnly: true,
    columns: [
      { key: 'ticketNumber', label: 'Ticket #', align: 'left', format: 'text', defaultVisible: true },
      { key: 'subject', label: 'Subject', align: 'left', format: 'text', defaultVisible: true },
      { key: 'departmentName', label: 'Department', align: 'left', format: 'text', defaultVisible: true },
      { key: 'category', label: 'Category', align: 'center', format: 'text', defaultVisible: true },
      { key: 'priority', label: 'Priority', align: 'center', format: 'status', defaultVisible: true },
      { key: 'status', label: 'Status', align: 'center', format: 'status', defaultVisible: true },
      { key: 'userEmail', label: 'Requester', align: 'left', format: 'text', defaultVisible: false },
      { key: 'assignedAgentEmail', label: 'Assigned To', align: 'left', format: 'text', defaultVisible: true },
      { key: 'createdAt', label: 'Opened At', align: 'left', format: 'date', defaultVisible: true },
      { key: 'resolvedAt', label: 'Resolved At', align: 'left', format: 'date', defaultVisible: false },
    ],
  },
  {
    id: 'platform_executive_brief',
    title: 'Qubrix Executive Platform Brief',
    shortTitle: 'Executive Brief',
    description:
      'Cross-platform executive snapshot summarizing signal counts, win/loss ratios, repeat stop-loss alerts, forecast accuracy, and operational metrics.',
    category: 'Executive',
    columns: [
      { key: 'section', label: 'Domain', align: 'left', format: 'text', defaultVisible: true },
      { key: 'metric', label: 'Metric', align: 'left', format: 'text', defaultVisible: true },
      { key: 'value', label: 'Current Value', align: 'right', format: 'text', defaultVisible: true },
      { key: 'benchmark', label: 'Policy / Target', align: 'left', format: 'text', defaultVisible: true },
      { key: 'notes', label: 'Operational Notes', align: 'left', format: 'text', defaultVisible: true },
    ],
  },
  {
    id: 'long_vs_short_bias',
    title: 'Long vs. Short Direction Performance',
    shortTitle: 'Long vs Short',
    description:
      'Compares bullish (LONG) vs bearish (SHORT) signal accuracy, stop-loss frequency, TP hit rates, and average realized return segmented by market.',
    category: 'Signals & Performance',
    columns: [
      { key: 'assetClass', label: 'Market', align: 'center', format: 'text', defaultVisible: true },
      { key: 'direction', label: 'Side', align: 'center', format: 'status', defaultVisible: true },
      { key: 'totalCalls', label: 'Total Calls', align: 'right', format: 'number', defaultVisible: true },
      { key: 'gradedCalls', label: 'Graded', align: 'right', format: 'number', defaultVisible: true },
      { key: 'tp1Hits', label: 'TP1 Hits', align: 'right', format: 'number', defaultVisible: true },
      { key: 'tp2Hits', label: 'TP2 Hits', align: 'right', format: 'number', defaultVisible: true },
      { key: 'stopHits', label: 'SL Hits', align: 'right', format: 'number', defaultVisible: true },
      { key: 'winRatePct', label: 'Win Rate %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'avgReturnPct', label: 'Avg Return %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'netReturnPct', label: 'Net Return %', align: 'right', format: 'pct', defaultVisible: true },
    ],
  },
  {
    id: 'horizon_matrix',
    title: 'Timeframe Horizon Effectiveness Matrix',
    shortTitle: 'Horizon Matrix',
    description:
      'Benchmarks signal performance across each timeframe horizon (1h, 4h, 24h, 7d, etc.) showing win rate, SL rate, and average return per setup.',
    category: 'Forecasts',
    columns: [
      { key: 'horizon', label: 'Horizon', align: 'center', format: 'text', defaultVisible: true },
      { key: 'totalCalls', label: 'Total Calls', align: 'right', format: 'number', defaultVisible: true },
      { key: 'gradedCalls', label: 'Graded', align: 'right', format: 'number', defaultVisible: true },
      { key: 'tp1Hits', label: 'TP1', align: 'right', format: 'number', defaultVisible: true },
      { key: 'tp2Hits', label: 'TP2', align: 'right', format: 'number', defaultVisible: true },
      { key: 'stopHits', label: 'SL Hits', align: 'right', format: 'number', defaultVisible: true },
      { key: 'missed', label: 'Missed', align: 'right', format: 'number', defaultVisible: true },
      { key: 'winRatePct', label: 'Win Rate %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'avgReturnPct', label: 'Avg Return %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'avgTargetPct', label: 'Avg Target %', align: 'right', format: 'pct', defaultVisible: false },
    ],
  },
  {
    id: 'open_pending_signals',
    title: 'Active & Pending Open Signals Watchlist',
    shortTitle: 'Open Watchlist',
    description:
      'Live snapshot of currently open PENDING setups above the >0.20% fee floor, complete with entry, TP1/TP2, stop-loss, reward-to-risk ratio, and expiry.',
    category: 'Signals & Performance',
    columns: [
      { key: 'symbol', label: 'Symbol', align: 'left', format: 'text', defaultVisible: true },
      { key: 'assetClass', label: 'Market', align: 'center', format: 'text', defaultVisible: true },
      { key: 'direction', label: 'Side', align: 'center', format: 'status', defaultVisible: true },
      { key: 'horizon', label: 'Horizon', align: 'center', format: 'text', defaultVisible: true },
      { key: 'entryPrice', label: 'Entry', align: 'right', format: 'price', defaultVisible: true },
      { key: 'goalPrice', label: 'TP1', align: 'right', format: 'price', defaultVisible: true },
      { key: 'stretchGoalPrice', label: 'TP2', align: 'right', format: 'price', defaultVisible: false },
      { key: 'stopLossPrice', label: 'Stop Loss', align: 'right', format: 'price', defaultVisible: true },
      { key: 'expectedChangePct', label: 'Target %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'riskReward', label: 'R:R', align: 'right', format: 'number', defaultVisible: true },
      { key: 'probabilityScore', label: 'Prob %', align: 'right', format: 'number', defaultVisible: true },
      { key: 'targetTimestamp', label: 'Target Time', align: 'left', format: 'date', defaultVisible: false },
      { key: 'createdAt', label: 'Opened At', align: 'left', format: 'date', defaultVisible: true },
    ],
  },
  {
    id: 'high_confidence_audit',
    title: 'High-Confidence (>=70%) Signal Audit',
    shortTitle: 'High-Conf Audit',
    description:
      'Tests whether Qubrix high-probability setups (>=70% score) actually deliver superior win rates and lower stop-loss rates than baseline calls.',
    category: 'Risk & Audit',
    columns: [
      { key: 'symbol', label: 'Symbol', align: 'left', format: 'text', defaultVisible: true },
      { key: 'assetClass', label: 'Market', align: 'center', format: 'text', defaultVisible: true },
      { key: 'direction', label: 'Side', align: 'center', format: 'status', defaultVisible: true },
      { key: 'probabilityScore', label: 'Prob %', align: 'right', format: 'number', defaultVisible: true },
      { key: 'status', label: 'Outcome', align: 'center', format: 'status', defaultVisible: true },
      { key: 'horizon', label: 'Horizon', align: 'center', format: 'text', defaultVisible: true },
      { key: 'entryPrice', label: 'Entry', align: 'right', format: 'price', defaultVisible: true },
      { key: 'goalPrice', label: 'TP1', align: 'right', format: 'price', defaultVisible: false },
      { key: 'stopLossPrice', label: 'SL', align: 'right', format: 'price', defaultVisible: false },
      { key: 'returnPct', label: 'Return %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'gradedAt', label: 'Graded At', align: 'left', format: 'date', defaultVisible: true },
    ],
  },
  {
    id: 'drawdown_streak_audit',
    title: 'Worst Losses & Drawdown Trade Log',
    shortTitle: 'Worst Drawdowns',
    description:
      'Ranks individual STOP_HIT and MISSED calls from largest drawdown to smallest, exposing exact entry, stop, settled price, and percentage loss.',
    category: 'Risk & Audit',
    columns: [
      { key: 'symbol', label: 'Symbol', align: 'left', format: 'text', defaultVisible: true },
      { key: 'assetClass', label: 'Market', align: 'center', format: 'text', defaultVisible: true },
      { key: 'direction', label: 'Side', align: 'center', format: 'status', defaultVisible: true },
      { key: 'status', label: 'Failure Type', align: 'center', format: 'status', defaultVisible: true },
      { key: 'horizon', label: 'Horizon', align: 'center', format: 'text', defaultVisible: true },
      { key: 'entryPrice', label: 'Entry', align: 'right', format: 'price', defaultVisible: true },
      { key: 'stopLossPrice', label: 'Stop Loss', align: 'right', format: 'price', defaultVisible: true },
      { key: 'settledPrice', label: 'Settled', align: 'right', format: 'price', defaultVisible: true },
      { key: 'returnPct', label: 'Loss %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'probabilityScore', label: 'Prob %', align: 'right', format: 'number', defaultVisible: false },
      { key: 'gradedAt', label: 'Failed At', align: 'left', format: 'date', defaultVisible: true },
    ],
  },
  {
    id: 'market_class_comparison',
    title: 'Market Class Benchmark (Crypto vs Alpha vs Equities)',
    shortTitle: 'Market Benchmark',
    description:
      'Executive side-by-side comparison of Crypto, Alpha Zone, and US Equities across total signals, win rate, stop-loss rate, and average return.',
    category: 'Executive',
    columns: [
      { key: 'assetClass', label: 'Market Class', align: 'left', format: 'text', defaultVisible: true },
      { key: 'totalCalls', label: 'Total Calls', align: 'right', format: 'number', defaultVisible: true },
      { key: 'gradedCalls', label: 'Graded', align: 'right', format: 'number', defaultVisible: true },
      { key: 'pendingCalls', label: 'Open', align: 'right', format: 'number', defaultVisible: true },
      { key: 'tp1Hits', label: 'TP1', align: 'right', format: 'number', defaultVisible: true },
      { key: 'tp2Hits', label: 'TP2', align: 'right', format: 'number', defaultVisible: true },
      { key: 'stopHits', label: 'SL Hits', align: 'right', format: 'number', defaultVisible: true },
      { key: 'winRatePct', label: 'Win Rate %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'slRatePct', label: 'SL Rate %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'avgReturnPct', label: 'Avg Return %', align: 'right', format: 'pct', defaultVisible: true },
    ],
  },
  {
    id: 'weekly_performance_digest',
    title: 'Weekly Performance Rollup Digest',
    shortTitle: 'Weekly Digest',
    description:
      'Week-by-week summary report built for community updates, Telegram recaps, and stakeholder reviews with win rate and cumulative return.',
    category: 'Signals & Performance',
    columns: [
      { key: 'weekLabel', label: 'Week Start', align: 'left', format: 'text', defaultVisible: true },
      { key: 'totalSignals', label: 'Signals', align: 'right', format: 'number', defaultVisible: true },
      { key: 'graded', label: 'Graded', align: 'right', format: 'number', defaultVisible: true },
      { key: 'tp1Hits', label: 'TP1 Hits', align: 'right', format: 'number', defaultVisible: true },
      { key: 'tp2Hits', label: 'TP2 Hits', align: 'right', format: 'number', defaultVisible: true },
      { key: 'stopHits', label: 'SL Hits', align: 'right', format: 'number', defaultVisible: true },
      { key: 'missed', label: 'Missed', align: 'right', format: 'number', defaultVisible: true },
      { key: 'winRatePct', label: 'Win Rate %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'avgReturnPct', label: 'Avg Return %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'netReturnPct', label: 'Net Return %', align: 'right', format: 'pct', defaultVisible: true },
    ],
  },
  {
    id: 'paper_trading_journal',
    title: 'My Paper Trading Journal Export',
    shortTitle: 'Paper Journal',
    description:
      'Personal export of your own paper trades including entry/exit prices, leverage, SL/TP, R-multiples, realized PnL, close reason, and trade notes.',
    category: 'Portfolio',
    columns: [
      { key: 'symbol', label: 'Symbol', align: 'left', format: 'text', defaultVisible: true },
      { key: 'assetClass', label: 'Market', align: 'center', format: 'text', defaultVisible: true },
      { key: 'side', label: 'Side', align: 'center', format: 'status', defaultVisible: true },
      { key: 'status', label: 'Status', align: 'center', format: 'status', defaultVisible: true },
      { key: 'entryPrice', label: 'Entry', align: 'right', format: 'price', defaultVisible: true },
      { key: 'exitPrice', label: 'Exit', align: 'right', format: 'price', defaultVisible: true },
      { key: 'sizeUsd', label: 'Size USD', align: 'right', format: 'price', defaultVisible: true },
      { key: 'leverage', label: 'Lev', align: 'right', format: 'number', defaultVisible: false },
      { key: 'realizedPnlUsd', label: 'PnL USD', align: 'right', format: 'price', defaultVisible: true },
      { key: 'realizedPnlPct', label: 'PnL %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'realizedRMultiple', label: 'R-Mult', align: 'right', format: 'number', defaultVisible: false },
      { key: 'closeReason', label: 'Close Reason', align: 'center', format: 'text', defaultVisible: true },
      { key: 'openedAt', label: 'Opened At', align: 'left', format: 'date', defaultVisible: false },
    ],
  },
  {
    id: 'price_alerts_log',
    title: 'My Watchlist & Price Alerts Log',
    shortTitle: 'Price Alerts Log',
    description:
      'Exports your configured price and quantitative alert rules, thresholds, active/triggered states, timeframes, and email delivery settings.',
    category: 'Portfolio',
    columns: [
      { key: 'symbol', label: 'Symbol', align: 'left', format: 'text', defaultVisible: true },
      { key: 'assetClass', label: 'Market', align: 'center', format: 'text', defaultVisible: true },
      { key: 'conditionType', label: 'Condition', align: 'left', format: 'text', defaultVisible: true },
      { key: 'threshold', label: 'Threshold', align: 'right', format: 'price', defaultVisible: true },
      { key: 'timeframe', label: 'TF', align: 'center', format: 'text', defaultVisible: true },
      { key: 'isActive', label: 'Active', align: 'center', format: 'text', defaultVisible: true },
      { key: 'notifyEmail', label: 'Email', align: 'center', format: 'text', defaultVisible: false },
      { key: 'triggeredAt', label: 'Triggered At', align: 'left', format: 'date', defaultVisible: true },
      { key: 'createdAt', label: 'Created At', align: 'left', format: 'date', defaultVisible: true },
    ],
  },
  {
    id: 'subscriptions_revenue_ledger',
    title: 'Subscriptions & Billing Revenue Ledger',
    shortTitle: 'Revenue Ledger',
    description:
      'Staff finance ledger of subscription payments, invoices, billing cycles, payment channels, coupons used, and settlement status.',
    category: 'Billing & Growth',
    staffOnly: true,
    columns: [
      { key: 'invoiceNumber', label: 'Invoice #', align: 'left', format: 'text', defaultVisible: true },
      { key: 'packageSlug', label: 'Package', align: 'center', format: 'text', defaultVisible: true },
      { key: 'billingCycle', label: 'Cycle', align: 'center', format: 'text', defaultVisible: true },
      { key: 'paymentMethod', label: 'Method', align: 'center', format: 'text', defaultVisible: true },
      { key: 'amountUsd', label: 'Amount USD', align: 'right', format: 'price', defaultVisible: true },
      { key: 'status', label: 'Status', align: 'center', format: 'status', defaultVisible: true },
      { key: 'couponCode', label: 'Coupon', align: 'left', format: 'text', defaultVisible: false },
      { key: 'network', label: 'Network', align: 'center', format: 'text', defaultVisible: false },
      { key: 'createdAt', label: 'Created At', align: 'left', format: 'date', defaultVisible: true },
    ],
  },
  {
    id: 'email_campaigns_report',
    title: 'Marketing Email Campaigns Delivery Report',
    shortTitle: 'Email Campaigns',
    description:
      'Tracks SMTP marketing blasts including audience segment, recipient count, sent/failed totals, delivery success %, and campaign status.',
    category: 'Billing & Growth',
    staffOnly: true,
    columns: [
      { key: 'subject', label: 'Subject', align: 'left', format: 'text', defaultVisible: true },
      { key: 'audienceFilter', label: 'Audience', align: 'center', format: 'text', defaultVisible: true },
      { key: 'recipientCount', label: 'Recipients', align: 'right', format: 'number', defaultVisible: true },
      { key: 'sentCount', label: 'Sent', align: 'right', format: 'number', defaultVisible: true },
      { key: 'failedCount', label: 'Failed', align: 'right', format: 'number', defaultVisible: true },
      { key: 'deliveryRatePct', label: 'Delivery %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'status', label: 'Status', align: 'center', format: 'status', defaultVisible: true },
      { key: 'sentAt', label: 'Sent At', align: 'left', format: 'date', defaultVisible: true },
    ],
  },
  {
    id: 'coupons_usage_report',
    title: 'Coupon Codes & Redemption Summary',
    shortTitle: 'Coupon Usage',
    description:
      'Monitors promo and access coupons, discount %, max uses, redeemed counts, remaining quota, and expiration dates.',
    category: 'Billing & Growth',
    staffOnly: true,
    columns: [
      { key: 'code', label: 'Code', align: 'left', format: 'text', defaultVisible: true },
      { key: 'label', label: 'Label', align: 'left', format: 'text', defaultVisible: true },
      { key: 'couponType', label: 'Type', align: 'center', format: 'text', defaultVisible: true },
      { key: 'discountPct', label: 'Discount %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'targetPackageSlug', label: 'Package', align: 'center', format: 'text', defaultVisible: true },
      { key: 'usedCount', label: 'Used', align: 'right', format: 'number', defaultVisible: true },
      { key: 'maxUses', label: 'Max Uses', align: 'right', format: 'number', defaultVisible: true },
      { key: 'isActive', label: 'Active', align: 'center', format: 'text', defaultVisible: true },
      { key: 'expiresAt', label: 'Expires At', align: 'left', format: 'date', defaultVisible: true },
    ],
  },
  {
    id: 'agency_partners_report',
    title: 'Agency & Affiliate Partners Report',
    shortTitle: 'Agency Partners',
    description:
      'Partner directory with partnership mode, commission %, referral code, click volume, license key quota, approval state, and payout method.',
    category: 'Billing & Growth',
    staffOnly: true,
    columns: [
      { key: 'name', label: 'Agency', align: 'left', format: 'text', defaultVisible: true },
      { key: 'contactEmail', label: 'Email', align: 'left', format: 'text', defaultVisible: false },
      { key: 'partnershipMode', label: 'Mode', align: 'center', format: 'text', defaultVisible: true },
      { key: 'approvalStatus', label: 'Approval', align: 'center', format: 'status', defaultVisible: true },
      { key: 'commissionPct', label: 'Comm %', align: 'right', format: 'pct', defaultVisible: true },
      { key: 'referralCode', label: 'Ref Code', align: 'left', format: 'text', defaultVisible: true },
      { key: 'clicksCount', label: 'Clicks', align: 'right', format: 'number', defaultVisible: true },
      { key: 'licenseKeyQuota', label: 'Key Quota', align: 'right', format: 'number', defaultVisible: true },
      { key: 'payoutMethod', label: 'Payout', align: 'center', format: 'text', defaultVisible: true },
      { key: 'status', label: 'Status', align: 'center', format: 'status', defaultVisible: true },
    ],
  },
  {
    id: 'feedback_roadmap_report',
    title: 'Member Bugs & Feature Feedback Report',
    shortTitle: 'Feedback Log',
    description:
      'Tracks member-submitted bug reports and feature requests sorted by severity, upvotes, status, and admin response progress.',
    category: 'Operations',
    staffOnly: true,
    columns: [
      { key: 'kind', label: 'Type', align: 'center', format: 'text', defaultVisible: true },
      { key: 'title', label: 'Title', align: 'left', format: 'text', defaultVisible: true },
      { key: 'severity', label: 'Severity', align: 'center', format: 'status', defaultVisible: true },
      { key: 'status', label: 'Status', align: 'center', format: 'status', defaultVisible: true },
      { key: 'upvotes', label: 'Upvotes', align: 'right', format: 'number', defaultVisible: true },
      { key: 'authorEmail', label: 'Author', align: 'left', format: 'text', defaultVisible: false },
      { key: 'createdAt', label: 'Submitted At', align: 'left', format: 'date', defaultVisible: true },
    ],
  },
  {
    id: 'admin_audit_trail',
    title: 'Security & Admin Audit Trail',
    shortTitle: 'Audit Trail',
    description:
      'Compliance-ready log of administrative configuration changes, security actions, targets, actor emails, and UTC timestamps.',
    category: 'Operations',
    staffOnly: true,
    columns: [
      { key: 'actorEmail', label: 'Actor', align: 'left', format: 'text', defaultVisible: true },
      { key: 'action', label: 'Action', align: 'left', format: 'text', defaultVisible: true },
      { key: 'target', label: 'Target', align: 'left', format: 'text', defaultVisible: true },
      { key: 'details', label: 'Details', align: 'left', format: 'text', defaultVisible: true },
      { key: 'createdAt', label: 'Timestamp', align: 'left', format: 'date', defaultVisible: true },
    ],
  },
];

function sanitizeSpreadsheetCell(value: unknown): string | number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function safeAscii(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .trim();
}

function xmlEscape(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

function fmtCellDisplay(value: unknown, col: ReportColumnDef): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (col.format === 'pct') {
      return `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
    }
    if (col.format === 'price') {
      if (Math.abs(value) >= 1000) return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      if (Math.abs(value) >= 1) return `$${value.toFixed(4)}`;
      return `$${value.toPrecision(5)}`;
    }
    if (col.format === 'number') {
      return Number.isInteger(value) ? value.toLocaleString('en-US') : value.toFixed(2);
    }
  }
  if (col.format === 'date') {
    const d = new Date(String(value));
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    }
  }
  return String(value);
}

function resolveDateRange(filters: ReportFilterInput): { fromDate: Date | null; toDate: Date | null } {
  let fromDate: Date | null = null;
  let toDate: Date | null = null;

  if (filters.dateFrom) {
    const parsed = new Date(filters.dateFrom);
    if (!Number.isNaN(parsed.getTime())) {
      fromDate = parsed;
    }
  } else if (filters.days && filters.days !== 'all') {
    const d = Number(filters.days);
    if (Number.isFinite(d) && d > 0) {
      fromDate = new Date(Date.now() - d * 24 * 60 * 60 * 1000);
    }
  }

  if (filters.dateTo) {
    const parsed = new Date(filters.dateTo);
    if (!Number.isNaN(parsed.getTime())) {
      // Include end of day if YYYY-MM-DD
      if (filters.dateTo.length <= 10) {
        parsed.setUTCHours(23, 59, 59, 999);
      }
      toDate = parsed;
    }
  }

  return { fromDate, toDate };
}

function parseSymbolsFilter(symbols?: string[]): Set<string> | null {
  if (!Array.isArray(symbols) || symbols.length === 0) return null;
  const normalized = symbols
    .map((s) => String(s || '').trim().toUpperCase())
    .filter(Boolean);
  return normalized.length > 0 ? new Set(normalized) : null;
}

function parseStatusFilter(statuses?: string[]): Set<string> | null {
  if (!Array.isArray(statuses) || statuses.length === 0) return null;
  const normalized = statuses
    .map((s) => String(s || '').trim().toUpperCase())
    .filter(Boolean);
  return normalized.length > 0 ? new Set(normalized) : null;
}

function round2(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function calcCallReturnPct(row: typeof bullBearCalls.$inferSelect): number | null {
  if (typeof row.returnPct === 'number' && Number.isFinite(row.returnPct)) {
    return row.returnPct;
  }
  const refPrice = row.settledPrice;
  if (
    typeof refPrice === 'number' &&
    Number.isFinite(refPrice) &&
    refPrice > 0 &&
    row.entryPrice > 0
  ) {
    const isShort = row.direction === 'bearish';
    const pct = isShort
      ? ((row.entryPrice - refPrice) / row.entryPrice) * 100
      : ((refPrice - row.entryPrice) / row.entryPrice) * 100;
    return Number.isFinite(pct) ? round2(pct) : null;
  }
  return null;
}

async function fetchFilteredCalls(filters: ReportFilterInput) {
  const { fromDate, toDate } = resolveDateRange(filters);
  const conditions = [];

  if (filters.assetClass && filters.assetClass !== 'all') {
    conditions.push(eq(bullBearCalls.assetClass, filters.assetClass));
  }
  if (filters.direction && filters.direction !== 'all') {
    conditions.push(eq(bullBearCalls.direction, filters.direction));
  }
  if (fromDate) {
    conditions.push(gte(bullBearCalls.createdAt, fromDate));
  }
  if (toDate) {
    conditions.push(lte(bullBearCalls.createdAt, toDate));
  }

  const rawRows = await db
    .select()
    .from(bullBearCalls)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(bullBearCalls.createdAt))
    .limit(5000);

  const symbolSet = parseSymbolsFilter(filters.symbols);
  const statusSet = parseStatusFilter(filters.statuses);
  const search = String(filters.search || '').trim().toLowerCase();
  const horizonFilter = String(filters.horizon || '').trim().toLowerCase();

  return rawRows.filter((row) => {
    // Enforce >0.20% exchange-fee profit floor across all reports
    if (
      !meetsMinProfitThreshold({
        entryPrice: row.entryPrice,
        tp1: row.goalPrice,
        expectedChangePct: row.expectedChangePct,
        direction: row.direction,
      })
    ) {
      return false;
    }
    if (symbolSet && !symbolSet.has(row.symbol.toUpperCase())) return false;
    if (statusSet && !statusSet.has(row.status.toUpperCase())) return false;
    if (horizonFilter && horizonFilter !== 'all' && row.horizon.toLowerCase() !== horizonFilter) {
      return false;
    }
    if (search) {
      const hay = `${row.symbol} ${row.pair} ${row.assetClass} ${row.status} ${row.direction}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    const ret = calcCallReturnPct(row);
    if (typeof filters.minReturnPct === 'number' && Number.isFinite(filters.minReturnPct)) {
      if (ret === null || ret < filters.minReturnPct) return false;
    }
    if (typeof filters.maxReturnPct === 'number' && Number.isFinite(filters.maxReturnPct)) {
      if (ret === null || ret > filters.maxReturnPct) return false;
    }
    return true;
  });
}

function isWinningStatus(status: string): boolean {
  return status === 'GOAL_HIT' || status === 'STRETCH_GOAL_HIT' || status === 'DIR_CORRECT';
}

function isTpHitStatus(status: string): boolean {
  return status === 'GOAL_HIT' || status === 'STRETCH_GOAL_HIT';
}

export async function getRepeatedStopLossReport(filters: ReportFilterInput = {}) {
  const minFailures = Math.max(1, Math.min(50, Math.floor(Number(filters.minFailures ?? 2) || 2)));
  const includeMissed = filters.includeMissed !== false;

  const calls = await fetchFilteredCalls({
    ...filters,
    // Always fetch all statuses for accurate win/loss ratios before filtering repeat offenders
    statuses: undefined,
  });

  const gradedCalls = calls.filter((c) => c.status !== 'PENDING');

  // Sort chronologically per coin for streak computation
  const byAsset = new Map<string, Array<typeof bullBearCalls.$inferSelect>>();
  for (const row of gradedCalls) {
    const key = `${row.symbol.toUpperCase()}__${row.assetClass.toLowerCase()}`;
    const list = byAsset.get(key) ?? [];
    list.push(row);
    byAsset.set(key, list);
  }

  let totalStopHits = 0;
  let totalMissed = 0;
  const rows: RepeatedStopLossRow[] = [];

  for (const list of byAsset.values()) {
    // Chronological ascending for streaks
    list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    const first = list[0];
    let stopHitCount = 0;
    let missedCount = 0;
    let tp1HitCount = 0;
    let tp2HitCount = 0;
    let dirCorrectCount = 0;
    let curStreak = 0;
    let maxFailStreak = 0;
    let returnSum = 0;
    let returnCount = 0;
    let lossSum = 0;
    let lossCount = 0;
    let worstReturn = 0;
    let hasWorst = false;
    const failureDetails: FailedCallDetail[] = [];

    for (const c of list) {
      const isStop = c.status === 'STOP_HIT' || c.stopHit === true;
      const isMiss = c.status === 'MISSED';
      const isFail = isStop || (includeMissed && isMiss);
      const ret = calcCallReturnPct(c);

      if (ret !== null) {
        returnSum += ret;
        returnCount += 1;
        if (!hasWorst || ret < worstReturn) {
          worstReturn = ret;
          hasWorst = true;
        }
      }

      if (c.status === 'GOAL_HIT') tp1HitCount += 1;
      else if (c.status === 'STRETCH_GOAL_HIT') tp2HitCount += 1;
      else if (c.status === 'DIR_CORRECT') dirCorrectCount += 1;

      if (isStop) {
        stopHitCount += 1;
        totalStopHits += 1;
      } else if (isMiss) {
        missedCount += 1;
        totalMissed += 1;
      }

      if (isFail) {
        curStreak += 1;
        if (curStreak > maxFailStreak) maxFailStreak = curStreak;
        if (ret !== null) {
          lossSum += ret;
          lossCount += 1;
        }
        failureDetails.push({
          id: c.id,
          symbol: c.symbol,
          pair: c.pair,
          assetClass: c.assetClass,
          direction: c.direction,
          status: c.status,
          horizon: c.horizon,
          entryPrice: c.entryPrice,
          goalPrice: c.goalPrice,
          stopLossPrice: c.stopLossPrice,
          settledPrice: c.settledPrice ?? null,
          returnPct: ret,
          expectedChangePct: c.expectedChangePct,
          probabilityScore: c.probabilityScore,
          announcementRef: c.announcementRef ?? null,
          createdAt: new Date(c.createdAt).toISOString(),
          gradedAt: c.gradedAt ? new Date(c.gradedAt).toISOString() : null,
        });
      } else if (isWinningStatus(c.status)) {
        curStreak = 0;
      }
    }

    const totalFailCount = stopHitCount + (includeMissed ? missedCount : 0);
    if (totalFailCount < minFailures) continue;

    // Recent failures newest first
    failureDetails.sort(
      (a, b) => new Date(b.gradedAt || b.createdAt).getTime() - new Date(a.gradedAt || a.createdAt).getTime()
    );

    const wins = tp1HitCount + tp2HitCount + dirCorrectCount;
    const totalGraded = list.length;
    const failRatePct = totalGraded > 0 ? round2((totalFailCount / totalGraded) * 100) : 0;
    const winRatePct = totalGraded > 0 ? round2((wins / totalGraded) * 100) : 0;
    const riskTier: RepeatedStopLossRow['riskTier'] =
      stopHitCount >= 4 || failRatePct >= 65 || maxFailStreak >= 3
        ? 'CRITICAL'
        : stopHitCount >= 2 || failRatePct >= 45
          ? 'HIGH'
          : 'WATCH';

    rows.push({
      symbol: first.symbol,
      pair: first.pair,
      assetClass: first.assetClass,
      totalGraded,
      stopHitCount,
      missedCount,
      totalFailCount,
      tp1HitCount,
      tp2HitCount,
      dirCorrectCount,
      winRatePct,
      failRatePct,
      avgReturnPct: returnCount > 0 ? round2(returnSum / returnCount) : 0,
      avgLossPct: lossCount > 0 ? round2(lossSum / lossCount) : 0,
      worstReturnPct: hasWorst ? round2(worstReturn) : 0,
      totalReturnPct: round2(returnSum),
      maxFailStreak,
      lastStatus: failureDetails[0]?.status || 'STOP_HIT',
      lastFailAt: failureDetails[0]?.gradedAt || failureDetails[0]?.createdAt || new Date().toISOString(),
      riskTier,
      recentFailures: failureDetails.slice(0, 25),
    });
  }

  const sortBy = String(filters.sortBy || 'totalFailCount');
  const sortDir = filters.sortDir === 'asc' ? 1 : -1;
  rows.sort((a, b) => {
    const av = (a as unknown as Record<string, unknown>)[sortBy];
    const bv = (b as unknown as Record<string, unknown>)[sortBy];
    if (typeof av === 'number' && typeof bv === 'number') {
      if (av !== bv) return (av - bv) * sortDir;
    } else if (typeof av === 'string' && typeof bv === 'string') {
      const cmp = av.localeCompare(bv);
      if (cmp !== 0) return cmp * sortDir;
    }
    return b.stopHitCount - a.stopHitCount || b.failRatePct - a.failRatePct;
  });

  const limit = Math.max(1, Math.min(1000, Math.floor(Number(filters.limit ?? 250) || 250)));
  const sliced = rows.slice(0, limit);

  const avgFailRatePct =
    rows.length > 0 ? round2(rows.reduce((sum, r) => sum + r.failRatePct, 0) / rows.length) : 0;
  const highestFailStreak =
    rows.length > 0 ? Math.max(...rows.map((r) => r.maxFailStreak)) : 0;
  const worstCoinRow = rows.length > 0 ? [...rows].sort((a, b) => b.stopHitCount - a.stopHitCount || b.totalFailCount - a.totalFailCount)[0] : null;
  const criticalCount = rows.filter((r) => r.riskTier === 'CRITICAL').length;

  return {
    generatedAt: new Date().toISOString(),
    feeFloorPct: MIN_TRADE_PROFIT_PCT,
    summary: {
      repeatOffenderCoins: rows.length,
      criticalRiskCoins: criticalCount,
      totalGradedCalls: gradedCalls.length,
      totalStopHits,
      totalMissed,
      avgFailRatePct,
      highestFailStreak,
      worstCoin: worstCoinRow ? worstCoinRow.symbol : '—',
      worstCoinFailures: worstCoinRow ? worstCoinRow.totalFailCount : 0,
      worstCoinStopHits: worstCoinRow ? worstCoinRow.stopHitCount : 0,
    },
    rows: sliced,
    totalMatched: rows.length,
    appliedFilters: {
      assetClass: filters.assetClass || 'all',
      direction: filters.direction || 'all',
      days: filters.days ?? 90,
      minFailures,
      includeMissed,
      search: filters.search || '',
    },
  };
}

function selectColumns(allColumns: ReportColumnDef[], requested?: string[]): ReportColumnDef[] {
  if (!Array.isArray(requested) || requested.length === 0) {
    return allColumns.filter((c) => c.defaultVisible);
  }
  const map = new Map(allColumns.map((c) => [c.key, c]));
  const picked: ReportColumnDef[] = [];
  for (const key of requested) {
    const col = map.get(key);
    if (col && !picked.some((p) => p.key === col.key)) {
      picked.push(col);
    }
  }
  return picked.length > 0 ? picked : allColumns.filter((c) => c.defaultVisible);
}

function sortGenericRows(
  rows: Array<Record<string, string | number | boolean | null>>,
  sortBy?: string,
  sortDir: 'asc' | 'desc' = 'desc'
) {
  if (!sortBy) return rows;
  const dir = sortDir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const av = a[sortBy];
    const bv = b[sortBy];
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
    if (av === null || av === undefined) return 1;
    if (bv === null || bv === undefined) return -1;
    return String(av).localeCompare(String(bv)) * dir;
  });
}

export async function generateCustomReport(
  filters: ReportFilterInput,
  options: { isStaffOrAdmin?: boolean; userId?: number | null } = {}
): Promise<GeneratedReportResult> {
  const reportType: ReportTypeId = REPORT_CATALOG.some((r) => r.id === filters.reportType)
    ? (filters.reportType as ReportTypeId)
    : 'repeated_stop_loss';

  const catalogItem = REPORT_CATALOG.find((r) => r.id === reportType)!;
  if (catalogItem.staffOnly && !options.isStaffOrAdmin) {
    const err = new Error('Staff or administrator access is required for this report.');
    (err as Error & { statusCode?: number }).statusCode = 403;
    throw err;
  }

  const limit = Math.max(1, Math.min(2000, Math.floor(Number(filters.limit ?? 250) || 250)));
  const selectedCols = selectColumns(catalogItem.columns, filters.selectedColumns);
  const generatedAt = new Date().toISOString();
  const title = (filters.customTitle || '').trim() || catalogItem.title;
  const baseNotes = [
    `All signal-based metrics enforce the > ${MIN_TRADE_PROFIT_PCT.toFixed(2)}% exchange-fee minimum profit floor.`,
    'Qubrix analytics represent historical quantitative performance and probabilistic research, not financial advice.',
  ];
  if (filters.customNotes?.trim()) {
    baseNotes.unshift(filters.customNotes.trim().slice(0, 500));
  }

  if (reportType === 'repeated_stop_loss') {
    const sl = await getRepeatedStopLossReport({ ...filters, limit });
    const rows = sl.rows.map((r) => ({
      symbol: r.symbol,
      assetClass: r.assetClass.toUpperCase(),
      riskTier: r.riskTier,
      stopHitCount: r.stopHitCount,
      missedCount: r.missedCount,
      totalFailCount: r.totalFailCount,
      totalGraded: r.totalGraded,
      failRatePct: r.failRatePct,
      winRatePct: r.winRatePct,
      maxFailStreak: r.maxFailStreak,
      avgLossPct: r.avgLossPct,
      worstReturnPct: r.worstReturnPct,
      totalReturnPct: r.totalReturnPct,
      tp1HitCount: r.tp1HitCount,
      tp2HitCount: r.tp2HitCount,
      lastStatus: r.lastStatus,
      lastFailAt: r.lastFailAt,
    }));
    return {
      reportType,
      title,
      subtitle: `Coins with >= ${filters.minFailures ?? 2} failed outcomes (${filters.includeMissed === false ? 'STOP_HIT only' : 'STOP_HIT + MISSED'})`,
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Repeat-Fail Coins', value: String(sl.summary.repeatOffenderCoins), tone: sl.summary.repeatOffenderCoins > 0 ? 'negative' : 'positive' },
        { label: 'Critical Risk Coins', value: String(sl.summary.criticalRiskCoins), tone: sl.summary.criticalRiskCoins > 0 ? 'negative' : 'neutral' },
        { label: 'Total Stop Hits', value: String(sl.summary.totalStopHits), tone: 'warning' },
        { label: 'Worst Coin', value: `${sl.summary.worstCoin} (${sl.summary.worstCoinFailures})`, tone: 'negative' },
        { label: 'Avg Fail Rate', value: `${sl.summary.avgFailRatePct.toFixed(1)}%`, tone: 'warning' },
        { label: 'Max Fail Streak', value: String(sl.summary.highestFailStreak), tone: 'neutral' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched: sl.totalMatched,
      appliedFilters: sl.appliedFilters,
      notes: baseNotes,
    };
  }

  if (reportType === 'all_signals_ledger' || reportType === 'winning_tp_hits') {
    const calls = await fetchFilteredCalls(filters);
    const filtered =
      reportType === 'winning_tp_hits'
        ? calls.filter((c) => isTpHitStatus(c.status))
        : calls;

    let rows: Array<Record<string, string | number | boolean | null>> = filtered.map((c) => ({
      id: c.id,
      symbol: c.symbol,
      assetClass: c.assetClass.toUpperCase(),
      direction: c.direction.toUpperCase(),
      horizon: c.horizon,
      status: c.status,
      entryPrice: c.entryPrice,
      goalPrice: c.goalPrice,
      stretchGoalPrice: c.stretchGoalPrice,
      stopLossPrice: c.stopLossPrice,
      settledPrice: c.settledPrice ?? null,
      expectedChangePct: round2(c.expectedChangePct),
      returnPct: calcCallReturnPct(c),
      probabilityScore: round2(c.probabilityScore),
      createdAt: new Date(c.createdAt).toISOString(),
      achievedAt: c.achievedAt ? new Date(c.achievedAt).toISOString() : (c.gradedAt ? new Date(c.gradedAt).toISOString() : null),
      gradedAt: c.gradedAt ? new Date(c.gradedAt).toISOString() : null,
    }));

    if (filters.sortBy) {
      rows = sortGenericRows(rows, filters.sortBy, filters.sortDir);
    }

    const totalMatched = rows.length;
    rows = rows.slice(0, limit);

    const graded = filtered.filter((c) => c.status !== 'PENDING');
    const tp1 = filtered.filter((c) => c.status === 'GOAL_HIT').length;
    const tp2 = filtered.filter((c) => c.status === 'STRETCH_GOAL_HIT').length;
    const stops = filtered.filter((c) => c.status === 'STOP_HIT').length;
    const returns = filtered
      .map((c) => calcCallReturnPct(c))
      .filter((v): v is number => v !== null);
    const avgRet = returns.length > 0 ? round2(returns.reduce((a, b) => a + b, 0) / returns.length) : 0;
    const winRate =
      graded.length > 0
        ? round2((graded.filter((c) => isWinningStatus(c.status)).length / graded.length) * 100)
        : 0;

    return {
      reportType,
      title,
      subtitle:
        reportType === 'winning_tp_hits'
          ? 'Verified TP1 and TP2 target hits clearing the exchange-fee floor'
          : 'Chronological quantitative signal ledger across selected markets',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis:
        reportType === 'winning_tp_hits'
          ? [
              { label: 'Total TP Wins', value: String(totalMatched), tone: 'positive' },
              { label: 'TP1 Hits', value: String(tp1), tone: 'positive' },
              { label: 'TP2 Stretch Hits', value: String(tp2), tone: 'positive' },
              { label: 'Avg Winning Return', value: `${avgRet > 0 ? '+' : ''}${avgRet.toFixed(2)}%`, tone: 'positive' },
            ]
          : [
              { label: 'Total Signals', value: String(totalMatched), tone: 'neutral' },
              { label: 'Graded Signals', value: String(graded.length), tone: 'neutral' },
              { label: 'TP1 / TP2 Hits', value: `${tp1} / ${tp2}`, tone: 'positive' },
              { label: 'Stop Hits', value: String(stops), tone: stops > 0 ? 'negative' : 'neutral' },
              { label: 'Win Rate', value: `${winRate.toFixed(1)}%`, tone: winRate >= 50 ? 'positive' : 'warning' },
              { label: 'Avg Return', value: `${avgRet > 0 ? '+' : ''}${avgRet.toFixed(2)}%`, tone: avgRet >= 0 ? 'positive' : 'negative' },
            ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched,
      appliedFilters: {
        assetClass: filters.assetClass || 'all',
        direction: filters.direction || 'all',
        days: filters.days ?? 'all',
        statuses: filters.statuses || [],
      },
      notes: baseNotes,
    };
  }

  if (reportType === 'asset_performance') {
    const calls = await fetchFilteredCalls(filters);
    const map = new Map<string, Array<typeof bullBearCalls.$inferSelect>>();
    for (const c of calls) {
      const key = `${c.symbol.toUpperCase()}__${c.assetClass.toLowerCase()}`;
      const list = map.get(key) ?? [];
      list.push(c);
      map.set(key, list);
    }

    let rows: Array<Record<string, string | number | boolean | null>> = [];
    for (const list of map.values()) {
      const first = list[0];
      const graded = list.filter((c) => c.status !== 'PENDING');
      const tp1 = graded.filter((c) => c.status === 'GOAL_HIT').length;
      const tp2 = graded.filter((c) => c.status === 'STRETCH_GOAL_HIT').length;
      const stops = graded.filter((c) => c.status === 'STOP_HIT').length;
      const missed = graded.filter((c) => c.status === 'MISSED').length;
      const wins = graded.filter((c) => isWinningStatus(c.status)).length;
      const returns = graded
        .map((c) => calcCallReturnPct(c))
        .filter((v): v is number => v !== null);
      const totalRet = returns.reduce((a, b) => a + b, 0);
      rows.push({
        symbol: first.symbol,
        assetClass: first.assetClass.toUpperCase(),
        totalCalls: list.length,
        gradedCalls: graded.length,
        tp1HitCount: tp1,
        tp2HitCount: tp2,
        stopHitCount: stops,
        missedCount: missed,
        winRatePct: graded.length > 0 ? round2((wins / graded.length) * 100) : 0,
        avgReturnPct: returns.length > 0 ? round2(totalRet / returns.length) : 0,
        totalReturnPct: round2(totalRet),
        bestReturnPct: returns.length > 0 ? round2(Math.max(...returns)) : 0,
        worstReturnPct: returns.length > 0 ? round2(Math.min(...returns)) : 0,
      });
    }

    rows = sortGenericRows(rows, filters.sortBy || 'totalReturnPct', filters.sortDir || 'desc');
    const totalMatched = rows.length;
    rows = rows.slice(0, limit);

    const best = rows[0];
    return {
      reportType,
      title,
      subtitle: 'Per-asset performance scorecard ranked across selected lookback',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Tracked Coins', value: String(totalMatched), tone: 'neutral' },
        { label: 'Total Calls', value: String(calls.length), tone: 'neutral' },
        {
          label: 'Top Ranked Asset',
          value: best ? `${best.symbol} (${Number(best.totalReturnPct) > 0 ? '+' : ''}${Number(best.totalReturnPct).toFixed(1)}%)` : '—',
          tone: best && Number(best.totalReturnPct) >= 0 ? 'positive' : 'neutral',
        },
        {
          label: 'Avg Win Rate',
          value:
            rows.length > 0
              ? `${(rows.reduce((s, r) => s + Number(r.winRatePct || 0), 0) / rows.length).toFixed(1)}%`
              : '0.0%',
          tone: 'neutral',
        },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched,
      appliedFilters: {
        assetClass: filters.assetClass || 'all',
        direction: filters.direction || 'all',
        days: filters.days ?? 90,
      },
      notes: baseNotes,
    };
  }

  if (reportType === 'daily_summary') {
    const calls = await fetchFilteredCalls(filters);
    const byDay = new Map<string, Array<typeof bullBearCalls.$inferSelect>>();
    for (const c of calls) {
      const day = new Date(c.createdAt).toISOString().slice(0, 10);
      const list = byDay.get(day) ?? [];
      list.push(c);
      byDay.set(day, list);
    }

    let rows: Array<Record<string, string | number | boolean | null>> = [];
    for (const [date, list] of byDay.entries()) {
      const graded = list.filter((c) => c.status !== 'PENDING');
      const tp1 = graded.filter((c) => c.status === 'GOAL_HIT').length;
      const tp2 = graded.filter((c) => c.status === 'STRETCH_GOAL_HIT').length;
      const stops = graded.filter((c) => c.status === 'STOP_HIT').length;
      const missed = graded.filter((c) => c.status === 'MISSED').length;
      const wins = graded.filter((c) => isWinningStatus(c.status)).length;
      const returns = graded
        .map((c) => calcCallReturnPct(c))
        .filter((v): v is number => v !== null);
      const net = returns.reduce((a, b) => a + b, 0);
      rows.push({
        date,
        totalSignals: list.length,
        graded: graded.length,
        tp1Hits: tp1,
        tp2Hits: tp2,
        stopHits: stops,
        missed,
        winRatePct: graded.length > 0 ? round2((wins / graded.length) * 100) : 0,
        avgReturnPct: returns.length > 0 ? round2(net / returns.length) : 0,
        netReturnPct: round2(net),
      });
    }

    rows = sortGenericRows(rows, filters.sortBy || 'date', filters.sortDir || 'desc');
    const totalMatched = rows.length;
    rows = rows.slice(0, limit);

    return {
      reportType,
      title,
      subtitle: 'Daily breakdown of signal volume, TP hits, stop-loss hits, and net return',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Active Days', value: String(totalMatched), tone: 'neutral' },
        { label: 'Total Signals', value: String(calls.length), tone: 'neutral' },
        { label: 'Total TP Hits', value: String(rows.reduce((s, r) => s + Number(r.tp1Hits) + Number(r.tp2Hits), 0)), tone: 'positive' },
        { label: 'Total Stop Hits', value: String(rows.reduce((s, r) => s + Number(r.stopHits), 0)), tone: 'warning' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched,
      appliedFilters: {
        assetClass: filters.assetClass || 'all',
        days: filters.days ?? 90,
      },
      notes: baseNotes,
    };
  }

  if (reportType === 'forecast_accuracy') {
    const { fromDate, toDate } = resolveDateRange(filters);
    const conditions = [];
    if (filters.assetClass && filters.assetClass !== 'all') {
      conditions.push(eq(forecastSnapshots.assetClass, filters.assetClass));
    }
    if (filters.horizon && filters.horizon !== 'all') {
      conditions.push(eq(forecastSnapshots.horizon, filters.horizon));
    }
    if (fromDate) conditions.push(gte(forecastSnapshots.createdAt, fromDate));
    if (toDate) conditions.push(lte(forecastSnapshots.createdAt, toDate));

    const snaps = await db
      .select()
      .from(forecastSnapshots)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(forecastSnapshots.createdAt))
      .limit(3000);

    const search = String(filters.search || '').trim().toLowerCase();
    const symbolSet = parseSymbolsFilter(filters.symbols);
    const grouped = new Map<string, Array<typeof forecastSnapshots.$inferSelect>>();
    for (const s of snaps) {
      if (
        !meetsMinProfitThreshold({
          entryPrice: s.currentPrice,
          tp1: s.takeProfit1,
          expectedChangePct: s.expectedChangePct,
          direction: s.priceIdeaBias || '',
        })
      ) {
        continue;
      }
      if (symbolSet && !symbolSet.has(s.symbol.toUpperCase())) continue;
      if (search && !`${s.symbol} ${s.modelName} ${s.horizon}`.toLowerCase().includes(search)) {
        continue;
      }
      const key = `${s.symbol.toUpperCase()}__${s.assetClass}__${s.horizon}__${s.modelName}`;
      const list = grouped.get(key) ?? [];
      list.push(s);
      grouped.set(key, list);
    }

    let rows: Array<Record<string, string | number | boolean | null>> = [];
    for (const list of grouped.values()) {
      const f = list[0];
      const graded = list.filter((x) => x.gradedAt !== null);
      const dirOk = graded.filter((x) => x.directionCorrect === true).length;
      const errs = graded
        .map((x) => x.absErrorPct)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      const tp1Count = list.filter((x) => x.tp1Hit === true).length;
      const slCount = list.filter((x) => x.slHit === true).length;
      const avgConf = list.reduce((s, x) => s + (x.confidence || 0), 0) / list.length;

      rows.push({
        symbol: f.symbol,
        assetClass: f.assetClass.toUpperCase(),
        horizon: f.horizon,
        modelName: f.modelName,
        totalForecasts: list.length,
        directionCorrectRate: graded.length > 0 ? round2((dirOk / graded.length) * 100) : 0,
        avgAbsErrorPct: errs.length > 0 ? round2(errs.reduce((a, b) => a + b, 0) / errs.length) : 0,
        tp1Count,
        slCount,
        avgConfidence: round2(avgConf),
      });
    }

    rows = sortGenericRows(rows, filters.sortBy || 'totalForecasts', filters.sortDir || 'desc');
    const totalMatched = rows.length;
    rows = rows.slice(0, limit);

    return {
      reportType,
      title,
      subtitle: 'ML model horizon accuracy across stored forecast snapshots',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Model Groups', value: String(totalMatched), tone: 'neutral' },
        { label: 'Total Snapshots', value: String(snaps.length), tone: 'neutral' },
        {
          label: 'Avg Dir Accuracy',
          value:
            rows.length > 0
              ? `${(rows.reduce((s, r) => s + Number(r.directionCorrectRate), 0) / rows.length).toFixed(1)}%`
              : '0.0%',
          tone: 'positive',
        },
        {
          label: 'Avg Abs Error',
          value:
            rows.length > 0
              ? `${(rows.reduce((s, r) => s + Number(r.avgAbsErrorPct), 0) / rows.length).toFixed(2)}%`
              : '0.00%',
          tone: 'neutral',
        },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched,
      appliedFilters: {
        assetClass: filters.assetClass || 'all',
        horizon: filters.horizon || 'all',
        days: filters.days ?? 90,
      },
      notes: baseNotes,
    };
  }

  if (reportType === 'support_tickets_summary') {
    const tickets = await db
      .select()
      .from(supportTickets)
      .orderBy(desc(supportTickets.createdAt))
      .limit(1000);

    const search = String(filters.search || '').trim().toLowerCase();
    const statusSet = parseStatusFilter(filters.statuses);

    let rows: Array<Record<string, string | number | boolean | null>> = tickets
      .filter((t) => {
        if (statusSet && !statusSet.has(t.status.toUpperCase())) return false;
        if (search) {
          const hay = `${t.ticketNumber} ${t.subject} ${t.departmentName} ${t.category} ${t.userEmail}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .map((t) => ({
        ticketNumber: t.ticketNumber,
        subject: t.subject,
        departmentName: t.departmentName,
        category: t.category.toUpperCase(),
        priority: t.priority.toUpperCase(),
        status: t.status.toUpperCase(),
        userEmail: t.userEmail,
        assignedAgentEmail: t.assignedAgentEmail || 'Unassigned',
        createdAt: new Date(t.createdAt).toISOString(),
        resolvedAt: t.resolvedAt ? new Date(t.resolvedAt).toISOString() : null,
      }));

    if (filters.sortBy) {
      rows = sortGenericRows(rows, filters.sortBy, filters.sortDir);
    }

    const totalMatched = rows.length;
    rows = rows.slice(0, limit);
    const openCount = tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length;
    const resolvedCount = tickets.filter((t) => t.status === 'resolved' || t.status === 'closed').length;
    const urgentCount = tickets.filter((t) => t.priority === 'urgent' || t.priority === 'high').length;

    return {
      reportType,
      title,
      subtitle: 'Read-only audit export from Qubrix Support Desk tickets',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Total Tickets', value: String(tickets.length), tone: 'neutral' },
        { label: 'Open / In Progress', value: String(openCount), tone: openCount > 0 ? 'warning' : 'positive' },
        { label: 'Resolved / Closed', value: String(resolvedCount), tone: 'positive' },
        { label: 'High / Urgent', value: String(urgentCount), tone: urgentCount > 0 ? 'negative' : 'neutral' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched,
      appliedFilters: { statuses: filters.statuses || [], search: filters.search || '' },
      notes: ['Exported from live Qubrix Support Desk records.', ...baseNotes],
    };
  }

  if (reportType === 'long_vs_short_bias') {
    const calls = await fetchFilteredCalls(filters);
    const groups = new Map<string, Array<typeof bullBearCalls.$inferSelect>>();
    for (const c of calls) {
      const key = `${c.assetClass.toUpperCase()}__${c.direction.toUpperCase()}`;
      const list = groups.get(key) ?? [];
      list.push(c);
      groups.set(key, list);
    }
    let rows: Array<Record<string, string | number | boolean | null>> = [];
    for (const list of groups.values()) {
      const first = list[0];
      const graded = list.filter((c) => c.status !== 'PENDING');
      const tp1 = graded.filter((c) => c.status === 'GOAL_HIT').length;
      const tp2 = graded.filter((c) => c.status === 'STRETCH_GOAL_HIT').length;
      const stops = graded.filter((c) => c.status === 'STOP_HIT').length;
      const wins = graded.filter((c) => isWinningStatus(c.status)).length;
      const rets = graded.map((c) => calcCallReturnPct(c)).filter((v): v is number => v !== null);
      const net = rets.reduce((a, b) => a + b, 0);
      rows.push({
        assetClass: first.assetClass.toUpperCase(),
        direction: first.direction.toUpperCase(),
        totalCalls: list.length,
        gradedCalls: graded.length,
        tp1Hits: tp1,
        tp2Hits: tp2,
        stopHits: stops,
        winRatePct: graded.length > 0 ? round2((wins / graded.length) * 100) : 0,
        avgReturnPct: rets.length > 0 ? round2(net / rets.length) : 0,
        netReturnPct: round2(net),
      });
    }
    rows = sortGenericRows(rows, filters.sortBy || 'totalCalls', filters.sortDir || 'desc');
    const longs = calls.filter((c) => c.direction === 'bullish');
    const shorts = calls.filter((c) => c.direction === 'bearish');
    return {
      reportType,
      title,
      subtitle: 'Directional win/loss bias breakdown across bullish and bearish signals',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Total Calls', value: String(calls.length), tone: 'neutral' },
        { label: 'Long Calls', value: String(longs.length), tone: 'positive' },
        { label: 'Short Calls', value: String(shorts.length), tone: 'negative' },
        { label: 'Market/Side Groups', value: String(rows.length), tone: 'neutral' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows: rows.slice(0, limit),
      totalMatched: rows.length,
      appliedFilters: { assetClass: filters.assetClass || 'all', days: filters.days ?? 90 },
      notes: baseNotes,
    };
  }

  if (reportType === 'horizon_matrix') {
    const calls = await fetchFilteredCalls(filters);
    const byHorizon = new Map<string, Array<typeof bullBearCalls.$inferSelect>>();
    for (const c of calls) {
      const h = (c.horizon || '24h').toLowerCase();
      const list = byHorizon.get(h) ?? [];
      list.push(c);
      byHorizon.set(h, list);
    }
    let rows: Array<Record<string, string | number | boolean | null>> = [];
    for (const [h, list] of byHorizon.entries()) {
      const graded = list.filter((c) => c.status !== 'PENDING');
      const tp1 = graded.filter((c) => c.status === 'GOAL_HIT').length;
      const tp2 = graded.filter((c) => c.status === 'STRETCH_GOAL_HIT').length;
      const stops = graded.filter((c) => c.status === 'STOP_HIT').length;
      const missed = graded.filter((c) => c.status === 'MISSED').length;
      const wins = graded.filter((c) => isWinningStatus(c.status)).length;
      const rets = graded.map((c) => calcCallReturnPct(c)).filter((v): v is number => v !== null);
      const avgTarget = list.reduce((s, c) => s + Math.abs(c.expectedChangePct || 0), 0) / list.length;
      rows.push({
        horizon: h,
        totalCalls: list.length,
        gradedCalls: graded.length,
        tp1Hits: tp1,
        tp2Hits: tp2,
        stopHits: stops,
        missed,
        winRatePct: graded.length > 0 ? round2((wins / graded.length) * 100) : 0,
        avgReturnPct: rets.length > 0 ? round2(rets.reduce((a, b) => a + b, 0) / rets.length) : 0,
        avgTargetPct: round2(avgTarget),
      });
    }
    rows = sortGenericRows(rows, filters.sortBy || 'winRatePct', filters.sortDir || 'desc');
    return {
      reportType,
      title,
      subtitle: 'Comparative matrix of signal outcomes by timeframe horizon',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Horizons Tracked', value: String(rows.length), tone: 'neutral' },
        { label: 'Total Calls', value: String(calls.length), tone: 'neutral' },
        {
          label: 'Best Horizon',
          value: rows[0] ? `${rows[0].horizon} (${Number(rows[0].winRatePct).toFixed(1)}%)` : '—',
          tone: 'positive',
        },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows: rows.slice(0, limit),
      totalMatched: rows.length,
      appliedFilters: { assetClass: filters.assetClass || 'all', days: filters.days ?? 90 },
      notes: baseNotes,
    };
  }

  if (reportType === 'open_pending_signals') {
    const calls = await fetchFilteredCalls({ ...filters, statuses: ['PENDING'] });
    let rows: Array<Record<string, string | number | boolean | null>> = calls.map((c) => {
      const reward = Math.abs(c.goalPrice - c.entryPrice);
      const risk = Math.abs(c.entryPrice - c.stopLossPrice);
      const rr = risk > 0 ? round2(reward / risk) : 0;
      return {
        symbol: c.symbol,
        assetClass: c.assetClass.toUpperCase(),
        direction: c.direction.toUpperCase(),
        horizon: c.horizon,
        entryPrice: c.entryPrice,
        goalPrice: c.goalPrice,
        stretchGoalPrice: c.stretchGoalPrice,
        stopLossPrice: c.stopLossPrice,
        expectedChangePct: round2(c.expectedChangePct),
        riskReward: rr,
        probabilityScore: round2(c.probabilityScore),
        targetTimestamp: new Date(c.targetTimestamp).toISOString(),
        createdAt: new Date(c.createdAt).toISOString(),
      };
    });
    rows = sortGenericRows(rows, filters.sortBy || 'probabilityScore', filters.sortDir || 'desc');
    return {
      reportType,
      title,
      subtitle: 'All active open PENDING setups clearing the >0.20% exchange-fee floor',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Open Signals', value: String(rows.length), tone: 'neutral' },
        { label: 'Open Longs', value: String(calls.filter((c) => c.direction === 'bullish').length), tone: 'positive' },
        { label: 'Open Shorts', value: String(calls.filter((c) => c.direction === 'bearish').length), tone: 'negative' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows: rows.slice(0, limit),
      totalMatched: rows.length,
      appliedFilters: { assetClass: filters.assetClass || 'all', direction: filters.direction || 'all' },
      notes: baseNotes,
    };
  }

  if (reportType === 'high_confidence_audit') {
    const calls = (await fetchFilteredCalls(filters)).filter(
      (c) => c.status !== 'PENDING' && c.probabilityScore >= 70
    );
    let rows: Array<Record<string, string | number | boolean | null>> = calls.map((c) => ({
      symbol: c.symbol,
      assetClass: c.assetClass.toUpperCase(),
      direction: c.direction.toUpperCase(),
      probabilityScore: round2(c.probabilityScore),
      status: c.status,
      horizon: c.horizon,
      entryPrice: c.entryPrice,
      goalPrice: c.goalPrice,
      stopLossPrice: c.stopLossPrice,
      returnPct: calcCallReturnPct(c),
      gradedAt: c.gradedAt ? new Date(c.gradedAt).toISOString() : new Date(c.createdAt).toISOString(),
    }));
    rows = sortGenericRows(rows, filters.sortBy || 'probabilityScore', filters.sortDir || 'desc');
    const wins = calls.filter((c) => isWinningStatus(c.status)).length;
    const stops = calls.filter((c) => c.status === 'STOP_HIT').length;
    const winRate = calls.length > 0 ? round2((wins / calls.length) * 100) : 0;
    return {
      reportType,
      title,
      subtitle: 'Audit of graded setups with initial probability score >= 70%',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'High-Conf Calls', value: String(calls.length), tone: 'neutral' },
        { label: 'Win Rate', value: `${winRate.toFixed(1)}%`, tone: winRate >= 60 ? 'positive' : 'warning' },
        { label: 'Stop Hits', value: String(stops), tone: stops > 0 ? 'negative' : 'positive' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows: rows.slice(0, limit),
      totalMatched: rows.length,
      appliedFilters: { minProbability: 70, assetClass: filters.assetClass || 'all', days: filters.days ?? 90 },
      notes: baseNotes,
    };
  }

  if (reportType === 'drawdown_streak_audit') {
    const calls = (await fetchFilteredCalls(filters)).filter(
      (c) => c.status === 'STOP_HIT' || c.status === 'MISSED'
    );
    let rows: Array<Record<string, string | number | boolean | null>> = calls.map((c) => ({
      symbol: c.symbol,
      assetClass: c.assetClass.toUpperCase(),
      direction: c.direction.toUpperCase(),
      status: c.status,
      horizon: c.horizon,
      entryPrice: c.entryPrice,
      stopLossPrice: c.stopLossPrice,
      settledPrice: c.settledPrice ?? null,
      returnPct: calcCallReturnPct(c),
      probabilityScore: round2(c.probabilityScore),
      gradedAt: c.gradedAt ? new Date(c.gradedAt).toISOString() : new Date(c.createdAt).toISOString(),
    }));
    rows = sortGenericRows(rows, filters.sortBy || 'returnPct', filters.sortDir || 'asc');
    const losses = rows.map((r) => (typeof r.returnPct === 'number' ? r.returnPct : null)).filter((v): v is number => v !== null);
    const worst = losses.length > 0 ? Math.min(...losses) : 0;
    const avg = losses.length > 0 ? round2(losses.reduce((a, b) => a + b, 0) / losses.length) : 0;
    return {
      reportType,
      title,
      subtitle: 'Individual STOP_HIT and MISSED calls ranked by largest drawdown',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Total Failed Calls', value: String(rows.length), tone: 'negative' },
        { label: 'Worst Drawdown', value: `${worst.toFixed(2)}%`, tone: 'negative' },
        { label: 'Avg Loss', value: `${avg.toFixed(2)}%`, tone: 'warning' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows: rows.slice(0, limit),
      totalMatched: rows.length,
      appliedFilters: { assetClass: filters.assetClass || 'all', days: filters.days ?? 90 },
      notes: baseNotes,
    };
  }

  if (reportType === 'market_class_comparison') {
    const calls = await fetchFilteredCalls(filters);
    const byClass = new Map<string, Array<typeof bullBearCalls.$inferSelect>>();
    for (const c of calls) {
      const cls = c.assetClass.toUpperCase();
      const list = byClass.get(cls) ?? [];
      list.push(c);
      byClass.set(cls, list);
    }
    const rows: Array<Record<string, string | number | boolean | null>> = [];
    for (const [cls, list] of byClass.entries()) {
      const graded = list.filter((c) => c.status !== 'PENDING');
      const pending = list.length - graded.length;
      const tp1 = graded.filter((c) => c.status === 'GOAL_HIT').length;
      const tp2 = graded.filter((c) => c.status === 'STRETCH_GOAL_HIT').length;
      const stops = graded.filter((c) => c.status === 'STOP_HIT').length;
      const wins = graded.filter((c) => isWinningStatus(c.status)).length;
      const rets = graded.map((c) => calcCallReturnPct(c)).filter((v): v is number => v !== null);
      rows.push({
        assetClass: cls,
        totalCalls: list.length,
        gradedCalls: graded.length,
        pendingCalls: pending,
        tp1Hits: tp1,
        tp2Hits: tp2,
        stopHits: stops,
        winRatePct: graded.length > 0 ? round2((wins / graded.length) * 100) : 0,
        slRatePct: graded.length > 0 ? round2((stops / graded.length) * 100) : 0,
        avgReturnPct: rets.length > 0 ? round2(rets.reduce((a, b) => a + b, 0) / rets.length) : 0,
      });
    }
    rows.sort((a, b) => Number(b.totalCalls) - Number(a.totalCalls));
    return {
      reportType,
      title,
      subtitle: 'Comparative benchmark across Crypto, Alpha Zone, and US Equities',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Markets Active', value: String(rows.length), tone: 'neutral' },
        { label: 'Total Calls', value: String(calls.length), tone: 'neutral' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched: rows.length,
      appliedFilters: { days: filters.days ?? 90 },
      notes: baseNotes,
    };
  }

  if (reportType === 'weekly_performance_digest') {
    const calls = await fetchFilteredCalls(filters);
    const byWeek = new Map<string, Array<typeof bullBearCalls.$inferSelect>>();
    for (const c of calls) {
      const dt = new Date(c.createdAt);
      const day = dt.getUTCDay() || 7;
      dt.setUTCDate(dt.getUTCDate() - day + 1);
      const wk = dt.toISOString().slice(0, 10);
      const list = byWeek.get(wk) ?? [];
      list.push(c);
      byWeek.set(wk, list);
    }
    let rows: Array<Record<string, string | number | boolean | null>> = [];
    for (const [weekLabel, list] of byWeek.entries()) {
      const graded = list.filter((c) => c.status !== 'PENDING');
      const tp1 = graded.filter((c) => c.status === 'GOAL_HIT').length;
      const tp2 = graded.filter((c) => c.status === 'STRETCH_GOAL_HIT').length;
      const stops = graded.filter((c) => c.status === 'STOP_HIT').length;
      const missed = graded.filter((c) => c.status === 'MISSED').length;
      const wins = graded.filter((c) => isWinningStatus(c.status)).length;
      const rets = graded.map((c) => calcCallReturnPct(c)).filter((v): v is number => v !== null);
      const net = rets.reduce((a, b) => a + b, 0);
      rows.push({
        weekLabel,
        totalSignals: list.length,
        graded: graded.length,
        tp1Hits: tp1,
        tp2Hits: tp2,
        stopHits: stops,
        missed,
        winRatePct: graded.length > 0 ? round2((wins / graded.length) * 100) : 0,
        avgReturnPct: rets.length > 0 ? round2(net / rets.length) : 0,
        netReturnPct: round2(net),
      });
    }
    rows = sortGenericRows(rows, filters.sortBy || 'weekLabel', filters.sortDir || 'desc');
    return {
      reportType,
      title,
      subtitle: 'Weekly rollup digest of signal performance and risk outcomes',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Weeks Covered', value: String(rows.length), tone: 'neutral' },
        { label: 'Total Signals', value: String(calls.length), tone: 'neutral' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows: rows.slice(0, limit),
      totalMatched: rows.length,
      appliedFilters: { assetClass: filters.assetClass || 'all', days: filters.days ?? 90 },
      notes: baseNotes,
    };
  }

  if (reportType === 'paper_trading_journal') {
    if (!options.userId) {
      return {
        reportType,
        title,
        subtitle: 'Sign in required to export personal paper trades',
        generatedAt,
        feeFloorPct: MIN_TRADE_PROFIT_PCT,
        kpis: [],
        columns: selectedCols,
        allColumns: catalogItem.columns,
        rows: [],
        totalMatched: 0,
        appliedFilters: {},
        notes: baseNotes,
      };
    }
    const tradeRows = await db
      .select()
      .from(paperTrades)
      .where(eq(paperTrades.userId, options.userId))
      .orderBy(desc(paperTrades.openedAt))
      .limit(limit);
    const rows = tradeRows.map((t) => ({
      symbol: t.symbol,
      assetClass: t.assetClass.toUpperCase(),
      side: t.side.toUpperCase(),
      status: t.status.toUpperCase(),
      entryPrice: t.entryPrice,
      exitPrice: t.exitPrice ?? null,
      sizeUsd: t.sizeUsd,
      leverage: t.leverage,
      realizedPnlUsd: t.realizedPnlUsd ?? null,
      realizedPnlPct: t.realizedPnlPct ?? null,
      realizedRMultiple: t.realizedRMultiple ?? null,
      closeReason: t.closeReason,
      openedAt: new Date(t.openedAt).toISOString(),
    }));
    const closed = tradeRows.filter((t) => t.status === 'closed');
    const netUsd = round2(closed.reduce((s, t) => s + (t.realizedPnlUsd || 0), 0));
    return {
      reportType,
      title,
      subtitle: 'Personal paper trading execution journal',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Total Trades', value: String(tradeRows.length), tone: 'neutral' },
        { label: 'Open / Closed', value: `${tradeRows.length - closed.length} / ${closed.length}`, tone: 'neutral' },
        { label: 'Realized PnL', value: `$${netUsd.toFixed(2)}`, tone: netUsd >= 0 ? 'positive' : 'negative' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched: rows.length,
      appliedFilters: { scope: 'my_account' },
      notes: baseNotes,
    };
  }

  if (reportType === 'price_alerts_log') {
    if (!options.userId) {
      return {
        reportType,
        title,
        subtitle: 'Sign in required to export personal price alerts',
        generatedAt,
        feeFloorPct: MIN_TRADE_PROFIT_PCT,
        kpis: [],
        columns: selectedCols,
        allColumns: catalogItem.columns,
        rows: [],
        totalMatched: 0,
        appliedFilters: {},
        notes: baseNotes,
      };
    }
    const alertRows = await db
      .select()
      .from(alerts)
      .where(eq(alerts.userId, options.userId))
      .orderBy(desc(alerts.createdAt))
      .limit(limit);
    const rows = alertRows.map((a) => ({
      symbol: a.symbol,
      assetClass: a.assetClass.toUpperCase(),
      conditionType: a.conditionType,
      threshold: a.threshold,
      timeframe: a.timeframe,
      isActive: a.isActive ? 'Yes' : 'No',
      notifyEmail: a.notifyEmail ? 'Yes' : 'No',
      triggeredAt: a.triggeredAt ? new Date(a.triggeredAt).toISOString() : null,
      createdAt: new Date(a.createdAt).toISOString(),
    }));
    return {
      reportType,
      title,
      subtitle: 'Personal watchlist alerts and trigger configuration log',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Total Rules', value: String(alertRows.length), tone: 'neutral' },
        { label: 'Active', value: String(alertRows.filter((a) => a.isActive).length), tone: 'positive' },
        { label: 'Triggered', value: String(alertRows.filter((a) => a.triggeredAt !== null).length), tone: 'warning' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched: rows.length,
      appliedFilters: { scope: 'my_account' },
      notes: baseNotes,
    };
  }

  if (reportType === 'subscriptions_revenue_ledger') {
    const payRows = await db
      .select()
      .from(subscriptionPayments)
      .orderBy(desc(subscriptionPayments.createdAt))
      .limit(limit);
    const rows = payRows.map((p) => ({
      invoiceNumber: p.invoiceNumber || `PAY-${p.id}`,
      packageSlug: p.packageSlug.toUpperCase(),
      billingCycle: p.billingCycle,
      paymentMethod: p.paymentMethod,
      amountUsd: p.amountUsd,
      status: p.status.toUpperCase(),
      couponCode: p.couponCode || '—',
      network: p.network || '—',
      createdAt: new Date(p.createdAt).toISOString(),
    }));
    const completed = payRows.filter((p) => p.status === 'completed');
    const revUsd = round2(completed.reduce((s, p) => s + (p.amountUsd || 0), 0));
    return {
      reportType,
      title,
      subtitle: 'Subscription billing payments and revenue settlement ledger',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Total Payments', value: String(payRows.length), tone: 'neutral' },
        { label: 'Completed', value: String(completed.length), tone: 'positive' },
        { label: 'Settled Revenue', value: `$${revUsd.toFixed(2)}`, tone: 'positive' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched: rows.length,
      appliedFilters: { scope: 'staff_only' },
      notes: baseNotes,
    };
  }

  if (reportType === 'email_campaigns_report') {
    const campRows = await db
      .select()
      .from(emailCampaigns)
      .orderBy(desc(emailCampaigns.sentAt))
      .limit(limit);
    const rows = campRows.map((c) => ({
      subject: c.subject,
      audienceFilter: c.audienceFilter,
      recipientCount: c.recipientCount,
      sentCount: c.sentCount,
      failedCount: c.failedCount,
      deliveryRatePct: c.recipientCount > 0 ? round2((c.sentCount / c.recipientCount) * 100) : 0,
      status: c.status.toUpperCase(),
      sentAt: new Date(c.sentAt).toISOString(),
    }));
    const totalSent = campRows.reduce((s, c) => s + c.sentCount, 0);
    return {
      reportType,
      title,
      subtitle: 'SMTP marketing email campaigns delivery & failure summary',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Campaigns', value: String(campRows.length), tone: 'neutral' },
        { label: 'Emails Sent', value: String(totalSent), tone: 'positive' },
        { label: 'Failed', value: String(campRows.reduce((s, c) => s + c.failedCount, 0)), tone: 'warning' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched: rows.length,
      appliedFilters: { scope: 'staff_only' },
      notes: baseNotes,
    };
  }

  if (reportType === 'coupons_usage_report') {
    const couponRows = await db
      .select()
      .from(couponCodes)
      .orderBy(desc(couponCodes.createdAt))
      .limit(limit);
    const rows = couponRows.map((c) => ({
      code: c.code,
      label: c.label,
      couponType: c.couponType.toUpperCase(),
      discountPct: c.discountPct,
      targetPackageSlug: c.targetPackageSlug.toUpperCase(),
      usedCount: c.usedCount,
      maxUses: c.maxUses,
      isActive: c.isActive ? 'Yes' : 'No',
      expiresAt: c.expiresAt ? new Date(c.expiresAt).toISOString() : null,
    }));
    return {
      reportType,
      title,
      subtitle: 'Promo and access coupon redemptions summary',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Total Coupons', value: String(couponRows.length), tone: 'neutral' },
        { label: 'Active Coupons', value: String(couponRows.filter((c) => c.isActive).length), tone: 'positive' },
        { label: 'Total Redemptions', value: String(couponRows.reduce((s, c) => s + c.usedCount, 0)), tone: 'neutral' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched: rows.length,
      appliedFilters: { scope: 'staff_only' },
      notes: baseNotes,
    };
  }

  if (reportType === 'agency_partners_report') {
    const agencyRows = await db
      .select()
      .from(marketingAgencies)
      .orderBy(desc(marketingAgencies.createdAt))
      .limit(limit);
    const rows = agencyRows.map((a) => ({
      name: a.name,
      contactEmail: a.contactEmail,
      partnershipMode: a.partnershipMode,
      approvalStatus: a.approvalStatus.toUpperCase(),
      commissionPct: a.commissionPct,
      referralCode: a.referralCode,
      clicksCount: a.clicksCount,
      licenseKeyQuota: a.licenseKeyQuota,
      payoutMethod: a.payoutMethod.toUpperCase(),
      status: a.status.toUpperCase(),
    }));
    return {
      reportType,
      title,
      subtitle: 'Affiliate and agency partners performance & commission settings',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Partners', value: String(agencyRows.length), tone: 'neutral' },
        { label: 'Approved', value: String(agencyRows.filter((a) => a.approvalStatus === 'approved').length), tone: 'positive' },
        { label: 'Total Clicks', value: String(agencyRows.reduce((s, a) => s + a.clicksCount, 0)), tone: 'neutral' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched: rows.length,
      appliedFilters: { scope: 'staff_only' },
      notes: baseNotes,
    };
  }

  if (reportType === 'feedback_roadmap_report') {
    const fbRows = await db
      .select()
      .from(feedbackItems)
      .orderBy(desc(feedbackItems.upvotes), desc(feedbackItems.createdAt))
      .limit(limit);
    const rows = fbRows.map((f) => ({
      kind: f.kind.toUpperCase(),
      title: f.title,
      severity: f.severity.toUpperCase(),
      status: f.status.toUpperCase(),
      upvotes: f.upvotes,
      authorEmail: f.authorEmail,
      createdAt: new Date(f.createdAt).toISOString(),
    }));
    return {
      reportType,
      title,
      subtitle: 'Member-submitted bugs and feature requests ranked by community votes',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Total Items', value: String(fbRows.length), tone: 'neutral' },
        { label: 'Open Bugs', value: String(fbRows.filter((f) => f.kind === 'bug' && f.status !== 'shipped' && f.status !== 'declined').length), tone: 'warning' },
        { label: 'Shipped', value: String(fbRows.filter((f) => f.status === 'shipped').length), tone: 'positive' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched: rows.length,
      appliedFilters: { scope: 'staff_only' },
      notes: baseNotes,
    };
  }

  if (reportType === 'admin_audit_trail') {
    const auditRows = await db
      .select()
      .from(adminAuditLogs)
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(limit);
    const rows = auditRows.map((l) => ({
      actorEmail: l.actorEmail,
      action: l.action,
      target: l.target,
      details: l.details || '—',
      createdAt: new Date(l.createdAt).toISOString(),
    }));
    return {
      reportType,
      title,
      subtitle: 'Administrative security and configuration change log',
      generatedAt,
      feeFloorPct: MIN_TRADE_PROFIT_PCT,
      kpis: [
        { label: 'Log Entries', value: String(auditRows.length), tone: 'neutral' },
      ],
      columns: selectedCols,
      allColumns: catalogItem.columns,
      rows,
      totalMatched: rows.length,
      appliedFilters: { scope: 'staff_only' },
      notes: baseNotes,
    };
  }

  // platform_executive_brief
  const [sl, allCalls, snapCountRes, ticketCountRes] = await Promise.all([
    getRepeatedStopLossReport({ minFailures: 2, includeMissed: true, days: filters.days ?? 90 }),
    fetchFilteredCalls({ ...filters, days: filters.days ?? 90 }),
    db.select({ cnt: sql<number>`count(*)::int` }).from(forecastSnapshots),
    db.select({ cnt: sql<number>`count(*)::int` }).from(supportTickets),
  ]);

  const graded = allCalls.filter((c) => c.status !== 'PENDING');
  const tp1 = graded.filter((c) => c.status === 'GOAL_HIT').length;
  const tp2 = graded.filter((c) => c.status === 'STRETCH_GOAL_HIT').length;
  const stops = graded.filter((c) => c.status === 'STOP_HIT').length;
  const wins = graded.filter((c) => isWinningStatus(c.status)).length;
  const winRate = graded.length > 0 ? round2((wins / graded.length) * 100) : 0;

  const briefRows: Array<Record<string, string | number | boolean | null>> = [
    {
      section: 'Signal Engine',
      metric: 'Signals Clearing Fee Floor',
      value: allCalls.length.toLocaleString('en-US'),
      benchmark: `TP1 Move > ${MIN_TRADE_PROFIT_PCT.toFixed(2)}%`,
      notes: 'Setups at or below 0.20% projected profit are automatically excluded.',
    },
    {
      section: 'Signal Engine',
      metric: 'Graded Outcomes',
      value: graded.length.toLocaleString('en-US'),
      benchmark: 'Auto-graded every 60s',
      notes: 'Includes TP1, TP2, DIR_CORRECT, STOP_HIT, and MISSED classifications.',
    },
    {
      section: 'Performance',
      metric: 'TP1 / TP2 Target Hits',
      value: `${tp1} / ${tp2}`,
      benchmark: 'Profit Lock Guard ON',
      notes: 'Once TP1 is achieved, subsequent pullbacks do not fire post-TP stop-loss alerts.',
    },
    {
      section: 'Performance',
      metric: 'Overall Win Rate',
      value: `${winRate.toFixed(2)}%`,
      benchmark: '>= 55% Target',
      notes: 'Calculated on graded directional calls strictly above the exchange-fee floor.',
    },
    {
      section: 'Risk & Audit',
      metric: 'Total Stop-Loss Hits',
      value: stops.toLocaleString('en-US'),
      benchmark: 'Monitor >= 2 repeat hits',
      notes: 'Full breakdown available in the Repeated Stop-Loss & Failed Coins Audit.',
    },
    {
      section: 'Risk & Audit',
      metric: 'Repeat-Fail Coins (>= 2)',
      value: String(sl.summary.repeatOffenderCoins),
      benchmark: `Worst: ${sl.summary.worstCoin}`,
      notes: `${sl.summary.criticalRiskCoins} coin(s) currently classified as CRITICAL risk tier.`,
    },
    {
      section: 'ML Forecasting',
      metric: 'Stored Forecast Snapshots',
      value: Number(snapCountRes[0]?.cnt ?? 0).toLocaleString('en-US'),
      benchmark: 'Multi-horizon tracking',
      notes: 'Tracks crypto, Alpha Zone, and equity model predictions for closed-loop calibration.',
    },
    {
      section: 'Operations',
      metric: 'Support Desk Tickets',
      value: Number(ticketCountRes[0]?.cnt ?? 0).toLocaleString('en-US'),
      benchmark: 'Multi-department SLA routing',
      notes: 'Integrated member portal and staff resolution desk active.',
    },
  ];

  return {
    reportType: 'platform_executive_brief',
    title,
    subtitle: 'Executive summary of Qubrix quantitative engine health, performance, and risk controls',
    generatedAt,
    feeFloorPct: MIN_TRADE_PROFIT_PCT,
    kpis: [
      { label: 'Eligible Signals', value: String(allCalls.length), tone: 'neutral' },
      { label: 'Win Rate', value: `${winRate.toFixed(1)}%`, tone: winRate >= 50 ? 'positive' : 'warning' },
      { label: 'TP1 / TP2 Hits', value: `${tp1} / ${tp2}`, tone: 'positive' },
      { label: 'Repeat-Fail Coins', value: String(sl.summary.repeatOffenderCoins), tone: sl.summary.repeatOffenderCoins > 0 ? 'warning' : 'positive' },
    ],
    columns: selectedCols,
    allColumns: catalogItem.columns,
    rows: briefRows,
    totalMatched: briefRows.length,
    appliedFilters: { days: filters.days ?? 90, assetClass: filters.assetClass || 'all' },
    notes: baseNotes,
  };
}

function buildFilename(title: string, format: ReportExportFormat): string {
  const slug = safeAscii(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'qubrix-report';
  const dateTag = new Date().toISOString().slice(0, 10);
  return `${slug}-${dateTag}.${format}`;
}

export async function exportReportBinary(
  report: GeneratedReportResult,
  format: ReportExportFormat
): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
  const filename = buildFilename(report.title, format);

  if (format === 'json') {
    const payload = JSON.stringify(report, null, 2);
    return {
      buffer: Buffer.from(payload, 'utf8'),
      mimeType: 'application/json; charset=utf-8',
      filename,
    };
  }

  if (format === 'csv') {
    const escapeCsv = (val: unknown) => {
      const s = String(sanitizeSpreadsheetCell(val));
      if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };
    const header = report.columns.map((c) => escapeCsv(c.label)).join(',');
    const lines = report.rows.map((row) =>
      report.columns.map((c) => escapeCsv(fmtCellDisplay(row[c.key], c))).join(',')
    );
    const csvContent = '\uFEFF' + [header, ...lines].join('\r\n');
    return {
      buffer: Buffer.from(csvContent, 'utf8'),
      mimeType: 'text/csv; charset=utf-8',
      filename,
    };
  }

  if (format === 'xlsx') {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Qubrix by Zorted Labs';
    wb.created = new Date();

    // Sheet 1: Executive Summary
    const summaryWs = wb.addWorksheet('Executive Summary', {
      views: [{ showGridLines: true }],
    });
    summaryWs.columns = [
      { header: 'Field', key: 'field', width: 28 },
      { header: 'Value', key: 'value', width: 64 },
    ];
    summaryWs.mergeCells('A1:B1');
    const titleCell = summaryWs.getCell('A1');
    titleCell.value = `QUBRIX BY ZORTED LABS — ${report.title}`;
    titleCell.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
    summaryWs.getRow(1).height = 30;

    summaryWs.addRow(['Subtitle', report.subtitle]);
    summaryWs.addRow(['Generated At (UTC)', report.generatedAt]);
    summaryWs.addRow(['Rows Exported', report.rows.length]);
    summaryWs.addRow(['Total Matched', report.totalMatched]);
    summaryWs.addRow(['Fee Floor Policy', `Strict > ${report.feeFloorPct.toFixed(2)}% TP1 target`]);
    summaryWs.addRow([]);

    const kpiHeader = summaryWs.addRow(['KEY METRIC', 'VALUE']);
    kpiHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    kpiHeader.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
    });
    for (const kpi of report.kpis) {
      summaryWs.addRow([kpi.label, sanitizeSpreadsheetCell(kpi.value)]);
    }
    summaryWs.addRow([]);
    const noteHeader = summaryWs.addRow(['NOTES & DISCLAIMER', '']);
    noteHeader.font = { bold: true, color: { argb: 'FF334155' } };
    for (const n of report.notes) {
      summaryWs.addRow(['•', sanitizeSpreadsheetCell(n)]);
    }

    // Sheet 2: Data Table
    const ws = wb.addWorksheet('Report Data', {
      views: [{ state: 'frozen', ySplit: 2 }],
    });
    ws.mergeCells(1, 1, 1, Math.max(1, report.columns.length));
    const dataTitle = ws.getCell(1, 1);
    dataTitle.value = `${report.title}  |  Generated ${report.generatedAt.slice(0, 19).replace('T', ' ')} UTC`;
    dataTitle.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
    dataTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    ws.getRow(1).height = 24;

    const headerRow = ws.addRow(report.columns.map((c) => c.label));
    headerRow.height = 22;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FF0F172A' } },
      };
    });

    report.rows.forEach((row, idx) => {
      const vals = report.columns.map((col) => {
        const raw = row[col.key];
        if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
        return sanitizeSpreadsheetCell(fmtCellDisplay(raw, col));
      });
      const dataRow = ws.addRow(vals);
      dataRow.height = 19;
      const isEven = idx % 2 === 1;
      dataRow.eachCell((cell, colIdx) => {
        const col = report.columns[colIdx - 1];
        cell.font = { size: 9.5, color: { argb: 'FF0F172A' } };
        if (isEven) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
        }
        cell.alignment = {
          vertical: 'middle',
          horizontal: col?.align === 'right' ? 'right' : col?.align === 'center' ? 'center' : 'left',
        };
        if (typeof cell.value === 'number') {
          if (col?.format === 'pct') cell.numFmt = '+0.00"%";-0.00"%";0.00"%"';
          else if (col?.format === 'price') cell.numFmt = '$#,##0.00####';
          else if (col?.format === 'number') cell.numFmt = '#,##0.##';
        }
        cell.border = {
          bottom: { style: 'hair', color: { argb: 'FFCBD5E1' } },
        };
      });
    });

    report.columns.forEach((col, i) => {
      let maxLen = col.label.length;
      for (const r of report.rows.slice(0, 120)) {
        const len = fmtCellDisplay(r[col.key], col).length;
        if (len > maxLen) maxLen = len;
      }
      ws.getColumn(i + 1).width = Math.min(40, Math.max(12, maxLen + 3));
    });

    const out = await wb.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(out as ArrayBuffer),
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename,
    };
  }

  if (format === 'pdf') {
    const landscape = report.columns.length >= 7;
    const doc = new jsPDF({
      orientation: landscape ? 'landscape' : 'portrait',
      unit: 'mm',
      format: 'a4',
    });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 14;
    const generatedStr = `${report.generatedAt.slice(0, 19).replace('T', ' ')} UTC`;
    const catalogMeta = REPORT_CATALOG.find((c) => c.id === report.reportType);
    const category = catalogMeta?.category || 'Quantitative Report';
    const shortTitle = catalogMeta?.shortTitle || report.title;

    const accentByCategory: Record<string, [PdfRgb, PdfRgb, PdfRgb]> = {
      'Risk & Audit': [
        [244, 63, 94],
        [245, 158, 11],
        [56, 189, 248],
      ],
      'Signals & Performance': [
        [16, 185, 129],
        [56, 189, 248],
        [99, 102, 241],
      ],
      Forecasts: [
        [99, 102, 241],
        [56, 189, 248],
        [16, 185, 129],
      ],
      Portfolio: [
        [56, 189, 248],
        [16, 185, 129],
        [99, 102, 241],
      ],
      'Billing & Growth': [
        [16, 185, 129],
        [99, 102, 241],
        [56, 189, 248],
      ],
      Operations: [
        [100, 116, 139],
        [56, 189, 248],
        [99, 102, 241],
      ],
      Executive: [
        [16, 185, 129],
        [56, 189, 248],
        [99, 102, 241],
      ],
    };

    // Masthead metadata items (concise & high-signal)
    const filterEntries = Object.entries(report.appliedFilters || {})
      .filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0))
      .slice(0, 2)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(',') : String(v)}`);

    let cursorY = drawReportMasthead(doc, {
      badgeLabel: `${category} | INSTITUTIONAL REPORT`,
      statusTag: `FEE FLOOR > ${report.feeFloorPct.toFixed(2)}%  |  LIVE VERIFIED DATA`,
      title: report.title,
      metadataItems: [
        `Template: ${shortTitle}`,
        `Rows: ${report.rows.length} / ${report.totalMatched}`,
        ...filterEntries,
        `Generated: ${generatedStr}`,
      ],
      accentStops: accentByCategory[category] || [
        [16, 185, 129],
        [56, 189, 248],
        [99, 102, 241],
      ],
    });

    // Brief summary strip directly under masthead
    const subtitleClean = sanitizePdfText(report.subtitle);
    if (subtitleClean && subtitleClean !== '-') {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      const subLines = doc.splitTextToSize(subtitleClean, pageW - margin * 2 - 8) as string[];
      const boxH = Math.max(8.5, subLines.slice(0, 2).length * 3.8 + 3.8);
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.roundedRect(margin, cursorY - 1.5, pageW - margin * 2, boxH, 1.2, 1.2, 'FD');
      doc.setFillColor(14, 165, 233);
      doc.rect(margin, cursorY - 1.5, 1.2, boxH, 'F');
      doc.setTextColor(51, 65, 85);
      doc.text(subLines.slice(0, 2), margin + 4.2, cursorY + 2.8);
      cursorY += boxH + 4.5;
    }

    // Section 01: KPI Cards Grid
    let sectionIdx = 1;
    if (report.kpis.length > 0) {
      cursorY = drawSectionHeading(
        doc,
        `0${sectionIdx++}`,
        `Executive Snapshot & Key Metrics (${Math.min(report.kpis.length, 6)})`,
        cursorY,
        margin
      );
      const kpiCards: PdfKpiCardSpec[] = report.kpis.slice(0, 6).map((kpi) => {
        const accent: PdfRgb =
          kpi.tone === 'positive'
            ? [16, 185, 129]
            : kpi.tone === 'negative'
              ? [244, 63, 94]
              : kpi.tone === 'warning'
                ? [245, 158, 11]
                : [14, 165, 233];
        const valueColor: PdfRgb =
          kpi.tone === 'positive'
            ? [5, 150, 105]
            : kpi.tone === 'negative'
              ? [225, 29, 72]
              : kpi.tone === 'warning'
                ? [180, 83, 9]
                : [15, 23, 42];
        const subText =
          kpi.tone === 'positive'
            ? 'Positive threshold'
            : kpi.tone === 'negative'
              ? 'Elevated risk signal'
              : kpi.tone === 'warning'
                ? 'Monitor closely'
                : 'Verified metric';
        return {
          eyebrow: kpi.label,
          value: kpi.value,
          sub: subText,
          accent,
          subColor: valueColor,
          valueColor,
        };
      });
      cursorY = drawKpiCardGrid(doc, kpiCards, cursorY, {
        maxPerRow: landscape ? 6 : Math.min(4, kpiCards.length),
      });
    }

    // Section 02: Main Data Ledger Table
    cursorY = drawSectionHeading(
      doc,
      `0${sectionIdx++}`,
      `Quantitative Data Ledger (${report.rows.length} of ${report.totalMatched} Records)`,
      cursorY,
      margin
    );

    const head = [report.columns.map((c) => sanitizePdfText(c.label))];
    const body = report.rows.map((r) =>
      report.columns.map((c) => sanitizePdfText(fmtCellDisplay(r[c.key], c)))
    );

    const colCount = report.columns.length;
    const baseFontSize =
      colCount >= 14 ? 5.6 : colCount >= 11 ? 6.2 : colCount >= 8 ? 6.7 : 7.2;
    const basePadding = colCount >= 13 ? 1.2 : colCount >= 9 ? 1.5 : 1.85;

    autoTable(doc, {
      startY: cursorY,
      head,
      body:
        body.length > 0
          ? body
          : [report.columns.map((_c, i) => (i === 0 ? 'No matching records found.' : ''))],
      margin: { top: 18, left: margin, right: margin, bottom: 18 },
      styles: {
        fontSize: baseFontSize,
        cellPadding: basePadding,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
        overflow: 'linebreak',
        valign: 'middle',
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [248, 250, 252],
        fontStyle: 'bold',
        fontSize: Math.min(baseFontSize + 0.3, 7.3),
        cellPadding: basePadding + 0.5,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: report.columns.reduce<Record<number, { halign: 'left' | 'right' | 'center' }>>(
        (acc, col, i) => {
          acc[i] = { halign: col.align || 'left' };
          return acc;
        },
        {}
      ),
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const col = report.columns[data.column.index];
        if (!col) return;
        const val = String(data.cell.raw ?? '');
        if (data.column.index === 0) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor = [15, 23, 42];
        } else if (col.format === 'status' || /tier|status|risk|outcome|result|state/i.test(col.key)) {
          const stColor = getPdfStatusColor(val);
          if (stColor) {
            data.cell.styles.textColor = stColor;
            data.cell.styles.fontStyle = 'bold';
          }
        } else if (
          col.format === 'pct' ||
          /direction|bias|side|call|return|pnl|change|profit/i.test(col.key)
        ) {
          const dirColor = getPdfDirectionalColor(val);
          if (dirColor) {
            data.cell.styles.textColor = dirColor;
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
    });

    const docAny = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
    let noteY = (docAny.lastAutoTable?.finalY ?? cursorY) + 7;

    // Section 03: Methodology, Filter Scope & Disclosures
    const appliedFilterPairs = Object.entries(report.appliedFilters || {}).filter(
      ([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)
    );
    const notesList = report.notes.slice(0, 6);

    noteY = ensureSpace(doc, noteY, 34);
    noteY = drawSectionHeading(
      doc,
      `0${sectionIdx}`,
      'Methodology, Filter Scope & Disclosures',
      noteY,
      margin
    );

    if (appliedFilterPairs.length > 0) {
      const filterStr = appliedFilterPairs
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
        .join('   |   ');
      const wrappedFilters = doc.splitTextToSize(
        `Applied Filters: ${sanitizePdfText(filterStr)}`,
        pageW - margin * 2 - 8
      ) as string[];
      const fBoxH = wrappedFilters.length * 3.8 + 4.4;
      noteY = ensureSpace(doc, noteY, fBoxH + 4);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.roundedRect(margin, noteY, pageW - margin * 2, fBoxH, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(71, 85, 105);
      doc.text(wrappedFilters, margin + 4, noteY + 4.5);
      noteY += fBoxH + 4;
    }

    if (notesList.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      const wrappedLines = notesList.flatMap((n) =>
        doc.splitTextToSize(`- ${sanitizePdfText(n)}`, pageW - margin * 2 - 10) as string[]
      );
      const nBoxH = wrappedLines.length * 3.8 + 9.5;
      noteY = ensureSpace(doc, noteY, nBoxH + 4);

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.22);
      doc.roundedRect(margin, noteY, pageW - margin * 2, nBoxH, 1.4, 1.4, 'FD');
      doc.setFillColor(14, 165, 233);
      doc.rect(margin, noteY, 1.4, nBoxH, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(15, 23, 42);
      doc.text('RESEARCH GOVERNANCE & VERIFICATION NOTES', margin + 5, noteY + 4.9);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.0);
      doc.setTextColor(71, 85, 105);
      doc.text(wrappedLines, margin + 5, noteY + 9.2);
      noteY += nBoxH + 4;
    }

    // Compact compliance notice bar
    noteY = ensureSpace(doc, noteY, 13);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, noteY, pageW - margin * 2, 11.5, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text('RISK NOTICE', margin + 3.5, noteY + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.3);
    doc.text(
      `Qubrix by Zorted Labs provides quantitative market analytics strictly for informational purposes and not financial advice. Strict > ${report.feeFloorPct.toFixed(2)}% exchange-fee profit floor applied to trade signal reports.`,
      margin + 3.5,
      noteY + 8.6
    );

    // Two-pass running chrome: translucent Quantum-Q watermark on every page,
    // mini-logo running header on pages 2+, and exact Page X/Y verification footer pill.
    addPdfRunningChrome(doc, shortTitle, generatedStr, {
      margin,
      footerNote: 'Probabilistic quantitative intelligence, not financial advice',
      watermarkSubtitle: 'QUANTITATIVE INTELLIGENCE ARCHIVE',
    });

    const arrayBuf = doc.output('arraybuffer');
    return {
      buffer: Buffer.from(arrayBuf),
      mimeType: 'application/pdf',
      filename,
    };
  }

  // DOCX via valid OOXML ZIP archive (opens cleanly in Microsoft Word, Google Docs, LibreOffice)
  const docxBuffer = buildDocxBuffer(report);
  return {
    buffer: docxBuffer,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    filename,
  };
}

function buildDocxBuffer(report: GeneratedReportResult): Buffer {
  const isLandscape = report.columns.length >= 6;
  const pageW = isLandscape ? 16838 : 11906; // A4 twips
  const pageH = isLandscape ? 11906 : 16838;
  const margin = 720; // 0.5in
  const contentW = pageW - margin * 2;
  const colCount = Math.max(1, report.columns.length);
  const colW = Math.floor(contentW / colCount);

  const kpiCellsXml = report.kpis.slice(0, 4).map((kpi) => {
    const kpiW = Math.floor(contentW / Math.max(1, Math.min(4, report.kpis.length)));
    const accent =
      kpi.tone === 'positive'
        ? '047857'
        : kpi.tone === 'negative'
          ? 'BE123C'
          : kpi.tone === 'warning'
            ? 'B45309'
            : '0F172A';
    return `<w:tc>
      <w:tcPr>
        <w:tcW w:w="${kpiW}" w:type="dxa"/>
        <w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>
        <w:tcBorders>
          <w:top w:val="single" w:sz="4" w:color="CBD5E1"/>
          <w:left w:val="single" w:sz="4" w:color="CBD5E1"/>
          <w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/>
          <w:right w:val="single" w:sz="4" w:color="CBD5E1"/>
        </w:tcBorders>
        <w:tcMar>
          <w:top w:w="90" w:type="dxa"/>
          <w:left w:w="120" w:type="dxa"/>
          <w:bottom w:w="90" w:type="dxa"/>
          <w:right w:w="120" w:type="dxa"/>
        </w:tcMar>
      </w:tcPr>
      <w:p>
        <w:pPr><w:spacing w:after="40"/></w:pPr>
        <w:r><w:rPr><w:b/><w:color w:val="64748B"/><w:sz w:val="16"/></w:rPr><w:t>${xmlEscape(kpi.label.toUpperCase())}</w:t></w:r>
      </w:p>
      <w:p>
        <w:pPr><w:spacing w:after="0"/></w:pPr>
        <w:r><w:rPr><w:b/><w:color w:val="${accent}"/><w:sz w:val="26"/></w:rPr><w:t>${xmlEscape(kpi.value)}</w:t></w:r>
      </w:p>
    </w:tc>`;
  }).join('');

  const headerCellsXml = report.columns
    .map((c) => {
      const align = c.align === 'right' ? 'right' : c.align === 'center' ? 'center' : 'left';
      return `<w:tc>
        <w:tcPr>
          <w:tcW w:w="${colW}" w:type="dxa"/>
          <w:shd w:val="clear" w:color="auto" w:fill="1E3A8A"/>
          <w:tcMar>
            <w:top w:w="70" w:type="dxa"/>
            <w:left w:w="80" w:type="dxa"/>
            <w:bottom w:w="70" w:type="dxa"/>
            <w:right w:w="80" w:type="dxa"/>
          </w:tcMar>
        </w:tcPr>
        <w:p>
          <w:pPr><w:jc w:val="${align}"/><w:spacing w:after="0"/></w:pPr>
          <w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/><w:sz w:val="16"/></w:rPr><w:t>${xmlEscape(c.label)}</w:t></w:r>
        </w:p>
      </w:tc>`;
    })
    .join('');

  const bodyRowsXml =
    report.rows.length > 0
      ? report.rows
          .map((row, idx) => {
            const bg = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
            const cells = report.columns
              .map((c) => {
                const align = c.align === 'right' ? 'right' : c.align === 'center' ? 'center' : 'left';
                const val = fmtCellDisplay(row[c.key], c);
                return `<w:tc>
                  <w:tcPr>
                    <w:tcW w:w="${colW}" w:type="dxa"/>
                    <w:shd w:val="clear" w:color="auto" w:fill="${bg}"/>
                    <w:tcMar>
                      <w:top w:w="55" w:type="dxa"/>
                      <w:left w:w="80" w:type="dxa"/>
                      <w:bottom w:w="55" w:type="dxa"/>
                      <w:right w:w="80" w:type="dxa"/>
                    </w:tcMar>
                  </w:tcPr>
                  <w:p>
                    <w:pPr><w:jc w:val="${align}"/><w:spacing w:after="0"/></w:pPr>
                    <w:r><w:rPr><w:color w:val="0F172A"/><w:sz w:val="${colCount > 10 ? 14 : 16}"/></w:rPr><w:t xml:space="preserve">${xmlEscape(val)}</w:t></w:r>
                  </w:p>
                </w:tc>`;
              })
              .join('');
            return `<w:tr>${cells}</w:tr>`;
          })
          .join('')
      : `<w:tr><w:tc><w:tcPr><w:gridSpan w:val="${colCount}"/></w:tcPr><w:p><w:r><w:rPr><w:i/><w:color w:val="64748B"/><w:sz w:val="18"/></w:rPr><w:t>No records matched the selected report filters.</w:t></w:r></w:p></w:tc></w:tr>`;

  const notesXml = report.notes
    .map(
      (n) => `<w:p><w:pPr><w:spacing w:after="60"/></w:pPr><w:r><w:rPr><w:color w:val="475569"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">• ${xmlEscape(n)}</w:t></w:r></w:p>`
    )
    .join('');

  const tblGrid = report.columns.map(() => `<w:gridCol w:w="${colW}"/>`).join('');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:tbl>
      <w:tblPr><w:tblW w:w="${contentW}" w:type="dxa"/><w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="single" w:sz="18" w:color="2563EB"/><w:right w:val="none"/></w:tblBorders></w:tblPr>
      <w:tblGrid><w:gridCol w:w="${contentW}"/></w:tblGrid>
      <w:tr>
        <w:tc>
          <w:tcPr>
            <w:tcW w:w="${contentW}" w:type="dxa"/>
            <w:shd w:val="clear" w:color="auto" w:fill="0F172A"/>
            <w:tcMar><w:top w:w="180" w:type="dxa"/><w:left w:w="220" w:type="dxa"/><w:bottom w:w="180" w:type="dxa"/><w:right w:w="220" w:type="dxa"/></w:tcMar>
          </w:tcPr>
          <w:p><w:pPr><w:spacing w:after="40"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="93C5FD"/><w:sz w:val="18"/></w:rPr><w:t>QUBRIX BY ZORTED LABS</w:t></w:r></w:p>
          <w:p><w:pPr><w:spacing w:after="60"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/><w:sz w:val="36"/></w:rPr><w:t>${xmlEscape(report.title)}</w:t></w:r></w:p>
          <w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:color w:val="CBD5E1"/><w:sz w:val="18"/></w:rPr><w:t>${xmlEscape(report.subtitle)}</w:t></w:r></w:p>
        </w:tc>
      </w:tr>
    </w:tbl>

    <w:p><w:pPr><w:spacing w:before="140" w:after="120"/></w:pPr>
      <w:r><w:rPr><w:color w:val="475569"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve">Generated: ${xmlEscape(report.generatedAt.replace('T', ' ').slice(0, 19))} UTC   |   Rows Exported: ${report.rows.length} of ${report.totalMatched}   |   Fee Floor: &gt; ${report.feeFloorPct.toFixed(2)}%</w:t></w:r>
    </w:p>

    ${
      kpiCellsXml
        ? `<w:tbl>
            <w:tblPr><w:tblW w:w="${contentW}" w:type="dxa"/></w:tblPr>
            <w:tr>${kpiCellsXml}</w:tr>
          </w:tbl>
          <w:p><w:pPr><w:spacing w:after="140"/></w:pPr></w:p>`
        : ''
    }

    <w:p><w:pPr><w:spacing w:before="80" w:after="80"/></w:pPr>
      <w:r><w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="24"/></w:rPr><w:t>Report Data</w:t></w:r>
    </w:p>

    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="${contentW}" w:type="dxa"/>
        <w:tblLayout w:type="fixed"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="4" w:color="CBD5E1"/>
          <w:left w:val="single" w:sz="4" w:color="CBD5E1"/>
          <w:bottom w:val="single" w:sz="6" w:color="94A3B8"/>
          <w:right w:val="single" w:sz="4" w:color="CBD5E1"/>
          <w:insideH w:val="single" w:sz="4" w:color="E2E8F0"/>
          <w:insideV w:val="single" w:sz="4" w:color="E2E8F0"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tblGrid>${tblGrid}</w:tblGrid>
      <w:tr><w:trPr><w:tblHeader/></w:trPr>${headerCellsXml}</w:tr>
      ${bodyRowsXml}
    </w:tbl>

    <w:p><w:pPr><w:spacing w:before="200" w:after="80"/></w:pPr>
      <w:r><w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="22"/></w:rPr><w:t>Methodology &amp; Notes</w:t></w:r>
    </w:p>
    ${notesXml}

    <w:sectPr>
      <w:pgSz w:w="${pageW}" w:h="${pageH}"${isLandscape ? ' w:orient="landscape"' : ''}/>
      <w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="360" w:footer="360" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="20"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
</w:styles>`;

  const zip = new AdmZip();
  zip.addFile('[Content_Types].xml', Buffer.from(contentTypesXml, 'utf8'));
  zip.addFile('_rels/.rels', Buffer.from(relsXml, 'utf8'));
  zip.addFile('word/_rels/document.xml.rels', Buffer.from(docRelsXml, 'utf8'));
  zip.addFile('word/styles.xml', Buffer.from(stylesXml, 'utf8'));
  zip.addFile('word/document.xml', Buffer.from(documentXml, 'utf8'));
  return zip.toBuffer();
}
