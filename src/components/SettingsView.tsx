import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  CheckCircle2,
  Compass,
  Cpu,
  Database,
  Eye,
  EyeOff,
  GitBranch,
  Globe,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  MessageSquare,
  Moon,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Target,
  TrendingUp,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  isBrowserAudioSupported,
  playPriceAlertSound,
  unlockAlertAudio,
} from '../utils/alertAudio.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch, useSiteAccess } from '../context/SiteAccessContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';
import type { SupportedLanguage } from '../i18n/translations.ts';
import {
  CoinSummaryQuant,
  DEFAULT_SIGNAL_WEIGHTS,
  SignalWeights,
} from '../types/quant.ts';
import { classifyBullBearCandidates } from '../utils/bullBearClassifier.ts';
import { formatTimestamp } from '../utils/format.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { readOnboardingTourState, TOTAL_TOUR_STEPS } from './OnboardingTour.tsx';
import { useAutoCheckCountdown } from '../hooks/useAutoCheckCountdown.ts';

interface UsageLogItem {
  id: number;
  endpoint: string;
  provider: string;
  modelName: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
  createdAt: string;
}

interface SettingsViewProps {
  summaries: CoinSummaryQuant[];
  loading: boolean;
  wsLive: boolean;
  lastScanAt: number;
  longOnlyMode: boolean;
  onToggleLongOnlyMode: (nextValue?: boolean) => void;
  aiEnabled: boolean;
  onToggleAiEnabled: (nextValue?: boolean) => void;
  audioAlertsEnabled: boolean;
  onToggleAudioAlerts: (nextValue?: boolean) => void;
  autoCheckEnabled: boolean;
  onToggleAutoCheck: () => void;
  autoCheckIntervalSec: number;
  nextCheckInSec?: number;
  onChangeIntervalSec: (sec: number) => void;
  onTriggerScanNow: () => void;
  onWeightsUpdated: () => void;
  onNavigate: (tab: 'version' | 'accuracy' | 'watchlists' | 'bullbear' | 'packages' | 'admin' | 'pocketbook') => void;
  onRestartTour?: () => void;
  onChannelsUpdated?: (heatPct: number, pushEnabled: boolean) => void;
}

const LOCAL_SETTINGS_KEY = 'qubrix_signal_weights_v1';

const PILLAR_META: Array<{
  key: keyof SignalWeights;
  label: string;
  hint: string;
}> = [
  { key: 'technical', label: 'Technical Indicators', hint: 'HMA, MACD, RSI, ADX, Supertrend, Chop' },
  { key: 'structure', label: 'Smart Money (SMC)', hint: 'BOS / CHoCH, Order Blocks, FVGs, Sweeps' },
  { key: 'forecast', label: 'ML Ensemble Forecast', hint: 'Walk-forward trees + ARIMA + Platt' },
  { key: 'derivatives', label: 'Derivatives & Flow', hint: 'OI, Funding, Taker CVD, Basis, L2 Book' },
  { key: 'volume', label: 'Volume & VPVR', hint: 'VWAP, CMF, MFI, Volume Profile POC/VA' },
  { key: 'sentiment', label: 'Macro Sentiment', hint: 'Fear & Greed regime weighting' },
];

