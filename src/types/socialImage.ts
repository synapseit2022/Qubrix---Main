export type SocialTemplateId =
  | 'trade_signal'
  | 'market_pulse'
  | 'alpha_thesis'
  | 'accuracy_proof'
  | 'feature_launch'
  | 'vs_comparison';

export type SocialPlatformFormatId =
  | 'x_landscape'
  | 'ig_square'
  | 'ig_portrait'
  | 'story_vertical'
  | 'og_banner';

export type SocialThemeId =
  | 'obsidian_slate'
  | 'midnight_emerald'
  | 'swiss_paper'
  | 'crimson_desk'
  | 'cobalt_terminal'
  | 'warm_graphite';

export type SocialBgPattern = 'grid' | 'diagonal' | 'radial' | 'dots' | 'solid';

export interface SocialPlatformFormat {
  id: SocialPlatformFormatId;
  label: string;
  platform: string;
  width: number;
  height: number;
  ratioLabel: string;
}

export const SOCIAL_PLATFORM_FORMATS: SocialPlatformFormat[] = [
  { id: 'x_landscape', label: 'X / Twitter Post', platform: 'X (16:9)', width: 1600, height: 900, ratioLabel: '1600 × 900' },
  { id: 'ig_square', label: 'Instagram / LinkedIn Square', platform: 'Square (1:1)', width: 1080, height: 1080, ratioLabel: '1080 × 1080' },
  { id: 'ig_portrait', label: 'Instagram Feed Portrait', platform: 'Portrait (4:5)', width: 1080, height: 1350, ratioLabel: '1080 × 1350' },
  { id: 'story_vertical', label: 'Story / Reels / TikTok', platform: 'Vertical (9:16)', width: 1080, height: 1920, ratioLabel: '1080 × 1920' },
  { id: 'og_banner', label: 'OpenGraph / Newsletter', platform: 'OG Banner', width: 1200, height: 630, ratioLabel: '1200 × 630' },
];

export interface SocialThemePalette {
  id: SocialThemeId;
  name: string;
  isLight: boolean;
  bgPrimary: string;
  bgSecondary: string;
  surface: string;
  border: string;
  textPrimary: string;
  textMuted: string;
  accent: string;
  positive: string;
  negative: string;
  gridColor: string;
}

export const SOCIAL_THEMES: SocialThemePalette[] = [
  {
    id: 'obsidian_slate',
    name: 'Obsidian Slate',
    isLight: false,
    bgPrimary: '#06090F',
    bgSecondary: '#0E1625',
    surface: '#0C1320',
    border: 'rgba(148, 163, 184, 0.2)',
    textPrimary: '#F8FAFC',
    textMuted: '#94A3B8',
    accent: '#38BDF8',
    positive: '#34D399',
    negative: '#FB7185',
    gridColor: 'rgba(148, 163, 184, 0.08)',
  },
  {
    id: 'midnight_emerald',
    name: 'Midnight Emerald',
    isLight: false,
    bgPrimary: '#04110E',
    bgSecondary: '#09221C',
    surface: '#071A15',
    border: 'rgba(52, 211, 153, 0.22)',
    textPrimary: '#ECFDF5',
    textMuted: '#94B8AE',
    accent: '#10B981',
    positive: '#34D399',
    negative: '#F87171',
    gridColor: 'rgba(52, 211, 153, 0.08)',
  },
  {
    id: 'swiss_paper',
    name: 'Swiss Paper Light',
    isLight: true,
    bgPrimary: '#F8FAFC',
    bgSecondary: '#EEF2F6',
    surface: '#FFFFFF',
    border: 'rgba(15, 23, 42, 0.14)',
    textPrimary: '#0F172A',
    textMuted: '#475569',
    accent: '#0284C7',
    positive: '#059669',
    negative: '#E11D48',
    gridColor: 'rgba(15, 23, 42, 0.06)',
  },
  {
    id: 'crimson_desk',
    name: 'Crimson Bear Desk',
    isLight: false,
    bgPrimary: '#11060A',
    bgSecondary: '#200B13',
    surface: '#19080F',
    border: 'rgba(251, 113, 133, 0.24)',
    textPrimary: '#FFF1F2',
    textMuted: '#FDA4AF',
    accent: '#FB7185',
    positive: '#34D399',
    negative: '#FB7185',
    gridColor: 'rgba(251, 113, 133, 0.08)',
  },
  {
    id: 'cobalt_terminal',
    name: 'Cobalt Terminal',
    isLight: false,
    bgPrimary: '#060B1A',
    bgSecondary: '#0E1938',
    surface: '#0B132B',
    border: 'rgba(99, 102, 241, 0.25)',
    textPrimary: '#EEF2FF',
    textMuted: '#A5B4FC',
    accent: '#6366F1',
    positive: '#2DD4BF',
    negative: '#F43F5E',
    gridColor: 'rgba(129, 140, 248, 0.08)',
  },
  {
    id: 'warm_graphite',
    name: 'Warm Graphite',
    isLight: false,
    bgPrimary: '#111113',
    bgSecondary: '#1C1C21',
    surface: '#17171B',
    border: 'rgba(245, 158, 11, 0.24)',
    textPrimary: '#FAFAF9',
    textMuted: '#A8A29E',
    accent: '#F59E0B',
    positive: '#34D399',
    negative: '#F87171',
    gridColor: 'rgba(255, 255, 255, 0.06)',
  },
];

export interface SocialMetricItem {
  label: string;
  value: string;
  tone?: 'neutral' | 'positive' | 'negative' | 'accent';
  sub?: string;
}

export interface SocialImageDesignConfig {
  templateId: SocialTemplateId;
  formatId: SocialPlatformFormatId;
  themeId: SocialThemeId;
  customAccentHex: string;
  bgPattern: SocialBgPattern;
  brandName: string;
  kicker: string;
  headline: string;
  subheadline: string;
  symbol: string;
  assetLabel: string;
  priceText: string;
  changePctText: string;
  isPositiveChange: boolean;
  directionLabel: 'LONG' | 'SHORT' | 'WAIT' | 'BULLISH' | 'NEUTRAL';
  heroStatValue: string;
  heroStatLabel: string;
  metrics: SocialMetricItem[];
  highlights: string[];
  sparklinePoints: number[];
  footerCta: string;
  handleText: string;
  dateLabel: string;
  showWatermark: boolean;
  showTargetGuides?: boolean;
  compareLeftLabel?: string;
  compareRightLabel?: string;
}

export interface SocialImagePresetDto {
  id: number;
  name: string;
  templateId: SocialTemplateId;
  formatId: SocialPlatformFormatId;
  config: SocialImageDesignConfig;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_SOCIAL_DESIGN: SocialImageDesignConfig = {
  templateId: 'trade_signal',
  formatId: 'x_landscape',
  themeId: 'obsidian_slate',
  customAccentHex: '',
  bgPattern: 'grid',
  brandName: 'QUBRIX BY ZORTED LABS',
  kicker: 'MULTI-TIMEFRAME CONSENSUS DESK',
  headline: 'Bitcoin Breakout Setup Verified Across 5/6 Timeframes',
  subheadline: 'Deterministic 6-pillar quant model + Smart Money structure confirmation with automated TP1/TP2 targets.',
  symbol: 'BTC/USDT',
  assetLabel: 'Bitcoin Perpetual',
  priceText: '$94,280.00',
  changePctText: '+3.84%',
  isPositiveChange: true,
  directionLabel: 'LONG',
  heroStatValue: '82.4%',
  heroStatLabel: 'Verified 7D Goal Hit Rate',
  metrics: [
    { label: 'Entry Zone', value: '$93,850 – $94,300', tone: 'neutral' },
    { label: 'TP 1 Target', value: '$96,900 (+2.78%)', tone: 'positive' },
    { label: 'TP 2 Stretch', value: '$99,450 (+5.48%)', tone: 'positive' },
    { label: 'Invalidation SL', value: '$92,150 (-2.26%)', tone: 'negative' },
  ],
  highlights: [
    'Multi-Timeframe alignment locked across 1H, 2H, 4H, 6H, and 1D',
    'Smart Money orderblock demand + positive taker delta flow',
    'Risk-to-Reward 2.42:1 anchored to VPVR liquidity levels',
  ],
  sparklinePoints: [90800, 91200, 91050, 91900, 92400, 92100, 92950, 93300, 93150, 93800, 94100, 94280],
  footerCta: 'Live Terminal & Signals · qubrix.ai',
  handleText: '@QubrixLabs',
  dateLabel: 'DEC 2026',
  showWatermark: true,
  showTargetGuides: true,
  compareLeftLabel: 'LEGACY DISCRETIONARY',
  compareRightLabel: 'QUBRIX QUANT ENGINE',
};