export function SettingsView({
  summaries,
  loading,
  wsLive,
  lastScanAt,
  longOnlyMode,
  onToggleLongOnlyMode,
  aiEnabled,
  onToggleAiEnabled,
  audioAlertsEnabled,
  onToggleAudioAlerts,
  autoCheckEnabled,
  onToggleAutoCheck,
  autoCheckIntervalSec,
  nextCheckInSec,
  onChangeIntervalSec,
  onTriggerScanNow,
  onWeightsUpdated,
  onNavigate,
  onRestartTour,
  onChannelsUpdated,
}: SettingsViewProps) {
  const { user, signIn, getToken } = useAuth();
  const { isAdmin, session, hasFeature, refreshAccess, applySessionPayload } = useAccessControl();
  const { theme, setTheme } = useTheme();
  const { lang, setLanguage, options: languageOptions, t } = useLanguage();
  const [langSaved, setLangSaved] = useState(false);
  const computedCountdown = useAutoCheckCountdown(
    lastScanAt,
    autoCheckEnabled,
    autoCheckIntervalSec
  );
  const effectiveNextCheckInSec = nextCheckInSec ?? computedCountdown;
  const shortSignalsPermitted = hasFeature('short_signals_access');
  const customWeightsPermitted = hasFeature('custom_quant_weights');
  const effectiveLongOnly = longOnlyMode || !shortSignalsPermitted;
  const {
    changePersonalPassword,
    lockWorkspace,
  } = useSiteAccess();

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmNewPw, setConfirmNewPw] = useState('');
  const [showPwFields, setShowPwFields] = useState(false);
  const [pwUpdating, setPwUpdating] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [audioTestFeedback, setAudioTestFeedback] = useState<string | null>(null);
  const [emailPrefSaving, setEmailPrefSaving] = useState(false);
  const [emailPrefFeedback, setEmailPrefFeedback] = useState<string | null>(null);
  const tourState = useMemo(() => readOnboardingTourState(), []);
  const audioSupported = useMemo(() => isBrowserAudioSupported(), []);

  const [weights, setWeights] = useState<SignalWeights>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SignalWeights>;
        return { ...DEFAULT_SIGNAL_WEIGHTS, ...parsed };
      }
    } catch {
      // ignore storage failure
    }
    return DEFAULT_SIGNAL_WEIGHTS;
  });
  const [neutralThresholdFactor, setNeutralThresholdFactor] = useState<number>(0.35);
  const [usageLogs, setUsageLogs] = useState<UsageLogItem[]>([]);
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [savingWeights, setSavingWeights] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // External Delivery Channels & Risk Guard Defaults state
  const [telegramConnected, setTelegramConnected] = useState(false);
  const [telegramBotToken, setTelegramBotToken] = useState('');
  const [clearTelegramToken, setClearTelegramToken] = useState(false);
  const [telegramChatId, setTelegramChatId] = useState('');
  const [discordConnected, setDiscordConnected] = useState(false);
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState('');
  const [clearDiscordWebhook, setClearDiscordWebhook] = useState(false);
  const [channelAlertsEnabled, setChannelAlertsEnabled] = useState(false);
  const [pushAlertsEnabled, setPushAlertsEnabled] = useState(false);
  const [customConsensusTfs, setCustomConsensusTfs] = useState<string[]>(['15m', '1h', '4h', '1d']);
  const [maxPortfolioHeatPct, setMaxPortfolioHeatPct] = useState<number>(6);
  const [channelsSaving, setChannelsSaving] = useState(false);
  const [channelTestBusy, setChannelTestBusy] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [channelsFeedback, setChannelsFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const urlBase64ToUint8Array = (base64String: string): Uint8Array<ArrayBuffer> => {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const buf = new ArrayBuffer(rawData.length);
    const outputArray = new Uint8Array(buf);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  };

  const handleToggleWebPushSubscription = async (nextEnabled: boolean) => {
    setPushBusy(true);
    setChannelsFeedback(null);
    try {
      if (nextEnabled) {
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
          const perm = await Notification.requestPermission();
          if (perm !== 'granted') {
            setChannelsFeedback({ type: 'err', text: 'Browser notification permission denied.' });
            setPushAlertsEnabled(false);
            return;
          }
        }
        if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
          setChannelsFeedback({ type: 'err', text: 'Notifications blocked in browser site settings.' });
          setPushAlertsEnabled(false);
          return;
        }
        if ('serviceWorker' in navigator && 'PushManager' in window && user) {
          const token = await getToken();
          if (token) {
            const keyRes = await siteFetch('/api/push/vapid-key', {
              headers: { Authorization: `Bearer ${token}` },
            });
            const keyJson = await keyRes.json().catch(() => ({}));
            if (keyRes.ok && keyJson.publicKey) {
              const reg = await navigator.serviceWorker.ready;
              let sub = await reg.pushManager.getSubscription();
              if (!sub) {
                sub = await reg.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: urlBase64ToUint8Array(keyJson.publicKey),
                });
              }
              const subJson = sub.toJSON();
              await siteFetch('/api/push/subscribe', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  endpoint: sub.endpoint,
                  keys: subJson.keys,
                }),
              });
            }
          }
        }
        setPushAlertsEnabled(true);
        setChannelsFeedback({ type: 'ok', text: 'Background Web Push subscription enabled for this device.' });
      } else {
        if ('serviceWorker' in navigator && 'PushManager' in window && user) {
          const reg = await navigator.serviceWorker.ready;
          const sub = await reg.pushManager.getSubscription();
          if (sub) {
            const endpoint = sub.endpoint;
            await sub.unsubscribe().catch(() => {});
            const token = await getToken();
            if (token) {
              await siteFetch('/api/push/unsubscribe', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ endpoint }),
              });
            }
          }
        }
        setPushAlertsEnabled(false);
        setChannelsFeedback({ type: 'ok', text: 'Device Web Push subscription disabled.' });
      }
    } catch (err) {
      setChannelsFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to configure browser push subscription.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestWebPush = async () => {
    setPushBusy(true);
    setChannelsFeedback(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await siteFetch('/api/push/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setChannelsFeedback({
        type: 'ok',
        text: `Background Web Push sent to ${json.sent} subscribed device(s).`,
      });
    } catch (err) {
      setChannelsFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Web Push test failed.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  useEffect(() => {
    if (!user) {
      setUsageLogs([]);
      return;
    }
    let cancelled = false;
    setLoadingSettings(true);
    getToken()
      .then(async (token) => {
        if (!token || cancelled) return;
        const [res, chRes] = await Promise.all([
          siteFetch('/api/settings', { headers: { Authorization: `Bearer ${token}` } }),
          siteFetch('/api/account/channels', { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        if (res.ok && !cancelled) {
          const json = await res.json();
          if (json.settings?.signalWeights) {
            setWeights({ ...DEFAULT_SIGNAL_WEIGHTS, ...json.settings.signalWeights });
          }
          if (typeof json.settings?.neutralThresholdFactor === 'number') {
            setNeutralThresholdFactor(json.settings.neutralThresholdFactor);
          }
          if (typeof json.settings?.refreshIntervalSec === 'number') {
            onChangeIntervalSec(json.settings.refreshIntervalSec);
          }
          if (Array.isArray(json.usageLogs)) {
            setUsageLogs(json.usageLogs);
          }
        }
        if (chRes.ok && !cancelled) {
          const ch = await chRes.json();
          setTelegramConnected(Boolean(ch.telegramConnected));
          setTelegramChatId(String(ch.telegramChatId || ''));
          setDiscordConnected(Boolean(ch.discordConnected));
          setChannelAlertsEnabled(Boolean(ch.channelAlertsEnabled));
          setPushAlertsEnabled(Boolean(ch.pushAlertsEnabled));
          if (Array.isArray(ch.customConsensusTimeframes) && ch.customConsensusTimeframes.length > 0) {
            setCustomConsensusTfs(ch.customConsensusTimeframes);
          }
          if (typeof ch.maxPortfolioHeatPct === 'number') {
            setMaxPortfolioHeatPct(ch.maxPortfolioHeatPct);
          }
        }
      })
      .catch(() => {
        // non-critical sync failure
      })
      .finally(() => {
        if (!cancelled) setLoadingSettings(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, getToken]);

  const { bullish, bearish } = useMemo(
    () => classifyBullBearCandidates(summaries),
    [summaries]
  );

  const shortCoinsCount = useMemo(
    () =>
      summaries.filter((s) => s.signal.label === 'Sell' || s.signal.label === 'Strong Sell').length,
    [summaries]
  );

  const longCoinsCount = useMemo(
    () =>
      summaries.filter((s) => s.signal.label === 'Buy' || s.signal.label === 'Strong Buy').length,
    [summaries]
  );

  const totalWeight =
    weights.technical +
    weights.structure +
    weights.forecast +
    weights.derivatives +
    weights.volume +
    weights.sentiment;

  const handleNormalizeWeights = () => {
    if (totalWeight <= 0) {
      setWeights(DEFAULT_SIGNAL_WEIGHTS);
      return;
    }
    const keys = Object.keys(weights) as Array<keyof SignalWeights>;
    const normalized: SignalWeights = { ...weights };
    let running = 0;
    keys.forEach((k, idx) => {
      if (idx === keys.length - 1) {
        normalized[k] = Math.max(0, 100 - running);
      } else {
        const val = Math.round((weights[k] / totalWeight) * 100);
        normalized[k] = val;
        running += val;
      }
    });
    setWeights(normalized);
  };

  const handleResetDefaults = () => {
    setWeights(DEFAULT_SIGNAL_WEIGHTS);
    setNeutralThresholdFactor(0.35);
    onChangeIntervalSec(45);
    setSaveFeedback({ type: 'ok', text: 'Default quantitative weights restored. Click Save & Apply to persist.' });
  };

  const handleSaveWeights = async () => {
    setSavingWeights(true);
    setSaveFeedback(null);
    try {
      localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(weights));
    } catch {
      // ignore storage errors
    }

    if (!user) {
      setSaveFeedback({
        type: 'ok',
        text: 'Preferences saved locally in browser. Sign in with Google to sync custom model weights to Cloud SQL.',
      });
      setSavingWeights(false);
      return;
    }

    try {
      const token = await getToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await siteFetch('/api/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          signalWeights: weights,
          refreshIntervalSec: autoCheckIntervalSec,
          neutralThresholdFactor,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }
      setSaveFeedback({
        type: 'ok',
        text: 'All signal weights, threshold factor, and scan cadence saved & applied.',
      });
      onWeightsUpdated();
    } catch (err) {
      setSaveFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save system settings.',
      });
    } finally {
      setSavingWeights(false);
    }
  };

  const handleSaveChannelsAndRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setChannelsFeedback({ type: 'err', text: 'Sign in with Google to persist delivery channels.' });
      return;
    }
    setChannelsSaving(true);
    setChannelsFeedback(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Session expired.');
      const res = await siteFetch('/api/account/channels', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...(telegramBotToken.trim() ? { telegramBotToken: telegramBotToken.trim() } : {}),
          clearTelegramToken,
          telegramChatId: telegramChatId.trim(),
          ...(discordWebhookUrl.trim() ? { discordWebhookUrl: discordWebhookUrl.trim() } : {}),
          clearDiscordWebhook,
          channelAlertsEnabled,
          pushAlertsEnabled,
          customConsensusTimeframes: customConsensusTfs,
          maxPortfolioHeatPct,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setTelegramConnected(Boolean(json.telegramConnected));
      setDiscordConnected(Boolean(json.discordConnected));
      setTelegramBotToken('');
      setDiscordWebhookUrl('');
      setClearTelegramToken(false);
      setClearDiscordWebhook(false);
      onChannelsUpdated?.(
        typeof json.maxPortfolioHeatPct === 'number' ? json.maxPortfolioHeatPct : maxPortfolioHeatPct,
        Boolean(json.pushAlertsEnabled)
      );
      setChannelsFeedback({
        type: 'ok',
        text: 'Delivery channels, browser push, consensus timeframes, and portfolio heat cap saved.',
      });
    } catch (err) {
      setChannelsFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save channel settings.',
      });
    } finally {
      setChannelsSaving(false);
    }
  };

  const handleTestChannelPing = async () => {
    setChannelTestBusy(true);
    setChannelsFeedback(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await siteFetch('/api/account/channels/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setChannelsFeedback({
        type: 'ok',
        text: `Test ping sent (${json.telegramSent ? 'Telegram OK' : 'Telegram off'} · ${json.discordSent ? 'Discord OK' : 'Discord off'}).`,
      });
    } catch (err) {
      setChannelsFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Test dispatch failed.',
      });
    } finally {
      setChannelTestBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* System Control Center Header */}
      <div className="p-5 sm:p-6 rounded-xl qb-panel-elevated flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Settings className="w-5 h-5 text-sky-500 dark:text-sky-400" />
            Qubrix System Control Center &amp; Preferences
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Switch Dark/Light Obsidian theme, configure Telegram &amp; Discord alert relays, Portfolio Heat Guard, Signal Direction filters, and quantitative weights
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onNavigate('version')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-400/30 bg-sky-500/10 text-sky-700 dark:text-sky-200 hover:bg-sky-500/20 transition-colors"
          >
            <GitBranch className="w-3.5 h-3.5" />
            Version v3.0.0
          </button>
          <button
            onClick={() => onNavigate('accuracy')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-400/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 hover:bg-emerald-500/20 transition-colors"
          >
            <Target className="w-3.5 h-3.5" />
            Goal Accuracy
          </button>
        </div>
      </div>

      {/* APPEARANCE & INTERFACE THEME */}
      <section className="rounded-xl qb-panel-elevated overflow-hidden border border-slate-200 dark:border-white/[0.09]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {theme === 'dark' ? (
              <Moon className="w-4 h-4 text-sky-400" />
            ) : (
              <Sun className="w-4 h-4 text-amber-500" />
            )}
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Interface Theme — Obsidian Dark / Slate Light
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Persists automatically in localStorage across all charts, dashboards, and overlays
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] text-xs font-medium">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                theme === 'dark'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Obsidian Dark
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                theme === 'light'
                  ? 'bg-sky-600 text-white font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Slate Light
            </button>
          </div>
        </div>
      </section>

      {/* MULTI-LANGUAGE PREFERENCE */}
      <section className="rounded-xl qb-panel-elevated overflow-hidden border border-slate-200 dark:border-white/[0.09]">
        <div className="px-5 py-4 bg-slate-50 dark:bg-[#080C14] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Globe className="w-4 h-4 text-sky-500 dark:text-sky-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                {t.language}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.languageHelp}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {langSaved && (
              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                {t.languageSaved}
              </span>
            )}
            <select
              aria-label={t.preferredLanguage}
              value={lang}
              onChange={async (e) => {
                const next = e.target.value as SupportedLanguage;
                const token = await getToken().catch(() => null);
                setLanguage(next, { syncToken: token });
                setLangSaved(true);
                window.setTimeout(() => setLangSaved(false), 1800);
              }}
              className="px-3 py-2 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.14] text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            >
              {languageOptions.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.nativeName} ({opt.name})
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* EXTERNAL DELIVERY CHANNELS, PUSH & CUSTOM MTF CONSENSUS */}
      <section className="rounded-xl qb-panel-elevated overflow-hidden border border-slate-200 dark:border-white/[0.09]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="w-4 h-4 text-sky-500 dark:text-sky-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                External Alert Channels, Browser Push &amp; Risk Guard Defaults
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Encrypted Telegram Bot &amp; Discord Webhook relays, Web Push alerts, Custom MTF Consensus voting timeframes, and Max Portfolio Heat cap
              </p>
            </div>
          </div>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Telegram: {telegramConnected ? 'Connected' : 'Off'} · Discord: {discordConnected ? 'Connected' : 'Off'}
          </span>
        </div>

        <form onSubmit={handleSaveChannelsAndRisk} className="p-5 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Telegram Bot */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">Telegram Bot Relay (Encrypted)</span>
                {telegramConnected && (
                  <button
                    type="button"
                    onClick={() => setClearTelegramToken((v) => !v)}
                    className={`text-[11px] font-mono ${clearTelegramToken ? 'text-rose-500 font-semibold' : 'text-slate-500 hover:text-rose-400'}`}
                  >
                    {clearTelegramToken ? 'Will Clear Token on Save' : 'Clear Saved Token'}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="password"
                  value={telegramBotToken}
                  onChange={(e) => setTelegramBotToken(e.target.value)}
                  placeholder={telegramConnected ? '•••••••• (saved encrypted)' : 'Bot Token (123456:ABC...)'}
                  aria-label="Telegram bot token"
                  className="px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
                />
                <input
                  type="text"
                  value={telegramChatId}
                  onChange={(e) => setTelegramChatId(e.target.value)}
                  placeholder="Chat ID (e.g. -100123456)"
                  aria-label="Telegram chat ID"
                  className="px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>

            {/* Discord Webhook */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">Discord Webhook (SSRF-Hardened)</span>
                {discordConnected && (
                  <button
                    type="button"
                    onClick={() => setClearDiscordWebhook((v) => !v)}
                    className={`text-[11px] font-mono ${clearDiscordWebhook ? 'text-rose-500 font-semibold' : 'text-slate-500 hover:text-rose-400'}`}
                  >
                    {clearDiscordWebhook ? 'Will Remove Webhook' : 'Remove Webhook'}
                  </button>
                )}
              </div>
              <input
                type="password"
                value={discordWebhookUrl}
                onChange={(e) => setDiscordWebhookUrl(e.target.value)}
                placeholder={
                  discordConnected
                    ? '•••••••• (webhook encrypted on server)'
                    : 'https://discord.com/api/webhooks/...'
                }
                aria-label="Discord webhook URL"
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>

          {/* Toggles + Custom MTF + Heat Cap */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-2.5 text-xs">
              <div className="font-semibold text-slate-900 dark:text-slate-100">Channel Dispatch Switches</div>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-slate-600 dark:text-slate-300">Send Alerts to Telegram / Discord</span>
                <input
                  type="checkbox"
                  checked={channelAlertsEnabled}
                  onChange={(e) => setChannelAlertsEnabled(e.target.checked)}
                  className="rounded accent-sky-500"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-slate-600 dark:text-slate-300">Background Web Push (VAPID)</span>
                <input
                  type="checkbox"
                  disabled={pushBusy}
                  checked={pushAlertsEnabled}
                  onChange={(e) => handleToggleWebPushSubscription(e.target.checked)}
                  className="rounded accent-sky-500"
                />
              </label>
              <button
                type="button"
                disabled={pushBusy || !user || !pushAlertsEnabled}
                onClick={handleTestWebPush}
                className="w-full mt-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-sky-400/30 bg-sky-500/10 text-[11px] font-medium text-sky-700 dark:text-sky-200 hover:bg-sky-500/20 disabled:opacity-45 whitespace-nowrap"
              >
                <Bell className="w-3 h-3" />
                {pushBusy ? 'Syncing Push...' : 'Send Background Web Push Test'}
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-2 text-xs">
              <div className="font-semibold text-slate-900 dark:text-slate-100">Custom MTF Consensus Timeframes</div>
              <div className="flex flex-wrap gap-1.5 font-mono">
                {['15m', '30m', '1h', '2h', '4h', '6h', '12h', '1d'].map((tf) => {
                  const active = customConsensusTfs.includes(tf);
                  return (
                    <button
                      key={tf}
                      type="button"
                      onClick={() =>
                        setCustomConsensusTfs((prev) =>
                          prev.includes(tf)
                            ? prev.length > 1
                              ? prev.filter((x) => x !== tf)
                              : prev
                            : [...prev, tf]
                        )
                      }
                      className={`px-2 py-1 rounded border text-[11px] transition-colors ${
                        active
                          ? 'border-sky-400/50 bg-sky-500/15 text-sky-700 dark:text-sky-200 font-semibold'
                          : 'border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {tf}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 dark:text-slate-100">Portfolio Heat Guard Cap (%)</span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-300 tabular-nums">
                  {maxPortfolioHeatPct}%
                </span>
              </div>
              <input
                type="number"
                min={1}
                max={50}
                step={0.5}
                value={maxPortfolioHeatPct}
                onChange={(e) => setMaxPortfolioHeatPct(Math.max(1, Math.min(50, Number(e.target.value) || 6)))}
                aria-label="Max portfolio heat percentage"
                className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {channelsFeedback ? (
              <span
                className={`text-xs font-medium ${
                  channelsFeedback.type === 'ok'
                    ? 'text-emerald-600 dark:text-emerald-300'
                    : 'text-rose-600 dark:text-rose-300'
                }`}
              >
                {channelsFeedback.text}
              </span>
            ) : (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Credentials are encrypted at rest with AES-256-GCM before storage.
              </span>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={channelTestBusy || !user}
                onClick={handleTestChannelPing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.04] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-45 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                {channelTestBusy ? 'Sending Ping...' : 'Send Test Ping'}
              </button>
              <button
                type="submit"
                disabled={channelsSaving || !user}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-45 whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {channelsSaving ? 'Saving...' : 'Save Channel & Risk Settings'}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* PRIMARY SYSTEM: Signal Direction Control (Turn OFF Short Signals / Longs-Only) */}
      <section className="rounded-xl qb-panel-elevated overflow-hidden border border-white/[0.09]">
        <div className="px-5 py-4 border-b border-white/[0.07] bg-[#080C14] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-50">
                Signal Direction System — Longs-Only / Short Signals Control
              </h3>
              <p className="text-xs text-slate-400">
                Choose whether the website shows both Long & Short signals, or turns OFF all Short / Bearish signals to show only Long signals
              </p>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-md border text-xs font-mono font-semibold ${
              effectiveLongOnly
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                : 'border-sky-400/35 bg-sky-500/10 text-sky-300'
            }`}
          >
            {!shortSignalsPermitted
              ? 'LONGS ONLY · LOCKED BY PLAN'
              : effectiveLongOnly
                ? 'LONGS ONLY · SHORTS OFF'
                : 'DUAL SIDE · LONG + SHORT ON'}
          </span>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-[#070B12] border border-white/[0.08]">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-slate-100">
                  Turn OFF Short Signals (Show Long Signals Only)
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {!shortSignalsPermitted
                    ? 'Short / Bearish signals are locked by your current Subscription Package or Admin policy. Upgrade to Pro/VIP or ask an Admin to unlock Short Signals.'
                    : <>When enabled, all <span className="text-rose-300 font-medium">Short / Sell / Strong Sell / Bearish</span> trade setups, radar picks, scanner breakdowns, accuracy short history, and short entry targets are hidden across the entire website — keeping only <span className="text-emerald-300 font-medium">Long / Bullish</span> signals active.</>}
                </p>
              </div>

              <button
                type="button"
                role="switch"
                disabled={!shortSignalsPermitted}
                aria-checked={effectiveLongOnly}
                aria-label="Toggle Longs-Only Mode to turn off short signals"
                onClick={() => shortSignalsPermitted && onToggleLongOnlyMode()}
                className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border transition-colors ${
                  !shortSignalsPermitted ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                } ${
                  effectiveLongOnly
                    ? 'bg-emerald-500 border-emerald-400'
                    : 'bg-white/[0.08] border-white/[0.15]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    effectiveLongOnly ? 'translate-x-7' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                disabled={!shortSignalsPermitted}
                onClick={() => shortSignalsPermitted && onToggleLongOnlyMode(true)}
                className={`px-3 py-1.5 rounded-lg border font-medium transition-colors disabled:opacity-50 ${
                  effectiveLongOnly
                    ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/[0.1] bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
                }`}
              >
                Longs Only (Short Signals OFF)
              </button>
              <button
                type="button"
                disabled={!shortSignalsPermitted}
                onClick={() => shortSignalsPermitted && onToggleLongOnlyMode(false)}
                className={`px-3 py-1.5 rounded-lg border font-medium transition-colors disabled:opacity-50 ${
                  !effectiveLongOnly
                    ? 'border-sky-400/45 bg-sky-500/20 text-sky-200'
                    : 'border-white/[0.1] bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
                }`}
              >
                Both Directions (Long + Short ON)
              </button>
              <button
                onClick={() => onNavigate(shortSignalsPermitted ? 'bullbear' : 'packages')}
                className="ml-auto inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 font-medium"
              >
                {shortSignalsPermitted
                  ? <>Open {effectiveLongOnly ? 'Long Radar' : 'Bull / Bear Radar'} <ArrowUpRight className="w-3.5 h-3.5" /></>
                  : <>View Packages to Unlock <ArrowUpRight className="w-3.5 h-3.5" /></>}
              </button>
            </div>
          </div>

          {/* Live Impact Summary Strip */}
          <div className="lg:col-span-5 grid grid-cols-2 gap-px bg-white/[0.06] rounded-lg overflow-hidden border border-white/[0.07] text-xs">
            <div className="p-3.5 bg-[#080C14]">
              <div className="text-slate-400">Active Long Signals</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-bold text-emerald-400">
                {longCoinsCount} Coins
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                {bullish.length} Bull Radar picks
              </div>
            </div>
            <div className="p-3.5 bg-[#080C14]">
              <div className="text-slate-400">Short Signals Status</div>
              <div
                className={`mt-1 font-mono tabular-nums text-lg font-bold ${
                  longOnlyMode ? 'text-slate-400' : 'text-rose-400'
                }`}
              >
                {longOnlyMode ? 'OFF (Hidden)' : `${shortCoinsCount} Coins`}
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                {longOnlyMode
                  ? `${bearish.length} Bear setups filtered`
                  : `${bearish.length} Bear Radar picks`}
              </div>
            </div>
            <div className="col-span-2 px-3.5 py-2.5 bg-[#070B12] flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Applies across:</span>
              <span className="font-mono text-slate-200">
                Overview · Explorer · Radar · Accuracy · Scanner · Predictions
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* PRICE ALERT AUDIO NOTIFICATIONS */}
      <section className="rounded-xl qb-panel-elevated overflow-hidden border border-white/[0.09]">
        <div className="px-5 py-4 border-b border-white/[0.07] bg-[#080C14] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {audioAlertsEnabled ? (
              <Volume2 className="w-4 h-4 text-sky-400" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
            <div>
              <h3 className="text-sm font-semibold text-slate-50">
                Price Alert Audio Notifications
              </h3>
              <p className="text-xs text-slate-400">
                Play a browser-native Web Audio chime automatically whenever a price threshold alert is crossed
              </p>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-md border text-xs font-mono font-semibold ${
              audioAlertsEnabled
                ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                : 'border-white/[0.12] bg-white/[0.04] text-slate-400'
            }`}
          >
            {audioAlertsEnabled ? 'AUDIO ALERTS: ON' : 'AUDIO ALERTS: MUTED'}
          </span>
        </div>

        <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-[#070B12] border border-white/[0.08] flex-1">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-100">
                Enable Audio Chime on Price Threshold Crossing
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Uses your browser&apos;s built-in Web Audio synthesizer (ascending chime when price crosses above target, descending chime when price drops below target). Triggered via real-time WebSocket ticks and background alert evaluation.
              </p>
              {!audioSupported && (
                <p className="text-[11px] text-amber-300 font-mono">
                  Web Audio API is unavailable in this browser context.
                </p>
              )}
              {audioTestFeedback && (
                <p className="text-[11px] text-sky-300 font-mono">{audioTestFeedback}</p>
              )}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={audioAlertsEnabled}
              aria-label="Toggle audio notifications for price alerts"
              onClick={() => {
                const next = !audioAlertsEnabled;
                if (next) {
                  unlockAlertAudio();
                  const played = playPriceAlertSound('neutral');
                  setAudioTestFeedback(
                    played
                      ? 'Audio notifications enabled — preview chime played.'
                      : 'Audio notifications enabled (browser audio unavailable).'
                  );
                } else {
                  setAudioTestFeedback('Audio notifications muted.');
                }
                onToggleAudioAlerts(next);
              }}
              className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                audioAlertsEnabled
                  ? 'bg-sky-500 border-sky-400'
                  : 'bg-white/[0.08] border-white/[0.15]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  audioAlertsEnabled ? 'translate-x-7' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!audioSupported}
              onClick={() => {
                unlockAlertAudio();
                const played = playPriceAlertSound('bullish');
                setAudioTestFeedback(
                  played
                    ? 'Played browser-native alert chime.'
                    : 'Unable to play alert sound in this browser.'
                );
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/[0.12] bg-white/[0.04] text-xs font-medium text-slate-200 hover:bg-white/[0.08] disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5 text-sky-300" />
              Test Alert Sound
            </button>
            <button
              type="button"
              onClick={() => onNavigate('watchlists')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-400/30 bg-sky-500/10 text-xs font-medium text-sky-200 hover:bg-sky-500/20 transition-colors whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5" />
              Manage Price Alerts
            </button>
          </div>
        </div>
      </section>

      {/* ONBOARDING GUIDED TOUR & MEMBER EMAIL PREFERENCES */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="p-5 rounded-xl qb-panel flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Compass className="w-4 h-4 text-sky-400" />
                Workspace Guided Onboarding Tour
              </h3>
              <span className="px-2 py-0.5 rounded border border-white/[0.1] bg-white/[0.04] font-mono text-[10px] text-slate-300">
                {tourState.status === 'completed'
                  ? 'COMPLETED'
                  : tourState.status === 'dismissed'
                  ? `SKIPPED (${tourState.stepIndex + 1}/${TOTAL_TOUR_STEPS})`
                  : tourState.status === 'in_progress'
                  ? `STEP ${tourState.stepIndex + 1}/${TOTAL_TOUR_STEPS}`
                  : 'READY'}
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Interactive walkthrough highlighting the browser-style navigation switch, Live Coin Explorer filters, AI Market Scanner, and live price alerts. Progress is saved locally in your browser.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-mono text-slate-500">
              {TOTAL_TOUR_STEPS} guided steps
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('pocketbook')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] bg-white/[0.04] text-xs font-semibold text-slate-200 hover:bg-white/[0.08] transition-colors whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-sky-400" />
                Qubrix Pocketbook (PDF)
              </button>
              {onRestartTour && (
                <button
                  type="button"
                  onClick={onRestartTour}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500/15 border border-sky-400/35 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restart Guided Tour
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="p-5 rounded-xl qb-panel flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Mail className="w-4 h-4 text-emerald-400" />
                Member Email Broadcasts &amp; Updates
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Receive platform announcements, release briefings, and quantitative alerts sent via the Qubrix SMTP mail system. Transactional upgrade confirmations remain active.
              </p>
              {emailPrefFeedback && (
                <p className="text-[11px] font-mono text-sky-300">{emailPrefFeedback}</p>
              )}
            </div>
            <button
              type="button"
              role="switch"
              disabled={!user || emailPrefSaving}
              aria-checked={session?.user?.emailNotificationsEnabled !== false}
              aria-label="Toggle member email notifications"
              onClick={async () => {
                if (!user) return;
                const next = !(session?.user?.emailNotificationsEnabled !== false);
                setEmailPrefSaving(true);
                setEmailPrefFeedback(null);
                try {
                  const token = await getToken();
                  if (!token) throw new Error('Session expired');
                  const res = await siteFetch('/api/account/email-preferences', {
                    method: 'PATCH',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({ emailNotificationsEnabled: next }),
                  });
                  if (!res.ok) {
                    const errJson = await res.json().catch(() => ({}));
                    throw new Error(errJson.error || `HTTP ${res.status}`);
                  }
                  await refreshAccess();
                  setEmailPrefFeedback(
                    next ? 'Subscribed to member email updates.' : 'Unsubscribed from broadcast emails.'
                  );
                } catch (err) {
                  setEmailPrefFeedback(
                    err instanceof Error ? err.message : 'Could not update email preference.'
                  );
                } finally {
                  setEmailPrefSaving(false);
                }
              }}
              className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border transition-colors ${
                !user || emailPrefSaving ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
              } ${
                session?.user?.emailNotificationsEnabled !== false
                  ? 'bg-emerald-500 border-emerald-400'
                  : 'bg-white/[0.08] border-white/[0.15]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  session?.user?.emailNotificationsEnabled !== false
                    ? 'translate-x-7'
                    : 'translate-x-1'
                }`}
              />
            </button>
          </div>
          <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2">
              <span className="text-slate-400">Market Digest Schedule:</span>
              <select
                disabled={!user || emailPrefSaving}
                value={session?.user?.digestFrequency || 'off'}
                onChange={async (e) => {
                  if (!user) return;
                  const nextFreq = e.target.value as 'off' | 'daily' | 'weekly';
                  setEmailPrefSaving(true);
                  setEmailPrefFeedback(null);
                  try {
                    const token = await getToken();
                    if (!token) throw new Error('Session expired');
                    const res = await siteFetch('/api/account/email-preferences', {
                      method: 'PATCH',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                      },
                      body: JSON.stringify({ digestFrequency: nextFreq }),
                    });
                    if (!res.ok) throw new Error(`HTTP ${res.status}`);
                    await refreshAccess();
                    setEmailPrefFeedback(
                      nextFreq === 'off'
                        ? 'Scheduled market digest paused.'
                        : `Subscribed to ${nextFreq} quantitative market digest.`
                    );
                  } catch (err) {
                    setEmailPrefFeedback(
                      err instanceof Error ? err.message : 'Could not update digest schedule.'
                    );
                  } finally {
                    setEmailPrefSaving(false);
                  }
                }}
                aria-label="Market digest email frequency"
                className="px-2.5 py-1 rounded bg-[#06090F] border border-white/[0.1] text-slate-200 font-mono text-[11px] focus:outline-none focus:border-sky-400 disabled:opacity-50"
              >
                <option value="off">Off</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </div>
            <div className="flex items-center gap-2 font-mono text-slate-500">
              <span>{user?.email || 'Sign in to manage preferences'}</span>
              <span className={session?.user?.emailNotificationsEnabled !== false ? 'text-emerald-300' : 'text-slate-400'}>
                {session?.user?.emailNotificationsEnabled !== false ? 'OPTED IN' : 'OPTED OUT'}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* DESKTOP WEB SOFTWARE SYSTEM (PC DOWNLOAD & OFFLINE PWA) */}
      <PWAInstallButton variant="card" />

      {/* ACCOUNT SUBSCRIPTION PACKAGE & ADMIN ACCESS SHORTCUT */}
      <section className="p-5 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-mono text-sky-300">
            {isAdmin ? 'ADMINISTRATOR ACCESS' : `PACKAGE: ${(session?.package?.name || 'Free Starter').toUpperCase()}`}
          </div>
          <h3 className="text-sm font-semibold text-slate-100">
            {isAdmin ? 'Admin Feature Control & User Packages' : 'Your Subscription Package & Quotas'}
          </h3>
          <p className="text-xs text-slate-400">
            {isAdmin
              ? 'Manage everyone’s feature access, customize Free / Pro / VIP packages, generate Firebase invite links, and review upgrade requests.'
              : `24H AI Usage: ${session?.dailyAiUsed ?? 0} / ${session?.dailyAiLimit ?? 2} calls. View included features or request a package upgrade.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('packages')}
            className="px-3.5 py-2 rounded-lg border border-white/[0.12] bg-white/[0.04] text-xs font-semibold text-slate-200 hover:bg-white/[0.08] transition-colors"
          >
            View Packages
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-xs font-semibold text-white hover:from-sky-400 hover:to-indigo-500 transition-all"
            >
              Open Admin Control Center
            </button>
          )}
        </div>
      </section>

      {/* PERSONAL ACCOUNT SECURITY PASSWORD (MANDATORY FOR ALL ACCOUNTS) */}
      {user && (
      <section className="rounded-xl qb-panel-elevated overflow-hidden border border-slate-200 dark:border-white/[0.09]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Personal Account Security Password
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Mandatory personal security key for {session?.user?.email || user.email} · Required on every sign-in
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-mono font-semibold">
              MANDATORY · ACTIVE
            </span>
            <button
              type="button"
              onClick={lockWorkspace}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.04] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.09] transition-colors"
            >
              <Lock className="w-3.5 h-3.5 text-sky-500 dark:text-sky-300" />
              Lock Screen Now
            </button>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 space-y-3">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-2">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Per-Account Protection Enforced
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Shared site-wide passwords have been retired. Every Member, Support Agent, and
                Administrator unlocks the terminal with their own salted scrypt personal password.
              </p>
              {session?.user?.personalPasswordUpdatedAt && (
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-1">
                  Last updated: {new Date(session.user.personalPasswordUpdatedAt).toLocaleString()}
                </div>
              )}
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setPwFeedback(null);
              if (!currentPw.trim()) {
                setPwFeedback({ type: 'err', text: 'Enter your current personal security password.' });
                return;
              }
              if (newPw.trim().length < 8) {
                setPwFeedback({ type: 'err', text: 'New personal password must be at least 8 characters.' });
                return;
              }
              if (newPw.trim() !== confirmNewPw.trim()) {
                setPwFeedback({ type: 'err', text: 'New passwords do not match.' });
                return;
              }
              setPwUpdating(true);
              const res = await changePersonalPassword(currentPw.trim(), newPw.trim());
              setPwUpdating(false);
              if (!res.ok) {
                setPwFeedback({ type: 'err', text: res.error || 'Failed to update personal password.' });
                return;
              }
              if (res.session) {
                applySessionPayload(res.session);
              }
              setCurrentPw('');
              setNewPw('');
              setConfirmNewPw('');
              setPwFeedback({
                type: 'ok',
                text: 'Personal security password updated & re-hashed with salted scrypt.',
              });
            }}
            className="lg:col-span-7 p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                Change Your Personal Security Password
              </span>
              <button
                type="button"
                onClick={() => setShowPwFields((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              >
                {showPwFields ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {showPwFields ? 'Hide' : 'Show'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type={showPwFields ? 'text' : 'password'}
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                placeholder="Current personal password"
                aria-label="Current personal security password"
                className="px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-sky-400/60"
              />
              <input
                type={showPwFields ? 'text' : 'password'}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="New password (8+ chars)"
                aria-label="New personal security password"
                className="px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-sky-400/60"
              />
              <input
                type={showPwFields ? 'text' : 'password'}
                value={confirmNewPw}
                onChange={(e) => setConfirmNewPw(e.target.value)}
                placeholder="Confirm new password"
                aria-label="Confirm new personal security password"
                className="px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-sky-400/60"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Stored privately per account using salted scrypt hashing.
              </span>
              <button
                type="submit"
                disabled={pwUpdating}
                className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-xs font-semibold text-white hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50"
              >
                {pwUpdating ? 'Updating...' : 'Update Personal Password'}
              </button>
            </div>

            {pwFeedback && (
              <div
                className={`px-3 py-2 rounded-lg border text-xs ${
                  pwFeedback.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
                }`}
              >
                {pwFeedback.text}
              </div>
            )}
          </form>
        </div>
      </section>
      )}

      {/* SECOND ROW: Live Market Stream + AI Token Engine */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Live Sync & Exchange Data System */}
        <section className="p-5 rounded-xl qb-panel space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              {wsLive ? (
                <Wifi className="w-4 h-4 text-emerald-400" />
              ) : (
                <WifiOff className="w-4 h-4 text-amber-400" />
              )}
              Live Market Sync & Exchange Feeds
            </h3>
            <span
              className={`text-[11px] font-mono px-2 py-0.5 rounded border ${
                wsLive
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
              }`}
            >
              {wsLive ? 'WS STREAM LIVE' : 'REST POLLING'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-lg bg-[#070B12] border border-white/[0.07] space-y-2">
              <div className="text-slate-400">Auto-Check Loop</div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-100">
                  {autoCheckEnabled ? `Active (${effectiveNextCheckInSec}s)` : 'Paused'}
                </span>
                <button
                  onClick={onToggleAutoCheck}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                    autoCheckEnabled
                      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                      : 'border-white/[0.12] bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                  }`}
                >
                  {autoCheckEnabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  {autoCheckEnabled ? 'Pause' : 'Resume'}
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-[#070B12] border border-white/[0.07] space-y-2">
              <div className="text-slate-400">Scan Refresh Interval</div>
              <select
                value={autoCheckIntervalSec}
                onChange={(e) => onChangeIntervalSec(Number(e.target.value))}
                aria-label="Global scan interval"
                className="w-full px-2.5 py-1.5 bg-[#0B1019] border border-white/[0.12] rounded-md text-slate-100 font-mono text-xs focus:outline-none focus:border-sky-400/60"
              >
                <option value={15}>Every 15 seconds (Ultra-Fast)</option>
                <option value={30}>Every 30 seconds</option>
                <option value={45}>Every 45 seconds (Default)</option>
                <option value={60}>Every 60 seconds</option>
                <option value={90}>Every 90 seconds</option>
                <option value={120}>Every 2 minutes</option>
                <option value={300}>Every 5 minutes</option>
              </select>
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#070B12] border border-white/[0.07] space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-sky-400" />
                Active Exchange Data Providers
              </span>
              <span className="font-mono text-emerald-300">Binance + Bybit Only</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 pt-1 border-t border-white/[0.05]">
              <span>Tracked Coins: {summaries.length}</span>
              <span>Last Sync: {formatTimestamp(lastScanAt)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-400">
              All external 3rd-party price APIs disabled; strictly Binance & Bybit streams active.
            </span>
            <button
              onClick={onTriggerScanNow}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Force Market Rescan
            </button>
          </div>
        </section>

        {/* AI Engine & Token Cost-Saver System */}
        <section className="p-5 rounded-xl qb-panel space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              AI Intelligence & 0-Token Quant Mode
            </h3>
            <span
              className={`text-[11px] font-mono px-2 py-0.5 rounded border ${
                aiEnabled
                  ? 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              {aiEnabled ? 'AI ENGINE: ON' : '0-TOKEN QUANT MODE'}
            </span>
          </div>

          <div className="p-4 rounded-lg bg-[#070B12] border border-white/[0.07] flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-100">
                Gemini AI Commentary Engine
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Keep OFF for <span className="text-emerald-300 font-medium">0 AI token spend</span>. All 12-horizon ML predictions, Smart Money analysis, Technicals, Bull/Bear Radar, and PDF/CSV reports run deterministically at 100% precision either way.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={aiEnabled}
              aria-label="Toggle Gemini AI Engine"
              onClick={() => onToggleAiEnabled()}
              className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                aiEnabled
                  ? 'bg-indigo-500 border-indigo-400'
                  : 'bg-white/[0.08] border-white/[0.15]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  aiEnabled ? 'translate-x-7' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Recent Account AI Usage Logs</span>
              {!user && (
                <button
                  onClick={() => signIn()}
                  className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 font-medium"
                >
                  <LogIn className="w-3 h-3" /> Sign In to View
                </button>
              )}
            </div>
            <div className="rounded-lg bg-[#070B12] border border-white/[0.06] divide-y divide-white/[0.05] max-h-36 overflow-y-auto text-xs font-mono tabular-nums">
              {!user ? (
                <div className="p-4 text-center text-slate-500 font-sans">
                  Sign in with Google to track per-request Gemini token usage & cost telemetry.
                </div>
              ) : loadingSettings ? (
                <div className="p-4 text-center text-slate-500 font-sans">Loading usage logs...</div>
              ) : usageLogs.length === 0 ? (
                <div className="p-4 text-center text-slate-500 font-sans">
                  0 AI requests made under your account (0 tokens spent).
                </div>
              ) : (
                usageLogs.slice(0, 6).map((u) => (
                  <div key={u.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="truncate">
                      <span className="text-slate-200">{u.endpoint}</span>
                      <span className="text-slate-500 ml-2">{u.modelName}</span>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="text-slate-300">{u.promptTokens + u.completionTokens} tok</span>
                      <span className="text-sky-300 ml-2">${u.estimatedCostUsd.toFixed(5)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      {/* THIRD ROW: Quantitative Signal Engine Weights & Threshold System */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-sky-400" />
              Quantitative Signal Pillar Weights & Neutral Dead-Zone
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Customize how much weight each quantitative pillar contributes to the composite -100 to +100 signal score
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!customWeightsPermitted && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-500/35 bg-amber-500/10 text-amber-200 text-xs font-mono">
                <Lock className="w-3 h-3" />
                LOCKED BY PLAN
              </span>
            )}
            <span
              className={`px-2.5 py-1 rounded-md border text-xs font-mono tabular-nums ${
                totalWeight === 100
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
              }`}
            >
              Total Sum: {totalWeight}%
            </span>
            <button
              onClick={handleNormalizeWeights}
              disabled={!customWeightsPermitted}
              className="px-2.5 py-1 text-xs rounded-md border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              Normalize 100%
            </button>
            <button
              onClick={handleResetDefaults}
              disabled={!customWeightsPermitted}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-white/[0.1] bg-white/[0.03] text-slate-300 hover:bg-white/[0.07] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        </div>

        {!customWeightsPermitted && (
          <div className="p-3.5 rounded-lg bg-amber-500/[0.07] border border-amber-500/25 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-amber-200">
              Custom Signal Pillar Weights require an active Pro/VIP plan or an Admin feature override.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('packages')}
              className="inline-flex items-center gap-1 font-semibold text-sky-300 hover:text-sky-200"
            >
              View Packages <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 ${!customWeightsPermitted ? 'opacity-55' : ''}`}>
          {PILLAR_META.map(({ key, label, hint }) => (
            <div
              key={key}
              className="p-4 rounded-lg bg-[#070B12] border border-white/[0.07] space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-100">{label}</div>
                  <div className="text-[11px] text-slate-500">{hint}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    disabled={!customWeightsPermitted}
                    value={weights[key]}
                    onChange={(e) =>
                      setWeights((prev) => ({
                        ...prev,
                        [key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                      }))
                    }
                    aria-label={`${label} weight percentage`}
                    className="w-16 px-2 py-1 text-right bg-[#0B1019] border border-white/[0.12] rounded text-slate-100 font-mono text-xs disabled:cursor-not-allowed"
                  />
                  <span className="text-xs font-mono text-slate-400">%</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={60}
                disabled={!customWeightsPermitted}
                value={Math.min(60, weights[key])}
                onChange={(e) =>
                  setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                }
                aria-label={`${label} slider`}
                className="w-full accent-sky-400 cursor-pointer disabled:cursor-not-allowed"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center pt-4 border-t border-white/[0.07]">
          <div className="md:col-span-7 p-3.5 rounded-lg bg-[#070B12] border border-white/[0.07] flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-100">
                Neutral Threshold Factor ({neutralThresholdFactor.toFixed(2)})
              </div>
              <div className="text-[11px] text-slate-400">
                Controls forecast neutral band sensitivity (higher = stricter conviction required before firing a Long/Short call)
              </div>
            </div>
            <input
              type="range"
              min={0.15}
              max={0.75}
              step={0.05}
              disabled={!customWeightsPermitted}
              value={neutralThresholdFactor}
              onChange={(e) => setNeutralThresholdFactor(Number(e.target.value))}
              aria-label="Neutral threshold factor"
              className="w-40 accent-sky-400 cursor-pointer disabled:cursor-not-allowed"
            />
          </div>

          <div className="md:col-span-5 flex flex-wrap items-center justify-end gap-2.5">
            {!user && (
              <button
                onClick={() => signIn()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In to Cloud-Sync
              </button>
            )}
            <button
              onClick={handleSaveWeights}
              disabled={savingWeights || !customWeightsPermitted}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {savingWeights ? 'Saving...' : 'Save & Apply Configuration'}
            </button>
          </div>
        </div>

        {saveFeedback && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs ${
              saveFeedback.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
            }`}
          >
            {saveFeedback.text}
          </div>
        )}
      </section>

      {/* FOURTH ROW: Connected System Modules Quick Access */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          onClick={() => onNavigate('watchlists')}
          className="p-4 rounded-xl qb-panel hover:bg-[#0F1623] text-left transition-colors space-y-1.5 group"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Bell className="w-4 h-4 text-sky-400" />
              Watchlists & Price Alerts
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-500 group-hover:text-sky-300 transition-colors" />
          </div>
          <p className="text-xs text-slate-400">
            Manage coin watchlists, RSI/MACD/price threshold alert rules & notification history
          </p>
        </button>

        <button
          onClick={() => onNavigate('accuracy')}
          className="p-4 rounded-xl qb-panel hover:bg-[#0F1623] text-left transition-colors space-y-1.5 group"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Goal Accuracy Verification
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-300 transition-colors" />
          </div>
          <p className="text-xs text-slate-400">
            Audit 1D / 3D / 7D goal hits, TP1 targets & exchange candle settlement proof
          </p>
        </button>

        <button
          onClick={() => onNavigate('version')}
          className="p-4 rounded-xl qb-panel hover:bg-[#0F1623] text-left transition-colors space-y-1.5 group"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-indigo-400" />
              Version, ML Calibration & Ideas
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-500 group-hover:text-indigo-300 transition-colors" />
          </div>
          <p className="text-xs text-slate-400">
            Inspect active v2.9.0 ML pipeline calibration, shipped update history &amp; website tasks
          </p>
        </button>
      </div>
    </div>
  );
}
